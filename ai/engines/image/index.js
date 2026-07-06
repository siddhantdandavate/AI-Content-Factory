/**
 * Image Engine
 * Interacts with ComfyUI to generate images using workflow.json.
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Image');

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
 * @returns {Promise<Object>} The standard engine response.
 */
async function generateImage(prompt) {
    const startTime = Date.now();
    
    // Retry logic for ComfyUI
    let comfyOnline = false;
    for (let attempt = 1; attempt <= config.COMFY_RETRY_COUNT; attempt++) {
        try {
            await axios.get(`${config.COMFY_URL}/system_stats`);
            comfyOnline = true;
            break;
        } catch (e) {
            logger.warn(`ComfyUI is not responding (Attempt ${attempt}/${config.COMFY_RETRY_COUNT}). Retrying in ${config.COMFY_RETRY_DELAY}ms...`);
            await sleep(config.COMFY_RETRY_DELAY);
        }
    }
    
    if (!comfyOnline) {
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
    const sourceImagePath = path.resolve(__dirname, '../../../comfyui/output', filename);
    const destImagePath = path.join(config.OUTPUT_PATH, 'images', filename);
    
    await fs.mkdir(path.dirname(destImagePath), { recursive: true });
    await fs.copyFile(sourceImagePath, destImagePath);

    const executionTime = Date.now() - startTime;
    
    const kSamplerInputs = apiWorkflow[kSamplerNodeId].inputs;
    const emptyLatentInputs = apiWorkflow[emptyLatentNodeId].inputs;
    
    logger.block('IMAGE GENERATED', {
        'Prompt': prompt,
        'Prompt ID': promptId,
        'Saved Image': destImagePath,
        'Execution Time': `${executionTime}ms`
    });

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
        duration: executionTime,
        timestamp: new Date().toISOString(),
        version: config.VERSION
    };
}

module.exports = {
    generateImage
};
