/**
 * Script Engine
 * Handles communication with local Ollama instance to generate YouTube Shorts scripts.
 */

const OllamaProvider = require('../../providers/ollama.provider');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Script');
const provider = new OllamaProvider('Script');

/**
 * Generates a YouTube Shorts script based on a given topic.
 * 
 * @param {string} topic - The subject of the script.
 * @returns {Promise<Object>} The standard engine response.
 */
async function generateScript(topic) {
    const startTime = Date.now();

    if (!topic || typeof topic !== 'string' || topic.trim() === '') {
        return {
            success: false,
            engine: 'Script',
            stage: 'generateScript',
            errorCode: 'INVALID_INPUT',
            message: 'Input topic cannot be empty.',
            retryable: false,
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString()
        };
    }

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
        const responseText = await provider.generate(prompt, { stream: true });
        const script = responseText.trim();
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
        return {
            success: false,
            engine: 'Script',
            stage: 'generateScript',
            errorCode: error.code || (error.response && error.response.status) || 'API_ERROR',
            message: error.message || 'Failed to generate script from Ollama API.',
            retryable: true,
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateScript
};
