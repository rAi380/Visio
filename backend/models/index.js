import { createModel } from './createModel.js';

export const User = createModel('User', 'users', {
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['teacher', 'student'], default: 'student' },
  department: { type: String, default: '' },
  bio: { type: String, default: '' },
  preferredLanguage: { type: String, enum: ['en-US', 'hi-IN'], default: 'en-US' },
  avatarUrl: { type: String, default: '' },
});

export const Meeting = createModel('Meeting', 'meetings', {
  meetingId: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  subject: { type: String, default: 'General Education' },
  description: { type: String, default: '' },
  hostId: { type: String, required: true, index: true },
  hostName: { type: String, required: true },
  status: {
    type: String,
    enum: ['scheduled', 'live', 'ended'],
    default: 'scheduled',
  },
  scheduledAt: { type: String, default: null },
  startedAt: { type: String, default: null },
  endedAt: { type: String, default: null },
  aiAssistantEnabled: { type: Boolean, default: true },
  aiAutoApprove: { type: Boolean, default: false },
  speechLanguage: { type: String, enum: ['en-US', 'hi-IN'], default: 'en-US' },
  participantIds: { type: [String], default: [] },
  chatMessages: { type: Array, default: [] },
  whiteboardStrokes: { type: Array, default: [] },
});

export const Participant = createModel('Participant', 'participants', {
  meetingId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['teacher', 'student'], default: 'student' },
  joinedAt: { type: String, required: true },
  leftAt: { type: String, default: null },
  isMutedByHost: { type: Boolean, default: false },
});

export const Transcript = createModel('Transcript', 'transcripts', {
  meetingId: { type: String, required: true, index: true },
  speakerId: { type: String, required: true },
  speakerName: { type: String, required: true },
  text: { type: String, required: true },
  language: { type: String, default: 'en-US' },
  source: { type: String, default: 'live' },
  timestamp: { type: String, required: true },
});

export const DetectedTopic = createModel('DetectedTopic', 'detectedTopics', {
  meetingId: { type: String, required: true, index: true },
  topic: { type: String, required: true },
  concept: { type: String, required: true },
  searchQuery: { type: String, required: true },
  confidence: { type: Number, default: 0 },
  keyPoints: { type: [String], default: [] },
  whiteboardDiagram: { type: Object, default: null },
  transcriptExcerpt: { type: String, default: '' },
  detectedAt: { type: String, required: true },
});

export const VisualResource = createModel('VisualResource', 'visualResources', {
  meetingId: { type: String, required: true, index: true },
  topicId: { type: String, default: '' },
  topic: { type: String, required: true },
  concept: { type: String, default: '' },
  title: { type: String, required: true },
  imageUrl: { type: String, required: true },
  thumbUrl: { type: String, default: '' },
  source: { type: String, enum: ['wikimedia', 'unsplash'], required: true },
  attribution: { type: String, required: true },
  license: { type: String, default: 'CC / Open License' },
  sourcePageUrl: { type: String, default: '' },
  status: {
    type: String,
    enum: ['suggested', 'approved', 'dismissed'],
    default: 'suggested',
  },
  isPinnedToStage: { type: Boolean, default: false },
});

export const MeetingSummary = createModel('MeetingSummary', 'meetingSummaries', {
  meetingId: { type: String, required: true, unique: true, index: true },
  overview: { type: String, default: '' },
  importantTopics: { type: Array, default: [] },
  keyTakeaways: { type: [String], default: [] },
  quizQuestions: { type: Array, default: [] },
  generatedAt: { type: String, required: true },
});
