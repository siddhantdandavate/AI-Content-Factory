/**
 * Scene Engine
 * Parses a narration script into structured JSON scenes using Ollama.
 */

const axios = require('axios');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Scene');

/**
 * Generates structured JSON scenes from a given script.
 * 
 * @param {string} script - The narration script to parse.
 * @returns {Promise<Object>} The standard engine response.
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
        const response = await axios.post(config.OLLAMA_URL, {
            model: config.OLLAMA_MODEL,
            prompt: prompt,
            stream: false,
            format: 'json'
        });

        const rawText = response.data.response.trim();
        let parsedJson;
        
        try {
            parsedJson = JSON.parse(rawText);
        } catch (parseError) {
            // Attempt to clean markdown if present (though 'format: json' usually prevents this)
            const cleanText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
            parsedJson = JSON.parse(cleanText);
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
        throw new Error('Failed to generate scenes from Ollama API.');
    }
}

module.exports = {
    generateScenes
};
