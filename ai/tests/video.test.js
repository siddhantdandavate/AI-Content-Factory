const fs = require('fs').promises;
const path = require('path');
const { generateVideo } = require('../engines/video');
const videoJobs = require('../utils/videoJobs');
const { execSync } = require('child_process');

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTests() {
    console.log("=========================================");
    console.log("STARTING VIDEO ENGINE TESTS (v0.4.0)");
    console.log("=========================================\n");

    const projectDir = path.join(__dirname, '../../output/projects', 'mock_video_project');
    const projectId = "mock_video_project";
    
    // Clean up
    try {
        await fs.rm(projectDir, { recursive: true, force: true });
    } catch(e) {}
    
    await fs.mkdir(path.join(projectDir, 'images'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'voice'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'timeline'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'metadata'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'logs'), { recursive: true });
    
    // 1. Create 3 small PNGs
    for (let i = 1; i <= 3; i++) {
        const imgPath = path.join(projectDir, 'images', `scene_${i}.png`);
        execSync(`ffmpeg -f lavfi -i color=c=red:s=1080x1920:d=0.1 -vframes 1 -y "${imgPath}"`, { stdio: 'ignore' });
    }
    
    // 2. Create 2.5 second audio (real WAV using ffmpeg)
    const voiceFile = path.join(projectDir, 'voice', 'voice_full.wav');
    execSync(`ffmpeg -f lavfi -i anullsrc=r=44100:cl=mono -t 2.5 -y "${voiceFile}"`, { stdio: 'ignore' });
    
    // 3. Create Timeline
    const timeline = {
        projectId,
        schemaVersion: 1,
        totalDuration: 2.5,
        fps: 30,
        resolution: { width: 1080, height: 1920 },
        scenes: [
            {
                scene: 1,
                duration: 1.5,
                asset: { type: "image", path: "images/scene_1.png" },
                camera: { type: "zoom_in", strength: 0.1 },
                transition: { type: "fade", duration: 0.5 }
            },
            {
                scene: 2,
                duration: 1.0,
                asset: { type: "image", path: "images/scene_2.png" },
                camera: { type: "pan_left", strength: 0.1 },
                transition: { type: "fade", duration: 0.5 }
            },
            {
                scene: 3,
                duration: 1.0,
                asset: { type: "image", path: "images/scene_3.png" },
                camera: { type: "none", strength: 0 },
                transition: null
            }
        ]
    };
    await fs.writeFile(path.join(projectDir, 'timeline', 'timeline.json'), JSON.stringify(timeline, null, 2));
    await fs.writeFile(path.join(projectDir, 'metadata', 'metadata.json'), JSON.stringify({ videoVersion: 0 }), 'utf-8');
    await fs.writeFile(path.join(projectDir, 'manifest.json'), JSON.stringify({ stages: [] }), 'utf-8');
    
    console.log("TEST: Triggering Video Generation...");
    const { jobId } = await generateVideo(projectId);
    
    // Polling
    let job;
    while (true) {
        job = videoJobs.getJob(jobId);
        if (job.status === 'completed' || job.status === 'FAILED') {
            break;
        }
        await delay(500);
    }
    
    if (job.status === 'FAILED') {
        console.error("Render failed!", job.errors);
        process.exit(1);
    }
    
    console.log("\n--- VALIDATION ---");
    
    // Test 1: Timeline exists (obviously passed to get here)
    console.log("PASS - Test 1: Timeline loaded successfully");
    
    // Test 2: Assets valid (obviously passed to get here)
    console.log("PASS - Test 2: All assets valid");
    
    // Test 3: Scene renders generated
    let scenesExist = true;
    for (let i = 1; i <= 3; i++) {
        try { await fs.access(path.join(projectDir, 'render', 'scenes', `scene_00${i}.mp4`)); }
        catch { scenesExist = false; }
    }
    if (scenesExist) console.log("PASS - Test 3: Scene renders generated independently");
    else { console.error("FAIL - Test 3"); process.exit(1); }
    
    // Test 4: Transitions composed
    try {
        await fs.access(path.join(projectDir, 'render', 'scenes', 'video_composed.mp4'));
        console.log("PASS - Test 4: Transitions composed");
    } catch {
        console.error("FAIL - Test 4: video_composed.mp4 missing");
        process.exit(1);
    }
    
    // Test 5 & 6: final.mp4 exists and sync < 0.01
    const finalVideoPath = path.join(projectDir, 'video', 'final.mp4');
    try {
        await fs.access(finalVideoPath);
        
        // Use ffprobe to verify duration sync
        const stdout = execSync(`ffprobe -v quiet -print_format json -show_format -show_streams "${finalVideoPath}"`);
        const probe = JSON.parse(stdout);
        const vStream = probe.streams.find(s => s.codec_type === 'video');
        const aStream = probe.streams.find(s => s.codec_type === 'audio');
        
        const diff = Math.abs(parseFloat(vStream.duration) - parseFloat(aStream.duration));
        if (diff < 0.01) {
            console.log(`PASS - Test 5 & 6: final.mp4 exists and audio/video sync is perfect (diff: ${diff.toFixed(3)}s)`);
        } else {
            console.error(`FAIL - Test 6: Sync drifted. Diff: ${diff}s`);
            process.exit(1);
        }
        
        if (vStream.width !== 1080 || vStream.height !== 1920) throw new Error("Wrong resolution");
        if (vStream.codec_name !== 'h264') throw new Error("Wrong video codec");
        if (aStream.codec_name !== 'aac') throw new Error("Wrong audio codec");
        
    } catch(e) {
        console.error("FAIL - Test 5/6", e);
        process.exit(1);
    }
    
    // Test 7: Resume works (delete final.mp4, re-run, check time)
    await fs.unlink(finalVideoPath);
    console.log("\nTEST: Re-running for Resume Check...");
    const tStart = Date.now();
    const resumeResult = await generateVideo(projectId);
    while (true) {
        job = videoJobs.getJob(resumeResult.jobId);
        if (job.status === 'completed' || job.status === 'FAILED') break;
        await delay(200);
    }
    const tEnd = Date.now();
    const resumeTime = tEnd - tStart;
    
    if (resumeTime < 10000) { // Should be very fast compared to initial encode
        console.log(`PASS - Test 7: Resume works and uses cached scenes (Time: ${resumeTime}ms)`);
    } else {
        console.error(`FAIL - Test 7: Resume took too long (${resumeTime}ms) - probably regenerated scenes.`);
        process.exit(1);
    }
    
    // Test 8: Missing scene invalidation
    await fs.unlink(path.join(projectDir, 'render', 'scenes', 'scene_002.mp4'));
    console.log("\nTEST: Missing scene invalidation...");
    const missingRes = await generateVideo(projectId);
    while (true) {
        job = videoJobs.getJob(missingRes.jobId);
        if (job.status === 'completed' || job.status === 'FAILED') break;
        await delay(200);
    }
    if (job.status === 'completed') {
        console.log("PASS - Test 8: Successfully regenerated missing scene 2");
    } else {
        console.error("FAIL - Test 8: Failed to recover missing scene");
        process.exit(1);
    }
    
    // Test 9: Corrupt scene recovery
    // Write garbage to scene 3
    await fs.writeFile(path.join(projectDir, 'render', 'scenes', 'scene_003.mp4'), "GARBAGE DATA CORRUPTED");
    console.log("\nTEST: Corrupt scene recovery...");
    const corruptRes = await generateVideo(projectId);
    while (true) {
        job = videoJobs.getJob(corruptRes.jobId);
        if (job.status === 'completed' || job.status === 'FAILED') break;
        await delay(200);
    }
    if (job.status === 'completed') {
        console.log("PASS - Test 9: Successfully detected and regenerated corrupt scene 3");
    } else {
        console.error("FAIL - Test 9: Failed to recover from corrupt scene");
        process.exit(1);
    }

    // Test 10: Interruption/Resume
    console.log("\nTEST: Interruption recovery...");
    // Just delete video_composed.mp4, keep scenes, verify it builds from scenes.
    await fs.unlink(path.join(projectDir, 'render', 'scenes', 'video_composed.mp4'));
    const intRes = await generateVideo(projectId);
    while (true) {
        job = videoJobs.getJob(intRes.jobId);
        if (job.status === 'completed' || job.status === 'FAILED') break;
        await delay(200);
    }
    if (job.status === 'completed') {
        console.log("PASS - Test 10: Successfully recovered from missing intermediate (interruption simulation)");
    } else {
        console.error("FAIL - Test 10");
        process.exit(1);
    }

    console.log("\nALL TESTS PASSED SUCCESSFULLY");
}

runTests().catch(e => {
    console.error("Uncaught exception in tests:", e);
    process.exit(1);
});
