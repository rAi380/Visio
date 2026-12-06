import { getCache, setCache } from '../config/redis.js';
import {
  DetectedTopic,
  Meeting,
  Transcript,
  VisualResource,
} from '../models/index.js';
import {
  detectEducationalTopic,
  isGeminiConfigured,
} from './geminiService.js';
import { searchEducationalVisuals } from './imageSearchService.js';

// Per-meeting rolling buffer and cooldown state
const meetingContextState = new Map();
const SEARCH_COOLDOWN_MS = 8000;
const MIN_CONFIDENCE_THRESHOLD = 0.55;

function getOrCreateContext(meetingId) {
  if (!meetingContextState.has(meetingId)) {
    meetingContextState.set(meetingId, {
      utterances: [],
      currentTopic: '',
      recentTopics: [],
      lastSearchAt: 0,
      isAnalyzing: false,
    });
  }
  return meetingContextState.get(meetingId);
}

export function clearMeetingContext(meetingId) {
  meetingContextState.delete(meetingId);
}

function normalizeTopicKey(str = '') {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function processTeacherTranscript({
  io,
  meetingId,
  speakerId,
  speakerName,
  text,
  language = 'en-US',
  source = 'live',
  forceAnalyze = false,
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText || cleanText.length < 3) {
    return null;
  }

  // 1. Save transcript utterance
  const transcriptEntry = await Transcript.create({
    meetingId,
    speakerId,
    speakerName,
    text: cleanText,
    language,
    source,
    timestamp: new Date().toISOString(),
  });

  io.to(meetingId).emit('ai:transcript-added', transcriptEntry);

  // 2. Check if AI assistant is enabled for this meeting
  const meeting = await Meeting.findOne({ meetingId });
  if (!meeting || !meeting.aiAssistantEnabled) {
    return { transcript: transcriptEntry, aiSkipped: true };
  }

  const ctx = getOrCreateContext(meetingId);
  ctx.utterances.push(cleanText);
  if (ctx.utterances.length > 10) {
    ctx.utterances = ctx.utterances.slice(-10);
  }

  // Skip very short non-substantive utterances unless forced
  const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
  if (!forceAnalyze && wordCount < 4) {
    return { transcript: transcriptEntry, aiSkipped: true };
  }

  if (ctx.isAnalyzing) {
    return { transcript: transcriptEntry, aiSkipped: true };
  }

  if (!isGeminiConfigured()) {
    io.to(meetingId).emit('ai:visual-error', {
      message: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI topic detection.',
    });
    return { transcript: transcriptEntry, aiSkipped: true };
  }

  ctx.isAnalyzing = true;

  try {
    const transcriptWindow = ctx.utterances.join(' ');
    const detection = await detectEducationalTopic({
      transcriptWindow,
      latestUtterance: cleanText,
      currentTopic: ctx.currentTopic,
      recentTopics: ctx.recentTopics,
      language,
    });

    if (!detection || !detection.topic) {
      return { transcript: transcriptEntry, detection: null };
    }

    const confidence = Number(detection.confidence || 0);
    const normalizedTopic = normalizeTopicKey(detection.topic);
    const normalizedCurrent = normalizeTopicKey(ctx.currentTopic);
    const now = Date.now();
    const cooldownElapsed = now - ctx.lastSearchAt >= SEARCH_COOLDOWN_MS;

    const isNewTopic =
      normalizedTopic &&
      normalizedTopic !== normalizedCurrent &&
      !ctx.recentTopics.some((t) => normalizeTopicKey(t) === normalizedTopic);

    const shouldTriggerSearch =
      forceAnalyze ||
      (detection.shouldSearch &&
        confidence >= MIN_CONFIDENCE_THRESHOLD &&
        (isNewTopic || normalizedTopic !== normalizedCurrent) &&
        cooldownElapsed);

    if (!shouldTriggerSearch) {
      return { transcript: transcriptEntry, detection, searched: false };
    }

    // Update topic context state
    ctx.currentTopic = detection.topic;
    if (!ctx.recentTopics.includes(detection.topic)) {
      ctx.recentTopics.push(detection.topic);
    }
    ctx.lastSearchAt = now;

    const fallbackQuery = `${detection.topic} ${detection.concept || ''} diagram`.trim();
    const resolvedSearchQuery = (detection.searchQuery || '').trim() || fallbackQuery;

    // Persist detected topic
    const savedTopic = await DetectedTopic.create({
      meetingId,
      topic: detection.topic,
      concept: detection.concept || detection.topic,
      searchQuery: resolvedSearchQuery,
      confidence,
      keyPoints: Array.isArray(detection.keyPoints) ? detection.keyPoints : [],
      whiteboardDiagram: detection.whiteboardSuggestion || null,
      transcriptExcerpt: cleanText,
      detectedAt: new Date().toISOString(),
    });

    io.to(meetingId).emit('ai:topic-detected', savedTopic);

    if (detection.whiteboardSuggestion) {
      io.to(meetingId).emit('ai:whiteboard-suggested', {
        topicId: savedTopic._id,
        topic: savedTopic.topic,
        diagram: detection.whiteboardSuggestion,
      });
    }

    // Check Redis cache for this topic inside this meeting
    const topicCacheKey = `topic:${meetingId}:${normalizedTopic}`;
    const existingVisuals = await VisualResource.find({ meetingId });
    const excludeUrls = existingVisuals.map((v) => v.imageUrl);

    let imageCandidates = await getCache(topicCacheKey);
    if (!imageCandidates) {
      imageCandidates = await searchEducationalVisuals(
        resolvedSearchQuery,
        { excludeUrls, limit: 5 }
      );
      if (imageCandidates.length > 0) {
        await setCache(topicCacheKey, imageCandidates, 1800);
      }
    } else {
      imageCandidates = imageCandidates.filter((img) => !excludeUrls.includes(img.imageUrl));
    }

    if (!imageCandidates || imageCandidates.length === 0) {
      io.to(meetingId).emit('ai:visual-error', {
        topic: savedTopic.topic,
        message: `Detected "${savedTopic.topic}", but no open-licensed diagrams were returned for "${savedTopic.searchQuery}".`,
      });
      return { transcript: transcriptEntry, detection: savedTopic, visuals: [] };
    }

    const initialStatus = meeting.aiAutoApprove ? 'approved' : 'suggested';
    const createdVisuals = [];

    for (let i = 0; i < imageCandidates.length; i += 1) {
      const candidate = imageCandidates[i];
      const savedVisual = await VisualResource.create({
        meetingId,
        topicId: savedTopic._id,
        topic: savedTopic.topic,
        concept: savedTopic.concept,
        title: candidate.title,
        imageUrl: candidate.imageUrl,
        thumbUrl: candidate.thumbUrl,
        source: candidate.source,
        attribution: candidate.attribution,
        license: candidate.license,
        sourcePageUrl: candidate.sourcePageUrl,
        // In auto-approve mode, promote the top diagram immediately for students
        status: i === 0 && initialStatus === 'approved' ? 'approved' : 'suggested',
        isPinnedToStage: false,
      });
      createdVisuals.push(savedVisual);
    }

    io.to(meetingId).emit('ai:visual-found', {
      topic: savedTopic,
      visuals: createdVisuals,
    });

    return {
      transcript: transcriptEntry,
      detection: savedTopic,
      visuals: createdVisuals,
    };
  } catch (err) {
    console.error('[AI Pipeline] Error processing transcript:', err.message);
    io.to(meetingId).emit('ai:visual-error', {
      message: err.message || 'Failed to analyze speech context.',
    });
    return { transcript: transcriptEntry, error: err.message };
  } finally {
    ctx.isAnalyzing = false;
  }
}

export async function manualVisualSearch({
  io,
  meetingId,
  query,
  topicLabel,
  autoApprove = false,
}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];

  const existingVisuals = await VisualResource.find({ meetingId });
  const excludeUrls = existingVisuals.map((v) => v.imageUrl);

  const imageCandidates = await searchEducationalVisuals(cleanQuery, {
    excludeUrls,
    limit: 5,
  });

  if (!imageCandidates.length) {
    io.to(meetingId).emit('ai:visual-error', {
      topic: topicLabel || cleanQuery,
      message: `No open-licensed diagrams found for "${cleanQuery}". Try broader keywords.`,
    });
    return [];
  }

  const savedTopic = await DetectedTopic.create({
    meetingId,
    topic: topicLabel || cleanQuery,
    concept: 'Manual Teacher Search',
    searchQuery: cleanQuery,
    confidence: 1.0,
    keyPoints: [],
    transcriptExcerpt: `Teacher searched: ${cleanQuery}`,
    detectedAt: new Date().toISOString(),
  });

  io.to(meetingId).emit('ai:topic-detected', savedTopic);

  const createdVisuals = [];
  for (let i = 0; i < imageCandidates.length; i += 1) {
    const candidate = imageCandidates[i];
    const savedVisual = await VisualResource.create({
      meetingId,
      topicId: savedTopic._id,
      topic: savedTopic.topic,
      concept: savedTopic.concept,
      title: candidate.title,
      imageUrl: candidate.imageUrl,
      thumbUrl: candidate.thumbUrl,
      source: candidate.source,
      attribution: candidate.attribution,
      license: candidate.license,
      sourcePageUrl: candidate.sourcePageUrl,
      status: i === 0 && autoApprove ? 'approved' : 'suggested',
      isPinnedToStage: false,
    });
    createdVisuals.push(savedVisual);
  }

  io.to(meetingId).emit('ai:visual-found', {
    topic: savedTopic,
    visuals: createdVisuals,
  });

  return createdVisuals;
}
