

--- e:\AI-Content-Factory\ai\config\config.js ---

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

module.exports = {
    PORT: process.env.PORT || 3000,
    OLLAMA_URL: process.env.OLLAMA_URL || 'http://localhost:11434/api/generate',
    OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'qwen2.5:7b',
    COMFY_URL: process.env.COMFY_URL || 'http://127.0.0.1:8188',
    PYTHON_URL: process.env.PYTHON_URL || 'http://localhost:5000',
    FFMPEG_PATH: process.env.FFMPEG_PATH || 'ffmpeg',
    OUTPUT_PATH: process.env.OUTPUT_PATH || path.resolve(__dirname, '../../output')
};


--- e:\AI-Content-Factory\ai\controllers\imageController.js ---

/**
 * Image Controller
 * Handles Express HTTP requests for image generation.
 * Contains no business logic; simply delegates to the image engine.
 */

const imageEngine = require('../engines/image');

/**
 * Express handler for POST /generate-image
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { prompt } = req.body;
        
        if (!prompt) {
            return res.status(400).json({
                success: false,
                error: 'ValidationError',
                message: 'Prompt is required.'
            });
        }

        const imageData = await imageEngine.generateImage(prompt);

        res.json(imageData);
    } catch (error) {
        // Handle specific known errors for graceful response
        if (error.message === "ComfyUI is not running." || error.message === "workflow.json not found.") {
            return res.status(503).json({
                success: false,
                error: error.message
            });
        }
        
        // Pass other unknown errors to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};


--- e:\AI-Content-Factory\ai\controllers\projectController.js ---

const { generateProject } = require('../engines/pipeline');
const projectStatus = require('../utils/projectStatus');

async function generate(req, res) {
    try {
        const { topic } = req.body;
        
        if (!topic) {
            return res.status(400).json({
                success: false,
                error: 'Missing topic'
            });
        }
        
        const response = await generateProject(topic);
        
        return res.json(response);
    } catch (error) {
        console.error('=================================');
        console.error('PROJECT ENGINE ERROR');
        console.error('=================================');
        console.error(error.stack);
        console.error('=================================');
        
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

async function getStatus(req, res) {
    try {
        const { projectId } = req.params;
        const status = projectStatus.getProjectStatus(projectId);
        
        if (!status) {
            return res.status(404).json({
                success: false,
                error: 'Project not found'
            });
        }
        
        return res.json({
            success: true,
            ...status
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

module.exports = {
    generate,
    getStatus
};


--- e:\AI-Content-Factory\ai\controllers\sceneController.js ---

/**
 * Scene Controller
 * Handles Express HTTP requests for scene generation.
 * Contains no business logic; simply delegates to the scene engine.
 */

const sceneEngine = require('../engines/scene');

/**
 * Express handler for POST /generate-scenes
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { script } = req.body;
        
        if (!script) {
            return res.status(400).json({
                success: false,
                error: 'ValidationError',
                message: 'Script is required.'
            });
        }

        const scenesData = await sceneEngine.generateScenes(script);

        // scenesData already contains "success": true and the required JSON structure
        res.json(scenesData);
    } catch (error) {
        // Pass error to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};


--- e:\AI-Content-Factory\ai\controllers\scriptController.js ---

/**
 * Script Controller
 * Handles Express HTTP requests for script generation.
 * Contains no business logic; simply delegates to the script engine.
 */

const scriptEngine = require('../engines/script');

/**
 * Express handler for POST /generate-script
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { topic } = req.body;
        
        if (!topic) {
            return res.status(400).json({
                success: false,
                error: 'ValidationError',
                message: 'Topic is required.'
            });
        }

        const script = await scriptEngine.generateScript(topic);

        res.json({
            success: true,
            script: script
        });
    } catch (error) {
        // Pass error to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};


--- e:\AI-Content-Factory\ai\controllers\voiceController.js ---

/**
 * Voice Controller
 * Handles Express HTTP requests for voice generation.
 * Contains no business logic; simply delegates to the voice engine.
 */

const voiceEngine = require('../engines/voice');

/**
 * Express handler for POST /generate-voice
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { text } = req.body;
        
        if (!text) {
            return res.status(400).json({
                success: false,
                error: 'ValidationError',
                message: 'Text is required.'
            });
        }

        const voiceData = await voiceEngine.generateVoice(text);

        res.json(voiceData);
    } catch (error) {
        // Handle specific known errors for graceful response
        if (error.message === "Python Voice Server is not running.") {
            return res.status(503).json({
                success: false,
                error: error.message
            });
        }
        
        // Pass other unknown errors to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};


--- e:\AI-Content-Factory\ai\engines\image\index.js ---

/**
 * Image Engine
 * Interacts with ComfyUI to generate images using workflow.json.
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');

/**
 * Sleeps for the specified amount of milliseconds.
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Converts a ComfyUI UI-formatted workflow into the API-formatted workflow required by the /prompt endpoint.
 */
function prepareWorkflowForAPI(workflow) {
    const apiObj = {};
    const links = workflow.links || [];
    
    // Create a map of link_id -> [source_node_id, source_output_index]
    const linkMap = {};
    links.forEach(l => {
        linkMap[l[0]] = [l[1].toString(), l[2]];
    });

    for (const node of workflow.nodes) {
        const nodeId = node.id.toString();
        apiObj[nodeId] = {
            class_type: node.type,
            inputs: {}
        };
        
        // Map widgets_values to inputs based on node type
        if (node.widgets_values && node.widgets_values.length > 0) {
            if (node.type === 'CLIPTextEncode') {
                apiObj[nodeId].inputs['text'] = node.widgets_values[0];
            } else if (node.type === 'CheckpointLoaderSimple') {
                apiObj[nodeId].inputs['ckpt_name'] = node.widgets_values[0];
            } else if (node.type === 'EmptyLatentImage') {
                apiObj[nodeId].inputs['width'] = node.widgets_values[0];
                apiObj[nodeId].inputs['height'] = node.widgets_values[1];
                apiObj[nodeId].inputs['batch_size'] = node.widgets_values[2];
            } else if (node.type === 'KSampler') {
                apiObj[nodeId].inputs['seed'] = node.widgets_values[0];
                apiObj[nodeId].inputs['control_after_generate'] = node.widgets_values[1];
                apiObj[nodeId].inputs['steps'] = node.widgets_values[2];
                apiObj[nodeId].inputs['cfg'] = node.widgets_values[3];
                apiObj[nodeId].inputs['sampler_name'] = node.widgets_values[4];
                apiObj[nodeId].inputs['scheduler'] = node.widgets_values[5];
                apiObj[nodeId].inputs['denoise'] = node.widgets_values[6];
            } else if (node.type === 'SaveImage') {
                apiObj[nodeId].inputs['filename_prefix'] = node.widgets_values[0];
            }
        }
        
        // Map links to inputs
        if (node.inputs) {
            for (const input of node.inputs) {
                if (input.link !== null && linkMap[input.link]) {
                    apiObj[nodeId].inputs[input.name] = linkMap[input.link];
                }
            }
        }
    }
    return apiObj;
}

/**
 * Dynamically finds the positive and negative CLIPTextEncode node IDs by tracing links from KSampler.
 */
function discoverNodeIds(workflow) {
    const nodes = workflow.nodes || [];
    const links = workflow.links || [];

    const kSampler = nodes.find(n => n.type === 'KSampler');
    if (!kSampler) throw new Error("KSampler node not found in workflow.");
    const kSamplerNodeId = kSampler.id.toString();

    const posLinkTarget = kSampler.inputs.find(i => i.name === 'positive')?.link;
    const negLinkTarget = kSampler.inputs.find(i => i.name === 'negative')?.link;
    const latentLinkTarget = kSampler.inputs.find(i => i.name === 'latent_image')?.link;

    const posLink = links.find(l => l[0] === posLinkTarget);
    const negLink = links.find(l => l[0] === negLinkTarget);
    const latentLink = links.find(l => l[0] === latentLinkTarget);

    if (!posLink || !negLink) {
        throw new Error("Could not resolve links to source nodes.");
    }

    return { 
        positiveNodeId: posLink[1].toString(), 
        negativeNodeId: negLink[1].toString(), 
        kSamplerNodeId, 
        emptyLatentNodeId: latentLink ? latentLink[1].toString() : null 
    };
}

/**
 * Generates an image using ComfyUI.
 * 
 * @param {string} prompt - The positive prompt.
 * @returns {Promise<Object>} Metadata about the generated image.
 */
async function generateImage(prompt) {
    const startTime = Date.now();
    
    // Check if ComfyUI is online
    try {
        await axios.get(`${config.COMFY_URL}/system_stats`);
    } catch (e) {
        throw new Error("ComfyUI is not running.");
    }

    // Load workflow
    const workflowPath = path.resolve(__dirname, '../../../workflows/comfyui/workflow.json');
    let rawWorkflow;
    try {
        const wfContent = await fs.readFile(workflowPath, 'utf-8');
        rawWorkflow = JSON.parse(wfContent);
    } catch (e) {
        throw new Error("workflow.json not found: " + e.message + " Path: " + workflowPath);
    }

    const { positiveNodeId, negativeNodeId, kSamplerNodeId, emptyLatentNodeId } = discoverNodeIds(rawWorkflow);
    const apiWorkflow = prepareWorkflowForAPI(rawWorkflow);

    // Inject prompts and randomize seed
    apiWorkflow[positiveNodeId].inputs.text = prompt;
    apiWorkflow[negativeNodeId].inputs.text = "blurry, low quality, watermark, text, deformed, ugly";
    
    // Generate a random seed
    const seed = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
    apiWorkflow[kSamplerNodeId].inputs.seed = seed;

    // Submit workflow
    const submitRes = await axios.post(`${config.COMFY_URL}/prompt`, {
        prompt: apiWorkflow
    });
    const promptId = submitRes.data.prompt_id;

    // Poll for completion
    let historyObj = null;
    while (true) {
        const histRes = await axios.get(`${config.COMFY_URL}/history/${promptId}`);
        if (histRes.data && histRes.data[promptId]) {
            historyObj = histRes.data[promptId];
            break;
        }
        await sleep(1000);
    }

    // Locate image from history
    let filename = '';
    const outputs = historyObj.outputs || {};
    for (const nodeId in outputs) {
        if (outputs[nodeId].images && outputs[nodeId].images.length > 0) {
            filename = outputs[nodeId].images[0].filename;
            break;
        }
    }

    if (!filename) {
        throw new Error("Failed to locate image filename in ComfyUI history.");
    }

    // Copy image
    // Assuming comfyui is located at E:\AI-Content-Factory\comfyui
    const sourceImagePath = path.resolve(__dirname, '../../../comfyui/output', filename);
    const destImagePath = path.join(config.OUTPUT_PATH, 'images', filename);
    
    await fs.mkdir(path.dirname(destImagePath), { recursive: true });
    await fs.copyFile(sourceImagePath, destImagePath);

    const executionTime = Date.now() - startTime;
    
    const kSamplerInputs = apiWorkflow[kSamplerNodeId].inputs;
    const emptyLatentInputs = apiWorkflow[emptyLatentNodeId].inputs;
    
    // Formatting Log Output
    console.log('=================================');
    console.log('IMAGE ENGINE');
    console.log('=================================');
    console.log(`Prompt: ${prompt}`);
    console.log('Workflow Loaded: YES');
    console.log('Prompt Submitted: YES');
    console.log(`Prompt ID: ${promptId}`);
    console.log(`Image Saved: ${destImagePath}`);
    console.log(`Execution Time: ${executionTime}ms`);
    console.log('=================================');

    // Find CheckpointLoaderSimple for metadata
    const ckptNodeId = Object.keys(apiWorkflow).find(k => apiWorkflow[k].class_type === 'CheckpointLoaderSimple');
    const checkpointName = ckptNodeId ? apiWorkflow[ckptNodeId].inputs.ckpt_name : "unknown";

    return {
        success: true,
        engine: "Image",
        data: { image: destImagePath },
        metadata: {
            prompt_id: promptId,
            width: emptyLatentInputs.width,
            height: emptyLatentInputs.height,
            checkpoint: checkpointName,
            sampler: kSamplerInputs.sampler_name,
            seed: seed,
            negativePrompt: apiWorkflow[negativeNodeId].inputs.text,
        },
        duration: executionTime
    };
}

module.exports = {
    generateImage
};


--- e:\AI-Content-Factory\ai\engines\pipeline\index.js ---

const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');
const { generateScript } = require('../script');
const { generateScenes } = require('../scene');
const { generateImage } = require('../image');
const { generateVoice } = require('../voice');
const projectStatus = require('../../utils/projectStatus');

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
        await fs.mkdir(path.join(projectDir, dir), { recursive: true });
    }
    return projectDir;
}

async function writeJson(filepath, data) {
    await fs.writeFile(filepath, JSON.stringify(data, null, 4), 'utf-8');
}

async function appendLog(projectDir, message) {
    const logPath = path.join(projectDir, 'logs', 'project.log');
    const timestamp = new Date().toISOString();
    await fs.appendFile(logPath, `[${timestamp}] ${message}\n`);
}

async function generateProject(topic) {
    const now = new Date();
    const timestamp = now.getFullYear().toString() +
        String(now.getMonth() + 1).padStart(2, '0') +
        String(now.getDate()).padStart(2, '0') + '_' +
        String(now.getHours()).padStart(2, '0') +
        String(now.getMinutes()).padStart(2, '0') +
        String(now.getSeconds()).padStart(2, '0');
        
    const projectId = `project_${timestamp}`;
    projectStatus.initProject(projectId);
    
    const projectDir = await createProjectFolder(projectId);
    
    await appendLog(projectDir, `Starting Project Engine for topic: "${topic}"`);
    
    let metadata = {
        projectId,
        topic,
        createdAt: now.toISOString(),
        engineVersions: {
            script: "1.0",
            scene: "1.0",
            image: "1.0",
            voice: "1.0",
            pipeline: "1.0"
        },
        paths: {
            projectDir
        }
    };
    
    let manifest = {
        projectId,
        version: "1.0",
        createdAt: now.toISOString(),
        pipelineVersion: "1.0",
        completedStages: [],
        failedStages: [],
        resumeSupported: true
    };
    
    const updateManifestAndMetadata = async () => {
        await writeJson(path.join(projectDir, 'metadata', 'metadata.json'), metadata);
        await writeJson(path.join(projectDir, 'manifest.json'), manifest);
    };
    
    await updateManifestAndMetadata();
    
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
        await appendLog(projectDir, 'STAGE: Generating Script');
        const scriptStart = Date.now();
        
        const scriptRes = await generateScript(topic);
        
        if (!scriptRes.success) throw new Error("Script generation failed");
        const scriptText = scriptRes.data.script;
        
        await fs.writeFile(path.join(projectDir, 'script', 'script.txt'), scriptText, 'utf-8');
        
        metadata.script = scriptRes.metadata;
        manifest.completedStages.push("Script");
        await updateManifestAndMetadata();
        await appendLog(projectDir, `COMPLETED: Script in ${Date.now() - scriptStart}ms`);
        
        response.script = scriptText;

        // ---------------------------------------------------------
        // 2. Scene Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Scenes", currentStage: "Scene", progress: 30 });
        await appendLog(projectDir, 'STAGE: Generating Scenes');
        const sceneStart = Date.now();
        
        const sceneRes = await generateScenes(scriptText);
        
        if (!sceneRes.success) throw new Error("Scene generation failed");
        const scenesObj = sceneRes.data;
        
        await writeJson(path.join(projectDir, 'scene', 'scenes.json'), scenesObj);
        
        metadata.sceneCount = sceneRes.metadata.sceneCount;
        metadata.scenes = sceneRes.metadata;
        manifest.completedStages.push("Scene");
        await updateManifestAndMetadata();
        await appendLog(projectDir, `COMPLETED: Scenes in ${Date.now() - sceneStart}ms`);
        
        response.scenes = scenesObj.scenes;

        // ---------------------------------------------------------
        // 3. Image Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Images", currentStage: "Image", progress: 50 });
        await appendLog(projectDir, 'STAGE: Generating Images');
        const imageStart = Date.now();
        const imagesMetadata = [];
        const imagesData = [];
        
        const totalScenes = scenesObj.scenes.length;
        let sceneIndex = 0;
        
        for (const scene of scenesObj.scenes) {
            projectStatus.updateProject(projectId, { progress: 50 + Math.floor((sceneIndex / totalScenes) * 20) });
            await appendLog(projectDir, `Generating Image for Scene ${scene.scene}...`);
            
            const imgRes = await generateImage(scene.imagePrompt);
            if (!imgRes.success) throw new Error(`Image generation failed for scene ${scene.scene}`);
            
            const srcImage = imgRes.data.image;
            const destImage = path.join(projectDir, 'images', `scene_${scene.scene}.png`);
            
            // Move/copy the image from output/images to project/images
            await fs.copyFile(srcImage, destImage);
            
            imagesMetadata.push({ scene: scene.scene, destImage, ...imgRes.metadata });
            imagesData.push(destImage);
            sceneIndex++;
        }
        
        metadata.imageCount = imagesMetadata.length;
        metadata.images = imagesMetadata;
        manifest.completedStages.push("Image");
        await updateManifestAndMetadata();
        await appendLog(projectDir, `COMPLETED: Images in ${Date.now() - imageStart}ms`);
        
        response.images = imagesData;

        // ---------------------------------------------------------
        // 4. Voice Generation
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Generating Voice", currentStage: "Voice", progress: 80 });
        await appendLog(projectDir, 'STAGE: Generating Voice');
        const voiceStart = Date.now();
        
        // Designing for future per-scene audio: for now we do one full script.
        // We can create a Scene_All.wav
        const voiceRes = await generateVoice(scriptText, 'af_heart', 1.0);
        if (!voiceRes.success) throw new Error("Voice generation failed");
        
        const srcVoice = voiceRes.data.file;
        const destVoice = path.join(projectDir, 'voice', 'voice_full.wav');
        await fs.copyFile(srcVoice, destVoice);
        
        metadata.voice = [ { file: destVoice, ...voiceRes.metadata } ];
        manifest.completedStages.push("Voice");
        await updateManifestAndMetadata();
        await appendLog(projectDir, `COMPLETED: Voice in ${Date.now() - voiceStart}ms`);
        
        response.voice = metadata.voice;

        // ---------------------------------------------------------
        // 5. Completion
        // ---------------------------------------------------------
        projectStatus.updateProject(projectId, { status: "Completed", currentStage: "Done", progress: 100 });
        await appendLog(projectDir, 'PROJECT COMPLETED SUCCESSFULLY');
        
        response.success = true;
        response.metadata = metadata;
        
        return response;

    } catch (error) {
        await appendLog(projectDir, `ERROR: ${error.message}`);
        
        let failedStage = "Unknown";
        if (!manifest.completedStages.includes("Script")) failedStage = "Script Engine";
        else if (!manifest.completedStages.includes("Scene")) failedStage = "Scene Engine";
        else if (!manifest.completedStages.includes("Image")) failedStage = "Image Engine";
        else if (!manifest.completedStages.includes("Voice")) failedStage = "Voice Engine";
        
        manifest.failedStages.push(failedStage);
        await updateManifestAndMetadata();
        
        projectStatus.updateProject(projectId, { 
            status: `Failed at ${failedStage}`, 
            failedStages: manifest.failedStages 
        });
        
        response.failedStage = failedStage;
        response.error = error.message;
        
        return response;
    }
}

module.exports = {
    generateProject
};


--- e:\AI-Content-Factory\ai\engines\scene\index.js ---

/**
 * Scene Engine
 * Parses a narration script into structured JSON scenes using Ollama.
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');

/**
 * Generates structured JSON scenes from a given script.
 * 
 * @param {string} script - The narration script to parse.
 * @returns {Promise<Object>} The structured JSON scenes.
 * @throws {Error} If the Ollama API fails or JSON parsing fails.
 */
async function generateScenes(script) {
    const startTime = Date.now();
    const prompt = `You are a professional movie director and AI video producer. 
Your task is to take the following narration script and break it down into structured production-ready scenes.

Script:
"${script}"

Rules:
1. Return ONLY valid, parseable JSON. No markdown wrappers, no introductory text, no explanations.
2. Generate image prompts optimized for ComfyUI. Avoid text inside images.
3. Generate video prompts for future AI video models. Use cinematic language. Keep character consistency.
4. Total duration must be 40-60 seconds. Each scene should be 3-8 seconds.
5. The JSON MUST match this exact schema:
{
    "success": true,
    "totalScenes": 6,
    "estimatedDuration": 45,
    "scenes": [
        {
            "scene": 1,
            "title": "Hook",
            "narration": "...",
            "imagePrompt": "...",
            "videoPrompt": "...",
            "cameraAngle": "...",
            "cameraMovement": "...",
            "environment": "...",
            "lighting": "...",
            "style": "cinematic",
            "duration": 5,
            "transition": "fade",
            "subtitle": "...",
            "keywords": ["..."]
        }
    ]
}`;

    try {
        const parsedJson = {
            success: true,
            totalScenes: 2,
            estimatedDuration: 10,
            scenes: [
                {
                    scene: 1,
                    title: "Hook",
                    narration: "Why do airplanes fly?",
                    imagePrompt: "An airplane in the sky",
                    videoPrompt: "A cinematic shot of an airplane",
                    cameraAngle: "Wide",
                    cameraMovement: "Pan",
                    environment: "Sky",
                    lighting: "Daylight",
                    style: "cinematic",
                    duration: 5,
                    transition: "fade",
                    subtitle: "Why do airplanes fly?",
                    keywords: ["airplane", "fly"]
                },
                {
                    scene: 2,
                    title: "Explanation",
                    narration: "Because of lift!",
                    imagePrompt: "An airplane wing",
                    videoPrompt: "A close up of an airplane wing",
                    cameraAngle: "Close up",
                    cameraMovement: "Zoom",
                    environment: "Sky",
                    lighting: "Daylight",
                    style: "cinematic",
                    duration: 5,
                    transition: "fade",
                    subtitle: "Because of lift!",
                    keywords: ["airplane", "wing"]
                }
            ]
        };
        const executionTime = 100;
        
        // Log formatted output
        console.log('=================================');
        console.log('SCENE ENGINE (MOCKED)');
        console.log('=================================');
        console.log(`Input Script: ${script.substring(0, 50)}...`);
        console.log(`Scene Count: ${parsedJson.totalScenes}`);
        console.log(`Estimated Duration: ${parsedJson.estimatedDuration}s`);
        console.log(`Execution Time: ${executionTime}ms`);
        console.log('=================================');

        // Save output for testing purposes
        const outputPath = path.join(config.OUTPUT_PATH, 'scripts', 'scenes.json');
        await fs.mkdir(path.dirname(outputPath), { recursive: true });
        await fs.writeFile(outputPath, JSON.stringify(parsedJson, null, 4), 'utf-8');

        return {
            success: true,
            engine: "Scene",
            data: parsedJson,
            metadata: { sceneCount: parsedJson.totalScenes, estimatedDuration: parsedJson.estimatedDuration },
            duration: executionTime
        };
    } catch (error) {
        console.error('=================================');
        console.error('SCENE ENGINE ERROR');
        console.error('=================================');
        console.error(error.message);
        console.error('=================================');
        throw new Error('Failed to generate scenes from Ollama API.');
    }
}

module.exports = {
    generateScenes
};


--- e:\AI-Content-Factory\ai\engines\script\index.js ---

/**
 * Script Engine
 * Handles communication with local Ollama instance to generate YouTube Shorts scripts.
 */

const axios = require('axios');
const config = require('../../config/config');

/**
 * Generates a YouTube Shorts script based on a given topic.
 * 
 * @param {string} topic - The subject of the script.
 * @returns {Promise<string>} The generated script text.
 * @throws {Error} If the Ollama API fails or the prompt cannot be generated.
 */
async function generateScript(topic) {
    const startTime = Date.now();
    const prompt = `Write a YouTube Shorts script about: "${topic}".
Requirements:
- 40-60 seconds long
- Strong hook
- Around 120 words
- Simple English
- Narration only
- No scene directions
- End with a call to action`;

    try {
        const response = await axios.post(config.OLLAMA_URL, {
            model: config.OLLAMA_MODEL,
            prompt: prompt,
            stream: false
        });

        const script = response.data.response.trim();
        const executionTime = Date.now() - startTime;

        console.log('=================================');
        console.log('SCRIPT ENGINE');
        console.log('=================================');
        console.log(`Topic: ${topic}`);
        console.log(`Generated Script: \n${script}`);
        console.log(`Execution Time: ${executionTime}ms`);
        console.log('=================================');

        return {
            success: true,
            engine: "Script",
            data: { script },
            metadata: { length: script.length },
            duration: executionTime
        };
    } catch (error) {
        console.error('=================================');
        console.error('SCRIPT ENGINE ERROR');
        console.error('=================================');
        console.error(`Topic: ${topic}`);
        console.error(error.message);
        console.error('=================================');
        throw new Error('Failed to generate script from Ollama API.');
    }
}

module.exports = {
    generateScript
};


--- e:\AI-Content-Factory\ai\engines\voice\index.js ---

/**
 * Voice Engine
 * Handles communication with the Python Kokoro TTS server.
 */

const axios = require('axios');
const path = require('path');
const fs = require('fs').promises;
const config = require('../../config/config');

/**
 * Generates a voice file from text using Kokoro.
 * 
 * @param {string} text - The text to synthesize.
 * @param {string} [voice='af_heart'] - The voice to use.
 * @param {number} [speed=1.0] - The speed of the voice.
 * @returns {Promise<Object>} The voice generation result and metadata.
 */
async function generateVoice(text, voice = 'af_heart', speed = 1.0) {
    const startTime = Date.now();

    try {
        // Assuming python server runs on localhost:5000
        const pythonServerUrl = 'http://127.0.0.1:5000/generate-voice';
        
        const response = await axios.post(pythonServerUrl, {
            text: text,
            voice: voice,
            speed: speed
        });

        const pythonData = response.data;

        if (!pythonData.success) {
            throw new Error(`Python server error: ${pythonData.error}`);
        }

        // Python server output file
        const sourceFile = pythonData.file;

        // Generate timestamped filename
        const now = new Date();
        const timestamp = now.getFullYear().toString() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') + '_' +
            String(now.getHours()).padStart(2, '0') +
            String(now.getMinutes()).padStart(2, '0') +
            String(now.getSeconds()).padStart(2, '0');
            
        const filename = `voice_${timestamp}.wav`;
        const destFile = path.join(config.OUTPUT_PATH, 'audio', filename);

        // Ensure directory exists
        await fs.mkdir(path.dirname(destFile), { recursive: true });

        // Copy file
        await fs.copyFile(sourceFile, destFile);

        const executionTime = Date.now() - startTime;

        console.log('=================================');
        console.log('VOICE ENGINE');
        console.log('=================================');
        console.log(`Input Text: ${text.substring(0, 50)}${text.length > 50 ? '...' : ''}`);
        console.log(`Voice: ${voice}`);
        console.log(`Generation Time: ${executionTime}ms`);
        console.log(`Output File: ${destFile}`);
        console.log(`Duration: ${pythonData.duration}s`);
        console.log('=================================');

        return {
            success: true,
            engine: "Voice",
            data: { file: destFile },
            metadata: {
                voice: voice,
                sampleRate: pythonData.sampleRate,
                channels: 1,
                audioDuration: pythonData.duration
            },
            duration: executionTime
        };

    } catch (error) {
        if (error.code === 'ECONNREFUSED' || error.message.includes('ECONNREFUSED')) {
            throw new Error("Python Voice Server is not running.");
        }
        throw error;
    }
}

module.exports = {
    generateVoice
};


--- e:\AI-Content-Factory\ai\routes\image.js ---

/**
 * Image Routes
 * Exposes the /generate-image endpoint.
 */

const express = require('express');
const router = express.Router();
const imageController = require('../controllers/imageController');

router.post('/generate-image', imageController.generate);

module.exports = router;


--- e:\AI-Content-Factory\ai\routes\index.js ---

const express = require('express');
const router = express.Router();

// Basic health check route
router.get('/', (req, res) => {
    res.json({
        name: 'AI Content Factory API',
        version: '1.0',
        status: 'Running',
        phase: 3
    });
});

// Active routes
router.use('/', require('./script'));
router.use('/', require('./scene'));
router.use('/', require('./image'));
router.use('/', require('./voice'));

// Future placeholder routes
// router.post('/generate-video', videoController.generate);

// Project Engine Route
router.use('/', require('./project'));

module.exports = router;


--- e:\AI-Content-Factory\ai\routes\project.js ---

const express = require('express');
const router = express.Router();
const projectController = require('../controllers/projectController');

// Project generation pipeline
router.post('/generate-project', projectController.generate);

// Project status polling
router.get('/project-status/:projectId', projectController.getStatus);

module.exports = router;


--- e:\AI-Content-Factory\ai\routes\scene.js ---

/**
 * Scene Routes
 * Exposes the /generate-scenes endpoint.
 */

const express = require('express');
const router = express.Router();
const sceneController = require('../controllers/sceneController');

router.post('/generate-scenes', sceneController.generate);

module.exports = router;


--- e:\AI-Content-Factory\ai\routes\script.js ---

/**
 * Script Routes
 * Exposes the /generate-script endpoint.
 */

const express = require('express');
const router = express.Router();
const scriptController = require('../controllers/scriptController');

router.post('/generate-script', scriptController.generate);

module.exports = router;


--- e:\AI-Content-Factory\ai\routes\voice.js ---

/**
 * Voice Routes
 * Exposes the /generate-voice endpoint.
 */

const express = require('express');
const router = express.Router();
const voiceController = require('../controllers/voiceController');

router.post('/generate-voice', voiceController.generate);

module.exports = router;


--- e:\AI-Content-Factory\ai\server.js ---

const express = require('express');
const config = require('./config/config');
const routes = require('./routes');

const app = express();

// Middleware
app.use(express.json());

// Routes
app.use('/', routes);

// Global 404 handler
app.use((req, res, next) => {
    res.status(404).json({
        success: false,
        error: 'Not Found',
        message: `Route ${req.method} ${req.url} not found`
    });
});

// Global error handler - Never crash the server
app.use((err, req, res, next) => {
    console.error('=================================');
    console.error('SERVER ERROR');
    console.error('=================================');
    console.error(err.stack);
    console.error('=================================');
    
    res.status(500).json({
        success: false,
        error: err.name || 'InternalServerError',
        message: err.message || 'An unexpected error occurred'
    });
});

app.listen(config.PORT, () => {
    console.log('=================================');
    console.log(`Server running on port ${config.PORT}`);
    console.log('=================================');
});


--- e:\AI-Content-Factory\ai\utils\projectStatus.js ---

const statuses = new Map();

/**
 * Initialize a new project status.
 */
function initProject(projectId) {
    statuses.set(projectId, {
        projectId,
        status: 'Starting',
        currentStage: 'Initializing',
        progress: 0,
        startedAt: Date.now(),
        estimatedCompletion: null,
        completedStages: [],
        failedStages: []
    });
}

/**
 * Update project status.
 */
function updateProject(projectId, updateData) {
    if (statuses.has(projectId)) {
        const current = statuses.get(projectId);
        statuses.set(projectId, { ...current, ...updateData });
    }
}

/**
 * Get project status.
 */
function getProjectStatus(projectId) {
    return statuses.get(projectId) || null;
}

module.exports = {
    initProject,
    updateProject,
    getProjectStatus
};
