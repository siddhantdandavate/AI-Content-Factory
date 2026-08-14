const fs = require('fs').promises;
const path = require('path');
const { generateThumbnail } = require('../engines/thumbnail');
const { execSync } = require('child_process');

async function runTests() {
    console.log("=========================================");
    console.log("STARTING THUMBNAIL ENGINE TESTS (v0.6.0)");
    console.log("=========================================\n");

    const projectDir = path.join(__dirname, '../../output/projects', 'mock_thumbnail_project');
    const projectId = "mock_thumbnail_project";
    
    // Clean up
    try {
        await fs.rm(projectDir, { recursive: true, force: true });
    } catch(e) {}
    
    await fs.mkdir(path.join(projectDir, 'metadata'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'script'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'scene'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'images'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'timeline'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'logs'), { recursive: true });
    
    // Test 1: Project Metadata
    await fs.writeFile(path.join(projectDir, 'metadata', 'metadata.json'), JSON.stringify({
        topic: "A futuristic robot in Tokyo at night",
        thumbnailVersion: 0
    }), 'utf-8');
    
    // Test 2: Script
    await fs.writeFile(path.join(projectDir, 'script', 'script.txt'), "A futuristic robot in Tokyo at night.\nIt walks alone.\nLooking for meaning.\n", 'utf-8');
    
    // Test 3: Scenes
    const scenes = [
        { scene: 1, imagePrompt: "A robot in Tokyo" },
        { scene: 2, imagePrompt: "A futuristic robot in Tokyo at night, highly detailed, cinematic lighting, ultra realistic." },
        { scene: 3, imagePrompt: "Robot looking up at neon signs." }
    ];
    await fs.writeFile(path.join(projectDir, 'scene', 'scenes.json'), JSON.stringify(scenes, null, 2), 'utf-8');
    
    // Test 4: Images (Candidate images)
    // Create 3 PNGs using FFmpeg (Wait, these need to be valid RGB images)
    // 1080x1920 is the default scene format
    execSync(`ffmpeg -f lavfi -i color=c=blue:s=1080x1920:d=0.1 -vframes 1 -y "${path.join(projectDir, 'images', 'scene_1.png')}"`, { stdio: 'ignore' });
    execSync(`ffmpeg -f lavfi -i color=c=red:s=1080x1920:d=0.1 -vframes 1 -y "${path.join(projectDir, 'images', 'scene_2.png')}"`, { stdio: 'ignore' });
    execSync(`ffmpeg -f lavfi -i color=c=green:s=1080x1920:d=0.1 -vframes 1 -y "${path.join(projectDir, 'images', 'scene_3.png')}"`, { stdio: 'ignore' });
    
    // Manifest
    await fs.writeFile(path.join(projectDir, 'manifest.json'), JSON.stringify({ stages: [] }), 'utf-8');
    
    console.log("TEST: Triggering Thumbnail Generation (with useMock=true)...");
    let result = await generateThumbnail(projectId, { useMock: true });
    
    if (!result.success) {
        console.error("Thumbnail generation failed!", result);
        process.exit(1);
    }
    
    console.log("\n--- VALIDATION ---");
    let allPassed = true;
    
    const checkFile = async (filePath, testName) => {
        try {
            const stat = await fs.stat(filePath);
            if (stat.size > 0) {
                console.log(`PASS - ${testName}`);
                return true;
            } else {
                console.error(`FAIL - ${testName} (File is empty)`);
                allPassed = false;
                return false;
            }
        } catch (e) {
            console.error(`FAIL - ${testName} (File missing)`);
            allPassed = false;
            return false;
        }
    };
    
    await checkFile(path.join(projectDir, 'thumbnail', 'thumbnail.jpg'), "Test 10: Thumbnail JPG created");
    await checkFile(path.join(projectDir, 'thumbnail', 'thumbnail.meta.json'), "Test 15: Metadata created");
    
    if (result.sourceScene === 2) {
        console.log("PASS - Test 5: Deterministic best scene selection (Selected 2 based on prompt length/position)");
    } else {
        console.error(`FAIL - Test 5: Deterministic best scene selection (Selected ${result.sourceScene}, expected 2)`);
        allPassed = false;
    }
    
    if (result.width === 1280 && result.height === 720) {
        console.log("PASS - Test 11: Thumbnail dimensions configured correctly");
    } else {
        console.error(`FAIL - Test 11: Dimensions ${result.width}x${result.height}`);
        allPassed = false;
    }
    
    if (result.text === "A FUTURISTIC ROBOT IN TOKYO") { // Fallback hook since mock
        console.log("PASS - Test 8: Hook fallback works if LLM unavailable");
    } else {
        console.error(`FAIL - Test 8: Hook text was ${result.text}`);
        allPassed = false;
    }
    
    // Test Resume
    console.log("\nTEST: Triggering Resume Check...");
    let resumeResult = await generateThumbnail(projectId, { useMock: true });
    if (resumeResult.success && resumeResult.resumed) {
        console.log("PASS - Test 16: Cache hit and resumed properly");
    } else {
        console.error("FAIL - Test 16: Did not resume from cache");
        allPassed = false;
    }
    
    // Test Corrupt Recovery
    console.log("\nTEST: Triggering Corruption Recovery...");
    await fs.writeFile(path.join(projectDir, 'thumbnail', 'thumbnail.jpg'), ""); // 0 bytes corruption
    let corruptResult = await generateThumbnail(projectId, { useMock: true });
    if (corruptResult.success && !corruptResult.resumed) {
        console.log("PASS - Test 17: Corrupted thumbnail successfully regenerated");
    } else {
        console.error("FAIL - Test 17: Did not recover from corruption");
        allPassed = false;
    }
    
    if (allPassed) {
        console.log("\n✅ ALL THUMBNAIL ENGINE TESTS PASSED!");
    } else {
        console.log("\n❌ SOME TESTS FAILED!");
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
