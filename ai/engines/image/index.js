/**
 * Image Engine
 * Orchestrates ComfyUI image generation through the ComfyProvider.
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const logger = new Logger('Image');
const debug = require('../../utils/debugInstrumentation');
const ComfyProvider = require('../../providers/comfy.provider');
const comfyProvider = new ComfyProvider('Image');

async function generateImage(prompt, sceneNumber = 1) {
    const startTime = Date.now();
    debug.checkpoint("IMAGE 01", "Entering generateImage()");

    try {
        debug.checkpoint("IMAGE 02", "Calling comfyProvider.generate");
        const result = await comfyProvider.generate(prompt, { sceneNumber });
        debug.checkpoint("IMAGE 03", "ComfyProvider completed", result);

        const destImagePath = path.join(config.OUTPUT_PATH, 'images', result.filename);
        debug.checkpoint("IMAGE 04", `Destination path: ${destImagePath}`);
        
        await fs.mkdir(path.dirname(destImagePath), { recursive: true });
        debug.checkpoint("IMAGE 05", "Copy started");
        
        await fs.copyFile(result.sourcePath, destImagePath);
        debug.checkpoint("IMAGE 06", "Copy completed");
        
        const executionTime = Date.now() - startTime;
        
        logger.block('IMAGE GENERATED', {
            'Prompt': prompt,
            'Prompt ID': result.promptId,
            'Saved Image': destImagePath,
            'Execution Time': `${executionTime}ms`
        });

        logger.info(`Scene Number: ${sceneNumber} | Prompt ID: ${result.promptId} | Queue Length: ${result.queueLength} | Response Time: ${executionTime}ms`);

        const returnObj = {
            success: true,
            engine: "Image",
            data: { image: destImagePath },
            metadata: {
                prompt_id: result.promptId,
                width: result.width,
                height: result.height,
                checkpoint: result.checkpoint,
                sampler: result.sampler,
                seed: result.seed,
                negativePrompt: result.negativePrompt,
            },
            duration: executionTime,
            timestamp: new Date().toISOString(),
            version: config.VERSION
        };

        debug.checkpoint("IMAGE 07", "Returning success object", returnObj);
        return returnObj;
    } catch (error) {
        logger.error(`Failed to generate image for Scene ${sceneNumber}.`, error);
        throw error;
    }
}

module.exports = {
    generateImage
};
