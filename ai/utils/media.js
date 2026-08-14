const { spawn } = require('child_process');
const fs = require('fs').promises;

/**
 * Spawns a child process and returns a Promise that resolves with stdout and stderr.
 */
function spawnAsync(command, args) {
    return new Promise((resolve, reject) => {
        const proc = spawn(command, args);
        
        let stdout = '';
        let stderr = '';
        
        proc.stdout.on('data', (data) => { stdout += data.toString(); });
        proc.stderr.on('data', (data) => { stderr += data.toString(); });
        
        proc.on('close', (code) => {
            if (code !== 0) {
                const err = new Error(`Command ${command} failed with exit code ${code}\nStderr: ${stderr}`);
                err.code = code;
                err.stdout = stdout;
                err.stderr = stderr;
                return reject(err);
            }
            resolve({ stdout, stderr });
        });
        
        proc.on('error', (err) => {
            reject(err);
        });
    });
}

/**
 * Retrieves full metadata for an audio file using ffprobe.
 */
async function getAudioMetadata(filepath) {
    const { stdout } = await spawnAsync('ffprobe', [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filepath
    ]);
    
    const parsed = JSON.parse(stdout);
    const stream = parsed.streams.find(s => s.codec_type === 'audio');
    
    if (!stream) {
        throw new Error('No audio stream found in file.');
    }
    
    return {
        duration: parseFloat(stream.duration || parsed.format.duration),
        codec: stream.codec_name,
        sample_rate: parseInt(stream.sample_rate),
        channels: parseInt(stream.channels),
        bitrate: parseInt(stream.bit_rate || parsed.format.bit_rate),
        format: parsed.format.format_name,
        filename: parsed.format.filename,
        size: parseInt(parsed.format.size)
    };
}

/**
 * Retrieves metadata for an image file using ffprobe.
 */
async function getImageMetadata(filepath) {
    const { stdout } = await spawnAsync('ffprobe', [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filepath
    ]);
    
    const parsed = JSON.parse(stdout);
    const stream = parsed.streams.find(s => s.codec_type === 'video'); // Images are video streams in ffprobe
    
    if (!stream) {
        throw new Error('No image stream found in file.');
    }
    
    return {
        width: stream.width,
        height: stream.height,
        codec: stream.codec_name,
        format: parsed.format.format_name,
        filename: parsed.format.filename,
        size: parseInt(parsed.format.size)
    };
}

/**
 * Retrieves full metadata for a video file using ffprobe.
 */
async function getVideoMetadata(filepath) {
    const { stdout } = await spawnAsync('ffprobe', [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filepath
    ]);
    
    const parsed = JSON.parse(stdout);
    const stream = parsed.streams.find(s => s.codec_type === 'video');
    const audioStream = parsed.streams.find(s => s.codec_type === 'audio');
    
    if (!stream) {
        throw new Error('No video stream found in file.');
    }
    
    return {
        width: stream.width,
        height: stream.height,
        duration: parseFloat(stream.duration || parsed.format.duration),
        codec: stream.codec_name,
        fps: eval(stream.r_frame_rate), // Evaluate fractions like 30/1
        format: parsed.format.format_name,
        filename: parsed.format.filename,
        size: parseInt(parsed.format.size),
        audioCodec: audioStream ? audioStream.codec_name : null
    };
}

/**
 * Verifies an image is valid (readable, correct type, non-zero size, no corruption).
 */
async function verifyImage(filepath) {
    // 1. Check readability and size
    const stat = await fs.stat(filepath);
    if (stat.size === 0) {
        throw new Error('File is 0 bytes');
    }
    
    // 2. Extract metadata
    let meta;
    try {
        meta = await getImageMetadata(filepath);
    } catch (e) {
        throw new Error(`Corrupt or unreadable image: ${e.message}`);
    }
    
    // 3. Verify format
    const codec = meta.codec.toLowerCase();
    if (codec !== 'png' && codec !== 'mjpeg' && codec !== 'jpeg') {
        throw new Error(`Unsupported image codec: ${codec}. Expected png or jpeg.`);
    }
    
    if (!meta.width || !meta.height) {
        throw new Error('Could not determine image dimensions');
    }
    
    return true;
}

/**
 * Verifies an audio file is valid.
 */
async function verifyAudio(filepath) {
    const stat = await fs.stat(filepath);
    if (stat.size === 0) {
        throw new Error('File is 0 bytes');
    }
    
    let meta;
    try {
        meta = await getAudioMetadata(filepath);
    } catch (e) {
        throw new Error(`Corrupt or unreadable audio: ${e.message}`);
    }
    
    if (!meta.duration || meta.duration <= 0) {
        throw new Error('Invalid audio duration');
    }
    
    return true;
}

/**
 * Verifies a video file is valid.
 */
async function verifyVideo(filepath) {
    const stat = await fs.stat(filepath);
    if (stat.size === 0) {
        throw new Error('File is 0 bytes');
    }
    
    let meta;
    try {
        meta = await getVideoMetadata(filepath);
    } catch (e) {
        throw new Error(`Corrupt or unreadable video: ${e.message}`);
    }
    
    if (!meta.duration || meta.duration <= 0) {
        throw new Error('Invalid video duration');
    }
    
    return true;
}

/**
 * Validates a subtitle file (SRT).
 * Synchronous because it reads a small text file.
 */
function validateSubtitle(filepath) {
    const fsSync = require('fs');
    if (!fsSync.existsSync(filepath)) {
        throw new Error('File does not exist');
    }
    
    const content = fsSync.readFileSync(filepath, 'utf8');
    if (!content.trim()) {
        throw new Error('Subtitle file is empty');
    }
    
    if (!content.includes('-->')) {
        throw new Error('Subtitle file does not contain valid cue timestamps');
    }
    
    return true;
}

module.exports = {
    spawnAsync,
    getAudioMetadata,
    getImageMetadata,
    getVideoMetadata,
    verifyImage,
    verifyAudio,
    verifyVideo,
    validateImage: verifyImage,
    validateVideo: verifyVideo,
    validateSubtitle
};
