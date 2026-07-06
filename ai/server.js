const express = require('express');
const config = require('./config/config');
const routes = require('./routes');
const Logger = require('./utils/logger');
const logger = new Logger('Server');

// Validate config before starting
config.validateConfig();

const app = express();

// Middleware
app.use(express.json());

// Basic health check endpoint
app.get('/health', (req, res) => {
    res.json({
        success: true,
        status: 'UP',
        timestamp: new Date().toISOString(),
        version: config.VERSION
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
    
    res.status(500).json({
        success: false,
        engine: 'Server',
        stage: 'Unhandled',
        error: err.name || 'InternalServerError',
        message: err.message || 'An unexpected error occurred',
        timestamp: new Date().toISOString()
    });
});

app.listen(config.PORT, () => {
    logger.info(`Server running on port ${config.PORT} (Version ${config.VERSION})`);
});
