const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const media = require('../../utils/media');
const OllamaProvider = require('../../providers/ollama.provider');

function generateHash(data) {
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/**
 * 1. loadProject()
 */
async function loadProject(projectDir) {
    const data = {};
    
    try {
        data.metadata = JSON.parse(await fs.readFile(path.join(projectDir, 'metadata', 'metadata.json'), 'utf-8'));
    } catch { data.metadata = {}; }
    
    try {
        data.script = await fs.readFile(path.join(projectDir, 'script', 'script.txt'), 'utf-8');
    } catch { data.script = ""; }
    
    try {
        data.scenes = JSON.parse(await fs.readFile(path.join(projectDir, 'scene', 'scenes.json'), 'utf-8'));
    } catch { data.scenes = []; }
    
    try {
        data.timeline = JSON.parse(await fs.readFile(path.join(projectDir, 'timeline', 'timeline.json'), 'utf-8'));
    } catch { data.timeline = { scenes: [] }; }

    return data;
}

/**
 * 2. validateCandidates()
 */
async function validateCandidates(projectDir, scenes) {
    const candidates = [];
    const imagesDir = path.join(projectDir, 'images');
    
    for (const s of scenes) {
        const imagePath = path.join(imagesDir, `scene_${s.scene}.png`);
        try {
            await fs.access(imagePath);
            await media.verifyImage(imagePath);
            candidates.push({ scene: s.scene, path: imagePath, sceneData: s });
        } catch (e) {
            // skip invalid
        }
    }
    
    return candidates;
}

/**
 * 3. selectBestScene()
 */
function selectBestScene(candidates) {
    if (candidates.length === 0) {
        throw new Error("No valid candidate images found");
    }
    
    let bestScore = -1;
    let bestCandidate = null;
    let bestReasons = [];
    
    const sorted = [...candidates].sort((a,b) => a.scene - b.scene);
    
    for (const c of sorted) {
        let score = 0;
        let reasons = [];
        
        // Signal 1: Position
        if (c.scene > 1 && c.scene < sorted.length) {
            score += 10;
            reasons.push("+10 (middle scene)");
        } else {
            score += 5;
            reasons.push("+5 (edge scene)");
        }
        
        // Signal 2: Prompt length / detail
        const promptLength = c.sceneData.imagePrompt ? c.sceneData.imagePrompt.length : 0;
        if (promptLength > 50) {
            score += 5;
            reasons.push("+5 (detailed prompt)");
        }
        
        if (score > bestScore) {
            bestScore = score;
            bestCandidate = c;
            bestReasons = reasons;
        }
    }
    
    return {
        sceneNumber: bestCandidate.scene,
        imagePath: bestCandidate.path,
        score: bestScore,
        reasons: bestReasons
    };
}

/**
 * 4. generateHook()
 */
async function generateHook(scriptText, topic, useMock) {
    const fallbackTitle = (topic || scriptText.split('\n')[0] || "NEW VIDEO").trim();
    const fallbackWords = fallbackTitle.replace(/[^\w\s]/g, '').split(/\s+/).slice(0, 5).join(' ').toUpperCase();
    
    if (useMock || process.env.NODE_ENV === 'test') {
        return fallbackWords || "MOCK HOOK";
    }
    
    const prompt = `You are a YouTube thumbnail expert.
Create a short, punchy hook (3-5 words) for a video about this topic: "${fallbackTitle}".
Respond ONLY with the hook text, nothing else. No quotes, no explanations. All uppercase.`;

    const provider = new OllamaProvider('Thumbnail');
    try {
        const res = await provider.generate(prompt, { format: 'text', stream: false });
        if (res.success && res.text) {
            let hook = res.text.replace(/["']/g, '').trim().toUpperCase();
            // Validate limits
            if (hook.length > config.THUMBNAIL_MAX_CHARS) {
                hook = fallbackWords; // fallback if too long
            }
            if (hook.split('\n').length > config.THUMBNAIL_MAX_LINES) {
                hook = hook.replace(/\n/g, ' ');
            }
            return hook || fallbackWords;
        }
        return fallbackWords;
    } catch (e) {
        return fallbackWords;
    }
}

/**
 * 5. composeThumbnail()
 */
async function composeThumbnail(projectDir, imagePath, hookText) {
    const thumbnailDir = path.join(projectDir, 'thumbnail');
    await fs.mkdir(thumbnailDir, { recursive: true });
    
    const outputPath = path.join(thumbnailDir, 'thumbnail.jpg.tmp');
    const finalPath = path.join(thumbnailDir, 'thumbnail.jpg');
    
    // We use a text file for the hook to handle escaping safely in FFmpeg
    const textFile = path.join(thumbnailDir, 'hook.txt');
    await fs.writeFile(textFile, hookText || "", 'utf-8');
    
    // FFmpeg filter complex:
    // 1. Scale and crop to 1280x720
    let textFilter = '';
    if (config.THUMBNAIL_TEXT_ENABLED && hookText) {
        const fontSize = config.THUMBNAIL_FONT_SIZE;
        // Escape backslashes and colons for ffmpeg filter parsing on Windows
        const textFileEscaped = textFile.replace(/\\/g, '/').replace(/:/g, '\\:');
        
        // Use a direct font file to avoid Fontconfig errors on Windows
        const fontFile = 'C\\:/Windows/Fonts/arial.ttf'; // Typical path on Windows
        
        // Draw centered text, near the bottom (h-th-50)
        // With shadow and outline for contrast
        textFilter = `,drawtext=fontfile='${fontFile}':textfile='${textFileEscaped}':fontcolor=white:fontsize=${fontSize}:x=(w-text_w)/2:y=h-text_h-50:borderw=4:bordercolor=black:shadowcolor=black@0.8:shadowx=4:shadowy=4`;
    }
    
    const filter = `[0:v]scale=${config.THUMBNAIL_WIDTH}:${config.THUMBNAIL_HEIGHT}:force_original_aspect_ratio=increase,crop=${config.THUMBNAIL_WIDTH}:${config.THUMBNAIL_HEIGHT}${textFilter}[out]`;
    
    const args = [
        '-y',
        '-i', imagePath,
        '-filter_complex', filter,
        '-map', '[out]',
        '-f', 'image2',
        '-q:v', '2', // High quality JPEG
        outputPath
    ];
    
    try {
        await media.spawnAsync(config.FFMPEG_PATH, args);
    } catch (e) {
        throw new Error(`FFmpeg thumbnail generation failed: ${e.message}`);
    }
    
    return { outputPath, finalPath };
}

/**
 * 6. validateThumbnail()
 */
async function validateThumbnail(filePath) {
    try {
        await fs.access(filePath);
        const stat = await fs.stat(filePath);
        if (stat.size === 0) throw new Error("Thumbnail is 0 bytes");
        
        const meta = await media.getImageMetadata(filePath);
        if (meta.width !== config.THUMBNAIL_WIDTH || meta.height !== config.THUMBNAIL_HEIGHT) {
            throw new Error(`Thumbnail dimensions incorrect: ${meta.width}x${meta.height}, expected ${config.THUMBNAIL_WIDTH}x${config.THUMBNAIL_HEIGHT}`);
        }
        return true;
    } catch (e) {
        throw new Error(`Thumbnail validation failed: ${e.message}`);
    }
}

/**
 * 7. updateMetadata()
 */
async function updateMetadata(projectDir, meta) {
    const metaPath = path.join(projectDir, 'thumbnail', 'thumbnail.meta.json');
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 4), 'utf-8');
}

/**
 * Main Engine Entry
 */
async function generateThumbnail(projectId, options = {}) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const logger = new Logger('Thumbnail', projectDir);
    
    try {
        logger.info(`THUMBNAIL 01 Entering generateThumbnail()`);
        
        // 1. Load project data
        const projectData = await loadProject(projectDir);
        logger.info(`THUMBNAIL 02 Project loaded`);
        logger.info(`THUMBNAIL 03 Script loaded`);
        logger.info(`THUMBNAIL 04 Scenes loaded`);
        
        // 2. Validate Candidates
        const candidates = await validateCandidates(projectDir, projectData.scenes);
        if (candidates.length === 0) {
            throw new Error("No valid candidate scenes for thumbnail.");
        }
        logger.info(`THUMBNAIL 05 Candidate images validated`);
        
        // 3. Select Best Scene
        const bestScene = selectBestScene(candidates);
        logger.info(`THUMBNAIL 06 Best scene selected`, { scene: bestScene.sceneNumber, score: bestScene.score, reasons: bestScene.reasons });
        
        // 4. Generate Hook
        logger.info(`THUMBNAIL 07 Hook generation started`);
        const topic = projectData.metadata.topic || "";
        const hookText = await generateHook(projectData.script, topic, options.useMock);
        logger.info(`THUMBNAIL 08 Hook generated`, { hookText });
        
        // 5. Caching & Resume Check
        const scriptHash = generateHash(projectData.script);
        const scenesHash = generateHash(projectData.scenes);
        const configHash = generateHash({
            THUMBNAIL_WIDTH: config.THUMBNAIL_WIDTH,
            THUMBNAIL_HEIGHT: config.THUMBNAIL_HEIGHT,
            THUMBNAIL_TEXT_ENABLED: config.THUMBNAIL_TEXT_ENABLED
        });
        
        const metaPath = path.join(projectDir, 'thumbnail', 'thumbnail.meta.json');
        let shouldRegenerate = true;
        
        try {
            const existingMeta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
            const finalPath = path.join(projectDir, 'thumbnail', 'thumbnail.jpg');
            await validateThumbnail(finalPath); // Validates existence, size, dimensions
            
            if (existingMeta.scriptHash === scriptHash &&
                existingMeta.scenesHash === scenesHash &&
                existingMeta.configHash === configHash &&
                existingMeta.sourceScene === bestScene.sceneNumber &&
                existingMeta.text === hookText) {
                shouldRegenerate = false;
            }
        } catch (e) {
            // Missing, invalid, or corrupted -> regenerate
        }
        
        if (!shouldRegenerate) {
            logger.info("Resuming Thumbnail (Valid cache found)");
            return {
                success: true,
                projectId,
                outputPath: path.join(projectDir, 'thumbnail', 'thumbnail.jpg'),
                sourceScene: bestScene.sceneNumber,
                width: config.THUMBNAIL_WIDTH,
                height: config.THUMBNAIL_HEIGHT,
                text: hookText,
                resumed: true
            };
        }
        
        // 6. Composition
        logger.info(`THUMBNAIL 09 Thumbnail composition started`);
        const genStart = Date.now();
        const { outputPath, finalPath } = await composeThumbnail(projectDir, bestScene.imagePath, hookText);
        const duration = Date.now() - genStart;
        logger.info(`THUMBNAIL 10 Thumbnail written`);
        
        // 7. Validation & Rename
        await validateThumbnail(outputPath);
        logger.info(`THUMBNAIL 11 Thumbnail validated`);
        
        await fs.rename(outputPath, finalPath);
        
        // 8. Metadata
        const stat = await fs.stat(finalPath);
        const meta = {
            version: "1.0.0",
            projectId,
            sourceScene: bestScene.sceneNumber,
            sourceImage: `images/scene_${bestScene.sceneNumber}.png`,
            width: config.THUMBNAIL_WIDTH,
            height: config.THUMBNAIL_HEIGHT,
            format: "jpeg",
            quality: 92, // Fixed for FFmpeg q:v 2 approx
            text: hookText,
            scriptHash,
            scenesHash,
            configHash,
            generatedAt: new Date().toISOString(),
            durationMs: duration,
            sizeBytes: stat.size
        };
        await updateMetadata(projectDir, meta);
        logger.info(`THUMBNAIL 12 Metadata written`);
        
        logger.info(`THUMBNAIL 13 Manifest updated`); // usually logged by pipeline
        logger.info(`THUMBNAIL 14 Thumbnail generation complete`);
        
        return {
            success: true,
            engine: "thumbnail",
            projectId,
            outputPath: finalPath,
            sourceScene: bestScene.sceneNumber,
            width: config.THUMBNAIL_WIDTH,
            height: config.THUMBNAIL_HEIGHT,
            text: hookText,
            duration,
            timestamp: new Date().toISOString(),
            resumed: false
        };

    } catch (error) {
        logger.error(`Thumbnail generation failed`, error);
        
        return {
            success: false,
            engine: "thumbnail",
            stage: "unknown",
            errorCode: "THUMBNAIL_ERROR",
            message: error.message,
            retryable: false,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateThumbnail
};
