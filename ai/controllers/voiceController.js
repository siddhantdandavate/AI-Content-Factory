/**
 * Voice Controller
 * Handles Express HTTP requests for voice generation.
 * Contains no business logic; simply delegates to the voice engine.
 */

const voiceEngine = require('../engines/voice');

/**
 * Express handler for POST /generate-voice
 * 
 * @param {import('express').Request} req - Express request object.
 * @param {import('express').Response} res - Express response object.
 * @param {import('express').NextFunction} next - Express next middleware function.
 */
async function generate(req, res, next) {
    try {
        const { text } = req.body;
        
        if (!text) {
            return res.status(400).json({
                success: false,
                engine: 'Voice',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'Text is required.',
                timestamp: new Date().toISOString()
            });
        }

        const voiceData = await voiceEngine.generateVoice(text);

        res.json(voiceData);
    } catch (error) {
        // Handle specific known errors for graceful response
        if (error.message === "Python Voice Server is not running.") {
            return res.status(503).json({
                success: false,
                engine: 'Voice',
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
