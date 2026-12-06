import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { env } from '../config/env.js';

let aiClient = null;

const DEFAULT_GENERATION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
];

const DEFAULT_TRANSCRIPTION_MODELS = [
  'gemini-3.5-transcribe',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
];

const MODEL_CALL_TIMEOUT_MS = 15000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getModelCandidates(defaults) {
  const list = env.GEMINI_MODEL ? [env.GEMINI_MODEL, ...defaults] : defaults;
  return [...new Set(list.filter(Boolean))];
}

function supportsThinkingLevel(model) {
  return /^gemini-[34]/i.test(model);
}

function extractGeminiErrorInfo(err) {
  const raw = err?.message || String(err || 'Gemini request failed.');
  let message = raw;
  let status = err?.status || err?.statusCode || 500;

  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error) {
      message = parsed.error.message || message;
      if (typeof parsed.error.code === 'number') {
        status = parsed.error.code;
      }
    }
  } catch {
    // raw message is not JSON
  }

  const isTransient =
    status === 503 ||
    status === 429 ||
    /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded/i.test(raw);

  const isModelFallbackable =
    isTransient ||
    status === 404 ||
    /NOT_FOUND|not found|not supported/i.test(raw);

  return { message, status, isTransient, isModelFallbackable };
}

function withTimeout(promise, ms, label) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${ms}ms`);
      err.status = 504;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function generateWithFallback({ models, buildConfig, contents }) {
  const ai = getAiClient();
  let lastErrorInfo = null;

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const hasFallback = i < models.length - 1;
    const maxAttempts = hasFallback ? 1 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: buildConfig ? buildConfig(model) : undefined,
          }),
          MODEL_CALL_TIMEOUT_MS,
          `Model "${model}"`
        );
      } catch (err) {
        const info = extractGeminiErrorInfo(err);
        lastErrorInfo = info;
        console.warn(
          `[Gemini] Model "${model}" attempt ${attempt}/${maxAttempts} failed (${info.status}): ${info.message}`
        );

        if (info.isTransient && attempt < maxAttempts) {
          await sleep(600);
          continue;
        }
        if (info.isModelFallbackable || info.status === 504) {
          break;
        }
        const fatal = new Error(info.message);
        fatal.status = info.status;
        throw fatal;
      }
    }
  }

  const finalError = new Error(
    lastErrorInfo?.message || 'All Gemini models are currently unavailable. Please try again shortly.'
  );
  finalError.status = lastErrorInfo?.status || 503;
  throw finalError;
}

function getAiClient() {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

export function isGeminiConfigured() {
  return Boolean(env.GEMINI_API_KEY);
}

export async function detectEducationalTopic({
  transcriptWindow,
  latestUtterance,
  currentTopic = '',
  recentTopics = [],
  language = 'en-US',
}) {
  const systemInstruction = `You are VisioMeet AI, an educational visual-assistant engine listening to a live classroom lecture.
Your job is to understand the teacher's full educational context from the rolling transcript and decide whether a genuinely NEW educational topic or visualizable concept has started that warrants searching for an educational diagram or illustration.

Rules:
1. Do NOT trigger a search for greetings, classroom management ("can you hear me?", "let's take attendance"), filler speech, or casual remarks (set shouldSearch: false).
2. If the teacher is still elaborating on the CURRENT TOPIC (${currentTopic || 'None yet'}), set shouldSearch: false unless they distinctly pivot to a new mechanism, organ, formula, historical event, or system.
3. For example, if currentTopic is "Photosynthesis" and the teacher says "Plants use sunlight to produce glucose", that is still Photosynthesis -> shouldSearch: false. If they then say "Now let's understand cellular respiration", that IS a new topic -> shouldSearch: true.
4. Even if the transcript is in Hindi or Hinglish, output the topic, concept, and searchQuery in clear English optimized for Wikimedia Commons scientific/educational diagram search (e.g. "human heart anatomy blood circulation labeled diagram").
5. Provide a structured whiteboardSuggestion with 3-5 concise nodes and sequential flow steps so the teacher can project an instant concept diagram.
6. Set confidence between 0.0 and 1.0.`;

  const prompt = `Language setting: ${language}
Current active topic: ${currentTopic || 'None'}
Previously covered topics in this lecture: ${recentTopics.length ? recentTopics.join(', ') : 'None'}

Rolling lecture transcript:
"""
${transcriptWindow}
"""

Most recent utterance:
"""
${latestUtterance}
"""`;

  const response = await generateWithFallback({
    models: getModelCandidates(DEFAULT_GENERATION_MODELS),
    contents: prompt,
    buildConfig: (model) => ({
      systemInstruction,
      ...(supportsThinkingLevel(model)
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'topic',
          'concept',
          'searchQuery',
          'shouldSearch',
          'confidence',
          'keyPoints',
          'whiteboardSuggestion',
        ],
        properties: {
          topic: {
            type: Type.STRING,
            description: 'Concise primary educational topic (2-5 words).',
          },
          concept: {
            type: Type.STRING,
            description: 'Specific concept or subtopic being explained.',
          },
          searchQuery: {
            type: Type.STRING,
            description:
              'Clean Wikimedia Commons search query prioritizing labeled educational diagrams.',
          },
          shouldSearch: {
            type: Type.BOOLEAN,
            description:
              'True only if a new visualizable educational concept started and requires a fresh diagram search.',
          },
          confidence: {
            type: Type.NUMBER,
            description: 'Confidence score from 0.0 to 1.0.',
          },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2-3 concise study takeaways about this concept.',
          },
          whiteboardSuggestion: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              nodes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              flowSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              formulaOrNote: { type: Type.STRING },
            },
          },
        },
      },
    }),
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText);
}

export async function generateLectureSummary({
  meetingTitle,
  subject,
  transcripts,
  topics,
}) {
  const fullTranscript = transcripts
    .map((t) => `[${t.speakerName}]: ${t.text}`)
    .join('\n');

  const detectedTopicNames = topics.map((t) => `${t.topic} (${t.concept})`).join(', ');

  const prompt = `Lecture Title: ${meetingTitle}
Subject: ${subject}
Detected Topics: ${detectedTopicNames || 'None recorded'}

Full Lecture Transcript:
"""
${fullTranscript || 'No spoken transcript was recorded for this session.'}
"""

Generate comprehensive educational lecture notes, important topic breakdowns, key takeaways, and 5 multiple-choice quiz questions to test student understanding.`;

  const response = await generateWithFallback({
    models: getModelCandidates(DEFAULT_GENERATION_MODELS),
    contents: prompt,
    buildConfig: (model) => ({
      systemInstruction:
        'You are an expert curriculum designer creating clear, accurate study notes and assessment quizzes from a classroom lecture transcript.',
      ...(supportsThinkingLevel(model)
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'overview',
          'importantTopics',
          'keyTakeaways',
          'quizQuestions',
        ],
        properties: {
          overview: {
            type: Type.STRING,
            description: '2-4 sentence executive summary of the lecture.',
          },
          importantTopics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                summary: { type: Type.STRING },
                keyTerms: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          },
          keyTakeaways: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          quizQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
            },
          },
        },
      },
    }),
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText);
}

export async function transcribeAudioWithGemini({ buffer, mimeType, language = 'en-US' }) {
  const base64Audio = buffer.toString('base64');

  const response = await generateWithFallback({
    models: DEFAULT_TRANSCRIPTION_MODELS,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/webm',
            data: base64Audio,
          },
        },
        {
          text: `Transcribe the teacher's spoken words accurately. Preferred language hint: ${language}. Return only the spoken transcript text without timestamps or extra commentary. If silence or unintelligible background noise, return an empty string.`,
        },
      ],
    },
  });

  return (response.text ?? '').trim();
}
