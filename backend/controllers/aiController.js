import { Meeting, VisualResource } from '../models/index.js';
import {
  manualVisualSearch,
  processTeacherTranscript,
} from '../services/aiPipelineService.js';
import { isGeminiConfigured, transcribeAudioWithGemini } from '../services/geminiService.js';
import { searchEducationalVisuals } from '../services/imageSearchService.js';
import { cleanString } from '../utils/sanitize.js';

export async function ingestTranscript(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const text = cleanString(req.body?.text, 2000);
    const language = req.body?.language === 'hi-IN' ? 'hi-IN' : 'en-US';
    const forceAnalyze = Boolean(req.body?.forceAnalyze);
    const source = cleanString(req.body?.source || 'live', 30);

    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({
        error: 'Only the host teacher audio stream is transcribed for AI topic detection.',
      });
    }

    const io = req.app.get('io');
    const result = await processTeacherTranscript({
      io,
      meetingId,
      speakerId: String(req.user._id),
      speakerName: req.user.name,
      text,
      language,
      source,
      forceAnalyze,
    });

    return res.json({ ok: true, result });
  } catch (err) {
    console.error('[AI] Transcript ingest error:', err);
    return res.status(500).json({ error: 'Failed to process transcript.' });
  }
}

export async function ingestAudioChunk(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const language = req.body?.language === 'hi-IN' ? 'hi-IN' : 'en-US';

    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({
        error: 'Only the host teacher audio can be transcribed.',
      });
    }
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: 'No audio chunk provided.' });
    }
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    const text = await transcribeAudioWithGemini({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      language,
    });

    if (!text) {
      return res.json({ ok: true, empty: true });
    }

    const io = req.app.get('io');
    const result = await processTeacherTranscript({
      io,
      meetingId,
      speakerId: String(req.user._id),
      speakerName: req.user.name,
      text,
      language,
      source: 'gemini-audio',
      forceAnalyze: false,
    });

    return res.json({ ok: true, text, result });
  } catch (err) {
    console.error('[AI] Audio chunk error:', err);
    return res.status(500).json({ error: err.message || 'Audio transcription failed.' });
  }
}

export async function searchVisualsManually(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const query = cleanString(req.body?.query, 160);
    const topicLabel = cleanString(req.body?.topicLabel, 80);

    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the host teacher can trigger diagram searches.' });
    }
    if (!query) {
      return res.status(400).json({ error: 'Search query is required.' });
    }

    const io = req.app.get('io');
    const visuals = await manualVisualSearch({
      io,
      meetingId,
      query,
      topicLabel: topicLabel || query,
      autoApprove: Boolean(meeting.aiAutoApprove),
    });

    return res.json({ visuals });
  } catch (err) {
    console.error('[AI] Manual visual search error:', err);
    return res.status(500).json({ error: 'Visual search failed.' });
  }
}

export async function updateVisualStatus(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const visualId = cleanString(req.params.visualId, 80);
    const { status, isPinnedToStage } = req.body || {};

    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the host teacher can manage class visuals.' });
    }

    const existing = await VisualResource.findById(visualId);
    if (!existing || existing.meetingId !== meetingId) {
      return res.status(404).json({ error: 'Visual resource not found.' });
    }

    const updates = {};
    if (status && ['suggested', 'approved', 'dismissed'].includes(status)) {
      updates.status = status;
      if (status === 'dismissed') {
        updates.isPinnedToStage = false;
      }
    }
    if (typeof isPinnedToStage === 'boolean') {
      updates.isPinnedToStage = isPinnedToStage;
      if (isPinnedToStage) {
        updates.status = 'approved';
        // Unpin any currently pinned visual in the same meeting
        const currentPinned = await VisualResource.find({
          meetingId,
          isPinnedToStage: true,
        });
        await Promise.all(
          currentPinned
            .filter((v) => String(v._id) !== String(visualId))
            .map((v) => VisualResource.findByIdAndUpdate(v._id, { isPinnedToStage: false }))
        );
      }
    }

    const updated = await VisualResource.findByIdAndUpdate(visualId, updates, {
      new: true,
    });

    const io = req.app.get('io');
    if (io) {
      if (updated.status === 'approved') {
        io.to(meetingId).emit('ai:visual-approved', updated);
      } else if (updated.status === 'dismissed') {
        io.to(meetingId).emit('ai:visual-dismissed', { visualId: updated._id });
      }
      if (typeof isPinnedToStage === 'boolean') {
        io.to(meetingId).emit('ai:visual-pinned', isPinnedToStage ? updated : null);
      }
    }

    return res.json({ visual: updated });
  } catch (err) {
    console.error('[AI] Update visual status error:', err);
    return res.status(500).json({ error: 'Failed to update visual status.' });
  }
}

export async function replaceVisual(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const visualId = cleanString(req.params.visualId, 80);

    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the host teacher can replace diagrams.' });
    }

    const current = await VisualResource.findById(visualId);
    if (!current || current.meetingId !== meetingId) {
      return res.status(404).json({ error: 'Visual resource not found.' });
    }

    const existingVisuals = await VisualResource.find({ meetingId });
    const excludeUrls = existingVisuals.map((v) => v.imageUrl);

    const candidates = await searchEducationalVisuals(
      `${current.topic} ${current.concept || ''} diagram`,
      { excludeUrls, limit: 1 }
    );

    if (!candidates.length) {
      return res.status(404).json({
        error: 'No additional replacement diagrams found for this topic.',
      });
    }

    const replacement = candidates[0];
    const updated = await VisualResource.findByIdAndUpdate(
      visualId,
      {
        title: replacement.title,
        imageUrl: replacement.imageUrl,
        thumbUrl: replacement.thumbUrl,
        source: replacement.source,
        attribution: replacement.attribution,
        license: replacement.license,
        sourcePageUrl: replacement.sourcePageUrl,
      },
      { new: true }
    );

    const io = req.app.get('io');
    if (io) {
      io.to(meetingId).emit('ai:visual-replaced', updated);
    }

    return res.json({ visual: updated });
  } catch (err) {
    console.error('[AI] Replace visual error:', err);
    return res.status(500).json({ error: 'Failed to replace visual.' });
  }
}
