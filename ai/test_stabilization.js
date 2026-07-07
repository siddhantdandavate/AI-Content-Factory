const { generateScript } = require('./engines/script/index');
const { generateScenes } = require('./engines/scene/index');
const Logger = require('./utils/logger');
const logger = new Logger('Test');

async function runTests() {
    const NUM_RUNS = 5;
    const stats = {
        script: { times: [], successes: 0, failures: 0, errors: [] },
        scene: { times: [], successes: 0, failures: 0, errors: [] }
    };

    logger.info(`Starting ${NUM_RUNS} consecutive stabilization tests...`);

    for (let i = 1; i <= NUM_RUNS; i++) {
        logger.info(`\n--- RUN ${i} / ${NUM_RUNS} ---`);
        
        let scriptText = '';
        
        // 1. Script Generation
        const scriptStart = Date.now();
        try {
            const scriptRes = await generateScript(`Test Topic ${i}`);
            const scriptTime = Date.now() - scriptStart;
            
            if (scriptRes.success && scriptRes.data && scriptRes.data.script) {
                stats.script.successes++;
                stats.script.times.push(scriptTime);
                scriptText = scriptRes.data.script;
                logger.info(`[Run ${i}] Script generated successfully in ${scriptTime}ms`);
            } else {
                stats.script.failures++;
                stats.script.errors.push(scriptRes.errorCode || 'UNKNOWN_ERROR');
                logger.error(`[Run ${i}] Script generation returned failure object:`, scriptRes);
            }
        } catch (e) {
            stats.script.failures++;
            stats.script.errors.push(e.code || e.message);
            logger.error(`[Run ${i}] Script generation threw exception:`, e);
        }
        
        // Only run scene if script succeeded
        if (!scriptText) {
            logger.warn(`[Run ${i}] Skipping scene generation due to script failure.`);
            continue;
        }

        // 2. Scene Generation
        const sceneStart = Date.now();
        try {
            const sceneRes = await generateScenes(scriptText);
            const sceneTime = Date.now() - sceneStart;
            
            if (sceneRes.success) {
                stats.scene.successes++;
                stats.scene.times.push(sceneTime);
                logger.info(`[Run ${i}] Scenes generated successfully in ${sceneTime}ms`);
            } else {
                stats.scene.failures++;
                stats.scene.errors.push(sceneRes.errorCode || 'UNKNOWN_ERROR');
                logger.error(`[Run ${i}] Scene generation returned failure object:`, sceneRes);
            }
        } catch (e) {
            stats.scene.failures++;
            stats.scene.errors.push(e.code || e.message);
            logger.error(`[Run ${i}] Scene generation threw exception:`, e);
        }
    }

    // Calculate metrics
    const calcMetrics = (arr) => {
        if (arr.length === 0) return { avg: 0, min: 0, max: 0 };
        const sum = arr.reduce((a, b) => a + b, 0);
        return {
            avg: Math.round(sum / arr.length),
            min: Math.min(...arr),
            max: Math.max(...arr)
        };
    };

    const scriptMetrics = calcMetrics(stats.script.times);
    const sceneMetrics = calcMetrics(stats.scene.times);

    logger.info('\n=============================================');
    logger.info('STABILIZATION TEST RESULTS');
    logger.info('=============================================');
    
    logger.info('SCRIPT GENERATION:');
    logger.info(`  Success Rate: ${stats.script.successes}/${NUM_RUNS}`);
    logger.info(`  Average Time: ${scriptMetrics.avg}ms`);
    logger.info(`  Min Time:     ${scriptMetrics.min}ms`);
    logger.info(`  Max Time:     ${scriptMetrics.max}ms`);
    if (stats.script.failures > 0) logger.info(`  Errors:       ${JSON.stringify(stats.script.errors)}`);

    logger.info('\nSCENE GENERATION:');
    logger.info(`  Success Rate: ${stats.scene.successes}/${stats.script.successes} (attempted)`);
    logger.info(`  Average Time: ${sceneMetrics.avg}ms`);
    logger.info(`  Min Time:     ${sceneMetrics.min}ms`);
    logger.info(`  Max Time:     ${sceneMetrics.max}ms`);
    if (stats.scene.failures > 0) logger.info(`  Errors:       ${JSON.stringify(stats.scene.errors)}`);
    
    logger.info('=============================================');
    
    if (stats.scene.successes === NUM_RUNS) {
        logger.info('ACCEPTANCE CRITERIA MET: 5 out of 5 runs completed successfully.');
    } else {
        logger.error('ACCEPTANCE CRITERIA FAILED: Less than 5 successful scene generations.');
    }
}

runTests().catch(console.error);
