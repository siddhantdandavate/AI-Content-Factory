const config = require('../config/config');

const statuses = new Map();

/**
 * Periodically cleans up old projects to prevent memory leaks.
 */
setInterval(() => {
    const now = Date.now();
    const retentionMs = config.STATUS_RETENTION_HOURS * 60 * 60 * 1000;
    
    for (const [projectId, projectData] of statuses.entries()) {
        if (projectData.status === 'Completed' || projectData.status.startsWith('Failed')) {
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
        status: 'Starting',
        currentStage: 'Initializing',
        progress: 0,
        startedAt: Date.now(),
        estimatedCompletion: null,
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
    initProject,
    updateProject,
    getProjectStatus
};
