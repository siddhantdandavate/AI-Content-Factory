/**
 * Timeline Controller
 * Handles Express HTTP requests for timeline generation and retrieval.
 * Contains no business logic; simply delegates to the timeline engine.
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../config/config');
const timelineEngine = require('../engines/timeline');

/**
 * Express handler for POST /generate-timeline
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { projectId } = req.body;
        
        if (!projectId) {
            return res.status(400).json({
                success: false,
                engine: 'Timeline',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'projectId is required.',
                timestamp: new Date().toISOString()
            });
        }

        const timelineData = await timelineEngine.generateTimeline(projectId);

        res.json(timelineData);
    } catch (error) {
        // Pass error to the global error handler
        next(error);
    }
}

/**
 * Express handler for GET /timeline/:projectId
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function getTimeline(req, res, next) {
    try {
        const { projectId } = req.params;
        const timelinePath = path.join(config.OUTPUT_PATH, 'projects', projectId, 'timeline', 'timeline.json');

        try {
            const data = await fs.readFile(timelinePath, 'utf-8');
            return res.json({
                success: true,
                timeline: JSON.parse(data)
            });
        } catch (e) {
            return res.status(404).json({
                success: false,
                engine: 'Timeline',
                stage: 'Retrieval',
                error: 'NotFoundError',
                message: `Timeline not found for project ${projectId}`,
                timestamp: new Date().toISOString()
            });
        }
    } catch (error) {
        next(error);
    }
}

module.exports = {
    generate,
    getTimeline
};
