/**
 * Project Controller
 * Handles Express HTTP requests for full project generation and status polling.
 * Contains no business logic; simply delegates to the pipeline engine.
 */

const { generateProject } = require('../engines/pipeline');
const projectStatus = require('../utils/projectStatus');
const Logger = require('../utils/logger');
const logger = new Logger('ProjectController');

/**
 * Express handler for POST /generate-project
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { topic } = req.body;
        
        if (!topic) {
            return res.status(400).json({
                success: false,
                engine: 'Pipeline',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'Missing topic',
                timestamp: new Date().toISOString()
            });
        }
        
        const response = await generateProject(topic);
        
        return res.json(response);
    } catch (error) {
        // Pipeline failures are usually handled and returned as 200 OK with success: false.
        // If an unexpected error throws out of the pipeline completely:
        logger.error('Unhandled Pipeline Error', error);
        next(error);
    }
}

/**
 * Express handler for GET /project-status/:projectId
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function getStatus(req, res, next) {
    try {
        const { projectId } = req.params;
        const status = projectStatus.getProjectStatus(projectId);
        
        if (!status) {
            return res.status(404).json({
                success: false,
                engine: 'Pipeline',
                stage: 'StatusCheck',
                error: 'NotFoundError',
                message: 'Project not found',
                timestamp: new Date().toISOString()
            });
        }
        
        return res.json({
            success: true,
            ...status
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    generate,
    getStatus
};
