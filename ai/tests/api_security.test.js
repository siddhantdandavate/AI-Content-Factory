const assert = require('assert');

async function testApi() {
    console.log("Running Security and API tests...");
    
    // Test 1: Path Traversal (URL)
    console.log("Test 1: Path Traversal (URL)");
    const http = require('http');
    let resStatus = await new Promise((resolve) => {
        http.get('http://localhost:5000/api/projects/..%2F..%2Fsecret', (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(data) }));
        });
    });
    assert.strictEqual(resStatus.status, 400, `Expected 400 for path traversal`);

    // Test 1.5: Path Traversal (Body)
    console.log("Test 1.5: Path Traversal (Body)");
    let res = await fetch("http://localhost:5000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "../../etc/passwd" })
    });
    assert.strictEqual(res.status, 400, "Expected 400 Bad Request for body path traversal");
    let json = await res.json();
    assert.strictEqual(json.error, "INVALID_INPUT");

    // Test 2: Invalid Project
    console.log("Test 2: Invalid Project");
    res = await fetch("http://localhost:5000/api/projects/invalid_project");
    assert.strictEqual(res.status, 400, "Expected 400 Bad Request");
    json = await res.json();
    assert.strictEqual(json.error, "INVALID_INPUT");
    
    // Test 3: Create E2E Project
    console.log("Test 3: Create E2E Project");
    res = await fetch("http://localhost:5000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "Artificial Intelligence in Education" })
    });
    json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.success, true);
    
    const projectId = json.projectId;
    console.log(`Created project: ${projectId}`);
    
    // Test 4: Generate Pipeline
    console.log("Test 4: Generate Pipeline");
    res = await fetch(`http://localhost:5000/api/projects/${projectId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "Artificial Intelligence in Education" })
    });
    assert.strictEqual(res.status, 200, "Expected 200");
    
    console.log("All API security checks passed!");
    return projectId;
}

testApi().then((pid) => {
    console.log("PROJECT_ID:", pid);
    process.exit(0);
}).catch(e => {
    console.error("API Test Failed:", e);
    process.exit(1);
});
