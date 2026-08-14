const BaseProvider = require('./base.provider');
const { updateJob, getAbortSignal } = require('../../utils/publishingJobs');

class MockProvider extends BaseProvider {
    async authenticate() {
        this.logger.info("MOCK: Authenticating...");
        await this._delay(500);
        return true;
    }

    async validate(contentPackage) {
        this.logger.info("MOCK: Validating content package...");
        if (!contentPackage.metadata.primaryTitle) {
            throw { code: 'PUBLISHING_METADATA_INVALID', message: 'Missing primaryTitle' };
        }
        await this._delay(100);
    }

    async uploadVideo(contentPackage) {
        this.logger.info("MOCK: Starting video upload...");
        const signal = getAbortSignal(this.job.jobId);
        
        const totalBytes = 10 * 1024 * 1024; // 10MB mock
        updateJob(this.job.jobId, { totalBytes, bytesUploaded: 0 });
        
        let uploaded = this.job.bytesUploaded || 0;
        const chunkSize = 1024 * 1024;
        
        while (uploaded < totalBytes) {
            if (signal && signal.aborted) throw { code: 'PUBLISHING_CANCELLED', message: 'Upload cancelled' };
            
            await this._delay(100); // Simulate network
            uploaded += chunkSize;
            if (uploaded > totalBytes) uploaded = totalBytes;
            
            updateJob(this.job.jobId, {
                bytesUploaded: uploaded,
                percentage: Math.round((uploaded / totalBytes) * 100),
                uploadSpeed: chunkSize * 10 // Mock speed
            });
            this.logger.info(`MOCK: Uploading video... ${Math.round((uploaded/totalBytes)*100)}%`);
        }
        
        return "mock_video_id_123";
    }

    async uploadThumbnail(remoteId, contentPackage) {
        this.logger.info(`MOCK: Uploading thumbnail for ${remoteId}...`);
        await this._delay(300);
    }

    async uploadSubtitles(remoteId, contentPackage) {
        this.logger.info(`MOCK: Uploading subtitles for ${remoteId}...`);
        await this._delay(300);
    }

    async applyMetadata(remoteId, contentPackage) {
        this.logger.info(`MOCK: Applying metadata for ${remoteId}...`);
        await this._delay(200);
    }

    async verify(remoteId, contentPackage) {
        this.logger.info(`MOCK: Verifying remote asset ${remoteId}...`);
        await this._delay(100);
        return true;
    }

    _delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

module.exports = MockProvider;
