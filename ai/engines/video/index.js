/**
 * FFmpeg Video Rendering Engine (v0.4.0)
 * Reads timeline.json and builds final.mp4 using a robust multi-stage pipeline.
 */

const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const videoJobs = require('../../utils/videoJobs');
const { getCameraEffect } = require('./cameraEffects');
const { getTransitionEffect } = require('./transitionEffects');
const media = require('../../utils/media');

/**
 * Executes a shell command using child_process.spawn wrapped in a Promise.
 */
function runCommand(command, args, logger, onProgress) {
    return new Promise((resolve, reject) => {
        const proc = spawn(command, args);
        let errorOutput = '';
        
        proc.stderr.on('data', (data) => {
            const str = data.toString();
            errorOutput += str;
            if (onProgress && str.includes('frame=')) {
                // Parse frame=  123
                const match = str.match(/frame=\s*(\d+)/);
                if (match) {
                    onProgress(parseInt(match[1], 10));
                }
            }
        });

        proc.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`Command ${command} failed with exit code ${code}. Output: ${errorOutput}`));
            } else {
                resolve();
            }
        });

        proc.on('error', (err) => {
            reject(err);
        });
    });
}

/**
 * Stage 1: Load Timeline
 */
async function loadTimeline(projectDir, logger) {
    logger.info('Loading timeline');
    const timelinePath = path.join(projectDir, 'timeline', 'timeline.json');
    const timeline = JSON.parse(await fs.readFile(timelinePath, 'utf-8'));
    return timeline;
}

/**
 * Stage 2: Validate Assets
 */
async function validateAssets(timeline, projectDir, logger) {
    logger.info('Validating assets');
    
    // Validate Voice
    const voicePath = path.join(projectDir, 'voice', 'voice_full.wav');
    await media.verifyAudio(voicePath);
    
    // Validate Images
    for (const scene of timeline.scenes) {
        if (scene.asset.type === 'image') {
            const imgPath = path.join(projectDir, scene.asset.path);
            await media.verifyImage(imgPath);
        }
    }
}

/**
 * Validates an intermediate scene render for resuming.
 */
async function isValidScene(filepath, expectedDuration, fps, resolution) {
    try {
        const stat = await fs.stat(filepath);
        if (stat.size === 0) return false;
        
        const meta = await media.getVideoMetadata(filepath);
        
        if (meta.width !== resolution.width || meta.height !== resolution.height) return false;
        
        // Exact duration match (tolerance 0.05s)
        if (Math.abs(meta.duration - expectedDuration) > 0.05) return false;
        
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * Stage 3: Render Scene Independently
 */
async function renderScene(scene, renderDir, projectDir, fps, resolution, logger) {
    // Exact duration before transition composition
    const expectedDuration = scene.duration;
    
    const inputPath = path.join(projectDir, scene.asset.path);
    const outputPath = path.join(renderDir, `scene_${scene.scene.toString().padStart(3, '0')}.mp4`);
    const tmpPath = outputPath + '.tmp';
    
    // Strict Resume Validation
    if (await isValidScene(outputPath, expectedDuration, fps, resolution)) {
        logger.info(`Resuming Scene ${scene.scene} (Valid cache found)`);
        return outputPath;
    }
    
    // Build filter using strict timeline duration
    const filter = getCameraEffect(
        scene.camera.type,
        scene.camera.strength,
        fps,
        expectedDuration,
        resolution.width,
        resolution.height
    );

    const hasCameraMotion = scene.camera && scene.camera.type !== 'none';

    const args = [
        '-y'
    ];

    if (!hasCameraMotion) {
        args.push('-loop', '1');
    }

    args.push(
        '-framerate', String(fps),
        '-i', inputPath,
        '-t', expectedDuration.toString(),
        '-vf', filter,
        '-c:v', config.VIDEO_INTERMEDIATE_CODEC,
        '-crf', String(config.VIDEO_INTERMEDIATE_CRF),
        '-pix_fmt', config.VIDEO_INTERMEDIATE_PIX_FMT,
        '-r', String(fps),
        '-f', 'mp4',
        tmpPath
    );

    logger.info(`Rendering Scene ${scene.scene} (${expectedDuration}s)`);
    await runCommand('ffmpeg', args, logger);
    
    // Post-render validation
    if (!(await isValidScene(tmpPath, expectedDuration, fps, resolution))) {
        throw new Error(`Scene ${scene.scene} failed post-render validation.`);
    }
    
    // Atomic rename
    await fs.rename(tmpPath, outputPath);
    logger.info(`Scene Complete: ${scene.scene}`);
    return outputPath;
}

/**
 * Stage 4: Compose Transitions
 */
async function composeTransitions(timeline, scenePaths, renderDir, resolution, fps, logger) {
    logger.info('Composing transitions');
    const outputPath = path.join(renderDir, 'video_composed.mp4');
    const tmpPath = outputPath + '.tmp';
    
    // Check if we need xfade at all
    const hasTransitions = timeline.scenes.some((s, idx) => {
        const isLastScene = idx === timeline.scenes.length - 1;
        return !isLastScene && s.transition && s.transition.type !== 'cut' && s.transition.duration > 0;
    });

    let expectedComposedDuration = 0;
    
    if (hasTransitions) {
        let filterComplex = '';
        const inputs = [];
        
        for (let i = 0; i < scenePaths.length; i++) {
            inputs.push('-i');
            inputs.push(scenePaths[i]);
        }

        let lastOutput = '[0:v]';
        let currentDuration = timeline.scenes[0].duration;

        for (let i = 0; i < scenePaths.length - 1; i++) {
            const currentScene = timeline.scenes[i];
            const nextScene = timeline.scenes[i+1];
            
            const transTypeStr = currentScene.transition ? currentScene.transition.type : 'cut';
            const transitionDuration = currentScene.transition ? currentScene.transition.duration : 0;
            
            if (transTypeStr !== 'cut' && transitionDuration > 0) {
                // Validate transition duration
                if (transitionDuration >= currentScene.duration || transitionDuration >= nextScene.duration) {
                    throw new Error(`Invalid transition duration (${transitionDuration}s) on Scene ${currentScene.scene}. Must be smaller than adjacent scene durations.`);
                }
                
                const transitionType = getTransitionEffect(transTypeStr);
                const offset = currentDuration - transitionDuration;
                
                const nextInput = `[${i + 1}:v]`;
                const outLabel = `[v${i + 1}]`;
                
                filterComplex += `${lastOutput}${nextInput}xfade=transition=${transitionType}:duration=${transitionDuration}:offset=${offset}${outLabel};`;
                lastOutput = outLabel;
                
                currentDuration = currentDuration + nextScene.duration - transitionDuration;
            } else {
                throw new Error("Mixed cuts and xfades in filter_complex is complex. We require either all transitions or pure cuts for v0.4.0.");
            }
        }

        expectedComposedDuration = currentDuration;
        filterComplex = filterComplex.slice(0, -1);
        
        const filterScriptPath = path.join(renderDir, 'filter_complex.txt');
        await fs.writeFile(filterScriptPath, filterComplex, 'utf-8');
        
        const args = [
            '-y',
            ...inputs,
            '-filter_complex_script', filterScriptPath,
            '-map', lastOutput,
            '-c:v', config.VIDEO_INTERMEDIATE_CODEC,
            '-crf', String(config.VIDEO_INTERMEDIATE_CRF),
            '-pix_fmt', config.VIDEO_INTERMEDIATE_PIX_FMT,
            '-f', 'mp4',
            tmpPath
        ];
        
        await runCommand('ffmpeg', args, logger);

    } else {
        // Pure cuts
        const concatFilePath = path.join(renderDir, 'concat.txt');
        let concatContent = '';
        for (const sp of scenePaths) {
            const safePath = sp.replace(/\\/g, '/');
            concatContent += `file '${safePath}'\n`;
        }
        await fs.writeFile(concatFilePath, concatContent, 'utf-8');
        
        expectedComposedDuration = timeline.scenes.reduce((acc, s) => acc + s.duration, 0);

        const args = [
            '-y',
            '-f', 'concat',
            '-safe', '0',
            '-i', concatFilePath,
            '-c:v', config.VIDEO_INTERMEDIATE_CODEC,
            '-crf', String(config.VIDEO_INTERMEDIATE_CRF),
            '-pix_fmt', config.VIDEO_INTERMEDIATE_PIX_FMT,
            '-f', 'mp4',
            tmpPath
        ];
        
        await runCommand('ffmpeg', args, logger);
    }

    // Verify composed video duration
    const composedMeta = await media.getVideoMetadata(tmpPath);
    if (Math.abs(composedMeta.duration - expectedComposedDuration) > 0.05) {
        throw new Error(`Transition composition shrank video unexpectedly. Expected ${expectedComposedDuration}, got ${composedMeta.duration}`);
    }

    await fs.rename(tmpPath, outputPath);
    return outputPath;
}

/**
 * Stage 5: Final Encode and Audio Mix
 */
async function encodeFinal(composedVideoPath, voicePath, outputPath, fps, resolution, logger) {
    logger.info('Encoding final');
    const tmpPath = outputPath + '.tmp';
    
    // No -shortest. Explicitly mux the exact lengths.
    const args = [
        '-y',
        '-i', composedVideoPath,
        '-i', voicePath,
        '-c:v', config.VIDEO_PRESET === 'libx264' ? 'libx264' : 'libx264',
        '-preset', config.VIDEO_PRESET,
        '-crf', String(config.VIDEO_CRF),
        '-c:a', 'aac',
        '-b:a', '192k',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-f', 'mp4',
        tmpPath
    ];
    
    await runCommand('ffmpeg', args, logger);
    await fs.rename(tmpPath, outputPath);
    return outputPath;
}

/**
 * Stage 6: Verify Output
 */
async function verifyOutput(finalVideoPath, voicePath, logger) {
    logger.info('Verifying output');
    
    const videoMeta = await media.getVideoMetadata(finalVideoPath);
    const audioMeta = await media.getAudioMetadata(voicePath);
    
    const diff = Math.abs(videoMeta.duration - audioMeta.duration);
    logger.info(`Sync Check: Video (${videoMeta.duration}s) vs Audio (${audioMeta.duration}s). Diff: ${diff}s`);
    
    if (diff >= 0.01) {
        throw new Error(`Audio/Video synchronization failed. Diff: ${diff}s is >= 0.01s`);
    }
    
    if (videoMeta.codec !== 'h264') throw new Error(`Invalid output video codec: ${videoMeta.codec}`);
    if (videoMeta.audioCodec !== 'aac') throw new Error(`Invalid output audio codec: ${videoMeta.audioCodec}`);
    
    logger.info('Output verification passed.');
    return videoMeta;
}

/**
 * Main rendering loop designed for asynchronous background processing.
 */
async function renderVideoBackground(jobId, projectId) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const renderDir = path.join(projectDir, 'render', 'scenes');
    const videoDir = path.join(projectDir, 'video');
    const logger = new Logger('Video', path.join(projectDir, 'logs'), 'render.log');
    
    try {
        const renderStartTime = Date.now();
        await fs.mkdir(renderDir, { recursive: true });
        await fs.mkdir(videoDir, { recursive: true });

        logger.block('VIDEO START');
        
        // 1. Load Timeline
        videoJobs.updateJob(jobId, { status: 'running', stage: 'Loading Timeline', percentage: 5 });
        const timeline = await loadTimeline(projectDir, logger);
        
        // 2. Validate Assets
        videoJobs.updateJob(jobId, { stage: 'Validating Assets', percentage: 10 });
        await validateAssets(timeline, projectDir, logger);
        
        // 3. Render Scenes Independently
        videoJobs.updateJob(jobId, { stage: 'Rendering Scenes', percentage: 15 });
        const scenePaths = [];
        for (let i = 0; i < timeline.scenes.length; i++) {
            const scene = timeline.scenes[i];
            videoJobs.updateJob(jobId, { scene: scene.scene });
            
            const scenePath = await renderScene(scene, renderDir, projectDir, timeline.fps, timeline.resolution, logger);
            scenePaths.push(scenePath);
            
            videoJobs.updateJob(jobId, { percentage: 15 + (40 * ((i + 1) / timeline.scenes.length)) });
        }
        
        // 4. Compose Transitions
        videoJobs.updateJob(jobId, { stage: 'Composing Transitions', percentage: 60, scene: null });
        const composedVideoPath = await composeTransitions(timeline, scenePaths, renderDir, timeline.resolution, timeline.fps, logger);
        
        // 5. Final Encode and Audio Mix
        videoJobs.updateJob(jobId, { stage: 'Encoding Final', percentage: 80 });
        const voicePath = path.join(projectDir, 'voice', 'voice_full.wav');
        const finalVideoPath = path.join(videoDir, 'final.mp4');
        
        await encodeFinal(composedVideoPath, voicePath, finalVideoPath, timeline.fps, timeline.resolution, logger);
        
        // 6. Verify Output
        videoJobs.updateJob(jobId, { stage: 'Verifying Output', percentage: 95 });
        const videoMeta = await verifyOutput(finalVideoPath, voicePath, logger);
        
        // 7. Update Metadata and Manifest
        logger.info('Updating metadata');
        const metadataPath = path.join(projectDir, 'metadata', 'metadata.json');
        const metadata = JSON.parse(await fs.readFile(metadataPath, 'utf-8'));
        
        metadata.videoVersion = (metadata.videoVersion || 0) + 1;
        metadata.renderDuration = Date.now() - renderStartTime;
        metadata.renderFPS = timeline.fps;
        metadata.outputCodec = videoMeta.codec;
        metadata.outputResolution = `${videoMeta.width}x${videoMeta.height}`;
        metadata.outputSize = videoMeta.size;
        metadata.verification = "pass";
        
        await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 4), 'utf-8');
        
        const manifestPath = path.join(projectDir, 'manifest.json');
        const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
        if (!manifest.stages.includes('Video')) {
            manifest.stages.push('Video');
        }
        await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 4), 'utf-8');
        
        logger.block('VIDEO COMPLETE');
        videoJobs.updateJob(jobId, { 
            status: 'completed', 
            stage: 'done',
            percentage: 100, 
            outputPath: finalVideoPath 
        });
        
    } catch (error) {
        logger.error('Render Failed', error);
        videoJobs.updateJob(jobId, { 
            status: 'FAILED',
            stage: 'error',
            errors: [error.message]
        });
    }
}

/**
 * Triggers video generation asynchronously.
 */
async function generateVideo(projectId) {
    const jobId = videoJobs.createJob(projectId);
    renderVideoBackground(jobId, projectId);
    return {
        jobId,
        status: 'running'
    };
}

module.exports = {
    generateVideo
};
