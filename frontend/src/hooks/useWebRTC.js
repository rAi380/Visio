import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

export function useWebRTC({ socket, iceServers, enabled }) {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);

  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peersRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());

  // Initialize local camera/mic gracefully
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function initMedia() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setAudioEnabled(false);
        setVideoEnabled(false);
        setMediaReady(true);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
        setAudioEnabled(true);
        setVideoEnabled(true);
      } catch {
        // Fallback to audio-only if camera is unavailable
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          if (cancelled) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = audioOnly;
          setLocalStream(audioOnly);
          setAudioEnabled(true);
          setVideoEnabled(false);
        } catch {
          // Allow joining in listener mode without camera/mic permissions
          setLocalStream(null);
          setAudioEnabled(false);
          setVideoEnabled(false);
        }
      } finally {
        if (!cancelled) setMediaReady(true);
      }
    }

    initMedia();

    return () => {
      cancelled = true;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      for (const pc of peersRef.current.values()) {
        pc.close();
      }
      peersRef.current.clear();
    };
  }, [enabled]);

  const removePeer = useCallback((socketId) => {
    const pc = peersRef.current.get(socketId);
    if (pc) {
      pc.close();
      peersRef.current.delete(socketId);
    }
    pendingCandidatesRef.current.delete(socketId);
    setRemoteStreams((prev) => {
      if (!prev[socketId]) return prev;
      const next = { ...prev };
      delete next[socketId];
      return next;
    });
  }, []);

  const createPeerConnection = useCallback(
    (targetSocketId) => {
      if (peersRef.current.has(targetSocketId)) {
        return peersRef.current.get(targetSocketId);
      }

      const pc = new RTCPeerConnection({
        iceServers:
          iceServers && iceServers.length
            ? iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      const currentStream = localStreamRef.current;
      if (currentStream) {
        currentStream.getTracks().forEach((track) => {
          pc.addTrack(track, currentStream);
        });
      }

      // If screen sharing is active, replace video track on newly added peer
      const screenTrack = screenStreamRef.current?.getVideoTracks()?.[0];
      if (screenTrack) {
        const videoSender = pc
          .getSenders()
          .find((s) => s.track && s.track.kind === 'video');
        if (videoSender) {
          videoSender.replaceTrack(screenTrack).catch(() => {});
        } else {
          pc.addTrack(screenTrack, screenStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('webrtc:ice-candidate', {
            targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: stream }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          removePeer(targetSocketId);
        }
      };

      peersRef.current.set(targetSocketId, pc);
      return pc;
    },
    [iceServers, removePeer, socket]
  );

  const callPeer = useCallback(
    async (targetSocketId) => {
      if (!socket) return;
      try {
        const pc = createPeerConnection(targetSocketId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:offer', { targetSocketId, offer });
      } catch (err) {
        console.warn('[WebRTC] Offer failed:', err);
      }
    },
    [createPeerConnection, socket]
  );

  const handleOffer = useCallback(
    async ({ fromSocketId, offer }) => {
      if (!socket) return;
      try {
        const pc = createPeerConnection(fromSocketId);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));

        const queued = pendingCandidatesRef.current.get(fromSocketId) || [];
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        pendingCandidatesRef.current.delete(fromSocketId);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', { targetSocketId: fromSocketId, answer });
      } catch (err) {
        console.warn('[WebRTC] Handle offer error:', err);
      }
    },
    [createPeerConnection, socket]
  );

  const handleAnswer = useCallback(async ({ fromSocketId, answer }) => {
    const pc = peersRef.current.get(fromSocketId);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      const queued = pendingCandidatesRef.current.get(fromSocketId) || [];
      for (const cand of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      }
      pendingCandidatesRef.current.delete(fromSocketId);
    } catch (err) {
      console.warn('[WebRTC] Handle answer error:', err);
    }
  }, []);

  const handleIceCandidate = useCallback(async ({ fromSocketId, candidate }) => {
    const pc = peersRef.current.get(fromSocketId);
    if (!pc || !pc.remoteDescription) {
      const list = pendingCandidatesRef.current.get(fromSocketId) || [];
      list.push(candidate);
      pendingCandidatesRef.current.set(fromSocketId, list);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore late candidate
    }
  }, []);

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream || stream.getAudioTracks().length === 0) {
      toast.error('No microphone available');
      return;
    }
    const nextState = !audioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = nextState;
    });
    setAudioEnabled(nextState);
    socket?.emit('media:state-change', { audioEnabled: nextState });
  }, [audioEnabled, socket]);

  const forceMuteAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    setAudioEnabled(false);
    toast.info('The host muted your microphone');
  }, []);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream || stream.getVideoTracks().length === 0) {
      toast.error('No camera available');
      return;
    }
    const nextState = !videoEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = nextState;
    });
    setVideoEnabled(nextState);
    socket?.emit('media:state-change', { videoEnabled: nextState });
  }, [socket, videoEnabled]);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const cameraTrack = localStreamRef.current?.getVideoTracks()?.[0] || null;
    for (const pc of peersRef.current.values()) {
      const sender = pc
        .getSenders()
        .find((s) => s.track && s.track.kind === 'video');
      if (sender && cameraTrack) {
        sender.replaceTrack(cameraTrack).catch(() => {});
      }
    }
    setScreenSharing(false);
    socket?.emit('media:state-change', { screenSharing: false });
  }, [socket]);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing is not supported in this browser');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenStreamRef.current = displayStream;

      for (const pc of peersRef.current.values()) {
        const sender = pc
          .getSenders()
          .find((s) => s.track && s.track.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
        }
      }

      screenTrack.onended = () => {
        stopScreenShare();
      };

      setScreenSharing(true);
      socket?.emit('media:state-change', { screenSharing: true });
    } catch {
      // user cancelled share dialog
    }
  }, [screenSharing, socket, stopScreenShare]);

  return {
    localStream,
    screenStream: screenStreamRef.current,
    remoteStreams,
    audioEnabled,
    videoEnabled,
    screenSharing,
    mediaReady,
    callPeer,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    removePeer,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    forceMuteAudio,
  };
}
