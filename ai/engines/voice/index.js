/**
 * Voice Engine
 * Handles communication with the Python Kokoro TTS server through the KokoroProvider.
 */

const path = require('path');
const fs = require('fs').promises;
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Voice');
const KokoroProvider = require('../../providers/kokoro.provider');
const provider = new KokoroProvider('Voice');

async function generateVoice(text, voice = 'af_heart', speed = 1.0) {
    const startTime = Date.now();
    try {
        const result = await provider.generate(text, voice, speed);
        const sourceFile = result.sourceFile;
        const now = new Date();
        const timestamp = now.getFullYear().toString() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') + '_' +
            String(now.getHours()).padStart(2, '0') +
            String(now.getMinutes()).padStart(2, '0') +
            String(now.getSeconds()).padStart(2, '0');
            
        const filename = `voice_${timestamp}.wav`;
        const destFile = path.join(config.OUTPUT_PATH, 'audio', filename);
        await fs.mkdir(path.dirname(destFile), { recursive: true });
        await fs.copyFile(sourceFile, destFile);
        const executionTime = Date.now() - startTime;
        logger.block('VOICE GENERATED', {
            'Voice': voice,
            'Output File': destFile,
            'Duration': `${result.audioDuration}s`,
            'Execution Time': `${executionTime}ms`
        });
        return {
            success: true,
            engine: "Voice",
            data: { file: destFile },
            metadata: {
                voice: voice,
                sampleRate: result.sampleRate,
                channels: result.channels,
                audioDuration: result.audioDuration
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
module.exports = { generateVoice };
