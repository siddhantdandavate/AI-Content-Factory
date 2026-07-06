/**
 * Script Engine
 * Handles communication with local Ollama instance to generate YouTube Shorts scripts.
 */

const axios = require('axios');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Script');

/**
 * Generates a YouTube Shorts script based on a given topic.
 * 
 * @param {string} topic - The subject of the script.
 * @returns {Promise<Object>} The standard engine response.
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

        logger.block('SCRIPT GENERATED', {
            'Topic': topic,
            'Script Length': script.length,
            'Execution Time': `${executionTime}ms`
        });

        return {
            success: true,
            engine: "Script",
            data: { script },
            metadata: { length: script.length },
            duration: executionTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };
    } catch (error) {
        logger.error(`Failed to generate script for topic: ${topic}`, error);
        throw new Error('Failed to generate script from Ollama API.');
    }
}

module.exports = {
    generateScript
};
