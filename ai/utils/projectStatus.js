const config = require('../config/config');

const PROJECT_STATES = {
    CREATED: 'CREATED',
    QUEUED: 'QUEUED',
    RUNNING: 'RUNNING',
    PAUSED: 'PAUSED',
    FAILED: 'FAILED',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED'
};

const PIPELINE_STAGES = {
    SCRIPT: 'SCRIPT',
    SCENE: 'SCENE',
    IMAGE: 'IMAGE',
    VOICE: 'VOICE',
    TIMELINE: 'TIMELINE',
    VIDEO: 'VIDEO',
    SUBTITLE: 'SUBTITLE',
    THUMBNAIL: 'THUMBNAIL',
    SEO: 'SEO',
    DONE: 'DONE',
    INITIALIZING: 'INITIALIZING'
};

const statuses = new Map();

/**
 * Periodically cleans up old projects to prevent memory leaks.
 */
setInterval(() => {
    const now = Date.now();
    const retentionMs = config.STATUS_RETENTION_HOURS * 60 * 60 * 1000;
    
    for (const [projectId, projectData] of statuses.entries()) {
        if (projectData.status === PROJECT_STATES.COMPLETED || projectData.status === PROJECT_STATES.FAILED || projectData.status === PROJECT_STATES.CANCELLED) {
            const timeSinceStart = now - projectData.startedAt;
            if (timeSinceStart > retentionMs) {
                statuses.delete(projectId);
            }
        }
    }
}, 60 * 60 * 1000); // Check every hour

/**
 * Initialize a new project status.
 * @param {string} projectId - The unique identifier for the project.
 */
function initProject(projectId) {
    statuses.set(projectId, {
        projectId,
        status: PROJECT_STATES.CREATED,
        stage: PIPELINE_STAGES.INITIALIZING,
        percentage: 0,
        progress: 0, // backwards compatibility
        error: null,
        retryable: true,
        duration: 0,
        startedAt: Date.now(),
        completedAt: null,
        completedStages: [],
        failedStages: []
    });
}

/**
 * Update project status.
 * @param {string} projectId - The unique identifier for the project.
 * @param {Object} updateData - Key-value pairs to merge into the status object.
 */
function updateProject(projectId, updateData) {
    if (statuses.has(projectId)) {
        const current = statuses.get(projectId);
        
        // Backwards compatibility mappings
        if (updateData.currentStage) updateData.stage = updateData.currentStage;
        if (updateData.progress !== undefined) updateData.percentage = updateData.progress;
        
        statuses.set(projectId, { ...current, ...updateData });
    }
}

/**
 * Get project status.
 * @param {string} projectId - The unique identifier for the project.
 * @returns {Object|null} The current status of the project, or null if not found.
 */
function getProjectStatus(projectId) {
    return statuses.get(projectId) || null;
}

module.exports = {
    PROJECT_STATES,
    PIPELINE_STAGES,
    initProject,
    updateProject,
    getProjectStatus
};
