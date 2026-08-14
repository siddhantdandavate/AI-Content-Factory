const express = require('express');
const config = require('./config/config');
const routes = require('./routes');
const Logger = require('./utils/logger');
const { AppError, ERROR_CODES } = require('./utils/errors');
const logger = new Logger('Server');

// Validate config before starting
config.validateConfig();

const app = express();

// Middleware
app.use(express.json());

// Path Traversal and Security Sanitization Middleware
app.use((req, res, next) => {
    const sanitizeStr = (str) => {
        if (typeof str !== 'string') return str;
        // Block path traversal attempts like ../
        if (/\.\.[\/\\]/.test(str)) {
            return null;
        }
        return str;
    };

    if (req.params) {
        for (const key in req.params) {
            const sanitized = sanitizeStr(req.params[key]);
            if (sanitized === null) return next(new AppError(ERROR_CODES.INVALID_INPUT, `Invalid parameter: ${key}`, 400));
            req.params[key] = sanitized;
        }
    }
    if (req.query) {
        for (const key in req.query) {
            const sanitized = sanitizeStr(req.query[key]);
            if (sanitized === null) return next(new AppError(ERROR_CODES.INVALID_INPUT, `Invalid query: ${key}`, 400));
            req.query[key] = sanitized;
        }
    }
    // Note: req.body sanitization for complex objects is usually done per-route via validation schemas,
    // but we can reject obvious traversal strings in string fields.
    if (req.body && typeof req.body === 'object') {
        const checkBody = (obj) => {
            for (const key in obj) {
                if (typeof obj[key] === 'string' && /\.\.[\/\\]/.test(obj[key])) {
                    throw new AppError(ERROR_CODES.INVALID_INPUT, `Invalid input in body field: ${key}`, 400);
                } else if (typeof obj[key] === 'object' && obj[key] !== null) {
                    checkBody(obj[key]);
                }
            }
        };
        try {
            checkBody(req.body);
        } catch (err) {
            return next(err);
        }
    }
    
    // Patch res.json to strip secrets and absolute paths
    const originalJson = res.json;
    res.json = function (body) {
        let safeBody = body;
        try {
            let strBody = JSON.stringify(body);
            // Redact access tokens, api keys etc if inadvertently returned
            const SENSITIVE_KEYS = ['client_secret', 'access_token', 'refresh_token', 'authorization', 'password', 'api_key', 'token'];
            for (const key of SENSITIVE_KEYS) {
                const regex = new RegExp(`("${key}"\\s*:\\s*")[^"]+(")`, 'gi');
                strBody = strBody.replace(regex, '$1[REDACTED]$2');
            }
            // Strip absolute paths: C:\Users\... or E:\AI-Content-Factory\...
            strBody = strBody.replace(/([A-Za-z]:\\[^"\\]+\\[^"]+)/g, '<local_path>');
            safeBody = JSON.parse(strBody);
        } catch (e) {
            // If JSON serialization fails, proceed with original body
        }
        return originalJson.call(this, safeBody);
    };
    
    next();
});

// API Routes
const projectRoutes = require('./routes/project');
const scriptRoutes = require('./routes/script');
const sceneRoutes = require('./routes/scene');
const imageRoutes = require('./routes/image');
const voiceRoutes = require('./routes/voice');
const timelineRoutes = require('./routes/timeline');
const videoRoutes = require('./routes/video');

// Use Routes
app.use('/api', projectRoutes);
app.use('/api', scriptRoutes);
app.use('/api', sceneRoutes);
app.use('/api', imageRoutes);
app.use('/api', voiceRoutes);
app.use('/api', timelineRoutes);
app.use('/api', videoRoutes);

// Basic health check endpoint
app.get('/health', (req, res) => {
    res.json({
        success: true,
        status: 'UP',
        timestamp: new Date().toISOString(),
        version: config.VERSION
    });
});

// HTTP Client Metrics Endpoint
const HttpClient = require('./utils/httpClient');
app.get('/health/http', (req, res) => {
    res.json({
        success: true,
        status: 'UP',
        timestamp: new Date().toISOString(),
        metrics: HttpClient.getMetrics()
    });
});

// Routes
app.use('/', routes);

// Global 404 handler
app.use((req, res, next) => {
    res.status(404).json({
        success: false,
        engine: 'Server',
        stage: 'Routing',
        error: 'Not Found',
        message: `Route ${req.method} ${req.url} not found`,
        timestamp: new Date().toISOString()
    });
});

// Global error handler - Never crash the server
app.use((err, req, res, next) => {
    logger.error('SERVER ERROR', err);
    
    if (process.env.NODE_ENV !== "production") {
        logger.error('DEVELOPMENT DIAGNOSTIC LOG', {
            name: err.name,
            message: err.message,
            stack: err.stack,
            route: req.originalUrl,
            method: req.method,
            projectId: req.params ? req.params.projectId : undefined
        });
    }

    const statusCode = err.statusCode || 500;
    const isAppError = err instanceof AppError;
    
    const errorResponse = {
        success: false,
        engine: 'Server',
        stage: 'Unhandled',
        error: isAppError ? err.code : 'INTERNAL_ERROR',
        message: isAppError ? err.message : 'An unexpected error occurred',
        retryable: isAppError ? err.retryable : false,
        timestamp: new Date().toISOString()
    };
    
    if (isAppError && err.details) {
        errorResponse.details = err.details;
    }

    res.status(statusCode).json(errorResponse);
});

app.listen(config.PORT, () => {
    logger.info(`Server running on port ${config.PORT} (Version ${config.VERSION})`);
});
