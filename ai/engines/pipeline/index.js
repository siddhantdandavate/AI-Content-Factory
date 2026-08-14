const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');
const { generateScript } = require('../script');
const { generateScenes } = require('../scene');
const { generateImage } = require('../image');
const { generateVoice } = require('../voice');
const projectStatus = require('../../utils/projectStatus');
const Logger = require('../../utils/logger');
const debug = require('../../utils/debugInstrumentation');
const { validateCache, generateSignature, REASONS } = require('../../utils/cacheValidator');
const { EngineError } = require('../../utils/errors');
const fsSync = require('fs');

async function createProjectFolder(projectId) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const dirs = [
        'script',
        'scene',
        'images',
        'voice',
        'video',
        'subtitles',
        'thumbnail',
        'metadata',
        'logs'
    ];
    
    for (const dir of dirs) {
        await debug.instrumentAwait("Pipeline Init", "N/A", projectId, "N/A", "createProjectFolder", `fs.mkdir(${dir})`, async () => {
            return fs.mkdir(path.join(projectDir, dir), { recursive: true });
        });
    }
    return projectDir;
}

async function writeJson(projectId, filepath, data) {
    await debug.instrumentAwait("Pipeline File", "N/A", projectId, "N/A", "writeJson", `fs.writeFile(${filepath})`, async () => {
        return fs.writeFile(filepath, JSON.stringify(data, null, 4), 'utf-8');
    });
}

async function generateProject(topic, existingProjectId = null) {
    let projectId, projectDir, metadata, manifest, logger;
    const now = new Date();

    if (existingProjectId) {
        projectId = existingProjectId;
        projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
        logger = new Logger('Pipeline', projectDir);
        logger.info(`Resuming Project Engine for project: "${projectId}"`);
        
        try {
            metadata = JSON.parse(await fs.readFile(path.join(projectDir, 'metadata', 'metadata.json'), 'utf-8'));
            manifest = JSON.parse(await fs.readFile(path.join(projectDir, 'manifest.json'), 'utf-8'));
        } catch (e) {
            throw new Error(`Failed to resume project ${projectId}: ${e.message}`);
        }
    } else {
        const timestampStr = now.getFullYear().toString() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') + '_' +
            String(now.getHours()).padStart(2, '0') +
            String(now.getMinutes()).padStart(2, '0') +
            String(now.getSeconds()).padStart(2, '0');
            
        projectId = `project_${timestampStr}`;
        projectStatus.initProject(projectId);
        
        projectDir = await createProjectFolder(projectId);
        logger = new Logger('Pipeline', projectDir);
        
        logger.info(`Starting Project Engine for topic: "${topic}"`);
        
        metadata = {
            projectId,
            topic,
            createdAt: now.toISOString(),
            version: config.VERSION,
            engineVersions: {
                script: "1.0",
                scene: "1.0",
                image: "1.0",
                voice: "1.0",
                pipeline: config.VERSION
            },
            paths: {
                projectDir
            }
        };
        
        manifest = {
            projectId,
            version: config.VERSION,
            createdAt: now.toISOString(),
            pipelineVersion: config.VERSION,
            completedStages: [], // Legacy
            failedStages: [],
            stages: {}, // New signature tracking
            resumeSupported: true
        };
    }
    
    // Ensure stages object exists for older projects
    if (!manifest.stages) manifest.stages = {};
    
    const updateManifestAndMetadata = async () => {
        await writeJson(projectId, path.join(projectDir, 'metadata', 'metadata.json'), metadata);
        await writeJson(projectId, path.join(projectDir, 'manifest.json'), manifest);
        debug.dumpManifest(manifest, metadata, manifest.completedStages, manifest.failedStages);
    };
    
    if (!existingProjectId) {
        await updateManifestAndMetadata();
    }
    
    const response = {
        success: false,
        projectId,
        projectFolder: projectDir,
        completedStages: manifest.completedStages,
        failedStage: null
    };

    try {
        let scriptText;
        
        // ---------------------------------------------------------
        // 1. Script Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Script", stage: "SCRIPT", percentage: 5 });
        const scriptFile = path.join(projectDir, 'script', 'script.txt');
        const scriptInput = { topic }; // The deterministic input that yields the script
        const scriptCache = await validateCache(scriptFile, manifest.stages.Script?.inputSignature, scriptInput, 'text');
        
        if (scriptCache.valid) {
            logger.info('SKIPPING STAGE: Script (Cache Valid)');
            scriptText = await fs.readFile(scriptFile, 'utf-8');
            response.script = scriptText;
        } else {
            logger.warn(`REGENERATING STAGE: Script (Reason: ${scriptCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Script", stage: "SCRIPT", percentage: 10 });
            const scriptStart = Date.now();
            
            const scriptRes = await debug.instrumentAwait("Script", "N/A", projectId, "N/A", "generateProject", "generateScript", async () => {
                 return generateScript(topic);
            });
            
            if (!scriptRes.success) throw new EngineError("Script generation failed", true);
            scriptText = scriptRes.data.script;
            
            await debug.instrumentAwait("Script", "N/A", projectId, "N/A", "generateProject", "fs.writeFile(script.txt)", async () => {
                return fs.writeFile(scriptFile, scriptText, 'utf-8');
            });
            
            metadata.script = scriptRes.metadata;
            const stat = await fs.stat(scriptFile);
            
            manifest.stages.Script = {
                inputSignature: scriptCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Script")) manifest.completedStages.push("Script");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Script in ${Date.now() - scriptStart}ms`);
            
            response.script = scriptText;
        }

        let scenesObj;
        // ---------------------------------------------------------
        // 2. Scene Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Scenes", stage: "SCENE", percentage: 25 });
        const scenesFile = path.join(projectDir, 'scene', 'scenes.json');
        const sceneInput = { scriptText }; 
        const sceneCache = await validateCache(scenesFile, manifest.stages.Scene?.inputSignature, sceneInput, 'json');
        
        if (sceneCache.valid) {
            logger.info('SKIPPING STAGE: Scene (Cache Valid)');
            scenesObj = JSON.parse(await fs.readFile(scenesFile, 'utf-8'));
            response.scenes = scenesObj.scenes;
        } else {
            logger.warn(`REGENERATING STAGE: Scene (Reason: ${sceneCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Scenes", stage: "SCENE", percentage: 30 });
            const sceneStart = Date.now();
            
            const sceneRes = await debug.instrumentAwait("Scene", "N/A", projectId, "N/A", "generateProject", "generateScenes", async () => {
                 return generateScenes(scriptText);
            });
            
            if (!sceneRes.success) throw new EngineError("Scene generation failed", true);
            scenesObj = sceneRes.data;
            
            await writeJson(projectId, scenesFile, scenesObj);
            
            metadata.sceneCount = sceneRes.metadata.sceneCount;
            metadata.scenes = sceneRes.metadata;
            const stat = await fs.stat(scenesFile);
            
            manifest.stages.Scene = {
                inputSignature: sceneCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Scene")) manifest.completedStages.push("Scene");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Scenes in ${Date.now() - sceneStart}ms`);
            
            response.scenes = scenesObj.scenes;
        }

        // ---------------------------------------------------------
        // 3. Image Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Images", stage: "IMAGE", percentage: 45 });
        const imageInput = { scenes: scenesObj.scenes.map(s => s.imagePrompt) };
        const imageCacheSignature = generateSignature(imageInput);
        
        // Custom validation for images since there are multiple
        let imagesValid = true;
        let imagesReason = null;
        
        if (!manifest.stages.Image || manifest.stages.Image.inputSignature !== imageCacheSignature) {
            imagesValid = false;
            imagesReason = REASONS.SIGNATURE_MISMATCH;
        } else {
            for (let i = 1; i <= scenesObj.scenes.length; i++) {
                const checkFile = path.join(projectDir, 'images', `scene_${i}.png`);
                const cache = await validateCache(checkFile, manifest.stages.Image.inputSignature, undefined, 'image');
                if (!cache.valid) {
                    imagesValid = false;
                    imagesReason = `scene_${i}.png -> ${cache.reason}`;
                    break;
                }
            }
        }
        
        if (imagesValid) {
            logger.info('SKIPPING STAGE: Image (Cache Valid)');
            response.images = metadata.images ? metadata.images.map(i => i.destImage) : [];
        } else {
            logger.warn(`REGENERATING STAGE: Image (Reason: ${imagesReason})`);
            projectStatus.updateProject(projectId, { status: "Generating Images", stage: "IMAGE", percentage: 50 });
            const imageStart = Date.now();
            const imagesMetadata = [];
            const imagesData = [];
            
            const totalScenes = scenesObj.scenes.length;
            let sceneIndex = 0;
            
            for (const scene of scenesObj.scenes) {
                projectStatus.updateProject(projectId, { percentage: 50 + Math.floor((sceneIndex / totalScenes) * 20) });
                logger.info(`Generating Image for Scene ${scene.scene}...`);
                
                const imgRes = await debug.instrumentAwait("Image", scene.scene, projectId, "N/A", "generateProject", "generateImage", async () => {
                     return generateImage(scene.imagePrompt, scene.scene);
                });
                
                if (!imgRes.success) throw new EngineError(`Image generation failed for scene ${scene.scene}`, true);
                
                const srcImage = imgRes.data.image;
                const destImage = path.join(projectDir, 'images', `scene_${scene.scene}.png`);
                
                await debug.instrumentAwait("Image", scene.scene, projectId, "N/A", "generateProject", "fs.copyFile", async () => {
                     return fs.copyFile(srcImage, destImage);
                });
                
                imagesMetadata.push({ scene: scene.scene, destImage, ...imgRes.metadata });
                imagesData.push(destImage);
                sceneIndex++;
            }
            
            metadata.imageCount = imagesMetadata.length;
            metadata.images = imagesMetadata;
            
            manifest.stages.Image = {
                inputSignature: imageCacheSignature,
                size: 0, // variable
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Image")) manifest.completedStages.push("Image");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Images in ${Date.now() - imageStart}ms`);
            
            response.images = imagesData;
        }

        // ---------------------------------------------------------
        // 4. Voice Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Voice", stage: "VOICE", percentage: 75 });
        const voiceFile = path.join(projectDir, 'voice', 'voice_full.wav');
        const voiceInput = { scriptText, voiceId: 'af_heart', speed: 1.0 };
        const voiceCache = await validateCache(voiceFile, manifest.stages.Voice?.inputSignature, voiceInput, 'audio');
        
        if (voiceCache.valid) {
            logger.info('SKIPPING STAGE: Voice (Cache Valid)');
            response.voice = metadata.voice;
        } else {
            logger.warn(`REGENERATING STAGE: Voice (Reason: ${voiceCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Voice", stage: "VOICE", percentage: 80 });
            const voiceStart = Date.now();
            
            const voiceRes = await debug.instrumentAwait("Voice", "N/A", projectId, "N/A", "generateProject", "generateVoice", async () => {
                return generateVoice(scriptText, 'af_heart', 1.0);
            });
            
            if (!voiceRes.success) throw new EngineError("Voice generation failed", true);
            
            const srcVoice = voiceRes.data.file;
            const destVoice = path.join(projectDir, 'voice', 'voice_full.wav');
            await debug.instrumentAwait("Voice", "N/A", projectId, "N/A", "generateProject", "fs.copyFile", async () => {
                return fs.copyFile(srcVoice, destVoice);
            });
            
            metadata.voice = [ { file: destVoice, ...voiceRes.metadata } ];
            const stat = await fs.stat(destVoice);
            
            manifest.stages.Voice = {
                inputSignature: voiceCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Voice")) manifest.completedStages.push("Voice");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Voice in ${Date.now() - voiceStart}ms`);
            
            response.voice = metadata.voice;
        }

        // ---------------------------------------------------------
        // 5. Timeline Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Timeline", stage: "TIMELINE", percentage: 85 });
        const timelineFile = path.join(projectDir, 'timeline', 'timeline.json');
        const timelineInput = { scenes: scenesObj.scenes, voice: metadata.voice, images: metadata.images };
        const timelineCache = await validateCache(timelineFile, manifest.stages.Timeline?.inputSignature, timelineInput, 'json');
        
        if (timelineCache.valid) {
            logger.info('SKIPPING STAGE: Timeline (Cache Valid)');
            response.timeline = JSON.parse(await fs.readFile(timelineFile, 'utf-8'));
        } else {
            logger.warn(`REGENERATING STAGE: Timeline (Reason: ${timelineCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Timeline", stage: "TIMELINE", percentage: 90 });
            const timelineStart = Date.now();
            
            const { generateTimeline } = require('../timeline');
            const timelineRes = await debug.instrumentAwait("Timeline", "N/A", projectId, "N/A", "generateProject", "generateTimeline", async () => {
                 return generateTimeline(projectId, projectDir, scenesObj.scenes);
            });
            
            if (!timelineRes.success) throw new EngineError("Timeline generation failed: " + timelineRes.message, false);
            
            metadata.timelineVersion = timelineRes.metadata.timelineVersion;
            metadata.totalDuration = timelineRes.metadata.totalDuration;
            metadata.fps = timelineRes.metadata.fps;
            metadata.resolution = timelineRes.metadata.resolution;
            metadata.transitionCount = timelineRes.metadata.transitionCount;
            metadata.cameraMotionCount = timelineRes.metadata.cameraMotionCount;
            
            const stat = await fs.stat(timelineFile);
            manifest.stages.Timeline = {
                inputSignature: timelineCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Timeline")) manifest.completedStages.push("Timeline");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Timeline in ${Date.now() - timelineStart}ms`);
            
            response.timeline = timelineRes.data;
        }

        // ---------------------------------------------------------
        // 6. Video Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Video", stage: "VIDEO", percentage: 92 });
        const videoFile = path.join(projectDir, 'video', 'final.mp4');
        const videoInput = { timelineSignature: manifest.stages.Timeline?.inputSignature };
        const videoCache = await validateCache(videoFile, manifest.stages.Video?.inputSignature, videoInput, 'video');
        
        if (videoCache.valid) {
            logger.info('SKIPPING STAGE: Video (Cache Valid)');
            response.video = videoFile;
        } else {
            logger.warn(`REGENERATING STAGE: Video (Reason: ${videoCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Video", stage: "VIDEO", percentage: 95 });
            const videoStart = Date.now();
            
            const { generateVideo } = require('../video');
            const videoRes = await debug.instrumentAwait("Video", "N/A", projectId, "N/A", "generateProject", "generateVideo", async () => {
                 return generateVideo(projectId);
            });
            
            if (!videoRes.success) throw Object.assign(new EngineError(videoRes.message || "Video generation failed", false), videoRes);
            
            const stat = await fs.stat(videoFile);
            manifest.stages.Video = {
                inputSignature: videoCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Video")) manifest.completedStages.push("Video");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Video in ${Date.now() - videoStart}ms`);
            
            response.video = videoRes.outputPath;
        }

        // ---------------------------------------------------------
        // 7. Subtitle Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Subtitles", stage: "SUBTITLE", percentage: 96 });
        const srtFile = path.join(projectDir, 'subtitles', 'subtitles.srt');
        const subInput = { voiceSignature: manifest.stages.Voice?.inputSignature, scriptText };
        const subCache = await validateCache(srtFile, manifest.stages.Subtitle?.inputSignature, subInput, 'subtitle');
        
        if (subCache.valid) {
            logger.info('SKIPPING STAGE: Subtitle (Cache Valid)');
            response.subtitle = {
                srtPath: srtFile,
                vttPath: path.join(projectDir, 'subtitles', 'subtitles.vtt')
            };
        } else {
            logger.warn(`REGENERATING STAGE: Subtitle (Reason: ${subCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Subtitles", stage: "SUBTITLE", percentage: 97 });
            const subtitleStart = Date.now();
            
            const { generateSubtitle } = require('../subtitle');
            const subtitleRes = await debug.instrumentAwait("Subtitle", "N/A", projectId, "N/A", "generateProject", "generateSubtitle", async () => {
                 return generateSubtitle(projectId, { useMock: false }); 
            });
            
            if (!subtitleRes.success) throw Object.assign(new EngineError(subtitleRes.message || "Subtitle generation failed", true), subtitleRes);
            
            const stat = await fs.stat(srtFile);
            manifest.stages.Subtitle = {
                inputSignature: subCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Subtitle")) manifest.completedStages.push("Subtitle");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Subtitle in ${Date.now() - subtitleStart}ms`);
            
            response.subtitle = {
                srtPath: subtitleRes.srtPath,
                vttPath: subtitleRes.vttPath
            };
        }

        // ---------------------------------------------------------
        // 8. Thumbnail Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating Thumbnail", stage: "THUMBNAIL", percentage: 98 });
        const thumbFile = path.join(projectDir, 'thumbnail', 'thumbnail.jpg');
        const thumbInput = { videoSignature: manifest.stages.Video?.inputSignature };
        const thumbCache = await validateCache(thumbFile, manifest.stages.Thumbnail?.inputSignature, thumbInput, 'image');
        
        if (thumbCache.valid) {
            logger.info('SKIPPING STAGE: Thumbnail (Cache Valid)');
            response.thumbnail = thumbFile;
        } else {
            logger.warn(`REGENERATING STAGE: Thumbnail (Reason: ${thumbCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating Thumbnail", stage: "THUMBNAIL", percentage: 98 });
            const thumbStart = Date.now();
            
            const { generateThumbnail } = require('../thumbnail');
            const thumbRes = await debug.instrumentAwait("Thumbnail", "N/A", projectId, "N/A", "generateProject", "generateThumbnail", async () => {
                 return generateThumbnail(projectId, { useMock: false }); 
            });
            
            if (!thumbRes.success) throw Object.assign(new EngineError(thumbRes.message || "Thumbnail generation failed", true), thumbRes);
            
            const stat = await fs.stat(thumbFile);
            manifest.stages.Thumbnail = {
                inputSignature: thumbCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("Thumbnail")) manifest.completedStages.push("Thumbnail");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: Thumbnail in ${Date.now() - thumbStart}ms`);
            
            response.thumbnail = thumbRes.outputPath;
        }

        // ---------------------------------------------------------
        // 9. SEO & Metadata Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Validating SEO", stage: "SEO", percentage: 99 });
        const seoFile = path.join(projectDir, 'seo', 'metadata.json');
        const seoInput = { topic, scriptText };
        const seoCache = await validateCache(seoFile, manifest.stages.SEO?.inputSignature, seoInput, 'json');
        
        if (seoCache.valid) {
            logger.info('SKIPPING STAGE: SEO (Cache Valid)');
            response.seo = seoFile;
        } else {
            logger.warn(`REGENERATING STAGE: SEO (Reason: ${seoCache.reason})`);
            projectStatus.updateProject(projectId, { status: "Generating SEO", stage: "SEO", percentage: 99 });
            const seoStart = Date.now();
            
            const { generateSEO } = require('../seo');
            const seoRes = await debug.instrumentAwait("SEO", "N/A", projectId, "N/A", "generateProject", "generateSEO", async () => {
                 return generateSEO(projectId, { useMock: false });
            });
            
            if (!seoRes.success) throw Object.assign(new EngineError(seoRes.message || "SEO generation failed", true), seoRes);
            
            const stat = await fs.stat(seoFile);
            manifest.stages.SEO = {
                inputSignature: seoCache.signature,
                size: stat.size,
                completedAt: new Date().toISOString()
            };
            if (!manifest.completedStages.includes("SEO")) manifest.completedStages.push("SEO");
            await updateManifestAndMetadata();
            logger.info(`COMPLETED: SEO in ${Date.now() - seoStart}ms`);
            
            response.seo = seoRes.outputPath;
        }

        // ---------------------------------------------------------
        // 10. Completion
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "COMPLETED", stage: "DONE", percentage: 100, completedAt: new Date().toISOString() });
        logger.info('PROJECT COMPLETED SUCCESSFULLY', { status: 'COMPLETED' });
        
        response.success = true;
        response.metadata = metadata;
        response.timestamp = new Date().toISOString();
        response.version = config.VERSION;
        
        return response;

    } catch (error) {
        let failedStage = "Unknown";
        if (!manifest.stages.Script) failedStage = "Script";
        else if (!manifest.stages.Scene) failedStage = "Scene";
        else if (!manifest.stages.Image) failedStage = "Image";
        else if (!manifest.stages.Voice) failedStage = "Voice";
        else if (!manifest.stages.Timeline) failedStage = "Timeline";
        else if (!manifest.stages.Video) failedStage = "Video";
        else if (!manifest.stages.Subtitle) failedStage = "Subtitle";
        else if (!manifest.stages.Thumbnail) failedStage = "Thumbnail";
        else if (!manifest.stages.SEO) failedStage = "SEO";
        
        logger.error(`Failed at ${failedStage}`, error);
        
        manifest.failedStages.push(failedStage);
        await updateManifestAndMetadata();
        
        projectStatus.updateProject(projectId, { 
            status: `FAILED`,
            stage: failedStage,
            error: error.message,
            failedStages: manifest.failedStages 
        });
        
        response.failedStage = failedStage;
        response.error = error.message;
        response.timestamp = new Date().toISOString();
        response.version = config.VERSION;
        
        return response;
    }
}

module.exports = {
    generateProject
};
