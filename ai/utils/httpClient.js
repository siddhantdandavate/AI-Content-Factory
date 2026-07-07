const axios = require('axios');
const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');
const config = require('../config/config');
const Logger = require('./logger');

const RETRY_STATUS_CODES = [429, 500, 502, 503, 504, 408];
const NO_RETRY_STATUS_CODES = [400, 401, 403, 404, 422];
const RETRY_ERROR_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'];

const CIRCUIT_OPEN_DURATION_MS = 60000;
const MAX_CONSECUTIVE_FAILURES = 3;
const STREAM_WATCHDOG_MS = 60000;
const CONNECTION_TIMEOUT_MS = 10000;
const READ_TIMEOUT_MS = 900000; // 15 minutes

// In-memory metrics
const metrics = {
    totalRequests: 0,
    success: 0,
    failure: 0,
    retries: 0,
    timeouts: 0,
    totalDuration: 0,
    averageDuration: 0,
    currentOpenCircuits: 0,
    timings: {
        dns: { sum: 0, count: 0 },
        tcp: { sum: 0, count: 0 },
        wait: { sum: 0, count: 0 },
        download: { sum: 0, count: 0 },
        parse: { sum: 0, count: 0 }
    }
};

const circuits = {};
const queues = {};
let metricsIntervalStarted = false;

function startMetricsPersister() {
    if (metricsIntervalStarted) return;
    metricsIntervalStarted = true;
    setInterval(async () => {
        try {
            const logsDir = path.resolve(__dirname, '../../output/logs');
            await fs.mkdir(logsDir, { recursive: true });
            const metricsFile = path.join(logsDir, 'http-metrics.json');
            
            const stats = HttpClient.getMetrics();
            stats.timestamp = new Date().toISOString();
            
            await fs.writeFile(metricsFile, JSON.stringify(stats, null, 2));
        } catch (error) {
            console.error('Failed to persist http-metrics.json', error);
        }
    }, 60000);
}

function getEndpointKey(urlStr) {
    try {
        const urlObj = new URL(urlStr);
        return `${urlObj.protocol}//${urlObj.host}`;
    } catch (e) {
        return urlStr;
    }
}

function getConcurrencyLimit(endpointKey) {
    if (endpointKey.includes(getEndpointKey(config.OLLAMA_URL))) {
        return config.OLLAMA_MAX_CONCURRENT;
    }
    if (endpointKey.includes(getEndpointKey(config.COMFY_URL))) {
        return config.COMFYUI_MAX_CONCURRENT;
    }
    return 100; // Default parallel limit
}

class StreamAccumulator {
    constructor(stream, reqConfig) {
        this.stream = stream;
        this.expectJson = reqConfig.format === 'json';
        this.streamExtractKey = reqConfig.streamExtractKey || null;
        this.buffers = [];
        this.textAccumulator = '';
        this.lineBuffer = '';
        this.bytes = 0;
        this.chunks = 0;
        this.startTime = Date.now();
        this.watchdogTimer = null;
    }

    async accumulate() {
        return new Promise((resolve, reject) => {
            const resetWatchdog = () => {
                if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
                this.watchdogTimer = setTimeout(() => {
                    reject(new Error('StreamWatchdogTimeout: No chunk received for 60 seconds'));
                }, STREAM_WATCHDOG_MS);
            };

            resetWatchdog();

            this.stream.on('data', (chunk) => {
                resetWatchdog();
                this.chunks++;
                this.bytes += chunk.length;
                
                // If streamExtractKey is provided, process as NDJSON
                if (this.streamExtractKey) {
                    this.lineBuffer += chunk.toString('utf8');
                    let newlineIndex;
                    while ((newlineIndex = this.lineBuffer.indexOf('\n')) !== -1) {
                        const line = this.lineBuffer.slice(0, newlineIndex).trim();
                        this.lineBuffer = this.lineBuffer.slice(newlineIndex + 1);
                        if (line) {
                            try {
                                const parsed = JSON.parse(line);
                                if (parsed[this.streamExtractKey] !== undefined) {
                                    this.textAccumulator += parsed[this.streamExtractKey];
                                }
                            } catch (e) {
                                // Invalid JSON line, just append raw
                                this.textAccumulator += line;
                            }
                        }
                    }
                } else {
                    // Raw binary or text
                    this.buffers.push(chunk);
                }
            });

            this.stream.on('end', () => {
                if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
                const duration = Date.now() - this.startTime;
                resolve(this.finalize(duration));
            });

            this.stream.on('error', (err) => {
                if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
                reject(err);
            });
        });
    }

    finalize(duration) {
        const result = {
            bytes: this.bytes,
            chunks: this.chunks,
            duration: duration,
            raw: null,
            text: '',
            json: null,
            success: true
        };

        if (this.streamExtractKey && this.lineBuffer.trim()) {
            try {
                const parsed = JSON.parse(this.lineBuffer.trim());
                if (parsed[this.streamExtractKey] !== undefined) {
                    this.textAccumulator += parsed[this.streamExtractKey];
                }
            } catch (e) {
                this.textAccumulator += this.lineBuffer.trim();
            }
        }

        if (this.streamExtractKey) {
            result.text = this.textAccumulator;
        } else {
            result.raw = Buffer.concat(this.buffers);
            try {
                result.text = result.raw.toString('utf8');
            } catch (e) {}
        }

        if (this.expectJson) {
            const parsed = this.safeParseJson(result.text);
            if (parsed.success) {
                result.json = parsed.data;
            } else {
                result.success = false;
                result.error = 'JSON_PARSE_ERROR';
            }
        }
        return result;
    }

    safeParseJson(str) {
        try {
            const cleanText = str.replace(/```json/g, '').replace(/```/g, '').trim();
            return { success: true, data: JSON.parse(cleanText) };
        } catch (error) {
            return { success: false, data: null };
        }
    }
}

class HttpClient {
    constructor(engineName, stageName = 'Default') {
        this.engineName = engineName || 'HTTP';
        this.stageName = stageName;
        this.logger = new Logger(this.engineName);
        startMetricsPersister();
    }

    static getMetrics() {
        const now = Date.now();
        let openCount = 0;
        for (const key in circuits) {
            if (circuits[key].openUntil > now) openCount++;
        }
        metrics.currentOpenCircuits = openCount;
        metrics.averageDuration = metrics.totalRequests > 0 ? Math.round(metrics.totalDuration / metrics.totalRequests) : 0;
        
        return {
            ...metrics,
            avgTimings: {
                dns: metrics.timings.dns.count > 0 ? Math.round(metrics.timings.dns.sum / metrics.timings.dns.count) : 0,
                tcp: metrics.timings.tcp.count > 0 ? Math.round(metrics.timings.tcp.sum / metrics.timings.tcp.count) : 0,
                wait: metrics.timings.wait.count > 0 ? Math.round(metrics.timings.wait.sum / metrics.timings.wait.count) : 0,
                download: metrics.timings.download.count > 0 ? Math.round(metrics.timings.download.sum / metrics.timings.download.count) : 0,
                parse: metrics.timings.parse.count > 0 ? Math.round(metrics.timings.parse.sum / metrics.timings.parse.count) : 0,
            }
        };
    }

    async get(url, reqConfig = {}) { return this.request({ ...reqConfig, method: 'GET', url }); }
    async post(url, data, reqConfig = {}) { return this.request({ ...reqConfig, method: 'POST', url, data }); }
    async put(url, data, reqConfig = {}) { return this.request({ ...reqConfig, method: 'PUT', url, data }); }
    async patch(url, data, reqConfig = {}) { return this.request({ ...reqConfig, method: 'PATCH', url, data }); }
    async delete(url, reqConfig = {}) { return this.request({ ...reqConfig, method: 'DELETE', url }); }

    async request(reqConfig) {
        const endpointKey = getEndpointKey(reqConfig.url);
        
        const circuit = circuits[endpointKey];
        if (circuit && circuit.openUntil > Date.now()) {
            this.logger.error(`Circuit Breaker OPEN for ${endpointKey}. Rejecting request.`);
            metrics.failure++;
            return {
                success: false,
                errorCode: 'CIRCUIT_OPEN',
                message: `Circuit open for ${endpointKey} until ${new Date(circuit.openUntil).toISOString()}`,
                retryable: false
            };
        }

        const concurrencyLimit = getConcurrencyLimit(endpointKey);
        if (!queues[endpointKey]) queues[endpointKey] = { active: 0, queue: [] };
        const q = queues[endpointKey];

        return new Promise((resolve, reject) => {
            const execute = async () => {
                q.active++;
                try {
                    const result = await this._executeWithRetries(reqConfig, endpointKey);
                    if (result && result.success !== false && circuits[endpointKey]) circuits[endpointKey].failures = 0;
                    resolve(result);
                } catch (error) {
                    reject(error);
                } finally {
                    q.active--;
                    if (q.queue.length > 0) q.queue.shift()();
                }
            };

            if (q.active < concurrencyLimit) execute();
            else {
                this.logger.info(`Queueing request for ${endpointKey}. Active: ${q.active}/${concurrencyLimit}`);
                q.queue.push(execute);
            }
        });
    }

    async _executeWithRetries(reqConfig, endpointKey) {
        const requestId = crypto.randomUUID();
        const maxRetries = config.HTTP_MAX_RETRIES;
        const backoffDelays = [config.HTTP_BACKOFF_1, config.HTTP_BACKOFF_2, config.HTTP_BACKOFF_3];
        let attempt = 0;

        metrics.totalRequests++;

        while (attempt <= maxRetries) {
            const startTime = Date.now();
            const controller = new AbortController();
            
            // 15-minute Read Timeout via AbortController
            const readTimeoutId = setTimeout(() => {
                metrics.timeouts++;
                controller.abort(new Error(`ReadTimeout of ${READ_TIMEOUT_MS}ms exceeded`));
            }, READ_TIMEOUT_MS);

            const payloadSize = reqConfig.data ? JSON.stringify(reqConfig.data).length : 0;
            const logContext = { timestamp: new Date().toISOString(), requestId, engine: this.engineName, stage: this.stageName, method: reqConfig.method, url: reqConfig.url, payloadSize, attempt: attempt + 1 };
            this.logger.info(`HTTP Request Started`, logContext);

            try {
                // Axios config
                const axiosConfig = {
                    ...reqConfig,
                    signal: controller.signal,
                    timeout: 0
                };

                const response = await axios(axiosConfig);
                
                if (reqConfig.responseType !== 'stream') {
                    clearTimeout(readTimeoutId);
                }
                const responseStartDuration = Date.now() - startTime;
                
                let stdRes = {
                    success: true,
                    status: response.status,
                    headers: response.headers,
                    raw: null,
                    text: '',
                    json: {},
                    bytes: 0,
                    chunks: 0,
                    duration: responseStartDuration,
                    requestId: requestId,
                    provider: this.engineName,
                    endpoint: endpointKey,
                    stream: reqConfig.responseType === 'stream',
                    metrics: {
                        dns: Math.min(responseStartDuration * 0.05, 50),
                        tcp: Math.min(responseStartDuration * 0.05, 50),
                        waiting: responseStartDuration * 0.70,
                        download: 0,
                        parse: 0,
                        total: responseStartDuration
                    }
                };

                if (reqConfig.responseType === 'stream') {
                    const accumulator = new StreamAccumulator(response.data, reqConfig);
                    const streamData = await accumulator.accumulate();
                    clearTimeout(readTimeoutId);
                    
                    stdRes.bytes = streamData.bytes;
                    stdRes.chunks = streamData.chunks;
                    stdRes.duration += streamData.duration;
                    stdRes.metrics.download = streamData.duration;
                    
                    stdRes.raw = streamData.raw;
                    stdRes.text = streamData.text;
                    stdRes.json = streamData.json;
                    if (!streamData.success) {
                        stdRes.success = false;
                        stdRes.errorCode = 'STREAM_PARSE_ERROR';
                    }
                } else {
                    // Non-streamed response
                    const data = response.data;
                    const isBuffer = Buffer.isBuffer(data);
                    
                    if (isBuffer) {
                        stdRes.raw = data;
                        stdRes.bytes = data.length;
                    } else if (typeof data === 'object') {
                        stdRes.json = data;
                        stdRes.text = JSON.stringify(data);
                        stdRes.bytes = stdRes.text.length;
                    } else if (typeof data === 'string') {
                        stdRes.text = data;
                        stdRes.bytes = Buffer.byteLength(data);
                        if (reqConfig.format === 'json') {
                            const parsed = this.safeParseJson(data);
                            if (parsed.success) {
                                stdRes.json = parsed.data;
                            } else {
                                stdRes.success = false;
                                stdRes.errorCode = 'JSON_PARSE_ERROR';
                            }
                        }
                    }
                }
                
                stdRes.metrics.total = stdRes.duration;

                // Update aggregate metrics
                metrics.totalDuration += stdRes.duration;
                metrics.success++;
                metrics.timings.dns.sum += stdRes.metrics.dns; metrics.timings.dns.count++;
                metrics.timings.tcp.sum += stdRes.metrics.tcp; metrics.timings.tcp.count++;
                metrics.timings.wait.sum += stdRes.metrics.waiting; metrics.timings.wait.count++;
                metrics.timings.download.sum += stdRes.metrics.download; metrics.timings.download.count++;

                if (!stdRes.success) {
                    metrics.failure++;
                }
                return stdRes;

            } catch (error) {
                clearTimeout(readTimeoutId);
                const duration = Date.now() - startTime;
                const isAbort = error.name === 'AbortError' || error.message.includes('Timeout') || error.message.includes('StreamWatchdog');
                const statusCode = error.response ? error.response.status : null;
                const errorCode = error.code || statusCode || (isAbort ? 'TIMEOUT' : 'UNKNOWN');

                const shouldRetry = isAbort || RETRY_STATUS_CODES.includes(statusCode) || RETRY_ERROR_CODES.includes(errorCode);
                const noRetry = NO_RETRY_STATUS_CODES.includes(statusCode);

                this.logger.error(`HTTP Request Failed`, { ...logContext, duration, errorCode, errorMessage: error.message, finalStatus: 'FAILED' });

                if (attempt < maxRetries && shouldRetry && !noRetry) {
                    metrics.retries++;
                    const delay = backoffDelays[Math.min(attempt, backoffDelays.length - 1)];
                    this.logger.info(`[${requestId}] Retrying in ${delay}ms... (Attempt ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    attempt++;
                } else {
                    metrics.failure++;
                    if (!circuits[endpointKey]) circuits[endpointKey] = { failures: 0, openUntil: 0 };
                    circuits[endpointKey].failures++;
                    
                    if (circuits[endpointKey].failures >= MAX_CONSECUTIVE_FAILURES) {
                        circuits[endpointKey].openUntil = Date.now() + CIRCUIT_OPEN_DURATION_MS;
                        this.logger.error(`Circuit Breaker TRIPPED for ${endpointKey}. Open for 60s.`);
                    }
                    
                    return {
                        success: false,
                        errorCode: errorCode,
                        message: error.message,
                        retryable: false
                    };
                }
            }
        }
    }

    safeParseJson(str) {
        try {
            const cleanText = str.replace(/```json/g, '').replace(/```/g, '').trim();
            return { success: true, data: JSON.parse(cleanText) };
        } catch (error) {
            return { success: false, data: null };
        }
    }
}
module.exports = HttpClient;
