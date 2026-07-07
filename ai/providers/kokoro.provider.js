const HttpClient = require('../utils/httpClient');
const config = require('../config/config');

class KokoroProvider {
    constructor(engineName) { this.httpClient = new HttpClient(engineName, 'KokoroProvider'); }
    async generate(text, voice = 'af_heart', speed = 1.0) {
        const response = await this.httpClient.post(`${config.PYTHON_URL}/generate-voice`, { text, voice, speed }, { format: 'json' });
        if (!response.success) throw new Error(`HTTP Error: ${response.message || response.errorCode}`);
        const data = response.json;
        if (!data.success) throw new Error(`Python server error: ${data.error}`);
        return { sourceFile: data.file, sampleRate: data.sampleRate, channels: 1, audioDuration: data.duration };
    }
}
module.exports = KokoroProvider;
