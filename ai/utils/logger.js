/**
 * Logger Utility
 * Standardizes console and file logging across the AI Content Factory.
 */

const fs = require('fs');
const path = require('path');

class Logger {
    /**
     * @param {string} engine - Name of the engine or component.
     * @param {string} [projectDir] - Optional project directory to log to project.log.
     */
    constructor(engine, projectDir = null) {
        this.engine = engine;
        this.projectDir = projectDir;
    }

    /**
     * Helper to write to project.log if applicable.
     */
    _writeToFile(level, message) {
        if (!this.projectDir) return;
        
        try {
            const logPath = path.join(this.projectDir, 'logs', 'project.log');
            const timestamp = new Date().toISOString();
            const logLine = `[${timestamp}] [${level}] [${this.engine}] ${message}\n`;
            
            // Note: synchronous write is generally discouraged in request handlers, 
            // but for simple file appending of small logs it's often used. 
            // As per instruction 8: "Do NOT use synchronous filesystem APIs inside request handlers unless absolutely necessary."
            // We will use appendFile asynchronously. Since this is just logging, we don't necessarily need to await it.
            fs.appendFile(logPath, logLine, (err) => {
                if (err) console.error(`[Logger Error] Failed to write to ${logPath}: ${err.message}`);
            });
        } catch (error) {
            console.error(`[Logger Error] ${error.message}`);
        }
    }

    _formatConsole(level, message) {
        const timestamp = new Date().toISOString();
        return `[${timestamp}] [${level}] [${this.engine}] ${message}`;
    }

    info(message) {
        console.log(this._formatConsole('INFO', message));
        this._writeToFile('INFO', message);
    }

    warn(message) {
        console.warn(this._formatConsole('WARN', message));
        this._writeToFile('WARN', message);
    }

    error(message, errorObj = null) {
        let fullMessage = message;
        if (errorObj) {
            fullMessage += ` | Details: ${errorObj.message || errorObj}`;
        }
        console.error(this._formatConsole('ERROR', fullMessage));
        if (errorObj && errorObj.stack) {
            console.error(errorObj.stack);
        }
        this._writeToFile('ERROR', fullMessage);
    }

    debug(message) {
        console.debug(this._formatConsole('DEBUG', message));
        this._writeToFile('DEBUG', message);
    }
    
    /**
     * Utility for large block formatting often used by engines.
     */
    block(title, dataObj = {}) {
        this.info('=================================');
        this.info(title);
        this.info('=================================');
        for (const [key, value] of Object.entries(dataObj)) {
            this.info(`${key}: ${value}`);
        }
        this.info('=================================');
    }
}

module.exports = Logger;
