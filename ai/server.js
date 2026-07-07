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
