const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const media = require('../../utils/media');
const { STATUSES, createJob, updateJob } = require('../../utils/publishingJobs');
const { AppError, PublishingError, ERROR_CODES } = require('../../utils/errors');

const MockProvider = require('../../providers/publishing/mock.provider');
const YouTubeProvider = require('../../providers/publishing/youtube.provider');

class PublishingEngine {
    constructor(projectId) {
        this.projectId = projectId;
        this.projectDir = path.join(config.OUTPUT_PATH, projectId);
        this.publishingDir = path.join(this.projectDir, 'publishing');
        this.logger = new Logger(`PublishingEngine:${projectId}`);
        
        if (!fs.existsSync(this.publishingDir)) {
            fs.mkdirSync(this.publishingDir, { recursive: true });
        }
    }

    async publish(options = {}) {
        const { platform = 'youtube', privacy = config.YOUTUBE_DEFAULT_PRIVACY, publishAt = null, dryRun = false } = options;
        const job = createJob(this.projectId, platform);
        
        try {
            this.logger.info(`Starting publishing process for platform: ${platform}, dryRun: ${dryRun}`);
            updateJob(job.jobId, { status: STATUSES.VALIDATING, stage: 'loadContentPackage' });

            // 1. loadContentPackage
            const contentPackage = await this.loadContentPackage();

            // 2 & 3. validatePublishingAssets & validateMetadata
            await this.validatePublishingAssets(contentPackage);
            await this.validateMetadata(contentPackage);
            
            // Calculate Idempotency Signature
            const inputSignature = this.calculateInputSignature(contentPackage);

            // Check if already published
            const existingPublish = this.checkIdempotency(inputSignature);
            if (existingPublish && existingPublish.status === 'COMPLETED' && !dryRun) {
                this.logger.info("Content package already published successfully.");
                updateJob(job.jobId, { status: STATUSES.COMPLETED, stage: 'Idempotency Check' });
                return { success: true, message: 'PUBLISHING_ALREADY_EXISTS', publishRecord: existingPublish };
            }

            // Read resume state if any
            let publishState = this.loadPublishState() || {
                schemaVersion: 1,
                projectId: this.projectId,
                platform,
                status: 'QUEUED',
                remoteId: null,
                inputSignature,
                privacy,
                publishAt,
                thumbnailUploaded: false,
                subtitlesUploaded: false,
                metadataApplied: false,
                verified: false
            };

            if (dryRun) {
                this.logger.info("DRY RUN: Completed validation successfully. Exiting without upload.");
                return {
                    success: true,
                    dryRun: true,
                    platform,
                    projectId: this.projectId,
                    payload: {
                        title: contentPackage.metadata.primaryTitle,
                        description: contentPackage.metadata.description,
                        tags: contentPackage.metadata.tags,
                        category: contentPackage.metadata.category,
                        privacy,
                        publishAt
                    }
                };
            }

            this.persistPublishState(publishState); // initial save

            // 4. loadProvider
            updateJob(job.jobId, { status: STATUSES.AUTHENTICATING, stage: 'loadProvider' });
            const provider = this.loadProvider(platform, job);
            
            // Validate via provider
            await provider.validate(contentPackage);

            // 5. authenticate
            updateJob(job.jobId, { stage: 'authenticate' });
            await provider.authenticate();

            // 6-7. uploadVideo
            if (!publishState.remoteId) {
                updateJob(job.jobId, { status: STATUSES.UPLOADING, stage: 'uploadVideo' });
                publishState.remoteId = await provider.uploadVideo(contentPackage);
                publishState.status = 'UPLOADING';
                this.persistPublishState(publishState);
            }

            // 8. uploadThumbnail
            if (!publishState.thumbnailUploaded && fs.existsSync(contentPackage.thumbnail)) {
                updateJob(job.jobId, { status: STATUSES.UPLOADING_THUMBNAIL, stage: 'uploadThumbnail' });
                try {
                    await provider.uploadThumbnail(publishState.remoteId, contentPackage);
                    publishState.thumbnailUploaded = true;
                    this.persistPublishState(publishState);
                } catch (e) {
                    this.logger.error("Thumbnail upload failed, but continuing.", e);
                }
            }

            // 9. uploadSubtitles
            if (!publishState.subtitlesUploaded && fs.existsSync(contentPackage.subtitles)) {
                updateJob(job.jobId, { status: STATUSES.UPLOADING_SUBTITLES, stage: 'uploadSubtitles' });
                try {
                    await provider.uploadSubtitles(publishState.remoteId, contentPackage);
                    publishState.subtitlesUploaded = true;
                    this.persistPublishState(publishState);
                } catch (e) {
                    this.logger.error("Subtitle upload failed, but continuing.", e);
                }
            }

            // 10. applyMetadata
            if (!publishState.metadataApplied) {
                updateJob(job.jobId, { status: STATUSES.APPLYING_METADATA, stage: 'applyMetadata' });
                await provider.applyMetadata(publishState.remoteId, contentPackage);
                publishState.metadataApplied = true;
                this.persistPublishState(publishState);
            }

            // 11. verifyPublishedAsset
            if (!publishState.verified) {
                updateJob(job.jobId, { status: STATUSES.VERIFYING, stage: 'verifyPublishedAsset' });
                await provider.verify(publishState.remoteId, contentPackage);
                publishState.verified = true;
                this.persistPublishState(publishState);
            }

            // 12. persistPublishingResult
            publishState.status = 'COMPLETED';
            publishState.completedAt = new Date().toISOString();
            this.persistPublishState(publishState);
            
            updateJob(job.jobId, { status: STATUSES.COMPLETED, stage: 'Done', percentage: 100 });
            
            // 13. updateManifest
            this.updateManifest(publishState);

            // 14. returnResult
            return {
                success: true,
                jobId: job.jobId,
                projectId: this.projectId,
                platform,
                status: publishState.status,
                remoteId: publishState.remoteId
            };

        } catch (error) {
            this.logger.error("Publishing failed:", error);
            updateJob(job.jobId, { 
                status: STATUSES.FAILED, 
                error: {
                    code: error.code || ERROR_CODES.PUBLISHING_FAILED,
                    message: error.message || String(error)
                } 
            });
            if (error instanceof AppError) {
                throw error;
            }
            throw new PublishingError(error.message, false, error);
        }
    }

    async loadContentPackage() {
        const finalVideoPath = path.join(this.projectDir, 'video', 'final.mp4');
        const thumbnailPath = path.join(this.projectDir, 'thumbnail', 'thumbnail.jpg');
        const subtitlesPath = path.join(this.projectDir, 'subtitles', 'final.srt');
        const metadataPath = path.join(this.projectDir, 'seo', 'metadata.json');

        if (!fs.existsSync(metadataPath)) {
            throw new AppError(ERROR_CODES.MISSING_ASSET, 'SEO metadata.json missing.', 400);
        }

        const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));

        return {
            video: finalVideoPath,
            thumbnail: thumbnailPath,
            subtitles: subtitlesPath,
            metadata
        };
    }

    async validatePublishingAssets(contentPackage) {
        if (!fs.existsSync(contentPackage.video)) {
            throw new AppError(ERROR_CODES.MISSING_ASSET, 'final.mp4 is missing.', 400);
        }
        
        try {
            await media.validateVideo(contentPackage.video);
        } catch (e) {
            throw new AppError(ERROR_CODES.INVALID_ASSET, `Invalid video: ${e.message}`, 400);
        }
        
        if (fs.existsSync(contentPackage.thumbnail)) {
            try {
                await media.validateImage(contentPackage.thumbnail);
            } catch (e) {
                throw new AppError(ERROR_CODES.INVALID_ASSET, `Invalid thumbnail: ${e.message}`, 400);
            }
        }
        
        if (fs.existsSync(contentPackage.subtitles)) {
            try {
                media.validateSubtitle(contentPackage.subtitles);
            } catch (e) {
                throw new AppError(ERROR_CODES.INVALID_ASSET, `Invalid subtitle: ${e.message}`, 400);
            }
        }
    }

    async validateMetadata(contentPackage) {
        const { metadata } = contentPackage;
        if (!metadata || typeof metadata !== 'object') {
            throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Metadata is not a valid JSON object', 400);
        }
        if (!metadata.primaryTitle) {
            throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Missing primaryTitle in metadata', 400);
        }
        if (!metadata.description) {
            throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Missing description in metadata', 400);
        }
        if (!metadata.tags || !Array.isArray(metadata.tags)) {
            throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Missing or invalid tags array in metadata', 400);
        }
    }

    loadProvider(platform, job) {
        if (config.AUTH_MODE === 'mock') {
            return new MockProvider(job, this.logger);
        }
        
        if (platform === 'youtube') {
            return new YouTubeProvider(job, this.logger);
        }

        throw new PublishingError(`Platform ${platform} is not supported.`, false);
    }

    calculateInputSignature(contentPackage) {
        const hash = crypto.createHash('sha256');
        
        // Hash video size and mtime for speed (avoiding full file hashing for 100MB+ files)
        const videoStat = fs.statSync(contentPackage.video);
        hash.update(contentPackage.video + videoStat.size + videoStat.mtimeMs);
        
        if (fs.existsSync(contentPackage.thumbnail)) {
            const thumbStat = fs.statSync(contentPackage.thumbnail);
            hash.update(contentPackage.thumbnail + thumbStat.size + thumbStat.mtimeMs);
        }
        
        if (fs.existsSync(contentPackage.subtitles)) {
            const subStat = fs.statSync(contentPackage.subtitles);
            hash.update(contentPackage.subtitles + subStat.size + subStat.mtimeMs);
        }
        
        hash.update(JSON.stringify(contentPackage.metadata));
        
        return hash.digest('hex');
    }

    checkIdempotency(inputSignature) {
        const publishFile = path.join(this.publishingDir, 'publish.json');
        if (fs.existsSync(publishFile)) {
            const state = JSON.parse(fs.readFileSync(publishFile, 'utf8'));
            if (state.inputSignature === inputSignature) {
                return state;
            }
        }
        return null;
    }

    loadPublishState() {
        const publishFile = path.join(this.publishingDir, 'publish.json');
        if (fs.existsSync(publishFile)) {
            return JSON.parse(fs.readFileSync(publishFile, 'utf8'));
        }
        return null;
    }

    persistPublishState(state) {
        const publishFile = path.join(this.publishingDir, 'publish.json');
        const tmpFile = publishFile + '.tmp';
        fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2));
        fs.renameSync(tmpFile, publishFile);
    }

    updateManifest(publishState) {
        const manifestPath = path.join(this.projectDir, 'manifest.json');
        if (fs.existsSync(manifestPath)) {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            manifest.completedStages = manifest.completedStages || [];
            if (!manifest.completedStages.includes('Publishing')) {
                manifest.completedStages.push('Publishing');
            }
            manifest.publishState = publishState;
            fs.writeFileSync(manifestPath + '.tmp', JSON.stringify(manifest, null, 2));
            fs.renameSync(manifestPath + '.tmp', manifestPath);
        }
    }
}

module.exports = PublishingEngine;
