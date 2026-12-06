import WebSocket from 'ws';
import { env } from '../config/env.js';

const activeDeepgramStreams = new Map();

export function isDeepgramConfigured() {
  return Boolean(env.DEEPGRAM_API_KEY);
}

export function startDeepgramStream({
  socketId,
  meetingId,
  language = 'en-US',
  onTranscript,
  onError,
  onClose,
}) {
  if (!env.DEEPGRAM_API_KEY) {
    return null;
  }

  stopDeepgramStream(socketId);

  const dgLang = language === 'hi-IN' ? 'hi' : 'en-US';
  const url = `wss://api.deepgram.com/v1/listen?model=nova-2&language=${encodeURIComponent(
    dgLang
  )}&smart_format=true&interim_results=true&endpointing=400`;

  const ws = new WebSocket(url, {
    headers: {
      Authorization: `Token ${env.DEEPGRAM_API_KEY}`,
    },
  });

  const session = {
    ws,
    meetingId,
    isOpen: false,
    pendingChunks: [],
    closedByClient: false,
  };

  ws.on('open', () => {
    session.isOpen = true;
    for (const chunk of session.pendingChunks) {
      ws.send(chunk);
    }
    session.pendingChunks = [];
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg?.type === 'Error' || msg?.err_msg) {
        const errMsg = msg.err_msg || msg.description || 'Deepgram stream rejected audio.';
        if (onError) onError(new Error(errMsg));
        return;
      }
      const alt = msg?.channel?.alternatives?.[0];
      const transcript = alt?.transcript?.trim();
      if (!transcript) return;
      onTranscript({
        text: transcript,
        isFinal: Boolean(msg.is_final),
        confidence: alt.confidence || 0.9,
      });
    } catch (err) {
      console.warn('[Deepgram] Parse error:', err.message);
    }
  });

  ws.on('error', (err) => {
    console.error('[Deepgram] WebSocket error:', err.message);
    if (onError) onError(err);
  });

  ws.on('close', (code, reason) => {
    session.isOpen = false;
    activeDeepgramStreams.delete(socketId);
    if (!session.closedByClient && code !== 1000 && onClose) {
      onClose({ code, reason: reason?.toString() || '' });
    }
  });

  activeDeepgramStreams.set(socketId, session);
  return session;
}

export function sendAudioToDeepgram(socketId, audioBuffer) {
  const session = activeDeepgramStreams.get(socketId);
  if (!session) return false;
  if (session.isOpen && session.ws.readyState === WebSocket.OPEN) {
    session.ws.send(audioBuffer);
    return true;
  }
  if (session.pendingChunks.length < 20) {
    session.pendingChunks.push(audioBuffer);
  }
  return true;
}

export function stopDeepgramStream(socketId) {
  const session = activeDeepgramStreams.get(socketId);
  if (!session) return;
  session.closedByClient = true;
  try {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(JSON.stringify({ type: 'CloseStream' }));
      session.ws.close();
    } else if (session.ws.readyState === WebSocket.CONNECTING) {
      session.ws.terminate();
    }
  } catch {
    // ignore cleanup error
  }
  activeDeepgramStreams.delete(socketId);
}
