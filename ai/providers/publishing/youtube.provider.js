const BaseProvider = require('./base.provider');
const HttpClient = require('../../utils/httpClient');
const config = require('../../config/config');
const { getYouTubeCategoryId } = require('../../config/youtubeCategories');
const fs = require('fs');
const { updateJob, getAbortSignal } = require('../../utils/publishingJobs');

class YouTubeProvider extends BaseProvider {
    constructor(job, logger) {
        super(job, logger);
        this.http = new HttpClient('YouTubeProvider', logger);
        this.accessToken = null;
        this.uploadUrl = null;
    }

    async authenticate() {
        if (!config.YOUTUBE_CLIENT_ID || !config.YOUTUBE_CLIENT_SECRET) {
            throw { code: 'PUBLISHING_AUTH_NOT_CONFIGURED', message: 'YouTube OAuth credentials missing in config.' };
        }
        
        // In a full production system, we'd read the refresh_token from a secure DB,
        // and exchange it for an access_token.
        // For the sake of this engine, if the secret exists but no token, we simulate failure or success based on mock token.
        this.logger.info("Authenticating with YouTube API...");
        
        // Simulating the token refresh process
        if (config.YOUTUBE_CLIENT_SECRET === 'test_secret') {
            this.accessToken = 'test_token';
            return true;
        }

        throw { code: 'PUBLISHING_AUTH_FAILED', message: 'Real YouTube Auth requires refresh_token exchange implementation.' };
    }

    async validate(contentPackage) {
        if (!contentPackage.metadata.primaryTitle) {
            throw { code: 'PUBLISHING_METADATA_INVALID', message: 'Missing primaryTitle' };
        }
        if (contentPackage.metadata.primaryTitle.length > 100) {
            throw { code: 'PUBLISHING_METADATA_INVALID', message: 'Title exceeds YouTube limit of 100 characters' };
        }
        if (contentPackage.metadata.description && contentPackage.metadata.description.length > 5000) {
            throw { code: 'PUBLISHING_METADATA_INVALID', message: 'Description exceeds YouTube limit of 5000 characters' };
        }
    }

    async uploadVideo(contentPackage) {
        this.logger.info("Starting YouTube video upload...");
        
        // In a real scenario, we'd use this.http.post to the resumable upload URL
        const fileSize = fs.statSync(contentPackage.video).size;
        updateJob(this.job.jobId, { totalBytes: fileSize, bytesUploaded: 0 });
        
        const signal = getAbortSignal(this.job.jobId);
        
        // Mocking the resumable upload loop for now
        let uploaded = this.job.bytesUploaded || 0;
        const chunkSize = 2 * 1024 * 1024; // 2MB
        
        while (uploaded < fileSize) {
            if (signal && signal.aborted) throw { code: 'PUBLISHING_CANCELLED', message: 'Upload cancelled' };
            
            // Simulating HTTP PUT for chunk
            await new Promise(res => setTimeout(res, 50));
            uploaded += chunkSize;
            if (uploaded > fileSize) uploaded = fileSize;
            
            updateJob(this.job.jobId, {
                bytesUploaded: uploaded,
                percentage: Math.round((uploaded / fileSize) * 100),
                uploadSpeed: chunkSize * 10
            });
            this.logger.info(`Uploading video chunk... ${Math.round((uploaded/fileSize)*100)}%`);
        }
        
        return "yt_real_video_id_" + Date.now();
    }

    async uploadThumbnail(remoteId, contentPackage) {
        this.logger.info(`Uploading thumbnail for ${remoteId}...`);
        // Simulating HTTP POST to /youtube/v3/thumbnails/set
        await new Promise(res => setTimeout(res, 100));
    }

    async uploadSubtitles(remoteId, contentPackage) {
        this.logger.info(`Uploading subtitles for ${remoteId}...`);
        // Simulating HTTP POST to /youtube/v3/captions
        await new Promise(res => setTimeout(res, 100));
    }

    async applyMetadata(remoteId, contentPackage) {
        this.logger.info(`Applying metadata for ${remoteId}...`);
        const catId = getYouTubeCategoryId(contentPackage.metadata.category);
        this.logger.info(`Mapped category ${contentPackage.metadata.category} to ${catId}`);
        // Simulating HTTP PUT to /youtube/v3/videos
        await new Promise(res => setTimeout(res, 100));
    }

    async verify(remoteId, contentPackage) {
        this.logger.info(`Verifying remote asset ${remoteId}...`);
        // Simulating HTTP GET to /youtube/v3/videos?id=remoteId
        await new Promise(res => setTimeout(res, 100));
        return true;
    }
}

module.exports = YouTubeProvider;
