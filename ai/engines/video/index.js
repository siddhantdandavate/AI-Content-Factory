/**
 * FFmpeg Video Rendering Engine
 * Reads timeline.json and builds final.mp4 using a robust 3-stage pipeline.
 */

const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const videoJobs = require('../../utils/videoJobs');
const { getCameraEffect } = require('./cameraEffects');
const { getTransitionEffect } = require('./transitionEffects');

/**
 * Executes a shell command using child_process.spawn wrapped in a Promise.
 */
function runCommand(command, args, logger, onProgress) {
    return new Promise((resolve, reject) => {
        const proc = spawn(command, args);
        let errorOutput = '';
        
        proc.stderr.on('data', (data) => {
            const str = data.toString();
            errorOutput += str;
            // Parse time=00:00:00.00 to send progress
            if (onProgress && str.includes('time=')) {
                const match = str.match(/time=(\d{2}:\d{2}:\d{2}\.\d{2})/);
                if (match) {
                    onProgress(match[1]);
                }
            }
        });

        proc.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`Command ${command} failed with exit code ${code}. Output: ${errorOutput}`));
            } else {
                resolve();
            }
        });

        proc.on('error', (err) => {
            reject(err);
        });
    });
}

/**
 * Probes a file to ensure it exists and extracts metadata.
 */
async function ffprobe(filePath) {
    try {
        await fs.access(filePath);
    } catch {
        throw new Error(`File does not exist: ${filePath}`);
    }

    return new Promise((resolve, reject) => {
        const proc = spawn('ffprobe', [
            '-v', 'error',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            filePath
        ]);

        let output = '';
        proc.stdout.on('data', (data) => output += data.toString());
        
        proc.on('close', (code) => {
            if (code !== 0) reject(new Error(`ffprobe failed on ${filePath}`));
            else resolve(JSON.parse(output));
        });
    });
}

/**
 * Validates images before rendering.
 */
async function validateImages(timeline, projectDir, logger) {
    logger.info('Validating assets via ffprobe...');
    for (const scene of timeline.scenes) {
        if (scene.asset.type === 'image') {
            const fullPath = path.join(projectDir, scene.asset.path);
            const probe = await ffprobe(fullPath);
            const videoStream = probe.streams.find(s => s.codec_type === 'video');
            if (!videoStream) {
                throw new Error(`Invalid image format for ${scene.asset.path}`);
            }
            if (videoStream.width < 100 || videoStream.height < 100) {
                throw new Error(`Resolution too low for ${scene.asset.path}`);
            }
        }
    }
}

/**
 * Main rendering loop designed for asynchronous background processing.
 */
async function renderVideoBackground(jobId, projectId) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const renderDir = path.join(projectDir, 'render');
    const videoDir = path.join(projectDir, 'video');
    const logger = new Logger('Video', path.join(projectDir, 'logs'), 'render.log');
    
    try {
        const renderStartTime = Date.now();
        await fs.mkdir(renderDir, { recursive: true });
        await fs.mkdir(videoDir, { recursive: true });

        videoJobs.updateJob(jobId, { status: 'Loading Timeline' });
        logger.info('Loading timeline.json');
        
        const timelinePath = path.join(projectDir, 'timeline', 'timeline.json');
        const timeline = JSON.parse(await fs.readFile(timelinePath, 'utf-8'));

        await validateImages(timeline, projectDir, logger);

        // STAGE 1: Render individual scenes
        videoJobs.updateJob(jobId, { status: 'Rendering Scenes', progress: 10 });
        logger.block('STAGE 1: RENDERING SCENES', { count: timeline.scenes.length });

        const sceneFiles = [];
        
        for (let i = 0; i < timeline.scenes.length; i++) {
            const scene = timeline.scenes[i];
            videoJobs.updateJob(jobId, { currentScene: scene.scene });
            
            const isLastScene = i === timeline.scenes.length - 1;
            const transitionDuration = (!isLastScene && scene.transition && scene.transition.type !== 'cut') ? scene.transition.duration : 0;
            const renderDuration = scene.duration + transitionDuration;
            
            const inputPath = path.join(projectDir, scene.asset.path);
            const outputPath = path.join(renderDir, `scene_${scene.scene.toString().padStart(3, '0')}.mp4`);
            
            // Build filter
            const filter = getCameraEffect(
                scene.camera.type,
                scene.camera.strength,
                timeline.fps,
                renderDuration,
                timeline.resolution.width,
                timeline.resolution.height
            );

            const args = [
                '-y',
                '-loop', '1',
                '-framerate', String(timeline.fps),
                '-i', inputPath,
                '-t', renderDuration.toString(),
                '-vf', filter,
                '-c:v', config.VIDEO_PRESET === 'libx264' ? 'libx264' : 'libx264',
                '-preset', config.VIDEO_PRESET,
                '-crf', config.VIDEO_CRF.toString(),
                '-pix_fmt', 'yuv420p',
                '-r', String(timeline.fps),
                '-video_track_timescale', '30000',
                outputPath
            ];

            logger.info(`Rendering Scene ${scene.scene} (${renderDuration}s)`);
            await runCommand('ffmpeg', args, logger, (timeStr) => {
                // Approximate progress logic could go here
            });
            
            sceneFiles.push({
                path: outputPath,
                duration: renderDuration,
                transition: scene.transition
            });
            
            videoJobs.updateJob(jobId, { progress: 10 + (40 * ((i + 1) / timeline.scenes.length)) });
        }

        // STAGE 2: Concatenate Scenes
        videoJobs.updateJob(jobId, { status: 'Concatenating Scenes', progress: 50 });
        logger.block('STAGE 2: CONCATENATION');
        
        const timelineVideoPath = path.join(renderDir, 'timeline_video.mp4');
        
        // Check if we need xfade
        const hasTransitions = sceneFiles.some(s => s.transition && s.transition.type !== 'cut' && s.transition.duration > 0);
        
        if (hasTransitions) {
            // Build complex filter for xfade
            let filterComplex = '';
            const inputs = [];
            
            for (let i = 0; i < sceneFiles.length; i++) {
                inputs.push('-i');
                inputs.push(sceneFiles[i].path);
            }

            let lastOutput = '[0:v]';
            let currentOffset = 0;

            for (let i = 0; i < sceneFiles.length - 1; i++) {
                const currentScene = sceneFiles[i];
                const transitionType = getTransitionEffect(currentScene.transition.type);
                const transitionDuration = currentScene.transition.duration;
                
                // Offset is the absolute time on the timeline where this scene ends (excluding transition)
                currentOffset += currentScene.duration - transitionDuration;
                
                const nextInput = `[${i + 1}:v]`;
                const outLabel = `[v${i + 1}]`;
                
                filterComplex += `${lastOutput}${nextInput}xfade=transition=${transitionType}:duration=${transitionDuration}:offset=${currentOffset}${outLabel};`;
                lastOutput = outLabel;
            }

            // Remove trailing semicolon
            filterComplex = filterComplex.slice(0, -1);
            
            const filterScriptPath = path.join(renderDir, 'filter_complex.txt');
            await fs.writeFile(filterScriptPath, filterComplex, 'utf-8');
            
            const args = [
                '-y',
                ...inputs,
                '-filter_complex_script', filterScriptPath,
                '-map', lastOutput,
                '-c:v', 'libx264',
                '-preset', config.VIDEO_PRESET,
                '-crf', config.VIDEO_CRF.toString(),
                '-pix_fmt', 'yuv420p',
                timelineVideoPath
            ];
            
            logger.info(`Applying xfade transitions...`);
            await runCommand('ffmpeg', args, logger);
            
        } else {
            // Simple concat demuxer if no transitions
            const concatFilePath = path.join(renderDir, 'concat.txt');
            let concatContent = '';
            for (const sf of sceneFiles) {
                // Must be absolute path with forward slashes for ffmpeg concat
                const safePath = sf.path.replace(/\\/g, '/');
                concatContent += `file '${safePath}'\n`;
            }
            await fs.writeFile(concatFilePath, concatContent, 'utf-8');
            
            const args = [
                '-y',
                '-f', 'concat',
                '-safe', '0',
                '-i', concatFilePath,
                '-c', 'copy',
                timelineVideoPath
            ];
            logger.info(`Applying simple concat...`);
            await runCommand('ffmpeg', args, logger);
        }

        videoJobs.updateJob(jobId, { progress: 80 });

        // STAGE 3: Audio Mix
        videoJobs.updateJob(jobId, { status: 'Synchronizing Audio', progress: 80 });
        logger.block('STAGE 3: AUDIO MIX');

        const finalVideoPath = path.join(videoDir, 'final.mp4');
        const voicePath = path.join(projectDir, timeline.scenes[0].voice.path); // Assuming voice_full.wav for now
        
        const mixArgs = [
            '-y',
            '-i', timelineVideoPath,
            '-i', voicePath,
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-ar', '44100',
            '-shortest', // Ensure video stops exactly when audio stops
            finalVideoPath
        ];
        
        await runCommand('ffmpeg', mixArgs, logger);
        videoJobs.updateJob(jobId, { progress: 95 });

        // POST RENDER VALIDATION
        logger.info('Validating final render...');
        const probe = await ffprobe(finalVideoPath);
        
        // Update metadata.json
        const metadataPath = path.join(projectDir, 'metadata', 'metadata.json');
        const metadata = JSON.parse(await fs.readFile(metadataPath, 'utf-8'));
        
        const stat = await fs.stat(finalVideoPath);
        
        const renderTimeMs = Date.now() - renderStartTime;
        
        metadata.video = {
            path: `video/final.mp4`,
            duration: timeline.totalDuration,
            resolution: timeline.resolution,
            fps: timeline.fps,
            codec: 'libx264',
            renderTime: renderTimeMs,
            size: stat.size
        };
        
        metadata.renderEngine = 'FFmpeg';
        metadata.renderSettings = {
            width: config.VIDEO_WIDTH,
            height: config.VIDEO_HEIGHT,
            fps: config.VIDEO_FPS,
            crf: config.VIDEO_CRF,
            preset: config.VIDEO_PRESET
        };
        
        await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 4), 'utf-8');

        // COMPLETE
        logger.block('VIDEO COMPLETE', {
            Project: projectId,
            RenderTime: `${renderTimeMs}ms`,
            Output: finalVideoPath
        });
        
        videoJobs.updateJob(jobId, { 
            status: 'Completed', 
            progress: 100, 
            outputPath: finalVideoPath 
        });
        
    } catch (error) {
        logger.error('Render Failed', error);
        videoJobs.updateJob(jobId, { 
            status: 'Failed',
            errors: [error.message]
        });
    }
}

/**
 * Triggers video generation asynchronously.
 */
async function generateVideo(projectId) {
    const jobId = videoJobs.createJob(projectId);
    
    // Fire and forget background generation
    renderVideoBackground(jobId, projectId);
    
    return {
        jobId,
        status: 'Rendering Started'
    };
}

module.exports = {
    generateVideo
};
