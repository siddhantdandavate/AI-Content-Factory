const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const HttpClient = require('../utils/httpClient');

// Start a local server to test against
function startTestServer() {
    const app = express();
    
    app.get('/200', (req, res) => res.json({ ok: true }));
    
    let failCount = 0;
    app.get('/500', (req, res) => {
        failCount++;
        res.status(500).json({ error: 'Internal Server Error' });
    });
    
    app.get('/429', (req, res) => res.status(429).json({ error: 'Too Many Requests' }));
    
    app.get('/404', (req, res) => res.status(404).json({ error: 'Not Found' }));

    app.get('/timeout', (req, res) => {
        setTimeout(() => res.json({ ok: true }), 2000); // 2 seconds
    });

    return new Promise((resolve) => {
        const server = app.listen(0, () => {
            resolve(server);
        });
    });
}

test('HttpClient Suite', async (t) => {
    const server = await startTestServer();
    const port = server.address().port;
    const baseUrl = `http://localhost:${port}`;
    
    const client = new HttpClient('Test');

    await t.test('Successful GET request', async () => {
        const res = await client.get(`${baseUrl}/200`);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.ok, true);
    });

    await t.test('No retry on 404', async () => {
        const start = Date.now();
        try {
            await client.get(`${baseUrl}/404`);
            assert.fail('Should have thrown');
        } catch (e) {
            assert.strictEqual(e.response.status, 404);
            // Should fail fast
            assert.ok(Date.now() - start < 1000); 
        }
    });

    await t.test('Retry on 500', async () => {
        // This will retry 3 times (due to HTTP_MAX_RETRIES defaults and backoff)
        // Let's configure the client backoff to be very fast for tests
        process.env.HTTP_MAX_RETRIES = '2';
        process.env.HTTP_BACKOFF_1 = '100';
        process.env.HTTP_BACKOFF_2 = '100';
        
        const fastClient = new HttpClient('TestFast');
        
        try {
            await fastClient.get(`${baseUrl}/500`);
            assert.fail('Should have thrown');
        } catch (e) {
            assert.strictEqual(e.response.status, 500);
            // It retried 2 times + initial = 3 requests total
        }
    });

    await t.test('Circuit Breaker Trips', async () => {
        const cbClient = new HttpClient('TestCB');
        
        // 1st request fails
        try { await cbClient.get(`${baseUrl}/500`); } catch (e) {}
        
        // Wait, the client maintains state based on endpointKey (host:port)
        // Previous test already failed 3 times! Circuit should be open!
        
        try {
            const res = await cbClient.get(`${baseUrl}/200`); // Should fail due to open circuit
            if (res.success === false && res.errorCode === 'CIRCUIT_OPEN') {
                assert.ok(true);
            } else {
                assert.fail('Circuit should be open');
            }
        } catch (e) {
            assert.fail('Circuit breaker should return structured error, not throw exception');
        }
    });
    
    server.close();
});
