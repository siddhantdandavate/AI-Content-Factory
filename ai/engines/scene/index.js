/**
 * Scene Engine
 * Parses a narration script into structured JSON scenes using Ollama.
 */

const OllamaProvider = require('../../providers/ollama.provider');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Scene');
const provider = new OllamaProvider('Scene');

/**
 * Attempts to repair invalid JSON by sending a specific prompt to Ollama.
 */
async function repairJson(invalidJsonStr) {
    logger.info('Attempting to repair invalid JSON...');
    const prompt = `The following JSON is invalid. Please fix it and return ONLY valid JSON matching the schema, with no markdown wrappers:\n\n${invalidJsonStr}`;
    const parsed = await provider.generate(prompt, { format: 'json', stream: true });
    if (parsed.success === false) throw new Error('Failed to repair JSON');
    return parsed;
}

/**
 * Generates structured JSON scenes from a given script.
 * 
 * @param {string} script - The narration script to parse.
 * @returns {Promise<Object>} The standard engine response.
 */
async function generateScenes(script) {
    const startTime = Date.now();
    
    if (!script || typeof script !== 'string' || script.trim() === '') {
        return {
            success: false,
            engine: 'Scene',
            stage: 'generateScenes',
            errorCode: 'INVALID_INPUT',
            message: 'Input script cannot be empty.',
            retryable: false,
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString()
        };
    }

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
        const response = await provider.generate(prompt, { format: 'json', stream: true });
        let parsedJson;
        if (response.success === false) {
            try { parsedJson = await repairJson(response.rawResponse); }
            catch (repairError) { return response; }
        } else {
            parsedJson = response;
        }

        const executionTime = Date.now() - startTime;
        
        logger.block('SCENES GENERATED', {
            'Scene Count': parsedJson.totalScenes,
            'Estimated Duration': `${parsedJson.estimatedDuration}s`,
            'Execution Time': `${executionTime}ms`
        });

        return {
            success: true,
            engine: "Scene",
            data: parsedJson,
            metadata: { sceneCount: parsedJson.totalScenes, estimatedDuration: parsedJson.estimatedDuration },
            duration: executionTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };
    } catch (error) {
        logger.error('Failed to generate scenes from Ollama API.', error);
        return {
            success: false,
            engine: 'Scene',
            stage: 'generateScenes',
            errorCode: error.code || (error.response && error.response.status) || 'API_ERROR',
            message: error.message || 'Failed to generate scenes from Ollama API.',
            retryable: true, // httpClient already handled internal retries, but downstream might retry
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateScenes
};
