/**
 * Video Jobs Manager
 * Maintains state for asynchronous video rendering jobs.
 */

// In-memory store for active jobs
const jobs = new Map();

/**
 * Creates a new video render job.
 * @param {string} projectId - The associated project ID
 * @returns {string} The job ID
 */
function createJob(projectId) {
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    jobs.set(jobId, {
        jobId,
        projectId,
        status: 'running',
        stage: 'init',
        scene: null,
        percentage: 0,
        elapsed: 0,
        remaining: null,
        fps: 0,
        framesEncoded: 0,
        startTime: Date.now(),
        outputPath: null,
        errors: []
    });
    return jobId;
}

/**
 * Updates an existing job.
 * @param {string} jobId - The job ID
 * @param {Object} updates - The fields to update
 */
function updateJob(jobId, updates) {
    if (jobs.has(jobId)) {
        const job = jobs.get(jobId);
        Object.assign(job, updates);
        job.elapsed = Math.round((Date.now() - job.startTime) / 1000);
        jobs.set(jobId, job);
    }
}

/**
 * Gets the current status of a job.
 * @param {string} jobId - The job ID
 * @returns {Object|null} The job object or null if not found
 */
function getJob(jobId) {
    if (jobs.has(jobId)) {
        const job = jobs.get(jobId);
        job.elapsed = Math.round((Date.now() - job.startTime) / 1000);
        return job;
    }
    return null;
}

module.exports = {
    createJob,
    updateJob,
    getJob
};
