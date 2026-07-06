/**
 * Image Controller
 * Handles Express HTTP requests for image generation.
 * Contains no business logic; simply delegates to the image engine.
 */

const imageEngine = require('../engines/image');

/**
 * Express handler for POST /generate-image
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { prompt } = req.body;
        
        if (!prompt) {
            return res.status(400).json({
                success: false,
                engine: 'Image',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'Prompt is required.',
                timestamp: new Date().toISOString()
            });
        }

        const imageData = await imageEngine.generateImage(prompt);

        res.json(imageData);
    } catch (error) {
        // Handle specific known errors for graceful response
        if (error.message === "ComfyUI is not running." || error.message.includes("workflow.json not found")) {
            return res.status(503).json({
                success: false,
                engine: 'Image',
                stage: 'Execution',
                error: 'ServiceUnavailable',
                message: error.message,
                timestamp: new Date().toISOString()
            });
        }
        
        // Pass other unknown errors to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};
