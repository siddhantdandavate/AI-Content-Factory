const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const media = require('../../utils/media');
const transcriptionProvider = require('../../providers/transcription.provider');

function generateHash(data) {
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/**
 * 1. loadTimeline()
 */
async function loadTimeline(projectDir) {
    const timelinePath = path.join(projectDir, 'timeline', 'timeline.json');
    try {
        const raw = await fs.readFile(timelinePath, 'utf-8');
        const timeline = JSON.parse(raw);
        if (!timeline.schemaVersion || !timeline.scenes || typeof timeline.totalDuration !== 'number') {
            throw new Error("Invalid timeline schema");
        }
        return { timeline, raw, timelinePath };
    } catch (e) {
        throw new Error(`Failed to load timeline: ${e.message}`);
    }
}

/**
 * 2. validateAssets()
 */
async function validateAssets(projectDir, timeline) {
    const voicePath = path.join(projectDir, 'voice', 'voice_full.wav');
    try {
        await fs.access(voicePath);
    } catch {
        throw new Error(`Voice asset not found at ${voicePath}`);
    }
    
    const audioMeta = await media.getAudioMetadata(voicePath);
    if (!audioMeta || !audioMeta.duration) {
        throw new Error("Could not determine audio duration.");
    }
    
    // Check against timeline duration (tolerance of 1.0s for audio vs video)
    if (Math.abs(audioMeta.duration - timeline.totalDuration) > 1.0) {
        throw new Error(`Audio duration (${audioMeta.duration}) does not match timeline duration (${timeline.totalDuration})`);
    }
    
    const audioStat = await fs.stat(voicePath);
    return { voicePath, audioMeta, audioStat };
}

/**
 * 3. transcribeAudio()
 */
async function transcribeAudio(voicePath, options) {
    const result = await transcriptionProvider.transcribe(voicePath, options);
    if (!result.success) {
        throw Object.assign(new Error(result.message), result);
    }
    return result;
}

/**
 * 4. normalizeTranscript()
 */
function normalizeTranscript(transcript) {
    let { words, segments, text } = transcript;
    
    words = (words || []).map(w => ({
        ...w,
        start: Math.max(0, parseFloat(w.start)),
        end: Math.max(0, parseFloat(w.end))
    })).filter(w => w.end > w.start && !isNaN(w.start) && !isNaN(w.end));
    
    words.sort((a, b) => a.start - b.start);
    
    return { words, segments, text };
}

/**
 * 5. alignTranscript()
 */
function alignTranscript(transcript, timeline) {
    const totalDuration = timeline.totalDuration;
    const tolerance = 0.05;
    
    let alignedWords = [];
    for (const w of transcript.words) {
        let start = w.start;
        let end = w.end;
        
        if (start > totalDuration + tolerance) continue;
        if (end > totalDuration) {
            end = totalDuration;
        }
        
        if (end > start) {
            alignedWords.push({ start, end, text: w.text });
        }
    }
    return alignedWords;
}

/**
 * 6. generateCues()
 */
function generateCues(words) {
    const MAX_CHARS = config.SUBTITLE_MAX_CHARS_PER_CUE;
    const MIN_DUR = config.SUBTITLE_MIN_DURATION;
    const MAX_DUR = config.SUBTITLE_MAX_DURATION;
    
    const cues = [];
    let currentCue = null;
    
    const isPunctuation = (txt) => /[.!?]$/.test(txt);
    
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        
        if (!currentCue) {
            currentCue = { start: w.start, end: w.end, text: w.text };
            continue;
        }
        
        const possibleText = currentCue.text + ' ' + w.text;
        const possibleDuration = w.end - currentCue.start;
        
        let shouldSplit = false;
        
        if (possibleText.length > MAX_CHARS) shouldSplit = true;
        if (possibleDuration > MAX_DUR) shouldSplit = true;
        
        // Punctuation split
        if (isPunctuation(currentCue.text) && possibleDuration >= MIN_DUR) {
            shouldSplit = true;
        }
        
        if (shouldSplit) {
            cues.push(currentCue);
            currentCue = { start: w.start, end: w.end, text: w.text };
        } else {
            currentCue.text = possibleText;
            currentCue.end = w.end;
        }
    }
    if (currentCue) cues.push(currentCue);
    
    return cues;
}

/**
 * 7. validateCues()
 */
function validateCues(cues, totalDuration) {
    const tolerance = 0.05;
    const valid = [];
    
    for (let i = 0; i < cues.length; i++) {
        let c = { ...cues[i] };
        
        if (c.start < 0) c.start = 0;
        if (c.end > totalDuration + tolerance) c.end = totalDuration;
        if (c.end <= c.start) continue; // skip invalid
        
        // Avoid overlaps
        if (valid.length > 0) {
            const prev = valid[valid.length - 1];
            if (c.start < prev.end) {
                // Ambiguous overlap. We clamp it safely.
                if (prev.end - c.start < 0.2) { // small overlap, push c.start forward
                    c.start = prev.end;
                } else {
                    // pull prev.end back
                    prev.end = c.start;
                }
            }
        }
        
        if (c.end > c.start) valid.push(c);
    }
    return valid;
}

/**
 * Format timestamps for SRT (HH:MM:SS,mmm)
 */
function formatSrtTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
}

/**
 * Format timestamps for VTT (HH:MM:SS.mmm)
 */
function formatVttTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

/**
 * 8. writeSubtitleFiles()
 */
async function writeSubtitleFiles(projectDir, cues) {
    const subtitleDir = path.join(projectDir, 'subtitles');
    await fs.mkdir(subtitleDir, { recursive: true });
    
    // SRT
    let srtData = "";
    for (let i = 0; i < cues.length; i++) {
        const c = cues[i];
        srtData += `${i + 1}\n`;
        srtData += `${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n`;
        srtData += `${c.text}\n\n`;
    }
    
    // VTT
    let vttData = "WEBVTT\n\n";
    for (let i = 0; i < cues.length; i++) {
        const c = cues[i];
        vttData += `${i + 1}\n`;
        vttData += `${formatVttTime(c.start)} --> ${formatVttTime(c.end)}\n`;
        vttData += `${c.text}\n\n`;
    }
    
    const srtTmp = path.join(subtitleDir, 'subtitles.srt.tmp');
    const vttTmp = path.join(subtitleDir, 'subtitles.vtt.tmp');
    const srtFinal = path.join(subtitleDir, 'subtitles.srt');
    const vttFinal = path.join(subtitleDir, 'subtitles.vtt');
    
    await fs.writeFile(srtTmp, srtData, 'utf-8');
    await fs.writeFile(vttTmp, vttData, 'utf-8');
    
    await fs.rename(srtTmp, srtFinal);
    await fs.rename(vttTmp, vttFinal);
    
    return { srtPath: srtFinal, vttPath: vttFinal };
}

/**
 * 9. updateTimeline()
 */
async function updateTimeline(timeline, rawTimeline, timelinePath, subtitlePaths) {
    // Only update if existing schema supports it, we'll just inject subtitleTrack
    const newTimeline = JSON.parse(rawTimeline);
    newTimeline.subtitleTrack = subtitlePaths.srtPath; // referencing the srt
    await fs.writeFile(timelinePath, JSON.stringify(newTimeline, null, 4), 'utf-8');
    return newTimeline;
}

/**
 * 10. updateManifest() (and metadata)
 */
async function updateManifest(projectDir, metadataContent) {
    const metaPath = path.join(projectDir, 'subtitles', 'subtitles.meta.json');
    await fs.writeFile(metaPath, JSON.stringify(metadataContent, null, 4), 'utf-8');
}

/**
 * Main Engine Entry
 */
async function generateSubtitle(projectId, options = {}) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const logger = new Logger('Subtitle', projectDir);
    
    try {
        logger.info(`SUBTITLE 01 Entering generateSubtitle()`);
        
        // Load timeline
        const { timeline, raw, timelinePath } = await loadTimeline(projectDir);
        logger.info(`SUBTITLE 02 Timeline loaded`);
        
        // Validate Audio
        const { voicePath, audioMeta, audioStat } = await validateAssets(projectDir, timeline);
        logger.info(`SUBTITLE 03 Audio validated`);
        
        // Calculate hash (ignore fields we inject)
        const hashableTimeline = JSON.parse(JSON.stringify(timeline));
        delete hashableTimeline.subtitleTrack;
        
        const timelineHash = generateHash(hashableTimeline);
        const audioHash = generateHash({ size: audioStat.size, mtime: audioStat.mtimeMs });
        const configHash = generateHash({
            SUBTITLE_MAX_CHARS_PER_CUE: config.SUBTITLE_MAX_CHARS_PER_CUE,
            SUBTITLE_MIN_DURATION: config.SUBTITLE_MIN_DURATION,
            SUBTITLE_MAX_DURATION: config.SUBTITLE_MAX_DURATION
        });
        
        // Resume check
        const metaPath = path.join(projectDir, 'subtitles', 'subtitles.meta.json');
        let shouldRegenerate = true;
        try {
            const existingMeta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
            const srtValid = (await fs.stat(path.join(projectDir, 'subtitles', 'subtitles.srt'))).size > 0;
            const vttValid = (await fs.stat(path.join(projectDir, 'subtitles', 'subtitles.vtt'))).size > 0;
            
            if (srtValid && vttValid && 
                existingMeta.timelineHash === timelineHash && 
                existingMeta.audioHash === audioHash && 
                existingMeta.configHash === configHash) {
                shouldRegenerate = false;
            }
        } catch (e) {
            // Missing or invalid, so we regenerate
        }
        
        if (!shouldRegenerate) {
            logger.info("Resuming Subtitles (Valid cache found)");
            return {
                success: true,
                projectId,
                srtPath: path.join(projectDir, 'subtitles', 'subtitles.srt'),
                vttPath: path.join(projectDir, 'subtitles', 'subtitles.vtt'),
                resumed: true
            };
        }
        
        logger.info(`SUBTITLE 04 Transcription started`);
        const transcriptionDurationStart = Date.now();
        const rawTranscript = await transcribeAudio(voicePath, options);
        const transcriptionDuration = Date.now() - transcriptionDurationStart;
        logger.info(`SUBTITLE 05 Transcription completed`);
        
        const normalized = normalizeTranscript(rawTranscript);
        logger.info(`SUBTITLE 06 Transcript normalized`);
        
        const aligned = alignTranscript(normalized, timeline);
        logger.info(`SUBTITLE 07 Transcript aligned`);
        
        const cues = generateCues(aligned);
        logger.info(`SUBTITLE 08 Cues generated`);
        
        const validCues = validateCues(cues, timeline.totalDuration);
        logger.info(`SUBTITLE 09 Cues validated`);
        
        const paths = await writeSubtitleFiles(projectDir, validCues);
        logger.info(`SUBTITLE 10 SRT written`);
        logger.info(`SUBTITLE 11 VTT written`);
        
        const subtitleDuration = validCues.length > 0 ? validCues[validCues.length - 1].end : 0;
        
        const meta = {
            version: "1.0.0",
            timelineHash,
            audioHash,
            configHash,
            cueCount: validCues.length,
            audioDuration: audioMeta.duration,
            subtitleDuration,
            transcriptionDuration,
            generatedAt: new Date().toISOString()
        };
        await updateManifest(projectDir, meta);
        logger.info(`SUBTITLE 12 Metadata written`);
        
        await updateTimeline(timeline, raw, timelinePath, paths);
        logger.info(`SUBTITLE 13 Timeline updated`);
        logger.info(`SUBTITLE 14 Manifest updated`); // usually handled by caller pipeline, but we log here
        logger.info(`SUBTITLE 15 Subtitle generation complete`);
        
        return {
            success: true,
            projectId,
            ...paths,
            cueCount: validCues.length,
            audioDuration: audioMeta.duration,
            subtitleDuration,
            transcriptionDuration,
            resumed: false
        };

    } catch (error) {
        logger.error(`Subtitle generation failed`, error);
        
        const isStructured = error.success === false;
        
        return {
            success: false,
            engine: "subtitle",
            stage: "unknown",
            errorCode: isStructured ? error.errorCode : "SUBTITLE_ERROR",
            message: error.message,
            retryable: isStructured ? error.retryable : false,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateSubtitle
};
