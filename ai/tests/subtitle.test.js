const fs = require('fs').promises;
const path = require('path');
const { generateSubtitle } = require('../engines/subtitle');
const { execSync } = require('child_process');

async function runTests() {
    console.log("=========================================");
    console.log("STARTING SUBTITLE ENGINE TESTS (v0.5.0)");
    console.log("=========================================\n");

    const projectDir = path.join(__dirname, '../../output/projects', 'mock_subtitle_project');
    const projectId = "mock_subtitle_project";
    
    // Clean up
    try {
        await fs.rm(projectDir, { recursive: true, force: true });
    } catch(e) {}
    
    await fs.mkdir(path.join(projectDir, 'voice'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'timeline'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'metadata'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'logs'), { recursive: true });
    
    // Create 2.5 second audio (real WAV using ffmpeg)
    const voiceFile = path.join(projectDir, 'voice', 'voice_full.wav');
    execSync(`ffmpeg -f lavfi -i anullsrc=r=44100:cl=mono -t 2.5 -y "${voiceFile}"`, { stdio: 'ignore' });
    
    // Create Timeline
    const timeline = {
        projectId,
        schemaVersion: 1,
        totalDuration: 2.5,
        fps: 30,
        resolution: { width: 1080, height: 1920 },
        scenes: []
    };
    await fs.writeFile(path.join(projectDir, 'timeline', 'timeline.json'), JSON.stringify(timeline, null, 2));
    await fs.writeFile(path.join(projectDir, 'metadata', 'metadata.json'), JSON.stringify({ subtitleVersion: 0 }), 'utf-8');
    await fs.writeFile(path.join(projectDir, 'manifest.json'), JSON.stringify({ stages: [] }), 'utf-8');
    
    console.log("TEST: Triggering Subtitle Generation (with useMock=true)...");
    let result = await generateSubtitle(projectId, { useMock: true });
    
    if (!result.success) {
        console.error("Subtitle generation failed!", result);
        process.exit(1);
    }
    
    console.log("\n--- VALIDATION ---");
    let allPassed = true;
    
    const checkFile = async (filePath, testName) => {
        try {
            const stat = await fs.stat(filePath);
            if (stat.size > 0) {
                console.log(`PASS - ${testName}`);
            } else {
                console.error(`FAIL - ${testName} (File is empty)`);
                allPassed = false;
            }
        } catch (e) {
            console.error(`FAIL - ${testName} (File missing)`);
            allPassed = false;
        }
    };
    
    await checkFile(path.join(projectDir, 'subtitles', 'subtitles.srt'), "Test 1: SRT file created");
    await checkFile(path.join(projectDir, 'subtitles', 'subtitles.vtt'), "Test 2: VTT file created");
    await checkFile(path.join(projectDir, 'subtitles', 'subtitles.meta.json'), "Test 3: Metadata file created");
    
    // Check Timeline update
    const tl = JSON.parse(await fs.readFile(path.join(projectDir, 'timeline', 'timeline.json'), 'utf-8'));
    if (tl.subtitleTrack && tl.subtitleTrack.includes('subtitles.srt')) {
        console.log("PASS - Test 4: Timeline updated with subtitleTrack");
    } else {
        console.error("FAIL - Test 4: Timeline missing subtitleTrack");
        allPassed = false;
    }
    
    // Test Resume
    console.log("\nTEST: Triggering Resume Check...");
    let resumeResult = await generateSubtitle(projectId, { useMock: true });
    if (resumeResult.success && resumeResult.resumed) {
        console.log("PASS - Test 5: Cache hit and resumed properly");
    } else {
        console.error("FAIL - Test 5: Did not resume from cache");
        allPassed = false;
    }
    
    if (allPassed) {
        console.log("\n✅ ALL SUBTITLE ENGINE TESTS PASSED!");
    } else {
        console.log("\n❌ SOME TESTS FAILED!");
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
