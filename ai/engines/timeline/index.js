const path = require('path');
const fs = require('fs').promises;
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const media = require('../../utils/media');

const CAMERA_MOTIONS = [
    'zoom_in',
    'zoom_out',
    'pan_left',
    'pan_right',
    'pan_up',
    'pan_down',
    'dolly_in',
    'dolly_out',
    'none'
];

const TRANSITION_TYPES = [
    { type: 'fade', weight: 40 },
    { type: 'crossfade', weight: 20 },
    { type: 'push', weight: 15 },
    { type: 'dissolve', weight: 15 },
    { type: 'cut', weight: 10 }
];

function getRandomWithWeight(arr) {
    const totalWeight = arr.reduce((sum, item) => sum + item.weight, 0);
    let randomNum = Math.random() * totalWeight;
    for (const item of arr) {
        if (randomNum < item.weight) {
            return item.type;
        }
        randomNum -= item.weight;
    }
    return arr[0].type;
}

function getRandomCamera(exclude) {
    let choices = CAMERA_MOTIONS.filter(m => m !== exclude);
    if (choices.length === 0) choices = CAMERA_MOTIONS;
    const idx = Math.floor(Math.random() * choices.length);
    return choices[idx];
}

function getRandomTransition(exclude) {
    let choices = TRANSITION_TYPES.filter(t => t.type !== exclude);
    if (choices.length === 0) choices = TRANSITION_TYPES;
    return getRandomWithWeight(choices);
}

/**
 * Generates the timeline.json for the renderer.
 * 
 * @param {string} projectId 
 * @param {string} projectDir 
 * @param {Array} scenes 
 * @returns {Promise<Object>}
 */
async function generateTimeline(projectId, projectDir, scenes) {
    const startTime = Date.now();
    const logger = new Logger('Timeline', projectDir);
    logger.info('TIMELINE START');
    
    try {
        // 1. Loading audio
        logger.info('Loading audio');
        const voiceFile = path.join(projectDir, 'voice', 'voice_full.wav');
        await media.verifyAudio(voiceFile);
        const voiceMetadata = await media.getAudioMetadata(voiceFile);
        
        logger.info(`Audio duration: ${voiceMetadata.duration}s`);
        
        // 2. Loading scenes and allocating durations
        logger.info('Loading scenes and Allocating durations');
        
        // Use text length for proportional distribution
        let totalWeight = 0;
        scenes.forEach(scene => {
            const text = scene.narration || scene.subtitle || '';
            scene._weight = text.length > 0 ? text.length : 1;
            totalWeight += scene._weight;
        });
        
        let accumulatedDuration = 0;
        let lastCamera = null;
        let lastTransition = null;
        
        const timelineScenes = [];
        
        for (let i = 0; i < scenes.length; i++) {
            const scene = scenes[i];
            const isLast = (i === scenes.length - 1);
            
            // Validation
            const imageFile = path.join(projectDir, 'images', `scene_${scene.scene}.png`);
            try {
                await media.verifyImage(imageFile);
            } catch (err) {
                logger.error(`Image validation failed for scene ${scene.scene}`, err);
                return {
                    success: false,
                    stage: "timeline",
                    message: `Missing or invalid image scene_${scene.scene}.png: ${err.message}`
                };
            }
            
            // Duration logic
            let duration;
            if (isLast) {
                duration = voiceMetadata.duration - accumulatedDuration;
            } else {
                duration = (scene._weight / totalWeight) * voiceMetadata.duration;
            }
            // Ensure no floating point drift (round to 3 decimal places for neatness)
            duration = Math.max(0, Math.round(duration * 1000) / 1000);
            
            const startT = Math.max(0, Math.round(accumulatedDuration * 1000) / 1000);
            accumulatedDuration += duration;
            
            // Camera logic
            const cameraMotion = getRandomCamera(lastCamera);
            lastCamera = cameraMotion;
            
            // Transition logic
            let transitionData = null;
            if (i > 0) {
                const transType = getRandomTransition(lastTransition);
                lastTransition = transType;
                transitionData = {
                    type: transType,
                    duration: 0.5
                };
            }
            
            // Build scene object with placeholders
            timelineScenes.push({
                sceneNumber: scene.scene,
                image: `images/scene_${scene.scene}.png`,
                startTime: startT,
                duration: duration,
                voice: {},
                camera: {
                    type: cameraMotion
                },
                transition: transitionData,
                backgroundMusic: {
                    enabled: false
                },
                soundEffects: [],
                overlays: [],
                videoClips: [],
                subtitle: {
                    text: scene.subtitle || scene.narration || ""
                }
            });
        }
        
        // 3. Generating timeline
        logger.info('Generating timeline');
        const timeline = {
            projectId,
            timelineVersion: "1.0.0",
            schemaVersion: 1,
            fps: 30,
            width: 1080,
            height: 1920,
            totalDuration: voiceMetadata.duration,
            audio: {
                file: "voice/voice_full.wav",
                duration: voiceMetadata.duration,
                sample_rate: voiceMetadata.sample_rate,
                channels: voiceMetadata.channels,
                codec: voiceMetadata.codec,
                bitrate: voiceMetadata.bitrate,
                format: voiceMetadata.format,
                size: voiceMetadata.size
            },
            scenes: timelineScenes
        };
        
        // 4. Writing timeline
        logger.info('Writing timeline');
        const timelineDir = path.join(projectDir, 'timeline');
        await fs.mkdir(timelineDir, { recursive: true });
        await fs.writeFile(path.join(timelineDir, 'timeline.json'), JSON.stringify(timeline, null, 4), 'utf-8');
        
        logger.info('Updating metadata');
        logger.info('Timeline complete');
        
        return {
            success: true,
            engine: 'Timeline',
            data: timeline,
            metadata: {
                timelineVersion: "1.0.0",
                totalDuration: voiceMetadata.duration,
                fps: 30,
                resolution: "1080x1920",
                transitionCount: timelineScenes.filter(s => s.transition).length,
                cameraMotionCount: timelineScenes.filter(s => s.camera && s.camera.type !== 'none').length
            },
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };
        
    } catch (error) {
        logger.error('Failed to generate timeline', error);
        return {
            success: false,
            engine: 'Timeline',
            stage: 'generateTimeline',
            message: error.message,
            duration: Date.now() - startTime,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateTimeline
};
