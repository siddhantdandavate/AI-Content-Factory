/**
 * Video Controller
 * Handles Express HTTP requests for video generation and status checking.
 */

const videoEngine = require('../engines/video');
const videoJobs = require('../utils/videoJobs');

/**
 * Express handler for POST /generate-video
 */
async function generate(req, res, next) {
    try {
        const { projectId } = req.body;
        
        if (!projectId) {
            return res.status(400).json({
                success: false,
                engine: 'Video',
                stage: 'Validation',
                error: 'ValidationError',
                message: 'projectId is required.',
                timestamp: new Date().toISOString()
            });
        }

        const result = await videoEngine.generateVideo(projectId);

        res.json({
            success: true,
            projectId: projectId,
            jobId: result.jobId,
            status: result.status
        });
    } catch (error) {
        next(error);
    }
}

/**
 * Express handler for GET /render-status/:jobId
 */
async function getStatus(req, res, next) {
    try {
        const { jobId } = req.params;
        
        const job = videoJobs.getJob(jobId);
        
        if (!job) {
            return res.status(404).json({
                success: false,
                engine: 'Video',
                stage: 'Status Check',
                error: 'NotFoundError',
                message: `Job ${jobId} not found.`,
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            success: true,
            status: job.status,
            currentScene: job.currentScene,
            progress: job.progress,
            elapsed: job.elapsed,
            remaining: job.remaining
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    generate,
    getStatus
};
