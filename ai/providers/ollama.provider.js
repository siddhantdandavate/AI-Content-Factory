const HttpClient = require('../utils/httpClient');
const config = require('../config/config');
class OllamaProvider {
    constructor(engineName) { this.httpClient = new HttpClient(engineName, 'OllamaProvider'); }
    async generate(prompt, options = {}) {
        const reqConfig = { responseType: options.stream !== false ? 'stream' : 'json' };
        if (options.format === 'json') reqConfig.format = 'json';
        if (reqConfig.responseType === 'stream') reqConfig.streamExtractKey = 'response';

        const payload = { model: config.OLLAMA_MODEL, prompt: prompt, stream: options.stream !== false };
        if (options.format === 'json') payload.format = 'json';
        
        const response = await this.httpClient.post(config.OLLAMA_URL, payload, reqConfig);
        
        if (!response.success) {
            return response; // Propagate the standardized error object
        }

        if (options.format === 'json') {
            return response.json;
        }
        
        return response.text || response.raw;
    }
}
module.exports = OllamaProvider;
