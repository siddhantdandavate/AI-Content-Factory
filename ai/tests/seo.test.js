const fs = require('fs').promises;
const path = require('path');
const { generateSEO } = require('../engines/seo');

async function runTests() {
    console.log("=========================================");
    console.log("STARTING SEO ENGINE TESTS (v0.7.0)");
    console.log("=========================================\n");

    const projectDir = path.join(__dirname, '../../output/projects', 'mock_seo_project');
    const projectId = "mock_seo_project";
    
    // Clean up
    try {
        await fs.rm(projectDir, { recursive: true, force: true });
    } catch(e) {}
    
    await fs.mkdir(path.join(projectDir, 'metadata'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'script'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'scene'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'timeline'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'subtitles'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'thumbnail'), { recursive: true });
    
    // Create mock inputs
    await fs.writeFile(path.join(projectDir, 'metadata', 'metadata.json'), JSON.stringify({
        topic: "Artificial Intelligence in Medicine"
    }), 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'script', 'script.txt'), "AI is revolutionizing healthcare.\nDoctors are using algorithms to diagnose diseases.\nThis is the future of medicine.", 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'scene', 'scenes.json'), JSON.stringify([
        { scene: 1, imagePrompt: "A doctor looking at a hologram" }
    ]), 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'timeline', 'timeline.json'), JSON.stringify({
        scenes: [{ duration: 5.0 }]
    }), 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'subtitles', 'subtitles.srt'), "1\n00:00:00,000 --> 00:00:05,000\nAI is revolutionizing healthcare.", 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'thumbnail', 'thumbnail.meta.json'), JSON.stringify({
        sourceScene: 1
    }), 'utf-8');
    
    await fs.writeFile(path.join(projectDir, 'manifest.json'), JSON.stringify({ stages: [] }), 'utf-8');
    
    console.log("TEST: Triggering SEO Generation (with useMock=true)...");
    let result = await generateSEO(projectId, { useMock: true });
    
    if (!result.success) {
        console.error("SEO generation failed!", result);
        process.exit(1);
    }
    
    console.log("\n--- VALIDATION ---");
    let allPassed = true;
    
    const metaPath = path.join(projectDir, 'seo', 'metadata.json');
    let meta;
    try {
        meta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
        console.log("PASS - Test 25: metadata.json generated and valid JSON");
    } catch (e) {
        console.error("FAIL - Test 25: metadata.json missing or invalid JSON");
        allPassed = false;
        process.exit(1);
    }
    
    // Assertions
    const assert = (condition, msg) => {
        if (condition) {
            console.log(`PASS - ${msg}`);
        } else {
            console.error(`FAIL - ${msg}`);
            allPassed = false;
        }
    };
    
    assert(meta.generationMode === "fallback", "Test 23: Fallback mode works when LLM unavailable (Mock = true)");
    assert(meta.primaryTitle, "Test 10: Primary title selection exists");
    assert(Array.isArray(meta.titles) && meta.titles.length > 0, "Test 9: Title candidates exist");
    assert(meta.description && meta.description.length > 0, "Test 11: Description generation succeeds");
    assert(meta.shortDescription.length <= 160, "Test 12: Short description <= 160 characters");
    assert(Array.isArray(meta.keywords) && meta.keywords.length > 0, "Test 13: Keywords generated");
    
    const uniqueKw = new Set(meta.keywords).size;
    assert(uniqueKw === meta.keywords.length, "Test 14: Duplicate keywords removed");
    
    assert(Array.isArray(meta.hashtags) && meta.hashtags.length > 0, "Test 15: Hashtags generated");
    const uniqueHt = new Set(meta.hashtags).size;
    assert(uniqueHt === meta.hashtags.length && meta.hashtags.every(h => h.startsWith('#')), "Test 16: Duplicate hashtags removed & format correct");
    
    assert(meta.category, "Test 17: Category exists");
    assert(meta.language, "Test 18: Language detected");
    assert(meta.contentType, "Test 19: Content type generated");
    assert(meta.audience && typeof meta.audience === 'object', "Test 20: Audience metadata generated");
    assert(meta.callToAction, "Test 21: CTA generated");
    assert(meta.seoScore >= 0 && meta.seoScore <= 100, "Test 22: SEO score is between 0 and 100");
    assert(meta.inputSignature, "Test 27: Input signature generated");
    
    // Test Resume
    console.log("\nTEST: Triggering Resume Check...");
    let resumeResult = await generateSEO(projectId, { useMock: true });
    assert(resumeResult.success && resumeResult.resumed, "Test 28: Cache hit and resumed properly (skipped unchanged)");
    
    // Test Invalidation
    console.log("\nTEST: Triggering Script Invalidation...");
    await fs.writeFile(path.join(projectDir, 'script', 'script.txt'), "AI in space exploration is amazing.", 'utf-8');
    let invalidationResult = await generateSEO(projectId, { useMock: true });
    assert(invalidationResult.success && !invalidationResult.resumed, "Test 29: Changed script invalidates metadata and forces regeneration");
    
    if (allPassed) {
        console.log("\n✅ ALL SEO ENGINE TESTS PASSED!");
    } else {
        console.log("\n❌ SOME TESTS FAILED!");
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
