/**
 * Timeline Engine
 * Converts scenes.json into a single source of truth timeline.json.
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const projectStatus = require('../../utils/projectStatus');

/**
 * Validates the generated timeline.
 */
function validateTimeline(timeline, totalAudioDuration) {
    const EPSILON = 0.01;
    
    // 1. Verify total duration matches voice duration
    if (Math.abs(timeline.totalDuration - totalAudioDuration) > EPSILON) {
        throw new Error(`Timeline duration (${timeline.totalDuration}) does not match voice duration (${totalAudioDuration})`);
    }

    let expectedStart = 0;
    
    for (let i = 0; i < timeline.scenes.length; i++) {
        const scene = timeline.scenes[i];

        // 2. Verify every scene has an asset
        if (!scene.asset || !scene.asset.path) {
            throw new Error(`Scene ${scene.scene} is missing an asset`);
        }

        // 3. Verify no negative durations
        if (scene.duration < 0) {
            throw new Error(`Scene ${scene.scene} has negative duration`);
        }

        // 4. Verify no overlapping timestamps / continuous flow
        if (Math.abs(scene.startTime - expectedStart) > EPSILON) {
            throw new Error(`Scene ${scene.scene} start time (${scene.startTime}) does not match expected start (${expectedStart})`);
        }

        expectedStart += scene.duration;
        
        // 5. Verify internal scene duration math
        if (Math.abs((scene.endTime - scene.startTime) - scene.duration) > EPSILON) {
            throw new Error(`Scene ${scene.scene} duration math is incorrect`);
        }
    }

    // 6. Verify timeline starts at 0 (checked above) and ends exactly at total duration
    if (Math.abs(expectedStart - totalAudioDuration) > EPSILON) {
        throw new Error(`Timeline ends at ${expectedStart}, expected ${totalAudioDuration}`);
    }
}

/**
 * Maps natural language camera movement to supported programmatic types.
 */
function parseCameraMotion(motionStr) {
    if (!motionStr) return "none";
    const lower = motionStr.toLowerCase();
    if (lower.includes("zoom in") || lower.includes("dolly in")) return "zoom_in";
    if (lower.includes("zoom out") || lower.includes("dolly out")) return "zoom_out";
    if (lower.includes("pan left") || lower.includes("pan to the left")) return "pan_left";
    if (lower.includes("pan right") || lower.includes("pan to the right")) return "pan_right";
    if (lower.includes("pan up") || lower.includes("tilt up")) return "pan_up";
    if (lower.includes("pan down") || lower.includes("tilt down")) return "pan_down";
    return "none";
}

/**
 * Generates the timeline.json for a project.
 * 
 * @param {string} projectId - The ID of the project.
 * @returns {Promise<Object>} The standard engine response.
 */
async function generateTimeline(projectId) {
    const startTime = Date.now();
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    
    // Create dedicated logger for timeline
    const logger = new Logger('Timeline', path.join(projectDir, 'timeline'));
    
    try {
        // Ensure timeline directory exists
        const timelineDir = path.join(projectDir, 'timeline');
        await fs.mkdir(timelineDir, { recursive: true });

        // Read metadata.json
        const metadataPath = path.join(projectDir, 'metadata', 'metadata.json');
        const metadataStr = await fs.readFile(metadataPath, 'utf-8');
        const metadata = JSON.parse(metadataStr);

        // Read scenes.json
        const scenesPath = path.join(projectDir, 'scene', 'scenes.json');
        const scenesStr = await fs.readFile(scenesPath, 'utf-8');
        const scenesData = JSON.parse(scenesStr);

        // Calculate total voice duration
        let totalVoiceDuration = 0;
        if (metadata.voice && metadata.voice.length > 0) {
            totalVoiceDuration = metadata.voice[0].audioDuration;
        } else {
            throw new Error("No voice audio duration found in metadata.json");
        }
        
        const voicePathRelative = path.basename(metadata.voice[0].file);

        // Calculate total estimated duration from scenes.json to find proportions
        const estimatedTotal = scenesData.scenes.reduce((sum, s) => sum + (s.duration || 5), 0);

        const timeline = {
            version: "1.1",
            projectId: projectId,
            createdAt: new Date().toISOString(),
            totalDuration: totalVoiceDuration,
            fps: 30,
            resolution: {
                width: 1080,
                height: 1920
            },
            scenes: []
        };

        let currentStartTime = 0;

        for (let i = 0; i < scenesData.scenes.length; i++) {
            const rawScene = scenesData.scenes[i];
            const originalDuration = rawScene.duration || 5;
            
            // Proportionalize
            let actualDuration = (originalDuration / estimatedTotal) * totalVoiceDuration;
            
            // Round to 3 decimal places to avoid floating point compounding drift
            actualDuration = Math.round(actualDuration * 1000) / 1000;
            
            // If it's the last scene, adjust exactly to absorb rounding errors
            if (i === scenesData.scenes.length - 1) {
                actualDuration = totalVoiceDuration - currentStartTime;
                actualDuration = Math.round(actualDuration * 1000) / 1000;
            }

            const endTime = currentStartTime + actualDuration;
            const roundedEndTime = Math.round(endTime * 1000) / 1000;

            const sceneImageRelativePath = `images/scene_${rawScene.scene}.png`;

            const timelineScene = {
                scene: rawScene.scene,
                startTime: currentStartTime,
                endTime: roundedEndTime,
                duration: actualDuration,
                asset: {
                    id: `scene_${rawScene.scene}`,
                    type: "image",
                    path: sceneImageRelativePath,
                    width: 1080,
                    height: 1920,
                    duration: actualDuration
                },
                voice: {
                    path: `voice/${voicePathRelative}`,
                    start: currentStartTime,
                    end: roundedEndTime
                },
                subtitle: rawScene.subtitle || "",
                transition: {
                    type: rawScene.transition || "fade",
                    duration: 0.4
                },
                camera: {
                    type: parseCameraMotion(rawScene.cameraMovement || rawScene.camera?.motion),
                    strength: rawScene.camera?.strength || 0.15,
                    duration: actualDuration
                },
                effects: [],
                backgroundMusic: null
            };

            timeline.scenes.push(timelineScene);
            currentStartTime = roundedEndTime;
        }

        // Validate
        validateTimeline(timeline, totalVoiceDuration);

        // Save timeline.json
        const timelineJsonPath = path.join(timelineDir, 'timeline.json');
        await fs.writeFile(timelineJsonPath, JSON.stringify(timeline, null, 2), 'utf-8');

        // Update metadata.json
        metadata.timelineGenerated = true;
        metadata.timelineVersion = timeline.version;
        metadata.timelinePath = timelineJsonPath;
        await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 4), 'utf-8');

        const executionTime = Date.now() - startTime;
        
        logger.block('TIMELINE GENERATED', {
            'Project': projectId,
            'Total Duration': `${totalVoiceDuration}s`,
            'Scenes': timeline.scenes.length,
            'Execution Time': `${executionTime}ms`
        });
        
        projectStatus.updateProject(projectId, { currentStage: 'Timeline' });

        return {
            success: true,
            engine: "Timeline",
            data: timeline,
            metadata: {
                totalDuration: totalVoiceDuration,
                sceneCount: timeline.scenes.length
            },
            duration: executionTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };

    } catch (error) {
        logger.error(`Failed to generate timeline for ${projectId}`, error);
        throw error;
    }
}

module.exports = {
    generateTimeline
};
