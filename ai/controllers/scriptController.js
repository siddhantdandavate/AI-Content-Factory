/**
 * Script Controller
 * Handles Express HTTP requests for script generation.
 * Contains no business logic; simply delegates to the script engine.
 */

const scriptEngine = require('../engines/script');

/**
 * Express handler for POST /generate-script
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
                engine: 'Script',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'Topic is required.',
                timestamp: new Date().toISOString()
            });
        }

        const scriptData = await scriptEngine.generateScript(topic);

        res.json(scriptData);
    } catch (error) {
        // Pass error to the global error handler
        next(error);
    }
}

module.exports = {
    generate
};
