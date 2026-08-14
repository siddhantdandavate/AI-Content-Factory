const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const config = require('../config/config');
const { generateProject } = require('../engines/pipeline');
const projectStatus = require('../utils/projectStatus');
const Logger = require('../utils/logger');
const { ProjectNotFoundError, InvalidInputError, AppError, ERROR_CODES } = require('../utils/errors');
const logger = new Logger('ProjectController');

function isValidProjectId(projectId) {
    if (!projectId || typeof projectId !== 'string') return false;
    return /^project_[a-zA-Z0-9_\-]+$/.test(projectId);
}

function getProjectPath(projectId) {
    if (!isValidProjectId(projectId)) {
        throw new Error('Invalid project ID');
    }
    return path.join(config.OUTPUT_PATH, 'projects', projectId);
}

async function generate(req, res, next) {
    try {
        const { topic } = req.body;
        if (!topic) {
            throw new InvalidInputError('Missing topic');
        }
        const response = await generateProject(topic);
        return res.json(response);
    } catch (error) {
        logger.error('Unhandled Pipeline Error', error);
        next(error);
    }
}

async function getStatus(req, res, next) {
    try {
        const { projectId } = req.params;
        if (!isValidProjectId(projectId)) throw new InvalidInputError('Invalid project ID');

        let status = projectStatus.getProjectStatus(projectId);
        
        if (!status) {
            try {
                const projPath = getProjectPath(projectId);
                const manifest = JSON.parse(await fs.readFile(path.join(projPath, 'manifest.json'), 'utf-8'));
                const isComplete = manifest.completedStages && manifest.completedStages.includes('SEO');
                const isFailed = manifest.failedStages && manifest.failedStages.length > 0;
                
                let resolvedStatus = projectStatus.PROJECT_STATES?.COMPLETED || 'COMPLETED';
                if (!isComplete) {
                    resolvedStatus = isFailed ? (projectStatus.PROJECT_STATES?.FAILED || 'FAILED') : (projectStatus.PROJECT_STATES?.PAUSED || 'PAUSED');
                }
                
                status = {
                    projectId,
                    status: resolvedStatus,
                    stage: isComplete ? 'DONE' : (manifest.completedStages[manifest.completedStages.length - 1] || 'INITIALIZING'),
                    percentage: isComplete ? 100 : (isFailed ? 0 : 50), // Rough approximation if not running
                    completedStages: manifest.completedStages || [],
                    failedStages: manifest.failedStages || [],
                    error: null
                };
            } catch (e) {
                throw new ProjectNotFoundError();
            }
        }
        
        return res.json({ success: true, ...status });
    } catch (error) {
        next(error);
    }
}

async function listProjects(req, res, next) {
    try {
        const projectsDir = path.join(config.OUTPUT_PATH, 'projects');
        let dirs;
        try {
            dirs = await fs.readdir(projectsDir, { withFileTypes: true });
        } catch (e) {
            dirs = [];
        }

        const projects = [];
        for (const dir of dirs) {
            if (dir.isDirectory() && isValidProjectId(dir.name)) {
                try {
                    const manifestPath = path.join(projectsDir, dir.name, 'manifest.json');
                    const metaPath = path.join(projectsDir, dir.name, 'metadata', 'metadata.json');
                    
                    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
                    let metadata = {};
                    try { metadata = JSON.parse(await fs.readFile(metaPath, 'utf-8')); } catch (e) {}

                    let publishingStatus = 'UNPUBLISHED';
                    try {
                        const pubPath = path.join(projectsDir, dir.name, 'publishing', 'publish.json');
                        const pubData = JSON.parse(await fs.readFile(pubPath, 'utf-8'));
                        publishingStatus = pubData.published ? 'PUBLISHED' : 'PUBLISHING_FAILED';
                    } catch (e) {}

                    projects.push({
                        projectId: dir.name,
                        topic: metadata.topic || 'Unknown',
                        createdAt: manifest.createdAt || null,
                        completedStages: manifest.completedStages || [],
                        publishingStatus
                    });
                } catch (e) {}
            }
        }

        projects.sort((a, b) => b.projectId.localeCompare(a.projectId));

        return res.json({ success: true, data: projects });
    } catch (error) {
        next(error);
    }
}

async function getProject(req, res, next) {
    try {
        const { projectId } = req.params;
        if (!isValidProjectId(projectId)) throw new InvalidInputError('Invalid project ID');
        const projPath = getProjectPath(projectId);
        
        let manifest;
        try {
            manifest = JSON.parse(await fs.readFile(path.join(projPath, 'manifest.json'), 'utf-8'));
        } catch (e) {
            throw new ProjectNotFoundError();
        }
        
        let metadata = {};
        try { metadata = JSON.parse(await fs.readFile(path.join(projPath, 'metadata', 'metadata.json'), 'utf-8')); } catch (e) {}

        let seo = {};
        try { seo = JSON.parse(await fs.readFile(path.join(projPath, 'seo', 'metadata.json'), 'utf-8')); } catch (e) {}

        let publish = null;
        try { publish = JSON.parse(await fs.readFile(path.join(projPath, 'publishing', 'publish.json'), 'utf-8')); } catch (e) {}

        return res.json({
            success: true,
            data: { manifest, metadata, seo, publish }
        });
    } catch (error) {
        next(error);
    }
}

async function createProject(req, res, next) {
    try {
        logger.info('CREATE_PROJECT_START');
        const { topic } = req.body;
        if (!topic) throw new InvalidInputError('Missing topic');

        const now = new Date();
        const timestampStr = now.getFullYear().toString() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') + '_' +
            String(now.getHours()).padStart(2, '0') +
            String(now.getMinutes()).padStart(2, '0') +
            String(now.getSeconds()).padStart(2, '0');
        const projectId = `project_${timestampStr}`;
        logger.info('PROJECT_ID_CREATED', { projectId });

        const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
        logger.info('PROJECT_DIRECTORY_TARGET', { projectDir });
        const dirs = [
            'script', 'scene', 'images', 'voice', 'video', 'subtitles', 'thumbnail', 'metadata', 'seo', 'publishing', 'logs'
        ];
        
        for (const dir of dirs) {
            await fs.mkdir(path.join(projectDir, dir), { recursive: true });
        }
        logger.info('SUBDIRECTORIES_CREATED');

        const metadata = {
            projectId,
            topic,
            createdAt: now.toISOString(),
            version: config.VERSION,
            paths: { projectDir }
        };
        
        const manifest = {
            projectId,
            version: config.VERSION,
            createdAt: now.toISOString(),
            completedStages: [],
            failedStages: [],
            resumeSupported: true
        };

        await fs.writeFile(path.join(projectDir, 'metadata', 'metadata.json'), JSON.stringify(metadata, null, 4), 'utf-8');
        logger.info('METADATA_WRITTEN');
        
        await fs.writeFile(path.join(projectDir, 'manifest.json'), JSON.stringify(manifest, null, 4), 'utf-8');
        logger.info('MANIFEST_WRITTEN');
        
        projectStatus.initProject(projectId);
        logger.info('PROJECT_STATUS_INITIALIZED');

        logger.info('CREATE_PROJECT_COMPLETE');
        return res.json({ success: true, projectId, topic });
    } catch (error) {
        logger.error('CREATE_PROJECT_FAILED', { error: error.message });
        next(error);
    }
}

async function generateAsync(req, res, next) {
    try {
        const { projectId } = req.params;
        const { topic } = req.body;
        
        if (!projectId) throw new InvalidInputError('Missing projectId');
        if (!isValidProjectId(projectId)) throw new InvalidInputError('Invalid ID');
        
        projectStatus.initProject(projectId);
        generateProject(topic, projectId).catch(e => {
            logger.error(`Async generation failed for ${projectId}:`, e);
            projectStatus.updateProject(projectId, { status: projectStatus.PROJECT_STATES?.FAILED || 'FAILED', stage: 'FAILED', error: e.message });
        });
        
        return res.json({ success: true, projectId, status: "RUNNING" });
    } catch (error) {
        next(error);
    }
}

async function streamVideo(req, res, next) {
    try {
        const { projectId } = req.params;
        const projPath = getProjectPath(projectId);
        const videoPath = path.join(projPath, 'video', 'final.mp4');

        try {
            await fs.access(videoPath);
        } catch (e) {
            return res.status(404).json({ success: false, error: 'Video not found' });
        }

        const stat = await fs.stat(videoPath);
        const fileSize = stat.size;
        const range = req.headers.range;

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

            if (start >= fileSize) {
                res.status(416).send('Requested range not satisfiable\n' + start + ' >= ' + fileSize);
                return;
            }

            const chunksize = (end - start) + 1;
            const file = fsSync.createReadStream(videoPath, { start, end });
            const head = {
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize,
                'Content-Type': 'video/mp4',
            };

            res.writeHead(206, head);
            file.pipe(res);
        } else {
            const head = {
                'Content-Length': fileSize,
                'Content-Type': 'video/mp4',
            };
            res.writeHead(200, head);
            fsSync.createReadStream(videoPath).pipe(res);
        }
    } catch (error) {
        next(error);
    }
}

async function getThumbnail(req, res, next) {
    try {
        const { projectId } = req.params;
        const thumbPath = path.join(getProjectPath(projectId), 'thumbnail', 'thumbnail.jpg');
        res.sendFile(thumbPath);
    } catch (error) {
        res.status(404).json({ success: false, error: 'Thumbnail not found' });
    }
}

async function getSubtitles(req, res, next) {
    try {
        const { projectId, type } = req.params;
        const ext = type === 'vtt' ? 'vtt' : 'srt';
        const subPath = path.join(getProjectPath(projectId), 'subtitles', `final.${ext}`);
        
        try {
            await fs.access(subPath);
            res.sendFile(subPath);
        } catch (e) {
            if (ext === 'vtt') {
                const srtPath = path.join(getProjectPath(projectId), 'subtitles', 'final.srt');
                const srtContent = await fs.readFile(srtPath, 'utf-8');
                const vttContent = "WEBVTT\n\n" + srtContent.replace(/,/g, '.');
                res.setHeader('Content-Type', 'text/vtt');
                return res.send(vttContent);
            }
            res.status(404).json({ success: false, error: 'Subtitles not found' });
        }
    } catch (error) {
        res.status(404).json({ success: false, error: 'Subtitles not found' });
    }
}

async function updateSeo(req, res, next) {
    try {
        const { projectId } = req.params;
        if (!isValidProjectId(projectId)) throw new InvalidInputError('Invalid project ID');
        
        const payload = req.body;
        
        if (!payload || !payload.primaryTitle) {
            throw new InvalidInputError('Invalid SEO payload');
        }

        const seoDir = path.join(getProjectPath(projectId), 'seo');
        const metaPath = path.join(seoDir, 'metadata.json');
        const tmpPath = path.join(seoDir, 'metadata.json.tmp');

        const safeData = {
            primaryTitle: String(payload.primaryTitle || '').trim().substring(0, 100),
            description: String(payload.description || '').trim(),
            shortDescription: String(payload.shortDescription || '').trim().substring(0, 160),
            keywords: Array.isArray(payload.keywords) ? [...new Set(payload.keywords)].filter(Boolean) : [],
            tags: Array.isArray(payload.tags) ? [...new Set(payload.tags)].filter(Boolean) : [],
            hashtags: Array.isArray(payload.hashtags) ? [...new Set(payload.hashtags)].filter(Boolean) : [],
            category: String(payload.category || 'Entertainment'),
            seoScore: typeof payload.seoScore === 'number' ? payload.seoScore : 50,
            inputSignature: payload.inputSignature
        };
        
        if (safeData.inputSignature) {
            safeData.inputSignature = safeData.inputSignature + "_edited_" + Date.now();
        }

        await fs.mkdir(seoDir, { recursive: true });
        await fs.writeFile(tmpPath, JSON.stringify(safeData, null, 4), 'utf-8');
        await fs.rename(tmpPath, metaPath);

        return res.json({ success: true, data: safeData });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    generate,
    getStatus,
    listProjects,
    getProject,
    createProject,
    generateAsync,
    streamVideo,
    getThumbnail,
    getSubtitles,
    updateSeo
};
