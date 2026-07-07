const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const config = require('../config/config');
const OllamaProvider = require('../providers/ollama.provider');
const HttpClient = require('../utils/httpClient');

const PROMPT = `You are a professional movie director and AI video producer. 
Your task is to take the following narration script and break it down into structured production-ready scenes.

Script:
"The sun rises over the mountains. The birds chirp in the trees."

Rules:
1. Return ONLY valid, parseable JSON. No markdown wrappers, no introductory text, no explanations.
2. Generate image prompts optimized for ComfyUI. Avoid text inside images.
3. Generate video prompts for future AI video models. Use cinematic language. Keep character consistency.
4. Total duration must be 40-60 seconds. Each scene should be 3-8 seconds.
5. The JSON MUST match this exact schema:
{
    "success": true,
    "totalScenes": 6,
    "estimatedDuration": 45,
    "scenes": [
        {
            "scene": 1,
            "title": "Hook",
            "narration": "...",
            "imagePrompt": "...",
            "videoPrompt": "...",
            "cameraAngle": "...",
            "cameraMovement": "...",
            "environment": "...",
            "lighting": "...",
            "style": "cinematic",
            "duration": 5,
            "transition": "fade",
            "subtitle": "...",
            "keywords": ["..."]
        }
    ]
}`;

async function runRCA() {
    console.log("=========================================");
    console.log("STARTING ROOT CAUSE ANALYSIS");
    console.log("=========================================\n");

    const matrix = [];
    const provider = new OllamaProvider('RCA');
    config.HTTP_TIMEOUT_RCA = 180000; // 3 mins default for tests

    // Helper to wrap with 4-min timeout so tests don't hang the script indefinitely if broken
    const withTimeout = (promise, ms) => {
        let timer;
        const timeoutPromise = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('TIMEOUT_EXCEEDED')), ms);
        });
        return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
    };

    // --------------------------------------------------
    // TEST 3: Provider | stream=true | format=json
    // --------------------------------------------------
    console.log("\n[TEST 3] Provider | stream=true | format=json");
    try {
        const start3 = Date.now();
        const res3 = await withTimeout(provider.generate(PROMPT, { stream: true, format: 'json' }), 240000);
        const duration3 = Date.now() - start3;
        let validJson3 = false;
        try { JSON.parse(res3); validJson3 = true; } catch (e) {}
        matrix.push({ Test: 3, Success: res3.success !== false, Duration: duration3, validJson: validJson3, Error: null });
        console.log(`  -> SUCCESS in ${duration3}ms. JSON Valid: ${validJson3}`);
        console.log(`  -> Type of response: ${typeof res3}`);
        if (!validJson3) console.log(`  -> Raw Response snippet: ${res3.substring(0, 100)}...`);
    } catch (err) {
        matrix.push({ Test: 3, Success: false, Duration: null, validJson: false, Error: err.message });
        console.log(`  -> FAIL: ${err.message}`);
    }

    // --------------------------------------------------
    // TEST 4: Provider | stream=true | NO JSON mode
    // --------------------------------------------------
    console.log("\n[TEST 4] Provider | stream=true | NO JSON mode");
    try {
        const start4 = Date.now();
        const res4 = await withTimeout(provider.generate(PROMPT, { stream: true }), 240000);
        const duration4 = Date.now() - start4;
        matrix.push({ Test: 4, Success: res4.success !== false, Duration: duration4, validJson: 'N/A', Error: null });
        console.log(`  -> SUCCESS in ${duration4}ms.`);
    } catch (err) {
        matrix.push({ Test: 4, Success: false, Duration: null, validJson: 'N/A', Error: err.message });
        console.log(`  -> FAIL: ${err.message}`);
    }

    // --------------------------------------------------
    // TEST 2: Provider | stream=false | format=json
    // --------------------------------------------------
    console.log("\n[TEST 2] Provider | stream=false | format=json");
    try {
        const start2 = Date.now();
        const res2 = await withTimeout(provider.generate(PROMPT, { stream: false, format: 'json' }), 240000);
        const duration2 = Date.now() - start2;
        let validJson2 = false;
        if (typeof res2 === 'object' && res2.success !== false) validJson2 = true;
        matrix.push({ Test: 2, Success: res2.success !== false, Duration: duration2, validJson: validJson2, Error: res2.success === false ? res2.message : null });
        console.log(`  -> ${res2.success === false ? 'FAIL' : 'SUCCESS'} in ${duration2}ms. JSON Valid: ${validJson2}`);
    } catch (err) {
        matrix.push({ Test: 2, Success: false, Duration: null, validJson: false, Error: err.message });
        console.log(`  -> FAIL: ${err.message}`);
    }

    // --------------------------------------------------
    // TEST 1: Direct axios | stream=false | format=json
    // --------------------------------------------------
    console.log("\n[TEST 1] Direct axios | stream=false | format=json");
    try {
        const start1 = Date.now();
        const res1 = await withTimeout(axios.post(config.OLLAMA_URL, {
            model: config.OLLAMA_MODEL,
            prompt: PROMPT,
            stream: false,
            format: 'json'
        }), 240000);
        const duration1 = Date.now() - start1;
        let validJson1 = false;
        try { JSON.parse(res1.data.response); validJson1 = true; } catch (e) {}
        matrix.push({ Test: 1, Success: true, Duration: duration1, validJson: validJson1, Error: null });
        console.log(`  -> SUCCESS in ${duration1}ms. JSON Valid: ${validJson1}`);
    } catch (err) {
        matrix.push({ Test: 1, Success: false, Duration: null, validJson: false, Error: err.message });
        console.log(`  -> FAIL: ${err.message}`);
    }

    // --------------------------------------------------
    // TEST 5: Provider | stream=false | format=json | 15 min timeout
    // --------------------------------------------------
    console.log("\n[TEST 5] Provider | stream=false | format=json | 15 min timeout");
    try {
        config.HTTP_TIMEOUT_RCA = 900000; // 15 mins
        const provider15 = new OllamaProvider('RCA');
        const start5 = Date.now();
        // Since we know earlier stream=false tests might hang forever, we give this one actual 15 mins (900000ms) but wrap it in 5 mins so script doesn't completely die if Sandbox limits us.
        const res5 = await withTimeout(provider15.generate(PROMPT, { stream: false, format: 'json' }), 300000);
        const duration5 = Date.now() - start5;
        let validJson5 = false;
        if (typeof res5 === 'object' && res5.success !== false) validJson5 = true;
        matrix.push({ Test: 5, Success: res5.success !== false, Duration: duration5, validJson: validJson5, Error: res5.success === false ? res5.message : null });
        console.log(`  -> ${res5.success === false ? 'FAIL' : 'SUCCESS'} in ${duration5}ms.`);
    } catch (err) {
        matrix.push({ Test: 5, Success: false, Duration: null, validJson: false, Error: err.message });
        console.log(`  -> FAIL: ${err.message}`);
    }

    console.log("\n=========================================");
    console.log("RCA COMPLETE. Writing Report.");
    console.log("=========================================");
    await fs.writeFile(path.resolve(__dirname, 'rca-report.json'), JSON.stringify(matrix, null, 2));
}

runRCA();
