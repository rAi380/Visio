import crypto from 'node:crypto';
import {
  DetectedTopic,
  Meeting,
  MeetingSummary,
  Participant,
  Transcript,
  VisualResource,
} from '../models/index.js';
import { clearMeetingContext } from '../services/aiPipelineService.js';
import { generateLectureSummary, isGeminiConfigured } from '../services/geminiService.js';
import { cleanString } from '../utils/sanitize.js';

function generateMeetingId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len) =>
    Array.from({ length: len }, () => chars[crypto.randomInt(chars.length)]).join('');
  return `VM-${part(4)}-${part(3)}`;
}

export async function createMeeting(req, res) {
  try {
    if (req.user.role !== 'teacher') {
      return res.status(403).json({
        error: 'Only Teacher accounts can create new classes. Switch role in Profile Settings if needed.',
      });
    }

    const title = cleanString(req.body?.title, 120);
    const subject = cleanString(req.body?.subject, 80) || 'General Education';
    const description = cleanString(req.body?.description, 400);
    const scheduledAt = req.body?.scheduledAt ? String(req.body.scheduledAt) : null;
    const speechLanguage = req.body?.speechLanguage === 'hi-IN' ? 'hi-IN' : 'en-US';
    const aiAssistantEnabled =
      typeof req.body?.aiAssistantEnabled === 'boolean'
        ? req.body.aiAssistantEnabled
        : true;
    const aiAutoApprove = Boolean(req.body?.aiAutoApprove);
    const startImmediately = Boolean(req.body?.startImmediately);

    if (!title || title.length < 3) {
      return res.status(400).json({ error: 'Please provide a lecture title (at least 3 characters).' });
    }

    const meetingId = generateMeetingId();
    const now = new Date().toISOString();

    const meeting = await Meeting.create({
      meetingId,
      title,
      subject,
      description,
      hostId: String(req.user._id),
      hostName: req.user.name,
      status: startImmediately ? 'live' : scheduledAt ? 'scheduled' : 'live',
      scheduledAt,
      startedAt: startImmediately || !scheduledAt ? now : null,
      endedAt: null,
      aiAssistantEnabled,
      aiAutoApprove,
      speechLanguage,
      participantIds: [String(req.user._id)],
      chatMessages: [],
      whiteboardStrokes: [],
    });

    return res.status(201).json({ meeting });
  } catch (err) {
    console.error('[Meetings] Create error:', err);
    return res.status(500).json({ error: 'Unable to create meeting.' });
  }
}

export async function listMeetings(req, res) {
  try {
    const q = cleanString(req.query?.q || '', 100).toLowerCase();
    const statusFilter = cleanString(req.query?.status || '', 20);
    const userId = String(req.user._id);

    const allMeetings = await Meeting.find({}, { sort: { createdAt: -1 } });

    // Filter to meetings the user hosts or participated in
    let userMeetings = allMeetings.filter(
      (m) =>
        String(m.hostId) === userId ||
        (Array.isArray(m.participantIds) && m.participantIds.map(String).includes(userId))
    );

    if (statusFilter && ['scheduled', 'live', 'ended'].includes(statusFilter)) {
      userMeetings = userMeetings.filter((m) => m.status === statusFilter);
    }

    if (q) {
      userMeetings = userMeetings.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.subject.toLowerCase().includes(q) ||
          m.meetingId.toLowerCase().includes(q) ||
          m.hostName.toLowerCase().includes(q)
      );
    }

    // Attach lightweight stats (topic count & summary status)
    const enriched = await Promise.all(
      userMeetings.map(async (m) => {
        const [topicCount, visualCount, summary] = await Promise.all([
          DetectedTopic.countDocuments({ meetingId: m.meetingId }),
          VisualResource.countDocuments({ meetingId: m.meetingId, status: 'approved' }),
          MeetingSummary.findOne({ meetingId: m.meetingId }),
        ]);
        return {
          ...m,
          topicCount,
          approvedVisualCount: visualCount,
          hasSummary: Boolean(summary),
        };
      })
    );

    return res.json({ meetings: enriched });
  } catch (err) {
    console.error('[Meetings] List error:', err);
    return res.status(500).json({ error: 'Unable to fetch meetings.' });
  }
}

export async function getMeetingDetails(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found. Check the Meeting ID and try again.' });
    }

    const [participants, transcripts, detectedTopics, visualResources, summary] =
      await Promise.all([
        Participant.find({ meetingId }, { sort: { joinedAt: 1 } }),
        Transcript.find({ meetingId }, { sort: { timestamp: 1 } }),
        DetectedTopic.find({ meetingId }, { sort: { detectedAt: -1 } }),
        VisualResource.find({ meetingId }, { sort: { createdAt: -1 } }),
        MeetingSummary.findOne({ meetingId }),
      ]);

    const isHost = String(meeting.hostId) === String(req.user._id);

    // Students only see approved visuals (or all if auto-approve), teachers see suggested + approved
    const visibleVisuals = isHost
      ? visualResources.filter((v) => v.status !== 'dismissed')
      : visualResources.filter((v) => v.status === 'approved');

    return res.json({
      meeting,
      isHost,
      participants,
      transcripts,
      detectedTopics,
      visualResources: visibleVisuals,
      summary,
    });
  } catch (err) {
    console.error('[Meetings] Get details error:', err);
    return res.status(500).json({ error: 'Failed to load meeting details.' });
  }
}

export async function joinMeeting(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'No meeting found with that ID.' });
    }
    if (meeting.status === 'ended') {
      return res.status(400).json({ error: 'This lecture has already ended. You can review its notes in History.' });
    }

    const userId = String(req.user._id);
    const participantIds = Array.isArray(meeting.participantIds)
      ? [...meeting.participantIds]
      : [];
    if (!participantIds.includes(userId)) {
      participantIds.push(userId);
    }

    const updates = { participantIds };
    if (String(meeting.hostId) === userId && meeting.status === 'scheduled') {
      updates.status = 'live';
      updates.startedAt = new Date().toISOString();
    }

    const updatedMeeting = await Meeting.findByIdAndUpdate(meeting._id, updates, {
      new: true,
    });

    await Participant.findOneAndUpdate(
      { meetingId, userId },
      {
        meetingId,
        userId,
        name: req.user.name,
        role: req.user.role,
        joinedAt: new Date().toISOString(),
        leftAt: null,
      },
      { upsert: true, new: true }
    );

    return res.json({ meeting: updatedMeeting });
  } catch (err) {
    console.error('[Meetings] Join error:', err);
    return res.status(500).json({ error: 'Failed to join meeting.' });
  }
}

export async function updateMeetingSettings(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the host teacher can update meeting settings.' });
    }

    const updates = {};
    if (typeof req.body?.aiAssistantEnabled === 'boolean') {
      updates.aiAssistantEnabled = req.body.aiAssistantEnabled;
    }
    if (typeof req.body?.aiAutoApprove === 'boolean') {
      updates.aiAutoApprove = req.body.aiAutoApprove;
    }
    if (req.body?.speechLanguage === 'en-US' || req.body?.speechLanguage === 'hi-IN') {
      updates.speechLanguage = req.body.speechLanguage;
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
      updates.title = cleanString(req.body.title, 120);
    }

    const updated = await Meeting.findByIdAndUpdate(meeting._id, updates, { new: true });

    const io = req.app.get('io');
    if (io) {
      io.to(meetingId).emit('ai:settings-updated', {
        aiAssistantEnabled: updated.aiAssistantEnabled,
        aiAutoApprove: updated.aiAutoApprove,
        speechLanguage: updated.speechLanguage,
      });
    }

    return res.json({ meeting: updated });
  } catch (err) {
    console.error('[Meetings] Update error:', err);
    return res.status(500).json({ error: 'Failed to update meeting settings.' });
  }
}

export async function endMeeting(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the host teacher can end the class.' });
    }

    const updated = await Meeting.findByIdAndUpdate(
      meeting._id,
      {
        status: 'ended',
        endedAt: new Date().toISOString(),
      },
      { new: true }
    );

    clearMeetingContext(meetingId);

    const io = req.app.get('io');
    if (io) {
      io.to(meetingId).emit('meeting:ended', {
        meetingId,
        endedAt: updated.endedAt,
      });
    }

    return res.json({ meeting: updated });
  } catch (err) {
    console.error('[Meetings] End error:', err);
    return res.status(500).json({ error: 'Failed to end meeting.' });
  }
}

export async function generateMeetingSummaryHandler(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to generate summaries.',
      });
    }

    const [transcripts, topics] = await Promise.all([
      Transcript.find({ meetingId }, { sort: { timestamp: 1 } }),
      DetectedTopic.find({ meetingId }, { sort: { detectedAt: 1 } }),
    ]);

    if (transcripts.length === 0 && topics.length === 0) {
      return res.status(400).json({
        error: 'No transcripts or detected topics exist for this meeting yet.',
      });
    }

    const aiResult = await generateLectureSummary({
      meetingTitle: meeting.title,
      subject: meeting.subject,
      transcripts,
      topics,
    });

    const summaryDoc = await MeetingSummary.findOneAndUpdate(
      { meetingId },
      {
        meetingId,
        overview: aiResult.overview || '',
        importantTopics: Array.isArray(aiResult.importantTopics)
          ? aiResult.importantTopics
          : [],
        keyTakeaways: Array.isArray(aiResult.keyTakeaways) ? aiResult.keyTakeaways : [],
        quizQuestions: Array.isArray(aiResult.quizQuestions)
          ? aiResult.quizQuestions
          : [],
        generatedAt: new Date().toISOString(),
      },
      { upsert: true, new: true }
    );

    return res.json({ summary: summaryDoc });
  } catch (err) {
    console.error('[Meetings] Summary error:', err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || 'Failed to generate lecture summary.' });
  }
}

export async function downloadMeetingNotes(req, res) {
  try {
    const meetingId = cleanString(req.params.meetingId, 40).toUpperCase();
    const meeting = await Meeting.findOne({ meetingId });
    if (!meeting) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }

    const [transcripts, topics, visuals, summary] = await Promise.all([
      Transcript.find({ meetingId }, { sort: { timestamp: 1 } }),
      DetectedTopic.find({ meetingId }, { sort: { detectedAt: 1 } }),
      VisualResource.find({ meetingId, status: 'approved' }),
      MeetingSummary.findOne({ meetingId }),
    ]);

    const lines = [
      `# ${meeting.title}`,
      `Meeting ID: ${meeting.meetingId}`,
      `Subject: ${meeting.subject}`,
      `Educator: ${meeting.hostName}`,
      `Date: ${new Date(meeting.startedAt || meeting.createdAt).toLocaleString()}`,
      '',
    ];

    if (summary) {
      lines.push('## Lecture Summary', summary.overview, '');
      if (summary.keyTakeaways?.length) {
        lines.push('## Key Takeaways');
        summary.keyTakeaways.forEach((k) => lines.push(`- ${k}`));
        lines.push('');
      }
      if (summary.importantTopics?.length) {
        lines.push('## Important Topics');
        summary.importantTopics.forEach((t) => {
          lines.push(`### ${t.topic}`);
          lines.push(t.summary);
          if (t.keyTerms?.length) lines.push(`Key Terms: ${t.keyTerms.join(', ')}`);
          lines.push('');
        });
      }
    } else if (topics.length) {
      lines.push('## Covered Topics');
      topics.forEach((t) => lines.push(`- **${t.topic}** — ${t.concept}`));
      lines.push('');
    }

    if (visuals.length) {
      lines.push('## Visual Resources & Attribution');
      visuals.forEach((v) => {
        lines.push(`- ${v.title} (${v.topic}) — ${v.attribution} [${v.license}] (${v.sourcePageUrl || v.imageUrl})`);
      });
      lines.push('');
    }

    if (transcripts.length) {
      lines.push('## Full Lecture Transcript');
      transcripts.forEach((t) => {
        const time = new Date(t.timestamp).toLocaleTimeString();
        lines.push(`[${time}] ${t.speakerName}: ${t.text}`);
      });
      lines.push('');
    }

    if (summary?.quizQuestions?.length) {
      lines.push('## Review Quiz');
      summary.quizQuestions.forEach((q, idx) => {
        lines.push(`${idx + 1}. ${q.question}`);
        q.options.forEach((opt, oi) => {
          lines.push(`   ${String.fromCharCode(65 + oi)}) ${opt}`);
        });
        lines.push(`   Answer: ${String.fromCharCode(65 + q.correctIndex)} — ${q.explanation}`);
        lines.push('');
      });
    }

    const content = lines.join('\n');
    const safeFilename = meeting.meetingId.replace(/[^A-Z0-9-]/gi, '_');

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="VisioMeet_${safeFilename}_Notes.md"`
    );
    return res.send(content);
  } catch (err) {
    console.error('[Meetings] Notes download error:', err);
    return res.status(500).json({ error: 'Failed to export lecture notes.' });
  }
}
