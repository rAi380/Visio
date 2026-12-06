import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import api from '../services/api.js';

export function useTeacherSpeech({
  meetingId,
  isHost,
  aiEnabled,
  language,
  localStream,
  audioEnabled,
  socket,
  deepgramAvailable,
}) {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [engineMode, setEngineMode] = useState('idle');
  const [submitting, setSubmitting] = useState(false);

  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const clipTimerRef = useRef(null);
  const listeningRef = useRef(false);
  const engineModeRef = useRef('idle');
  const manualStopRef = useRef(false);

  const setMode = useCallback((mode) => {
    engineModeRef.current = mode;
    setEngineMode(mode);
  }, []);

  const sendTranscriptText = useCallback(
    async (text, forceAnalyze = false) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      const mode = engineModeRef.current;
      try {
        await api.post(`/ai/meetings/${meetingId}/transcript`, {
          text: clean,
          language,
          source: mode === 'idle' ? 'manual' : mode,
          forceAnalyze,
        });
      } catch (err) {
        console.warn('[Speech] Transcript upload failed:', err.response?.data?.error || err.message);
      }
    },
    [language, meetingId]
  );

  const cleanupCaptureResources = useCallback(() => {
    if (clipTimerRef.current) {
      clearTimeout(clipTimerRef.current);
      clipTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (recorderRef.current) {
      try {
        recorderRef.current.onstop = null;
        recorderRef.current.ondataavailable = null;
        if (recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      recorderRef.current = null;
    }

    socket?.emit('deepgram:stop');
  }, [socket]);

  const stopListening = useCallback(
    (userInitiated = false) => {
      if (userInitiated) {
        manualStopRef.current = true;
      }
      listeningRef.current = false;
      setListening(false);
      setInterimText('');
      setMode('idle');
      cleanupCaptureResources();
    },
    [cleanupCaptureResources, setMode]
  );

  const startGeminiAudioMode = useCallback(() => {
    if (!listeningRef.current || !localStream) return;
    const tracks = localStream.getAudioTracks();
    if (!tracks.length) return;

    cleanupCaptureResources();
    setMode('gemini-audio');

    const audioOnlyStream = new MediaStream(tracks);
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

    const recordNextClip = () => {
      if (!listeningRef.current) return;
      try {
        const chunks = [];
        const recorder = new MediaRecorder(audioOnlyStream, { mimeType });
        recorderRef.current = recorder;

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunks.push(event.data);
          }
        };

        recorder.onstop = async () => {
          if (chunks.length > 0 && listeningRef.current) {
            const blob = new Blob(chunks, { type: mimeType });
            if (blob.size >= 1500) {
              const formData = new FormData();
              formData.append('audio', blob, mimeType.includes('mp4') ? 'clip.mp4' : 'clip.webm');
              formData.append('language', language);
              try {
                await api.post(`/ai/meetings/${meetingId}/audio-chunk`, formData);
              } catch (err) {
                console.warn(
                  '[Speech] Gemini audio chunk failed:',
                  err.response?.data?.error || err.message
                );
              }
            }
          }
          if (listeningRef.current) {
            recordNextClip();
          }
        };

        recorder.start();
        clipTimerRef.current = setTimeout(() => {
          if (recorder.state === 'recording') {
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }, 5000);
      } catch {
        toast.error('Live speech capture is unavailable in this browser. Use the lecture text input.');
        stopListening(false);
      }
    };

    recordNextClip();
  }, [cleanupCaptureResources, language, localStream, meetingId, setMode, stopListening]);

  const startWebSpeechMode = useCallback(() => {
    if (!listeningRef.current) return false;
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return false;

    cleanupCaptureResources();
    setMode('web-speech');

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language || 'en-US';

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript || '';
        if (result.isFinal) {
          setInterimText('');
          sendTranscriptText(text, false);
        } else {
          interim += text;
        }
      }
      if (interim) setInterimText(interim);
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        toast.error('Microphone permission denied for speech recognition');
        stopListening(true);
        return;
      }
      if (
        event.error === 'network' ||
        event.error === 'service-not-allowed' ||
        event.error === 'audio-capture' ||
        event.error === 'language-not-supported'
      ) {
        console.warn(`[Speech] Web Speech API error (${event.error}), falling back to Gemini audio`);
        startGeminiAudioMode();
      }
    };

    recognition.onend = () => {
      if (listeningRef.current && engineModeRef.current === 'web-speech') {
        try {
          recognition.start();
        } catch {
          // ignore restart race
        }
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      return true;
    } catch {
      return false;
    }
  }, [
    cleanupCaptureResources,
    language,
    sendTranscriptText,
    setMode,
    startGeminiAudioMode,
    stopListening,
  ]);

  const fallbackFromDeepgram = useCallback(() => {
    if (!listeningRef.current || engineModeRef.current !== 'deepgram') return;
    console.warn('[Speech] Deepgram unavailable/errored, falling back to Web Speech / Gemini audio');
    if (!startWebSpeechMode()) {
      startGeminiAudioMode();
    }
  }, [startGeminiAudioMode, startWebSpeechMode]);

  const startListening = useCallback(
    (userInitiated = true) => {
      if (userInitiated) {
        manualStopRef.current = false;
      }
      if (!isHost || !aiEnabled) return;
      if (!localStream || localStream.getAudioTracks().length === 0 || !audioEnabled) {
        if (userInitiated) {
          toast.error('Unmute your microphone to capture live lecture speech');
        }
        return;
      }

      cleanupCaptureResources();
      listeningRef.current = true;
      setListening(true);

      // Priority 1: Real-time Deepgram WebSocket stream via backend
      if (deepgramAvailable && socket) {
        try {
          setMode('deepgram');
          socket.emit('deepgram:start', { language });
          const audioOnlyStream = new MediaStream(localStream.getAudioTracks());
          const recorder = new MediaRecorder(audioOnlyStream, {
            mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
              ? 'audio/webm;codecs=opus'
              : 'audio/webm',
          });
          recorder.ondataavailable = async (event) => {
            if (
              event.data &&
              event.data.size > 0 &&
              listeningRef.current &&
              engineModeRef.current === 'deepgram'
            ) {
              const arrayBuf = await event.data.arrayBuffer();
              socket.emit('deepgram:audio', arrayBuf);
            }
          };
          recorder.start(350);
          recorderRef.current = recorder;
          return;
        } catch (err) {
          console.warn('[Deepgram] Falling back to Web Speech API:', err);
        }
      }

      // Priority 2: Native Browser Web Speech API (en-US / hi-IN)
      if (startWebSpeechMode()) {
        return;
      }

      // Priority 3: Periodic complete audio clips via Gemini
      startGeminiAudioMode();
    },
    [
      aiEnabled,
      audioEnabled,
      cleanupCaptureResources,
      deepgramAvailable,
      isHost,
      language,
      localStream,
      setMode,
      socket,
      startGeminiAudioMode,
      startWebSpeechMode,
    ]
  );

  // Fall back automatically if Deepgram errors or closes unexpectedly
  useEffect(() => {
    if (!socket) return undefined;
    const onDeepgramFallback = () => {
      fallbackFromDeepgram();
    };
    socket.on('deepgram:error', onDeepgramFallback);
    socket.on('deepgram:unavailable', onDeepgramFallback);
    return () => {
      socket.off('deepgram:error', onDeepgramFallback);
      socket.off('deepgram:unavailable', onDeepgramFallback);
    };
  }, [fallbackFromDeepgram, socket]);

  // Auto-start speech capture for the host teacher when AI & mic are active (unless stopped manually)
  useEffect(() => {
    if (
      isHost &&
      aiEnabled &&
      audioEnabled &&
      localStream &&
      localStream.getAudioTracks().length > 0 &&
      !listening &&
      !manualStopRef.current
    ) {
      startListening(false);
    }
  }, [aiEnabled, audioEnabled, isHost, listening, localStream, startListening]);

  useEffect(() => {
    if ((!aiEnabled || !audioEnabled) && listening) {
      stopListening(false);
    }
  }, [aiEnabled, audioEnabled, listening, stopListening]);

  useEffect(() => {
    return () => {
      stopListening(false);
    };
  }, [stopListening]);

  const submitManualSpeech = useCallback(
    async (text) => {
      setSubmitting(true);
      try {
        await sendTranscriptText(text, true);
      } finally {
        setSubmitting(false);
      }
    },
    [sendTranscriptText]
  );

  return {
    listening,
    interimText,
    engineMode,
    submitting,
    startListening: () => startListening(true),
    stopListening: () => stopListening(true),
    submitManualSpeech,
  };
}
