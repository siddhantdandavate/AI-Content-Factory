/**
 * Scene Controller
 * Handles Express HTTP requests for scene generation.
 * Contains no business logic; simply delegates to the scene engine.
 */

const sceneEngine = require('../engines/scene');

/**
 * Express handler for POST /generate-scenes
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { script } = req.body;
        
        if (!script) {
            return res.status(400).json({
                success: false,
                engine: 'Scene',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'Script is required.',
                timestamp: new Date().toISOString()
            });
        }

        const scenesData = await sceneEngine.generateScenes(script);

        // scenesData already contains "success": true and the required JSON structure
        res.json(scenesData);
    } catch (error) {
        // Pass error to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};
