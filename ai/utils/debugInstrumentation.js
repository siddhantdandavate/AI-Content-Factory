const fs = require('fs');

class DebugInstrumentation {
    constructor() {
        this.memoryInterval = setInterval(() => this.dumpMemory(), 30000);
        this.memoryInterval.unref();
    }

    dumpMemory() {
        const memory = process.memoryUsage();
        console.log(`\n[MEMORY DUMP]`);
        console.log(`RSS: ${Math.round(memory.rss / 1024 / 1024)} MB`);
        console.log(`Heap Total: ${Math.round(memory.heapTotal / 1024 / 1024)} MB`);
        console.log(`Heap Used: ${Math.round(memory.heapUsed / 1024 / 1024)} MB`);
        console.log(`External: ${Math.round(memory.external / 1024 / 1024)} MB`);
    }

    checkpoint(id, message, data = null) {
        console.log(`\n${id} ${message}`);
        if (data) {
            console.log(JSON.stringify(data, null, 2));
        }
    }

    dumpAxios(resOrError) {
        if (!resOrError) return;
        console.log(`\n[AXIOS DUMP]`);
        if (resOrError.response) {
            console.log(`Status: ${resOrError.response.status}`);
            console.log(`Headers: ${JSON.stringify(resOrError.response.headers, null, 2)}`);
            console.log(`Data: ${JSON.stringify(resOrError.response.data, null, 2)}`);
            if (resOrError.config) {
                console.log(`Config: ${JSON.stringify({
                    url: resOrError.config.url,
                    method: resOrError.config.method,
                    data: resOrError.config.data
                }, null, 2)}`);
            }
        } else if (resOrError.status) {
            console.log(`Status: ${resOrError.status}`);
            console.log(`Headers: ${JSON.stringify(resOrError.headers, null, 2)}`);
            console.log(`Data: ${JSON.stringify(resOrError.data, null, 2)}`);
            if (resOrError.config) {
                 console.log(`Config: ${JSON.stringify({
                    url: resOrError.config.url,
                    method: resOrError.config.method,
                    data: resOrError.config.data
                }, null, 2)}`);
            }
        } else {
             console.log(`Axios Error Message: ${resOrError.message}`);
             if (resOrError.config) {
                 console.log(`Config: ${JSON.stringify({
                    url: resOrError.config.url,
                    method: resOrError.config.method,
                    data: resOrError.config.data
                }, null, 2)}`);
             }
        }
    }

    dumpFilesystem(filepath, operation, resultOrError) {
        console.log(`\n[FILESYSTEM DUMP]`);
        console.log(`Filepath: ${filepath}`);
        console.log(`Operation: ${operation}`);
        if (resultOrError !== undefined) {
             if (resultOrError instanceof Error) {
                 console.log(`Result: ${JSON.stringify(resultOrError, Object.getOwnPropertyNames(resultOrError), 2)}`);
             } else {
                 console.log(`Result: ${JSON.stringify(resultOrError, null, 2)}`);
             }
        }
        
        try {
            const exists = fs.existsSync(filepath);
            console.log(`fs.existsSync: ${exists}`);
            if (exists) {
                const stats = fs.statSync(filepath);
                console.log(`fs.stat: ${JSON.stringify(stats, null, 2)}`);
            }
        } catch (e) {
            console.log(`Failed to verify stat: ${e.message}`);
        }
    }

    dumpManifest(manifest, metadata, completedStages, failedStages) {
        console.log(`\n[MANIFEST DUMP]`);
        console.log(`Manifest: ${JSON.stringify(manifest, null, 2)}`);
        console.log(`Metadata: ${JSON.stringify(metadata, null, 2)}`);
        console.log(`Completed Stages: ${JSON.stringify(completedStages, null, 2)}`);
        console.log(`Failed Stages: ${JSON.stringify(failedStages, null, 2)}`);
    }

    dumpPromise(state) {
        console.log(`\n[PROMISE DUMP] State: ${state}`);
    }

    async instrumentAwait(stage, sceneNumber, projectId, promptId, functionName, awaitName, promiseFn) {
        const timestamp = new Date().toISOString();
        console.log(`\n[AWAIT START]`);
        console.log(`Timestamp: ${timestamp}`);
        console.log(`Stage: ${stage}`);
        console.log(`Scene Number: ${sceneNumber}`);
        console.log(`Project ID: ${projectId}`);
        console.log(`Function: ${functionName}`);
        console.log(`Await Name: ${awaitName}`);

        const start = Date.now();
        let isDone = false;
        
        const timeout = setTimeout(() => {
            if (!isDone) {
                console.log(`\nWAITING...`);
                console.log(`Elapsed Time: ${Date.now() - start}ms`);
                console.log(`Stage: ${stage} | Await: ${awaitName}`);
                
                const interval = setInterval(() => {
                    if (!isDone) {
                        console.log(`WAITING...`);
                        console.log(`Elapsed Time: ${Date.now() - start}ms`);
                        console.log(`Stage: ${stage} | Await: ${awaitName}`);
                    } else {
                        clearInterval(interval);
                    }
                }, 5000);
            }
        }, 30000);

        try {
            this.dumpPromise("Pending");
            const result = await promiseFn();
            isDone = true;
            clearTimeout(timeout);
            
            const duration = Date.now() - start;
            this.dumpPromise("Resolved");
            
            console.log(`\n[AWAIT END]`);
            console.log(`Timestamp: ${new Date().toISOString()}`);
            console.log(`Stage: ${stage}`);
            console.log(`Scene Number: ${sceneNumber}`);
            console.log(`Project ID: ${projectId}`);
            console.log(`Function: ${functionName}`);
            console.log(`Await Name: ${awaitName}`);
            console.log(`Execution Time: ${duration}ms`);
            
            let printedResult = result;
            if (Buffer.isBuffer(result)) {
                printedResult = `<Buffer length=${result.length}>`;
            } else if (typeof result === 'string' && result.length > 500) {
                 printedResult = `<String length=${result.length}> (truncated)`;
            }
            console.log(`Returned Object: ${JSON.stringify(printedResult, null, 2)}`);
            
            return result;
        } catch (error) {
            isDone = true;
            clearTimeout(timeout);
            const duration = Date.now() - start;
            this.dumpPromise("Rejected");
            
            console.log(`\n[AWAIT END ERROR]`);
            console.log(`Timestamp: ${new Date().toISOString()}`);
            console.log(`Stage: ${stage}`);
            console.log(`Scene Number: ${sceneNumber}`);
            console.log(`Project ID: ${projectId}`);
            console.log(`Function: ${functionName}`);
            console.log(`Await Name: ${awaitName}`);
            console.log(`Execution Time: ${duration}ms`);
            
            console.error(`\n[EXCEPTION]`);
            console.error(`error.message: ${error.message}`);
            console.error(`error.stack: ${error.stack}`);
            console.error(`sceneNumber: ${sceneNumber}`);
            console.error(`projectId: ${projectId}`);
            console.error(`prompt_id: ${promptId}`);
            
            if (error.response || error.config) {
                this.dumpAxios(error);
            }
            if (error.code) {
                console.error(`FS Error Code: ${error.code}`);
                console.error(JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
            }

            throw error;
        }
    }
}

module.exports = new DebugInstrumentation();
