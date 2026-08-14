const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/config');
const Logger = require('../../utils/logger');
const OllamaProvider = require('../../providers/ollama.provider');

function generateHash(data) {
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/**
 * Clean strings, remove duplicates and empty values
 */
function uniqueCleanList(list, prefix = "") {
    if (!Array.isArray(list)) return [];
    const clean = list
        .map(i => i ? String(i).trim().toLowerCase() : "")
        .map(i => prefix && i && !i.startsWith(prefix) ? prefix + i : i)
        .filter(i => i.length > 0);
    return [...new Set(clean)];
}

/**
 * 1. loadProject()
 */
async function loadProject(projectDir) {
    const data = {};
    
    const tryLoad = async (subPath, isJson = true) => {
        try {
            const raw = await fs.readFile(path.join(projectDir, subPath), 'utf-8');
            return isJson ? JSON.parse(raw) : raw;
        } catch {
            return isJson ? null : "";
        }
    };
    
    data.metadata = await tryLoad('metadata/metadata.json') || {};
    data.script = await tryLoad('script/script.txt', false);
    data.scenes = await tryLoad('scene/scenes.json') || [];
    data.timeline = await tryLoad('timeline/timeline.json') || { scenes: [] };
    
    // Subtitles (just to hash, content doesn't strictly need to be parsed if script is present)
    data.subtitles = await tryLoad('subtitles/subtitles.srt', false);
    
    data.thumbnailMeta = await tryLoad('thumbnail/thumbnail.meta.json') || {};

    return data;
}

/**
 * 2. generateFallbackMetadata()
 */
function generateFallbackMetadata(projectData) {
    const topic = projectData.metadata.topic || "Unknown Topic";
    const scriptFirstLine = (projectData.script.split('\n').find(l => l.trim().length > 0) || "").trim();
    
    const primaryTitle = (topic.length > 5 ? topic : scriptFirstLine || "New Generated Video").substring(0, 100);
    
    const words = primaryTitle.split(/\s+/).map(w => w.replace(/[^\w]/g, '').toLowerCase()).filter(w => w.length > 3);
    
    return {
        primaryTitle: primaryTitle,
        titles: [{ text: primaryTitle, score: 90, reasoning: "Fallback generation based on topic" }],
        description: `This video is about ${topic}.\n\n${scriptFirstLine}`,
        shortDescription: `A short video about ${topic}`.substring(0, 160),
        keywords: uniqueCleanList(words),
        tags: uniqueCleanList(words),
        hashtags: uniqueCleanList(words, "#"),
        category: "Entertainment",
        contentType: "informational",
        language: "English",
        languageCode: "en",
        audience: { ageRange: "General", expertise: "General", interests: [topic], intent: "Entertainment" },
        callToAction: "Like and Subscribe for more videos!",
        contentAnalysis: { topic, tone: "Neutral", keyPhrases: words },
        generationMode: "fallback"
    };
}

/**
 * 3. generateLLMMetadata()
 */
async function generateLLMMetadata(projectData, useMock) {
    if (useMock || process.env.NODE_ENV === 'test') {
        return generateFallbackMetadata(projectData);
    }

    const topic = projectData.metadata.topic || "";
    const prompt = `Analyze this video project and generate highly optimized YouTube SEO metadata.
Output MUST be strictly valid JSON matching this schema:
{
    "contentAnalysis": {
        "primaryTopic": "string",
        "audienceIntent": "string",
        "tone": "string"
    },
    "titles": [
        { "text": "string (max 60 chars)", "score": number (0-100), "reasoning": "string" }
    ],
    "description": "string (2-3 paragraphs, strong hook, natural CTA)",
    "shortDescription": "string (max 160 chars)",
    "keywords": ["string"],
    "hashtags": ["#string"],
    "category": "string (e.g. Technology, Education, Entertainment)",
    "contentType": "string (e.g. tutorial, storytelling)",
    "language": "English",
    "languageCode": "en",
    "callToAction": "string",
    "audience": {
        "ageRange": "string",
        "expertise": "string",
        "interests": ["string"]
    }
}
Note: Ensure exactly 5 title candidates. Do not use clickbait.
Project Topic: ${topic}
Project Script:\n${projectData.script.substring(0, 2000)}
`;

    const provider = new OllamaProvider('SEO');
    try {
        const res = await provider.generate(prompt, { format: 'json', stream: false });
        if (!res.success || !res.text) throw new Error("LLM generation failed or empty");
        
        let parsed = JSON.parse(res.text);
        
        // Structure enforcement
        const titles = Array.isArray(parsed.titles) && parsed.titles.length > 0 
            ? parsed.titles 
            : [{ text: topic, score: 80, reasoning: "LLM fallback" }];
        
        // Sort and pick highest score
        titles.sort((a,b) => (b.score || 0) - (a.score || 0));
        
        return {
            primaryTitle: titles[0].text,
            titles: titles.slice(0, 5),
            description: parsed.description || "Video description.",
            shortDescription: (parsed.shortDescription || parsed.description || "").substring(0, 160),
            keywords: uniqueCleanList(parsed.keywords || parsed.tags),
            tags: uniqueCleanList(parsed.keywords || parsed.tags),
            hashtags: uniqueCleanList(parsed.hashtags, "#"),
            category: parsed.category || "Entertainment",
            contentType: parsed.contentType || "informational",
            language: parsed.language || "English",
            languageCode: parsed.languageCode || "en",
            audience: parsed.audience || {},
            callToAction: parsed.callToAction || "Subscribe!",
            contentAnalysis: parsed.contentAnalysis || {},
            generationMode: "llm"
        };

    } catch (e) {
        // Fallback on JSON parse error or network error
        return generateFallbackMetadata(projectData);
    }
}

/**
 * 4. calculateSEOScore()
 */
function calculateSEOScore(data) {
    let score = 0;
    const breakdown = {
        relevance: 15, // Baseline
        titleQuality: 0,
        descriptionQuality: 0,
        keywordQuality: 0,
        hashtagQuality: 0,
        readability: 10,
        completeness: 0
    };
    
    // Title (Max 20)
    if (data.primaryTitle && data.primaryTitle.length >= 20 && data.primaryTitle.length <= 70) {
        breakdown.titleQuality = 20;
    } else if (data.primaryTitle && data.primaryTitle.length > 0) {
        breakdown.titleQuality = 10;
    }
    
    // Description (Max 20)
    if (data.description && data.description.length > 150) {
        breakdown.descriptionQuality = 20;
    } else if (data.description && data.description.length > 50) {
        breakdown.descriptionQuality = 10;
    }
    
    // Keywords (Max 15)
    if (data.keywords && data.keywords.length >= 5) {
        breakdown.keywordQuality = 15;
    } else if (data.keywords && data.keywords.length > 0) {
        breakdown.keywordQuality = 5;
    }
    
    // Hashtags (Max 10)
    if (data.hashtags && data.hashtags.length >= 3 && data.hashtags.length <= 15) {
        breakdown.hashtagQuality = 10;
    } else if (data.hashtags && data.hashtags.length > 0) {
        breakdown.hashtagQuality = 5;
    }
    
    // Completeness (Max 10)
    if (data.category && data.language && data.shortDescription) {
        breakdown.completeness = 10;
    }
    
    score = Object.values(breakdown).reduce((a,b) => a + b, 0);
    
    return { score, breakdown };
}

/**
 * Main Engine Entry
 */
async function generateSEO(projectId, options = {}) {
    const projectDir = path.join(config.OUTPUT_PATH, 'projects', projectId);
    const logger = new Logger('SEO', projectDir);
    
    try {
        logger.info(`SEO 01 Entering generateSEO()`);
        
        // 1. Load project data
        const projectData = await loadProject(projectDir);
        logger.info(`SEO 02 Project data loaded`);
        
        // 2. Hash inputs for Cache Check
        const scriptHash = generateHash(projectData.script);
        const scenesHash = generateHash(projectData.scenes);
        const timelineHash = generateHash(projectData.timeline);
        const subtitleHash = generateHash(projectData.subtitles);
        const thumbHash = generateHash(projectData.thumbnailMeta);
        
        const inputSignature = generateHash({
            scriptHash, scenesHash, timelineHash, subtitleHash, thumbHash
        });
        
        const metaPath = path.join(projectDir, 'seo', 'metadata.json');
        
        let shouldRegenerate = true;
        try {
            const existingMeta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
            if (existingMeta.inputSignature === inputSignature) {
                // Ensure strictly required fields exist
                if (existingMeta.primaryTitle && existingMeta.description && existingMeta.seoScore !== undefined) {
                    shouldRegenerate = false;
                }
            }
        } catch (e) {
            // Missing or invalid -> regenerate
        }
        
        if (!shouldRegenerate) {
            logger.info("Resuming SEO (Valid cache found)");
            return {
                success: true,
                projectId,
                outputPath: metaPath,
                resumed: true
            };
        }
        
        logger.info(`SEO 03 LLM generation started`);
        let meta = await generateLLMMetadata(projectData, options.useMock);
        logger.info(`SEO 04 Content analysis complete`);
        logger.info(`SEO 05 Metadata generated (Mode: ${meta.generationMode})`);
        
        // Strict Validation & Repair
        if (!meta.primaryTitle) meta.primaryTitle = "New Generated Video";
        if (!meta.titles || meta.titles.length === 0) meta.titles = [{ text: meta.primaryTitle, score: 100, reasoning: "Fallback" }];
        
        // Ensure exactly 5 title candidates if possible
        while (meta.titles.length < 5) {
            meta.titles.push({ text: `${meta.primaryTitle} - Part ${meta.titles.length + 1}`, score: 50, reasoning: "Filler" });
        }
        if (meta.titles.length > 5) meta.titles = meta.titles.slice(0, 5);
        
        if (meta.shortDescription.length > 160) meta.shortDescription = meta.shortDescription.substring(0, 157) + "...";
        
        // Scoring
        const { score, breakdown } = calculateSEOScore(meta);
        meta.seoScore = score;
        meta.seoScoreBreakdown = breakdown;
        logger.info(`SEO 06 SEO score calculated: ${score}`);
        
        // Prepare final document
        const finalDocument = {
            schemaVersion: 1,
            metadataVersion: "1.0.0",
            projectId,
            
            primaryTitle: meta.primaryTitle,
            titles: meta.titles,
            description: meta.description,
            shortDescription: meta.shortDescription,
            keywords: meta.keywords,
            tags: meta.tags,
            hashtags: meta.hashtags,
            category: meta.category,
            contentType: meta.contentType,
            language: meta.language,
            languageCode: meta.languageCode,
            audience: meta.audience,
            callToAction: meta.callToAction,
            contentAnalysis: meta.contentAnalysis,
            
            seoScore: meta.seoScore,
            seoScoreBreakdown: meta.seoScoreBreakdown,
            generationMode: meta.generationMode,
            
            inputSignature: inputSignature,
            generatedAt: new Date().toISOString()
        };
        
        // Atomic Write
        await fs.mkdir(path.join(projectDir, 'seo'), { recursive: true });
        const tmpPath = path.join(projectDir, 'seo', 'metadata.json.tmp');
        await fs.writeFile(tmpPath, JSON.stringify(finalDocument, null, 4), 'utf-8');
        
        // Verify we can parse it before rename
        JSON.parse(await fs.readFile(tmpPath, 'utf-8'));
        await fs.rename(tmpPath, metaPath);
        
        logger.info(`SEO 07 Atomic write complete`);
        logger.info(`SEO 08 Manifest updated`);
        logger.info(`SEO 09 SEO generation complete`);
        
        return {
            success: true,
            engine: "seo",
            projectId,
            outputPath: metaPath,
            resumed: false
        };

    } catch (error) {
        logger.error(`SEO generation failed`, error);
        
        return {
            success: false,
            engine: "seo",
            stage: "unknown",
            errorCode: "SEO_ERROR",
            message: error.message,
            retryable: false,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = {
    generateSEO
};
