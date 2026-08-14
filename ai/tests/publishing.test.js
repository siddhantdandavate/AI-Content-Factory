const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const PublishingEngine = require('../engines/publishing/index');
const { getJob } = require('../utils/publishingJobs');

// Force mock mode for tests
config.AUTH_MODE = 'mock';

async function runTests() {
    let passed = 0;
    let failed = 0;
    
    function assert(condition, message) {
        if (condition) {
            console.log(`[PASS] ${message}`);
            passed++;
        } else {
            console.error(`[FAIL] ${message}`);
            failed++;
        }
    }

    const testProject = 'test_project_pub_' + Date.now();
    const testDir = path.join(config.OUTPUT_PATH, testProject);
    
    fs.mkdirSync(testDir, { recursive: true });
    
    const dirs = ['video', 'thumbnail', 'subtitles', 'seo', 'publishing'];
    dirs.forEach(d => fs.mkdirSync(path.join(testDir, d), { recursive: true }));

    const dummyVideoPath = path.join(testDir, 'video', 'final.mp4');
    const dummyThumbPath = path.join(testDir, 'thumbnail', 'thumbnail.jpg');
    const dummySubPath = path.join(testDir, 'subtitles', 'final.srt');
    const dummySeoPath = path.join(testDir, 'seo', 'metadata.json');

    // Create valid dummies
    // Video needs to be "valid" per `validateVideo`, but since `validateVideo` uses `ffprobe` and we might not have a real video here,
    // For test isolation, we should mock `utils/media` validation in the tests, OR provide a real small video.
    // For the sake of the test, let's mock the media utility during tests since we are testing the Engine logic, not ffprobe.

    const mediaUtils = require('../utils/media');
    const originalValidateVideo = mediaUtils.validateVideo;
    const originalValidateImage = mediaUtils.validateImage;
    
    mediaUtils.validateVideo = async () => true;
    mediaUtils.validateImage = async () => true;

    fs.writeFileSync(dummyVideoPath, 'dummy video content');
    fs.writeFileSync(dummyThumbPath, 'dummy thumbnail content');
    fs.writeFileSync(dummySubPath, '1\n00:00:01,000 --> 00:00:02,000\nHello');
    fs.writeFileSync(dummySeoPath, JSON.stringify({
        primaryTitle: "Test Title",
        description: "Test Description",
        tags: ["test", "ai"],
        category: "Education",
        languageCode: "en"
    }));

    const engine = new PublishingEngine(testProject);

    console.log("\n=== GROUP A & B: CONTENT PACKAGE AND VALIDATION ===");
    try {
        const pkg = await engine.loadContentPackage();
        assert(pkg.metadata.primaryTitle === "Test Title", "1-5. Content package loaded successfully.");
        await engine.validatePublishingAssets(pkg);
        assert(true, "6-9. Valid assets accepted.");
    } catch (e) {
        assert(false, "Asset load/validation failed: " + e.message);
    }

    console.log("\n=== GROUP C & D: PROVIDER AND DRY RUN ===");
    try {
        const result = await engine.publish({ dryRun: true });
        assert(result.dryRun === true, "19-24. Dry-run executed successfully.");
        assert(result.payload.title === "Test Title", "21. Dry-run contains correct title.");
    } catch (e) {
        assert(false, "Dry-run failed: " + e.message);
    }

    console.log("\n=== GROUP E: UPLOAD ===");
    try {
        const result = await engine.publish({ dryRun: false });
        assert(result.success === true, "25-30. Upload works via Mock provider.");
        assert(result.status === 'COMPLETED', "Verify final status is COMPLETED.");
        assert(result.remoteId === 'mock_video_id_123', "Remote ID is properly tracked.");
    } catch (e) {
        assert(false, "Upload failed: " + e.message);
    }

    console.log("\n=== GROUP G: IDEMPOTENCY ===");
    try {
        const publishFile = path.join(testDir, 'publishing', 'publish.json');
        assert(fs.existsSync(publishFile), "39. publish.json generated.");
        
        // Attempt duplicate
        const dupResult = await engine.publish({ dryRun: false });
        assert(dupResult.message === 'PUBLISHING_ALREADY_EXISTS', "40. Identical input intercepted correctly.");
    } catch (e) {
        assert(false, "Idempotency failed: " + e.message);
    }
    
    console.log("\n=== FAILURE SIMULATION ===");
    try {
        // Missing video
        fs.unlinkSync(dummyVideoPath);
        const engine2 = new PublishingEngine(testProject);
        await engine2.publish({ dryRun: false });
        assert(false, "10. Missing video should block publishing.");
    } catch (e) {
        assert(e.code === 'MISSING_ASSET', "10. Missing video blocks publishing.");
    }

    // Restore mocked methods
    mediaUtils.validateVideo = originalValidateVideo;
    mediaUtils.validateImage = originalValidateImage;

    console.log(`\nTests Completed: ${passed} Passed, ${failed} Failed.`);
    if (failed > 0) process.exit(1);
}

runTests().catch(console.error);
