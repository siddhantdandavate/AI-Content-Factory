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
    VIDEO_INTERMEDIATE_CODEC: process.env.VIDEO_INTERMEDIATE_CODEC || 'libx264',
    VIDEO_INTERMEDIATE_PIX_FMT: process.env.VIDEO_INTERMEDIATE_PIX_FMT || 'yuv420p',
    VIDEO_INTERMEDIATE_CRF: parseInt(process.env.VIDEO_INTERMEDIATE_CRF, 10) || 18,
    
    // Subtitle Settings
    SUBTITLE_MAX_CHARS_PER_LINE: parseInt(process.env.SUBTITLE_MAX_CHARS_PER_LINE, 10) || 32,
    SUBTITLE_MAX_LINES: parseInt(process.env.SUBTITLE_MAX_LINES, 10) || 2,
    SUBTITLE_MAX_CHARS_PER_CUE: parseInt(process.env.SUBTITLE_MAX_CHARS_PER_CUE, 10) || 64,
    SUBTITLE_MIN_DURATION: parseFloat(process.env.SUBTITLE_MIN_DURATION) || 0.5,
    SUBTITLE_MAX_DURATION: parseFloat(process.env.SUBTITLE_MAX_DURATION) || 5.0,
    SUBTITLE_MIN_GAP: parseFloat(process.env.SUBTITLE_MIN_GAP) || 0.05,
    WHISPER_URL: process.env.WHISPER_URL || 'http://localhost:5000',
    
    // Thumbnail Settings
    THUMBNAIL_WIDTH: parseInt(process.env.THUMBNAIL_WIDTH, 10) || 1280,
    THUMBNAIL_HEIGHT: parseInt(process.env.THUMBNAIL_HEIGHT, 10) || 720,
    THUMBNAIL_FONT: process.env.THUMBNAIL_FONT || 'Arial',
    THUMBNAIL_FONT_SIZE: parseInt(process.env.THUMBNAIL_FONT_SIZE, 10) || 72,
    THUMBNAIL_MAX_LINES: parseInt(process.env.THUMBNAIL_MAX_LINES, 10) || 2,
    THUMBNAIL_MAX_CHARS: parseInt(process.env.THUMBNAIL_MAX_CHARS, 10) || 25,
    THUMBNAIL_TEXT_ENABLED: process.env.THUMBNAIL_TEXT_ENABLED !== 'false', // Default true
    
    // Publishing Settings
    AUTH_MODE: process.env.AUTH_MODE || 'mock',
    PUBLISH_DRY_RUN: process.env.PUBLISH_DRY_RUN === 'true',
    YOUTUBE_DEFAULT_PRIVACY: process.env.YOUTUBE_DEFAULT_PRIVACY || 'private',
    YOUTUBE_CLIENT_ID: process.env.YOUTUBE_CLIENT_ID || '',
    YOUTUBE_CLIENT_SECRET: process.env.YOUTUBE_CLIENT_SECRET || '',
    YOUTUBE_REDIRECT_URI: process.env.YOUTUBE_REDIRECT_URI || 'http://localhost:3000/oauth2callback',
    
    VERSION: "1.0",
    
    // HTTP Client Settings
    HTTP_TIMEOUT_SCRIPT: parseInt(process.env.HTTP_TIMEOUT_SCRIPT, 10) || 300000,
    HTTP_TIMEOUT_SCENE: parseInt(process.env.HTTP_TIMEOUT_SCENE, 10) || 600000,
    HTTP_TIMEOUT_IMAGE: parseInt(process.env.HTTP_TIMEOUT_IMAGE, 10) || 300000,
    HTTP_TIMEOUT_VOICE: parseInt(process.env.HTTP_TIMEOUT_VOICE, 10) || 300000,
    HTTP_TIMEOUT_VIDEO: parseInt(process.env.HTTP_TIMEOUT_VIDEO, 10) || 600000,
    HTTP_MAX_RETRIES: parseInt(process.env.HTTP_MAX_RETRIES, 10) || 3,
    HTTP_BACKOFF_1: parseInt(process.env.HTTP_BACKOFF_1, 10) || 2000,
    HTTP_BACKOFF_2: parseInt(process.env.HTTP_BACKOFF_2, 10) || 5000,
    HTTP_BACKOFF_3: parseInt(process.env.HTTP_BACKOFF_3, 10) || 10000,
    
    // Concurrency Limits
    OLLAMA_MAX_CONCURRENT: parseInt(process.env.OLLAMA_MAX_CONCURRENT, 10) || 1,
    COMFYUI_MAX_CONCURRENT: parseInt(process.env.COMFYUI_MAX_CONCURRENT, 10) || 1,
    YOUTUBE_MAX_CONCURRENT: parseInt(process.env.YOUTUBE_MAX_CONCURRENT, 10) || 3,
    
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
