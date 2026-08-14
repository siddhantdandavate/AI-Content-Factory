/**
 * Logger Utility
 * Standardizes console and structured JSON file logging across the AI Content Factory.
 */

const fs = require('fs');
const path = require('path');

const SENSITIVE_KEYS = [
    'client_secret',
    'access_token',
    'refresh_token',
    'authorization',
    'password',
    'api_key',
    'token'
];

/**
 * Deep clone and redact sensitive keys from an object
 */
function redactSecrets(obj) {
    if (typeof obj !== 'object' || obj === null) {
        if (typeof obj === 'string') {
            // Very naive string redaction (mostly we log objects, but just in case)
            let redactedStr = obj;
            for (const key of SENSITIVE_KEYS) {
                const regex = new RegExp(`(${key}\\s*[:=]\\s*['"]?)[^'"\\s&]+(['"]?)`, 'gi');
                redactedStr = redactedStr.replace(regex, '$1[REDACTED]$2');
            }
            return redactedStr;
        }
        return obj;
    }

    if (Array.isArray(obj)) {
        return obj.map(redactSecrets);
    }

    const redacted = {};
    for (const [key, value] of Object.entries(obj)) {
        if (SENSITIVE_KEYS.some(k => key.toLowerCase().includes(k))) {
            redacted[key] = '[REDACTED]';
        } else {
            redacted[key] = redactSecrets(value);
        }
    }
    return redacted;
}

class Logger {
    /**
     * @param {string} engine - Name of the engine or component.
     * @param {string} [projectDir] - Optional project directory to log to project.log.
     */
    constructor(engine, projectDir = null) {
        this.engine = engine;
        this.projectDir = projectDir;
        
        // Try to extract projectId from projectDir if not explicitly passed
        this.projectId = null;
        if (projectDir) {
            const parts = projectDir.split(path.sep);
            this.projectId = parts[parts.length - 1];
            
            const logsDir = path.join(projectDir, 'logs');
            if (!fs.existsSync(logsDir)) {
                try {
                    fs.mkdirSync(logsDir, { recursive: true });
                } catch (e) {
                    console.error(`[Logger] Failed to create logs dir: ${e.message}`);
                }
            }
        }
    }

    /**
     * Helper to write structured JSON to project.log if applicable.
     */
    _writeToFile(level, message, meta = {}) {
        if (!this.projectDir) return;
        
        try {
            const logPath = path.join(this.projectDir, 'logs', 'project.log');
            
            const logEntry = {
                timestamp: new Date().toISOString(),
                level,
                projectId: this.projectId,
                jobId: meta.jobId || null,
                stage: meta.stage || this.engine,
                event: meta.event || null,
                status: meta.status || null,
                duration: meta.duration || null,
                message: redactSecrets(message),
                ...redactSecrets(meta)
            };
            
            // Note: synchronous write is generally discouraged in request handlers, 
            // but for simple file appending of small logs it's often used. 
            // We use appendFile asynchronously.
            const logLine = JSON.stringify(logEntry) + '\n';
            fs.appendFile(logPath, logLine, (err) => {
                if (err) console.error(`[Logger Error] Failed to write to ${logPath}: ${err.message}`);
            });
        } catch (error) {
            console.error(`[Logger Error] ${error.message}`);
        }
    }

    _formatConsole(level, message) {
        const timestamp = new Date().toISOString();
        const safeMessage = typeof message === 'string' ? redactSecrets(message) : JSON.stringify(redactSecrets(message));
        return `[${timestamp}] [${level}] [${this.engine}] ${safeMessage}`;
    }

    info(message, meta = {}) {
        console.log(this._formatConsole('INFO', message));
        this._writeToFile('INFO', message, meta);
    }

    warn(message, meta = {}) {
        console.warn(this._formatConsole('WARN', message));
        this._writeToFile('WARN', message, meta);
    }

    error(message, errorObj = null, meta = {}) {
        let fullMessage = message;
        if (errorObj) {
            fullMessage += ` | Details: ${errorObj.message || errorObj}`;
        }
        
        console.error(this._formatConsole('ERROR', fullMessage));
        if (errorObj && errorObj.stack) {
            // Only print stack to console, do not put in structured log unless debug mode
            console.error(errorObj.stack);
        }
        
        this._writeToFile('ERROR', fullMessage, { ...meta, error: redactSecrets(errorObj?.message || errorObj) });
    }

    debug(message, meta = {}) {
        console.debug(this._formatConsole('DEBUG', message));
        this._writeToFile('DEBUG', message, meta);
    }
    
    /**
     * Utility for large block formatting often used by engines.
     */
    block(title, dataObj = {}) {
        this.info('=================================');
        this.info(title);
        this.info('=================================');
        const safeData = redactSecrets(dataObj);
        for (const [key, value] of Object.entries(safeData)) {
            this.info(`${key}: ${value}`);
        }
        this.info('=================================');
    }
}

module.exports = Logger;
