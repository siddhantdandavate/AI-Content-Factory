const HttpClient = require('../utils/httpClient');
const config = require('../config/config');
const fs = require('fs').promises;
const path = require('path');
const Logger = require('../utils/logger');
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

class ComfyProvider {
    constructor(engineName) {
        this.httpClient = new HttpClient(engineName, 'ComfyProvider');
        this.logger = new Logger('ComfyProvider');
    }

    _prepareWorkflowForAPI(workflow) {
        const apiObj = {};
        const links = workflow.links || [];
        const linkMap = {};
        links.forEach(l => { linkMap[l[0]] = [l[1].toString(), l[2]]; });
        for (const node of workflow.nodes) {
            const nodeId = node.id.toString();
            apiObj[nodeId] = { class_type: node.type, inputs: {} };
            if (node.widgets_values && node.widgets_values.length > 0) {
                if (node.type === 'CLIPTextEncode') apiObj[nodeId].inputs['text'] = node.widgets_values[0];
                else if (node.type === 'CheckpointLoaderSimple') apiObj[nodeId].inputs['ckpt_name'] = node.widgets_values[0];
                else if (node.type === 'EmptyLatentImage') {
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
                } else if (node.type === 'SaveImage') apiObj[nodeId].inputs['filename_prefix'] = node.widgets_values[0];
            }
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

    _discoverNodeIds(workflow) {
        const nodes = workflow.nodes || [];
        const links = workflow.links || [];
        const kSampler = nodes.find(n => n.type === 'KSampler');
        if (!kSampler) throw new Error("KSampler not found.");
        const kSamplerNodeId = kSampler.id.toString();
        const posLinkTarget = kSampler.inputs.find(i => i.name === 'positive')?.link;
        const negLinkTarget = kSampler.inputs.find(i => i.name === 'negative')?.link;
        const latentLinkTarget = kSampler.inputs.find(i => i.name === 'latent_image')?.link;
        const posLink = links.find(l => l[0] === posLinkTarget);
        const negLink = links.find(l => l[0] === negLinkTarget);
        const latentLink = links.find(l => l[0] === latentLinkTarget);
        return { positiveNodeId: posLink[1].toString(), negativeNodeId: negLink[1].toString(), kSamplerNodeId, emptyLatentNodeId: latentLink ? latentLink[1].toString() : null };
    }

    async generate(prompt, options = {}) {
        const sceneNumber = options.sceneNumber || 1;
        let promptId = "N/A";
        let isQueueEmpty = false;
        let queueLength = 0;
        while (!isQueueEmpty) {
            try {
                const qRes = await this.httpClient.get(`${config.COMFY_URL}/queue`);
                const pending = qRes.json.queue_pending || [];
                const running = qRes.json.queue_running || [];
                queueLength = pending.length + running.length;
                if (queueLength === 0) isQueueEmpty = true;
                else await sleep(2000);
            } catch (e) { await sleep(2000); }
        }
        
        const workflowPath = path.resolve(__dirname, '../../../workflows/comfyui/workflow.json');
        const rawWorkflow = JSON.parse(await fs.readFile(workflowPath, 'utf-8'));
        const { positiveNodeId, negativeNodeId, kSamplerNodeId, emptyLatentNodeId } = this._discoverNodeIds(rawWorkflow);
        const apiWorkflow = this._prepareWorkflowForAPI(rawWorkflow);

        apiWorkflow[positiveNodeId].inputs.text = prompt;
        apiWorkflow[negativeNodeId].inputs.text = "blurry, low quality, watermark, text, deformed, ugly";
        
        for (const key in apiWorkflow) {
            if (apiWorkflow[key].class_type === 'CheckpointLoaderSimple') {
                apiWorkflow[key].inputs.ckpt_name = 'realisticVisionV60B1_v51HyperVAE.safetensors';
            }
        }
        const seed = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
        apiWorkflow[kSamplerNodeId].inputs.seed = seed;

        const submitRes = await this.httpClient.post(`${config.COMFY_URL}/prompt`, { prompt: apiWorkflow }, { format: 'json' });
        promptId = submitRes.json.prompt_id;
        
        let historyObj = null;
        while (true) {
            try {
                const histRes = await this.httpClient.get(`${config.COMFY_URL}/history/${promptId}`);
                if (histRes.json && histRes.json[promptId]) { historyObj = histRes.json[promptId]; break; }
            } catch (error) { if (error.errorCode !== 404) throw error; }
            await sleep(1000);
        }

        let filename = '';
        const outputs = historyObj.outputs || {};
        for (const nodeId in outputs) {
            if (outputs[nodeId].images && outputs[nodeId].images.length > 0) {
                filename = outputs[nodeId].images[0].filename; break;
            }
        }
        if (!filename) throw new Error("Failed to locate image filename.");

        const ckptNodeId = Object.keys(apiWorkflow).find(k => apiWorkflow[k].class_type === 'CheckpointLoaderSimple');
        return {
            filename,
            sourcePath: path.resolve(__dirname, '../../../comfyui/output', filename),
            promptId, queueLength, seed,
            checkpoint: ckptNodeId ? apiWorkflow[ckptNodeId].inputs.ckpt_name : "unknown",
            width: apiWorkflow[emptyLatentNodeId].inputs.width,
            height: apiWorkflow[emptyLatentNodeId].inputs.height,
            sampler: apiWorkflow[kSamplerNodeId].inputs.sampler_name,
            negativePrompt: apiWorkflow[negativeNodeId].inputs.text
        };
    }
}
module.exports = ComfyProvider;
