/**
 * Abstract Base Provider for Publishing Platforms
 */
class BaseProvider {
    constructor(job, logger) {
        this.job = job;
        this.logger = logger;
    }

    /**
     * Authenticate with the platform
     * @returns {Promise<boolean>}
     */
    async authenticate() {
        throw new Error("Not implemented");
    }

    /**
     * Validate platform-specific requirements before upload
     * @param {Object} contentPackage
     * @returns {Promise<void>}
     */
    async validate(contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Upload the main video file
     * @param {Object} contentPackage
     * @returns {Promise<string>} The remote video ID
     */
    async uploadVideo(contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Upload the thumbnail for the video
     * @param {string} remoteId 
     * @param {Object} contentPackage 
     */
    async uploadThumbnail(remoteId, contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Upload subtitles/captions for the video
     * @param {string} remoteId 
     * @param {Object} contentPackage 
     */
    async uploadSubtitles(remoteId, contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Apply metadata (title, description, tags, privacy, etc)
     * @param {string} remoteId 
     * @param {Object} contentPackage 
     */
    async applyMetadata(remoteId, contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Verify that the remote asset matches the intended state
     * @param {string} remoteId 
     * @param {Object} contentPackage 
     * @returns {Promise<boolean>}
     */
    async verify(remoteId, contentPackage) {
        throw new Error("Not implemented");
    }

    /**
     * Cancel an ongoing operation
     */
    async cancel() {
        // Optional override
    }
}

module.exports = BaseProvider;
