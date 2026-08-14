const fs = require('fs').promises;
const crypto = require('crypto');
const media = require('./media');

const REASONS = {
    MISSING_OUTPUT: 'MISSING_OUTPUT',
    ZERO_BYTE_FILE: 'ZERO_BYTE_FILE',
    INVALID_MEDIA: 'INVALID_MEDIA',
    SIGNATURE_MISMATCH: 'SIGNATURE_MISMATCH',
    CONFIG_MISMATCH: 'CONFIG_MISMATCH',
    CORRUPTED_OUTPUT: 'CORRUPTED_OUTPUT'
};

/**
 * Creates a deterministic SHA-256 signature from arbitrary JSON-serializable inputs.
 * @param {any} input - The input data to hash
 * @returns {string} - The SHA-256 hash
 */
function generateSignature(input) {
    const str = typeof input === 'string' ? input : JSON.stringify(input);
    return crypto.createHash('sha256').update(str).digest('hex');
}

/**
 * Validates a cached output file against an expected input signature.
 * @param {string} filepath - Path to the cached output file
 * @param {string} expectedSignature - The input signature stored in the manifest
 * @param {any} currentInput - The current input data to generate a new signature from
 * @param {string} mediaType - Type of media for structural validation ('image', 'audio', 'video', 'subtitle', 'json', 'text', 'none')
 * @returns {Promise<Object>} - Validation result object
 */
async function validateCache(filepath, expectedSignature, currentInput, mediaType = 'none') {
    const currentSignature = currentInput !== undefined ? generateSignature(currentInput) : null;
    
    // 1. Check Signature Mismatch (fastest fail)
    if (expectedSignature && currentSignature && expectedSignature !== currentSignature) {
        return { valid: false, reason: REASONS.SIGNATURE_MISMATCH, signature: currentSignature, size: 0 };
    }

    // 2. Check Existence and Size
    let stat;
    try {
        stat = await fs.stat(filepath);
    } catch (err) {
        return { valid: false, reason: REASONS.MISSING_OUTPUT, signature: currentSignature, size: 0 };
    }

    if (stat.size === 0) {
        return { valid: false, reason: REASONS.ZERO_BYTE_FILE, signature: currentSignature, size: 0 };
    }

    // 3. Structural/Media Validation
    try {
        if (mediaType === 'image') {
            await media.verifyImage(filepath);
        } else if (mediaType === 'audio') {
            await media.verifyAudio(filepath);
        } else if (mediaType === 'video') {
            await media.verifyVideo(filepath);
        } else if (mediaType === 'subtitle') {
            media.validateSubtitle(filepath);
        } else if (mediaType === 'json') {
            const data = await fs.readFile(filepath, 'utf8');
            JSON.parse(data);
        }
    } catch (err) {
        return { valid: false, reason: REASONS.CORRUPTED_OUTPUT, signature: currentSignature, size: stat.size };
    }

    // Cache is valid
    return {
        valid: true,
        reason: null,
        signature: currentSignature || expectedSignature,
        size: stat.size
    };
}

module.exports = {
    REASONS,
    generateSignature,
    validateCache
};
