/**
 * Voice Engine
 * Handles communication with the Python Kokoro TTS server.
 */

const axios = require('axios');
const path = require('path');
const fs = require('fs').promises;
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Voice');

/**
 * Sleeps for the specified amount of milliseconds.
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Generates a voice file from text using Kokoro.
 * 
 * @param {string} text - The text to synthesize.
 * @param {string} [voice='af_heart'] - The voice to use.
 * @param {number} [speed=1.0] - The speed of the voice.
 * @returns {Promise<Object>} The standard engine response.
 */
async function generateVoice(text, voice = 'af_heart', speed = 1.0) {
    const startTime = Date.now();

    const pythonServerUrl = `${config.PYTHON_URL}/generate-voice`;
    
    // Retry logic for Python Voice Server
    let voiceOnline = false;
    let response = null;
    
    for (let attempt = 1; attempt <= config.VOICE_RETRY_COUNT; attempt++) {
        try {
            response = await axios.post(pythonServerUrl, {
                text: text,
                voice: voice,
                speed: speed
            });
            voiceOnline = true;
            break;
        } catch (e) {
            if (e.code === 'ECONNREFUSED' || (e.message && e.message.includes('ECONNREFUSED'))) {
                logger.warn(`Python Voice Server is not responding (Attempt ${attempt}/${config.VOICE_RETRY_COUNT}). Retrying in ${config.VOICE_RETRY_DELAY}ms...`);
                await sleep(config.VOICE_RETRY_DELAY);
            } else {
                // If it's a 500 error or other API error, don't retry connection
                throw e;
            }
        }
    }
    
    if (!voiceOnline) {
        throw new Error("Python Voice Server is not running.");
    }

    try {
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

        logger.block('VOICE GENERATED', {
            'Voice': voice,
            'Output File': destFile,
            'Duration': `${pythonData.duration}s`,
            'Execution Time': `${executionTime}ms`
        });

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
            duration: executionTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };

    } catch (error) {
        logger.error(`Failed to generate voice.`, error);
        throw error;
    }
}

module.exports = {
    generateVoice
};
