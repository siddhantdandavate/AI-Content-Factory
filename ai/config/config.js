const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const config = {
    PORT: process.env.PORT || 3000,
    OLLAMA_URL: process.env.OLLAMA_URL || 'http://localhost:11434/api/generate',
    OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'qwen2.5:7b',
    COMFY_URL: process.env.COMFY_URL || 'http://127.0.0.1:8188',
    COMFY_RETRY_COUNT: parseInt(process.env.COMFY_RETRY_COUNT, 10) || 12,
    COMFY_RETRY_DELAY: parseInt(process.env.COMFY_RETRY_DELAY, 10) || 5000,
    PYTHON_URL: process.env.PYTHON_URL || 'http://localhost:5000',
    VOICE_RETRY_COUNT: parseInt(process.env.VOICE_RETRY_COUNT, 10) || 12,
    VOICE_RETRY_DELAY: parseInt(process.env.VOICE_RETRY_DELAY, 10) || 5000,
    FFMPEG_PATH: process.env.FFMPEG_PATH || 'ffmpeg',
    OUTPUT_PATH: process.env.OUTPUT_PATH || path.resolve(__dirname, '../../output'),
    STATUS_RETENTION_HOURS: parseInt(process.env.STATUS_RETENTION_HOURS, 10) || 24,
    VIDEO_WIDTH: parseInt(process.env.VIDEO_WIDTH, 10) || 1080,
    VIDEO_HEIGHT: parseInt(process.env.VIDEO_HEIGHT, 10) || 1920,
    VIDEO_FPS: parseInt(process.env.VIDEO_FPS, 10) || 30,
    VIDEO_CRF: parseInt(process.env.VIDEO_CRF, 10) || 23,
    VIDEO_PRESET: process.env.VIDEO_PRESET || 'medium',
    VIDEO_BITRATE: process.env.VIDEO_BITRATE || '8M',
    VERSION: "1.0",
    
    /**
     * Validates that all critical configuration variables are present.
     * Fails fast if required variables are missing.
     */
    validateConfig: () => {
        const requiredKeys = ['PORT', 'OLLAMA_URL', 'COMFY_URL', 'PYTHON_URL', 'OUTPUT_PATH'];
        const missing = [];
        
        for (const key of requiredKeys) {
            if (!config[key]) {
                missing.push(key);
            }
        }
        
        if (missing.length > 0) {
            console.error('=================================');
            console.error('CRITICAL ERROR: Missing Configuration!');
            console.error(`The following required environment variables are missing: ${missing.join(', ')}`);
            console.error('=================================');
            process.exit(1);
        }
    }
};

module.exports = config;
