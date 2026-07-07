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

async function generateProject(topic) {
    const now = new Date();
    const timestampStr = now.getFullYear().toString() +
        String(now.getMonth() + 1).padStart(2, '0') +
        String(now.getDate()).padStart(2, '0') + '_' +
        String(now.getHours()).padStart(2, '0') +
        String(now.getMinutes()).padStart(2, '0') +
        String(now.getSeconds()).padStart(2, '0');
        
    const projectId = `project_${timestampStr}`;
    projectStatus.initProject(projectId);
    
    const projectDir = await createProjectFolder(projectId);
    const logger = new Logger('Pipeline', projectDir);
    
    logger.info(`Starting Project Engine for topic: "${topic}"`);
    
    let metadata = {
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
    
    let manifest = {
        projectId,
        version: config.VERSION,
        createdAt: now.toISOString(),
        pipelineVersion: config.VERSION,
        completedStages: [],
        failedStages: [],
        resumeSupported: true
    };
    
    const updateManifestAndMetadata = async (stage) => {
        await writeJson(projectId, path.join(projectDir, 'metadata', 'metadata.json'), metadata);
        await writeJson(projectId, path.join(projectDir, 'manifest.json'), manifest);
        debug.dumpManifest(manifest, metadata, manifest.completedStages, manifest.failedStages);
    };
    
    await updateManifestAndMetadata("Init");
    
    const response = {
        success: false,
        projectId,
        projectFolder: projectDir,
        completedStages: manifest.completedStages,
        failedStage: null
    };

    try {
        // ---------------------------------------------------------
        // 1. Script Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Script", currentStage: "Script", progress: 10 });
        logger.info('STAGE: Generating Script');
        const scriptStart = Date.now();
        
        const scriptRes = await debug.instrumentAwait("Script", "N/A", projectId, "N/A", "generateProject", "generateScript", async () => {
             return generateScript(topic);
        });
        
        if (!scriptRes.success) throw new Error("Script generation failed");
        const scriptText = scriptRes.data.script;
        
        await debug.instrumentAwait("Script", "N/A", projectId, "N/A", "generateProject", "fs.writeFile(script.txt)", async () => {
            return fs.writeFile(path.join(projectDir, 'script', 'script.txt'), scriptText, 'utf-8');
        });
        
        metadata.script = scriptRes.metadata;
        manifest.completedStages.push("Script");
        await updateManifestAndMetadata("Script");
        logger.info(`COMPLETED: Script in ${Date.now() - scriptStart}ms`);
        
        response.script = scriptText;

        // ---------------------------------------------------------
        // 2. Scene Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Scenes", currentStage: "Scene", progress: 30 });
        logger.info('STAGE: Generating Scenes');
        const sceneStart = Date.now();
        
        const sceneRes = await debug.instrumentAwait("Scene", "N/A", projectId, "N/A", "generateProject", "generateScenes", async () => {
             return generateScenes(scriptText);
        });
        
        if (!sceneRes.success) throw new Error("Scene generation failed");
        const scenesObj = sceneRes.data;
        
        await writeJson(projectId, path.join(projectDir, 'scene', 'scenes.json'), scenesObj);
        
        metadata.sceneCount = sceneRes.metadata.sceneCount;
        metadata.scenes = sceneRes.metadata;
        manifest.completedStages.push("Scene");
        await updateManifestAndMetadata("Scene");
        logger.info(`COMPLETED: Scenes in ${Date.now() - sceneStart}ms`);
        
        response.scenes = scenesObj.scenes;

        // ---------------------------------------------------------
        // 3. Image Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Images", currentStage: "Image", progress: 50 });
        logger.info('STAGE: Generating Images');
        const imageStart = Date.now();
        const imagesMetadata = [];
        const imagesData = [];
        
        const totalScenes = scenesObj.scenes.length;
        let sceneIndex = 0;
        
        for (const scene of scenesObj.scenes) {
            projectStatus.updateProject(projectId, { progress: 50 + Math.floor((sceneIndex / totalScenes) * 20) });
            logger.info(`Generating Image for Scene ${scene.scene}...`);
            
            console.log(`\nPIPELINE`);
            console.log(`Scene Number: ${scene.scene}`);
            console.log(`Time: ${new Date().toISOString()}`);
            console.log(`Before calling generateImage()`);

            const imgRes = await debug.instrumentAwait("Image", scene.scene, projectId, "N/A", "generateProject", "generateImage", async () => {
                 return generateImage(scene.imagePrompt, scene.scene);
            });
            
            console.log(`After generateImage() returns`);
            console.log(`Returned object: ${JSON.stringify(imgRes, null, 2)}`);
            console.log(`Result.success: ${imgRes.success}`);
            console.log(`Result.data: ${JSON.stringify(imgRes.data)}`);
            console.log(`Result.metadata: ${JSON.stringify(imgRes.metadata)}`);
            
            if (!imgRes.success) throw new Error(`Image generation failed for scene ${scene.scene}`);
            
            const srcImage = imgRes.data.image;
            const destImage = path.join(projectDir, 'images', `scene_${scene.scene}.png`);
            
            await debug.instrumentAwait("Image", scene.scene, projectId, "N/A", "generateProject", "fs.copyFile", async () => {
                 return fs.copyFile(srcImage, destImage);
            });
            
            console.log(`Checking scene file exists`);
            debug.dumpFilesystem(destImage, "existsSync", fsSync.existsSync(destImage));

            console.log(`Checking copied image exists`);
            try {
               const st = fsSync.statSync(destImage);
               debug.dumpFilesystem(destImage, "statSync", st);
            } catch (e) {
               debug.dumpFilesystem(destImage, "statSync", e);
            }

            console.log(`Starting next scene`);

            imagesMetadata.push({ scene: scene.scene, destImage, ...imgRes.metadata });
            imagesData.push(destImage);
            sceneIndex++;
        }
        
        // Verify all 6 scene images exist before moving to voice engine
        for (let i = 1; i <= totalScenes; i++) {
            const checkFile = path.join(projectDir, 'images', `scene_${i}.png`);
            await debug.instrumentAwait("Image Verify", i, projectId, "N/A", "generateProject", `fs.access(${checkFile})`, async () => {
                try {
                    await fs.access(checkFile);
                } catch (err) {
                    throw new Error(`Missing expected image file: scene_${i}.png`);
                }
            });
        }
        
        metadata.imageCount = imagesMetadata.length;
        metadata.images = imagesMetadata;
        manifest.completedStages.push("Image");
        await updateManifestAndMetadata("Image");
        logger.info(`COMPLETED: Images in ${Date.now() - imageStart}ms`);
        
        response.images = imagesData;

        // ---------------------------------------------------------
        // 4. Voice Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Voice", currentStage: "Voice", progress: 80 });
        logger.info('STAGE: Generating Voice');
        const voiceStart = Date.now();
        
        const voiceRes = await debug.instrumentAwait("Voice", "N/A", projectId, "N/A", "generateProject", "generateVoice", async () => {
            return generateVoice(scriptText, 'af_heart', 1.0);
        });
        
        if (!voiceRes.success) throw new Error("Voice generation failed");
        
        const srcVoice = voiceRes.data.file;
        const destVoice = path.join(projectDir, 'voice', 'voice_full.wav');
        await debug.instrumentAwait("Voice", "N/A", projectId, "N/A", "generateProject", "fs.copyFile", async () => {
            return fs.copyFile(srcVoice, destVoice);
        });
        
        metadata.voice = [ { file: destVoice, ...voiceRes.metadata } ];
        manifest.completedStages.push("Voice");
        await updateManifestAndMetadata("Voice");
        logger.info(`COMPLETED: Voice in ${Date.now() - voiceStart}ms`);
        
        response.voice = metadata.voice;

        // ---------------------------------------------------------
        // 5. Completion
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Completed", currentStage: "Done", progress: 100 });
        logger.info('PROJECT COMPLETED SUCCESSFULLY');
        
        response.success = true;
        response.metadata = metadata;
        response.timestamp = new Date().toISOString();
        response.version = config.VERSION;
        
        return response;

    } catch (error) {
        let failedStage = "Unknown";
        if (!manifest.completedStages.includes("Script")) failedStage = "Script Engine";
        else if (!manifest.completedStages.includes("Scene")) failedStage = "Scene Engine";
        else if (!manifest.completedStages.includes("Image")) failedStage = "Image Engine";
        else if (!manifest.completedStages.includes("Voice")) failedStage = "Voice Engine";
        
        logger.error(`Failed at ${failedStage}`, error);
        
        manifest.failedStages.push(failedStage);
        await updateManifestAndMetadata("Failed");
        
        projectStatus.updateProject(projectId, { 
            status: `Failed at ${failedStage}`, 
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
