const crypto = require('crypto');

// In-memory job store
const jobs = new Map();

/**
 * Valid Publishing Job Statuses
 */
const STATUSES = {
    QUEUED: 'QUEUED',
    VALIDATING: 'VALIDATING',
    AUTHENTICATING: 'AUTHENTICATING',
    UPLOADING: 'UPLOADING',
    PROCESSING: 'PROCESSING',
    UPLOADING_THUMBNAIL: 'UPLOADING_THUMBNAIL',
    UPLOADING_SUBTITLES: 'UPLOADING_SUBTITLES',
    APPLYING_METADATA: 'APPLYING_METADATA',
    VERIFYING: 'VERIFYING',
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
    CANCELLED: 'CANCELLED'
};

function createJob(projectId, platform) {
    const jobId = crypto.randomUUID();
    const job = {
        jobId,
        projectId,
        platform,
        status: STATUSES.QUEUED,
        stage: 'Initialization',
        percentage: 0,
        bytesUploaded: 0,
        totalBytes: 0,
        uploadSpeed: 0, // bytes per second
        elapsed: 0, // ms
        remaining: 0, // ms
        retryCount: 0,
        remoteId: null,
        error: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        _abortController: new AbortController()
    };
    jobs.set(jobId, job);
    return job;
}

function updateJob(jobId, updates) {
    const job = jobs.get(jobId);
    if (!job) return null;
    
    Object.assign(job, updates);
    job.updatedAt = new Date().toISOString();
    return job;
}

function getJob(jobId) {
    const job = jobs.get(jobId);
    if (!job) return null;
    
    // Return a clone omitting the internal abort controller
    const { _abortController, ...safeJob } = job;
    return safeJob;
}

function cancelJob(jobId) {
    const job = jobs.get(jobId);
    if (!job) return false;
    
    if (job.status !== STATUSES.COMPLETED && job.status !== STATUSES.FAILED && job.status !== STATUSES.CANCELLED) {
        job._abortController.abort(new Error("Job cancelled by user"));
        job.status = STATUSES.CANCELLED;
        job.stage = 'Cancellation Requested';
        job.updatedAt = new Date().toISOString();
        return true;
    }
    return false;
}

function getAbortSignal(jobId) {
    const job = jobs.get(jobId);
    return job ? job._abortController.signal : null;
}

module.exports = {
    STATUSES,
    createJob,
    updateJob,
    getJob,
    cancelJob,
    getAbortSignal
};
