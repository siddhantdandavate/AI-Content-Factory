const path = require('path');
const fs = require('fs');
const FormData = require('form-data');
const axios = require('axios');
const config = require('../config/config');
const Logger = require('../utils/logger');

class TranscriptionProvider {
    constructor() {
        this.logger = new Logger('TranscriptionProvider');
    }

    /**
     * Transcribe audio to timestamped words and segments.
     * @param {string} audioPath - Path to the audio file.
     * @param {object} options - Options including { useMock: boolean }
     */
    async transcribe(audioPath, options = {}) {
        if (options.useMock || process.env.NODE_ENV === 'test') {
            this.logger.info(`Using deterministic MockTranscriptionProvider for ${path.basename(audioPath)}`);
            return this._getMockData();
        }

        try {
            const form = new FormData();
            form.append('file', fs.createReadStream(audioPath));
            form.append('model', 'whisper-1');
            form.append('response_format', 'verbose_json');
            form.append('timestamp_granularities[]', 'word');
            form.append('timestamp_granularities[]', 'segment');

            const url = `${config.WHISPER_URL}/v1/audio/transcriptions`;
            this.logger.info(`Sending transcription request to ${url}`);

            const response = await axios.post(url, form, {
                headers: {
                    ...form.getHeaders()
                },
                timeout: 300000 // 5 minutes
            });

            return this._normalizeResponse(response.data);

        } catch (error) {
            this.logger.error(`Transcription request failed: ${error.message}`);
            
            let errorCode = 'TRANSCRIPTION_FAILED';
            if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND' || !error.response) {
                errorCode = 'TRANSCRIPTION_PROVIDER_UNAVAILABLE';
            }

            return {
                success: false,
                engine: "transcription",
                errorCode: errorCode,
                message: error.message,
                retryable: false
            };
        }
    }

    _normalizeResponse(data) {
        if (!data || (!data.text && !data.words)) {
            return {
                success: false,
                engine: "transcription",
                errorCode: 'INVALID_PROVIDER_RESPONSE',
                message: 'Provider returned empty or invalid data',
                retryable: false
            };
        }

        return {
            success: true,
            text: data.text || "",
            segments: (data.segments || []).map(seg => ({
                start: seg.start,
                end: seg.end,
                text: seg.text.trim()
            })),
            words: (data.words || []).map(w => ({
                start: w.start,
                end: w.end,
                text: w.word.trim()
            }))
        };
    }

    _getMockData() {
        // A deterministic mock for the 2.5s dummy audio in tests
        return {
            success: true,
            text: "The futuristic robot walks through Tokyo at night.",
            segments: [
                { start: 0.0, end: 1.2, text: "The futuristic robot" },
                { start: 1.2, end: 2.4, text: "walks through Tokyo at night." }
            ],
            words: [
                { start: 0.0, end: 0.2, text: "The" },
                { start: 0.2, end: 0.8, text: "futuristic" },
                { start: 0.8, end: 1.2, text: "robot" },
                { start: 1.2, end: 1.5, text: "walks" },
                { start: 1.5, end: 1.8, text: "through" },
                { start: 1.8, end: 2.1, text: "Tokyo" },
                { start: 2.1, end: 2.2, text: "at" },
                { start: 2.2, end: 2.4, text: "night." }
            ]
        };
    }
}

module.exports = new TranscriptionProvider();
