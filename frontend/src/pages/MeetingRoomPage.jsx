import {
  Check,
  Copy,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  PhoneOff,
  PinOff,
  Send,
  Sparkles,
  Users,
  Video,
  VideoOff,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AiAssistantPanel } from '../components/meeting/AiAssistantPanel.jsx';
import { VideoTile } from '../components/meeting/VideoTile.jsx';
import { WhiteboardPanel } from '../components/meeting/WhiteboardPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useTeacherSpeech } from '../hooks/useTeacherSpeech.js';
import { useWebRTC } from '../hooks/useWebRTC.js';
import api from '../services/api.js';

function formatDuration(seconds) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function MeetingRoomPage() {
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const { user, capabilities } = useAuth();
  const { socket, connected } = useSocket();

  const [meeting, setMeeting] = useState(null);
  const [isHost, setIsHost] = useState(false);
  const [peers, setPeers] = useState([]);
  const [handRaised, setHandRaised] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [roomError, setRoomError] = useState(null);

  // Side Panel state
  const [panelOpen, setPanelOpen] = useState(true);
  const [activeTab, setActiveTab] = useState('ai');

  // Real-time AI & collaboration state
  const [transcripts, setTranscripts] = useState([]);
  const [interimText, setInterimText] = useState('');
  const [detectedTopics, setDetectedTopics] = useState([]);
  const [visualResources, setVisualResources] = useState([]);
  const [aiError, setAiError] = useState(null);
  const [aiDiagram, setAiDiagram] = useState(null);
  const [deepgramAvailable, setDeepgramAvailable] = useState(false);

  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [whiteboardStrokes, setWhiteboardStrokes] = useState([]);
  const [previewVisual, setPreviewVisual] = useState(null);

  const chatEndRef = useRef(null);
  const isHostRef = useRef(false);
  const webrtcRef = useRef(null);

  const webrtc = useWebRTC({
    socket,
    iceServers: capabilities.iceServers,
    enabled: Boolean(user && meetingId),
  });

  isHostRef.current = isHost;
  webrtcRef.current = webrtc;

  const speechState = useTeacherSpeech({
    meetingId,
    isHost,
    aiEnabled: Boolean(meeting?.aiAssistantEnabled),
    language: meeting?.speechLanguage || 'en-US',
    localStream: webrtc.localStream,
    audioEnabled: webrtc.audioEnabled,
    socket,
    deepgramAvailable,
  });

  // Live session timer
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Join REST record + Socket room once media and socket are ready
  useEffect(() => {
    if (!socket || !connected || !webrtc.mediaReady || !meetingId) return;

    let active = true;
    async function enterRoom() {
      try {
        await api.post(`/meetings/${meetingId}/join`);
        if (!active) return;
        socket.emit('room:join', {
          meetingId,
          mediaState: {
            audioEnabled: webrtc.audioEnabled,
            videoEnabled: webrtc.videoEnabled,
            screenSharing: webrtc.screenSharing,
          },
        });
      } catch (err) {
        if (!active) return;
        setRoomError(err.response?.data?.error || 'Could not enter this meeting.');
      }
    }

    enterRoom();

    return () => {
      active = false;
      socket.emit('room:leave');
    };
    // Intentionally trigger join when socket connects and initial media is ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, connected, webrtc.mediaReady, meetingId]);

  // Socket event subscriptions
  useEffect(() => {
    if (!socket) return;

    const onRoomState = (state) => {
      setMeeting(state.meeting);
      setIsHost(Boolean(state.isHost));
      setPeers(state.peers || []);
      setChatMessages(state.chatMessages || []);
      setWhiteboardStrokes(state.whiteboardStrokes || []);
      setTranscripts(state.transcripts || []);
      setDetectedTopics(state.detectedTopics || []);
      setVisualResources(state.visualResources || []);
      setDeepgramAvailable(Boolean(state.deepgramAvailable));

      if (state.detectedTopics?.[0]?.whiteboardDiagram) {
        setAiDiagram({
          topic: state.detectedTopics[0].topic,
          diagram: state.detectedTopics[0].whiteboardDiagram,
        });
      }

      // Initiate WebRTC offers to all existing peers in the room
      for (const peer of state.peers || []) {
        webrtcRef.current?.callPeer(peer.socketId);
      }
    };

    const onUserJoined = (peerInfo) => {
      setPeers((prev) => {
        if (prev.some((p) => p.socketId === peerInfo.socketId)) return prev;
        return [...prev, peerInfo];
      });
      toast.info(`${peerInfo.name} joined the classroom`);
    };

    const onUserLeft = ({ socketId }) => {
      setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
      webrtcRef.current?.removePeer(socketId);
    };

    const onPeerUpdated = ({ socketId, ...updates }) => {
      setPeers((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, ...updates } : p))
      );
    };

    const onForceMute = () => {
      webrtcRef.current?.forceMuteAudio();
    };

    const onChatMessage = (msg) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    };

    const onWhiteboardDraw = (stroke) => {
      setWhiteboardStrokes((prev) => [...prev, stroke]);
    };

    const onWhiteboardClear = () => {
      setWhiteboardStrokes([]);
    };

    const onTranscriptAdded = (entry) => {
      setInterimText('');
      setTranscripts((prev) => {
        if (prev.some((t) => t._id === entry._id)) return prev;
        return [...prev, entry];
      });
    };

    const onTranscriptInterim = ({ text }) => {
      setInterimText(text || '');
    };

    const onTopicDetected = (topic) => {
      setAiError(null);
      setDetectedTopics((prev) => {
        if (prev.some((t) => t._id === topic._id)) return prev;
        return [topic, ...prev];
      });
    };

    const onWhiteboardSuggested = (payload) => {
      setAiDiagram(payload);
    };

    const onVisualFound = ({ visuals }) => {
      setAiError(null);
      setVisualResources((prev) => {
        const incoming = isHostRef.current
          ? visuals
          : visuals.filter((v) => v.status === 'approved');
        const map = new Map(prev.map((v) => [v._id, v]));
        for (const item of incoming) {
          map.set(item._id, item);
        }
        return Array.from(map.values());
      });
    };

    const onVisualApproved = (visual) => {
      setVisualResources((prev) => {
        const exists = prev.some((v) => v._id === visual._id);
        if (exists) {
          return prev.map((v) => (v._id === visual._id ? visual : v));
        }
        return [visual, ...prev];
      });
      toast.success(`Diagram shared: ${visual.topic}`);
    };

    const onVisualPinned = (visual) => {
      setVisualResources((prev) => {
        if (!visual) {
          return prev.map((v) => ({ ...v, isPinnedToStage: false }));
        }
        const exists = prev.some((v) => v._id === visual._id);
        const updatedList = prev.map((v) =>
          v._id === visual._id
            ? { ...visual, isPinnedToStage: true }
            : { ...v, isPinnedToStage: false }
        );
        return exists ? updatedList : [{ ...visual, isPinnedToStage: true }, ...updatedList];
      });
    };

    const onVisualDismissed = ({ visualId }) => {
      setVisualResources((prev) => prev.filter((v) => v._id !== visualId));
    };

    const onVisualReplaced = (visual) => {
      setVisualResources((prev) =>
        prev.map((v) => (v._id === visual._id ? visual : v))
      );
    };

    const onVisualError = ({ message }) => {
      setAiError(message);
    };

    const onAiSettingsUpdated = (settings) => {
      setMeeting((prev) => (prev ? { ...prev, ...settings } : prev));
    };

    const onRoomError = ({ message }) => {
      setRoomError(message);
    };

    const onMeetingEnded = () => {
      toast.info('The teacher has ended the class');
      navigate(`/meetings/${meetingId}/notes`);
    };

    const onWebrtcOffer = (payload) => webrtcRef.current?.handleOffer(payload);
    const onWebrtcAnswer = (payload) => webrtcRef.current?.handleAnswer(payload);
    const onWebrtcIce = (payload) => webrtcRef.current?.handleIceCandidate(payload);

    socket.on('room:state', onRoomState);
    socket.on('room:user-joined', onUserJoined);
    socket.on('room:user-left', onUserLeft);
    socket.on('room:error', onRoomError);
    socket.on('media:peer-updated', onPeerUpdated);
    socket.on('host:force-mute', onForceMute);
    socket.on('webrtc:offer', onWebrtcOffer);
    socket.on('webrtc:answer', onWebrtcAnswer);
    socket.on('webrtc:ice-candidate', onWebrtcIce);
    socket.on('chat:message', onChatMessage);
    socket.on('whiteboard:draw', onWhiteboardDraw);
    socket.on('whiteboard:clear', onWhiteboardClear);
    socket.on('ai:transcript-added', onTranscriptAdded);
    socket.on('ai:transcript-interim', onTranscriptInterim);
    socket.on('ai:topic-detected', onTopicDetected);
    socket.on('ai:whiteboard-suggested', onWhiteboardSuggested);
    socket.on('ai:visual-found', onVisualFound);
    socket.on('ai:visual-approved', onVisualApproved);
    socket.on('ai:visual-pinned', onVisualPinned);
    socket.on('ai:visual-dismissed', onVisualDismissed);
    socket.on('ai:visual-replaced', onVisualReplaced);
    socket.on('ai:visual-error', onVisualError);
    socket.on('ai:settings-updated', onAiSettingsUpdated);
    socket.on('meeting:ended', onMeetingEnded);

    return () => {
      socket.off('room:state', onRoomState);
      socket.off('room:user-joined', onUserJoined);
      socket.off('room:user-left', onUserLeft);
      socket.off('room:error', onRoomError);
      socket.off('media:peer-updated', onPeerUpdated);
      socket.off('host:force-mute', onForceMute);
      socket.off('webrtc:offer', onWebrtcOffer);
      socket.off('webrtc:answer', onWebrtcAnswer);
      socket.off('webrtc:ice-candidate', onWebrtcIce);
      socket.off('chat:message', onChatMessage);
      socket.off('whiteboard:draw', onWhiteboardDraw);
      socket.off('whiteboard:clear', onWhiteboardClear);
      socket.off('ai:transcript-added', onTranscriptAdded);
      socket.off('ai:transcript-interim', onTranscriptInterim);
      socket.off('ai:topic-detected', onTopicDetected);
      socket.off('ai:whiteboard-suggested', onWhiteboardSuggested);
      socket.off('ai:visual-found', onVisualFound);
      socket.off('ai:visual-approved', onVisualApproved);
      socket.off('ai:visual-pinned', onVisualPinned);
      socket.off('ai:visual-dismissed', onVisualDismissed);
      socket.off('ai:visual-replaced', onVisualReplaced);
      socket.off('ai:visual-error', onVisualError);
      socket.off('ai:settings-updated', onAiSettingsUpdated);
      socket.off('meeting:ended', onMeetingEnded);
    };
  }, [meetingId, navigate, socket]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const pinnedVisual = useMemo(
    () => visualResources.find((v) => v.isPinnedToStage) || null,
    [visualResources]
  );

  const handleCopyInvite = () => {
    const link = `${window.location.origin}/room/${meetingId}`;
    navigator.clipboard?.writeText(link);
    setCopiedLink(true);
    toast.success('Class invite link copied');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleToggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    socket?.emit('media:state-change', { handRaised: next });
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    socket?.emit('chat:send', { text: chatInput.trim() });
    setChatInput('');
  };

  const handleLeave = () => {
    speechState.stopListening();
    socket?.emit('room:leave');
    navigate('/dashboard');
  };

  const handleEndClass = async () => {
    try {
      speechState.stopListening();
      await api.post(`/meetings/${meetingId}/end`);
      navigate(`/meetings/${meetingId}/notes`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to end class');
    }
  };

  const updateHostAiSetting = useCallback(
    async (patch) => {
      try {
        const { data } = await api.patch(`/meetings/${meetingId}`, patch);
        setMeeting(data.meeting);
      } catch (err) {
        toast.error(err.response?.data?.error || 'Could not update AI setting');
      }
    },
    [meetingId]
  );

  if (roomError) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4">
          <h1 className="font-display text-xl font-semibold">Unable to join class</h1>
          <p className="text-sm text-slate-400">{roomError}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const totalParticipants = 1 + peers.length;
  const gridColsClass =
    totalParticipants === 1
      ? 'grid-cols-1 max-w-4xl mx-auto'
      : totalParticipants === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : totalParticipants <= 4
      ? 'grid-cols-2'
      : 'grid-cols-2 lg:grid-cols-3';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#090D16] text-slate-100 flex flex-col">
      {/* Conference Top Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0D1321] flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0 flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white shrink-0">
            <Video className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-semibold text-white truncate">
              {meeting?.title || `Classroom ${meetingId}`}
            </h1>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="font-mono text-slate-300">{meetingId}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatDuration(elapsedSeconds)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{totalParticipants} in room</span>
              {connected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">Connected</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="h-8 px-3 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Invite Link</span>
          </button>

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className="h-8 px-3 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {panelOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Assistant</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Video Stage + AI Right Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left / Center Stage */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 min-h-0 p-4 overflow-y-auto custom-scrollbar flex flex-col gap-4">
            {pinnedVisual ? (
              /* Pinned Diagram Spotlight + Compact Video Strip */
              <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4">
                <div className="flex-1 min-h-[300px] rounded-xl border border-slate-800 bg-slate-950 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-800/80">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-blue-400">
                        Pinned Class Diagram · {pinnedVisual.topic}
                      </p>
                      <h2 className="text-sm font-semibold text-white truncate">
                        {pinnedVisual.title}
                      </h2>
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() =>
                          api.patch(
                            `/ai/meetings/${meetingId}/visuals/${pinnedVisual._id}`,
                            { isPinnedToStage: false }
                          )
                        }
                        className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <PinOff className="h-3.5 w-3.5" />
                        Unpin Stage
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 flex items-center justify-center py-3">
                    <img
                      src={pinnedVisual.imageUrl}
                      alt={pinnedVisual.title}
                      className="max-h-full max-w-full object-contain rounded-lg"
                      referrerPolicy="no-referrer"
                    />
                  </div>

                  <p className="text-[11px] text-slate-400 text-center">
                    {pinnedVisual.attribution} · {pinnedVisual.license}
                  </p>
                </div>

                {/* Side Video Strip when Diagram is Pinned */}
                <div className="lg:w-64 shrink-0 flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto custom-scrollbar">
                  <VideoTile
                    stream={
                      webrtc.screenSharing && webrtc.screenStream
                        ? webrtc.screenStream
                        : webrtc.localStream
                    }
                    name={user?.name}
                    role={user?.role}
                    isHost={isHost}
                    isLocal
                    audioEnabled={webrtc.audioEnabled}
                    videoEnabled={webrtc.videoEnabled}
                    screenSharing={webrtc.screenSharing}
                    handRaised={handRaised}
                    compact
                  />
                  {peers.map((peer) => (
                    <VideoTile
                      key={peer.socketId}
                      stream={webrtc.remoteStreams[peer.socketId]}
                      name={peer.name}
                      role={peer.role}
                      isHost={peer.isHost}
                      audioEnabled={peer.audioEnabled}
                      videoEnabled={peer.videoEnabled}
                      screenSharing={peer.screenSharing}
                      handRaised={peer.handRaised}
                      canModerate={isHost}
                      onMuteParticipant={() =>
                        socket?.emit('host:mute-participant', {
                          targetSocketId: peer.socketId,
                        })
                      }
                      compact
                    />
                  ))}
                </div>
              </div>
            ) : (
              /* Standard Multi-Participant Video Grid */
              <div className={`grid gap-4 flex-1 auto-rows-fr w-full ${gridColsClass}`}>
                <VideoTile
                  stream={
                    webrtc.screenSharing && webrtc.screenStream
                      ? webrtc.screenStream
                      : webrtc.localStream
                  }
                  name={user?.name}
                  role={user?.role}
                  isHost={isHost}
                  isLocal
                  audioEnabled={webrtc.audioEnabled}
                  videoEnabled={webrtc.videoEnabled}
                  screenSharing={webrtc.screenSharing}
                  handRaised={handRaised}
                />

                {peers.map((peer) => (
                  <VideoTile
                    key={peer.socketId}
                    stream={webrtc.remoteStreams[peer.socketId]}
                    name={peer.name}
                    role={peer.role}
                    isHost={peer.isHost}
                    audioEnabled={peer.audioEnabled}
                    videoEnabled={peer.videoEnabled}
                    screenSharing={peer.screenSharing}
                    handRaised={peer.handRaised}
                    canModerate={isHost}
                    onMuteParticipant={() =>
                      socket?.emit('host:mute-participant', {
                        targetSocketId: peer.socketId,
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>

          {/* Bottom Controls Dock */}
          <div className="h-20 px-4 border-t border-slate-800/80 bg-[#0D1321] flex items-center justify-between gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
              <span>{meeting?.subject || 'Classroom'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {meeting?.speechLanguage === 'hi-IN' ? 'Hindi' : 'English'}
              </span>
            </div>

            {/* Center Media Controls */}
            <div className="flex items-center gap-2 mx-auto">
              <button
                type="button"
                onClick={webrtc.toggleAudio}
                className={`h-11 px-4 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  webrtc.audioEnabled
                    ? 'bg-slate-800 hover:bg-slate-700 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
                title={webrtc.audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
              >
                {webrtc.audioEnabled ? (
                  <Mic className="h-4 w-4" />
                ) : (
                  <MicOff className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {webrtc.audioEnabled ? 'Mute' : 'Unmuted Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={webrtc.toggleVideo}
                className={`h-11 px-4 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  webrtc.videoEnabled
                    ? 'bg-slate-800 hover:bg-slate-700 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
                title={webrtc.videoEnabled ? 'Turn camera off' : 'Turn camera on'}
              >
                {webrtc.videoEnabled ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <VideoOff className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {webrtc.videoEnabled ? 'Camera' : 'Cam Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={webrtc.toggleScreenShare}
                className={`h-11 px-4 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  webrtc.screenSharing
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
                title="Share screen"
              >
                {webrtc.screenSharing ? (
                  <MonitorOff className="h-4 w-4" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {webrtc.screenSharing ? 'Stop Share' : 'Present'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleHand}
                className={`h-11 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  handRaised
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
                title="Raise hand"
              >
                <Hand className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPanelOpen(true);
                  setActiveTab('ai');
                }}
                className={`h-11 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  panelOpen && activeTab === 'ai'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
                title="AI Visual Assistant"
              >
                <Sparkles className="h-4 w-4" />
                <span className="hidden lg:inline">AI Visuals</span>
              </button>
            </div>

            {/* Right Leave / End Buttons */}
            <div className="flex items-center gap-2">
              {isHost && (
                <button
                  type="button"
                  onClick={handleEndClass}
                  className="h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span className="hidden sm:inline">End Class</span>
                </button>
              )}
              {!isHost && (
                <button
                  type="button"
                  onClick={handleLeave}
                  className="h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span className="hidden sm:inline">Leave</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Side Panel (AI Visual Assistant / Whiteboard / Chat / People) */}
        {panelOpen && (
          <aside className="w-full sm:w-96 lg:w-[410px] shrink-0 border-l border-slate-800 bg-[#0D1321] flex flex-col">
            {/* Panel Tab Selector */}
            <div className="p-2 border-b border-slate-800 grid grid-cols-4 gap-1 bg-slate-950/60">
              {[
                { id: 'ai', label: 'AI Visuals', icon: Sparkles },
                { id: 'board', label: 'Board', icon: PenTool },
                { id: 'chat', label: 'Chat', icon: MessageSquare },
                { id: 'people', label: `People (${totalParticipants})`, icon: Users },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-9 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {activeTab === 'ai' && (
                <AiAssistantPanel
                  meetingId={meetingId}
                  isHost={isHost}
                  aiEnabled={Boolean(meeting?.aiAssistantEnabled)}
                  aiAutoApprove={Boolean(meeting?.aiAutoApprove)}
                  speechLanguage={meeting?.speechLanguage || 'en-US'}
                  transcripts={transcripts}
                  interimText={interimText}
                  detectedTopics={detectedTopics}
                  visualResources={visualResources}
                  pinnedVisual={pinnedVisual}
                  aiError={aiError}
                  speechState={speechState}
                  onToggleAiEnabled={(val) =>
                    updateHostAiSetting({ aiAssistantEnabled: val })
                  }
                  onToggleAutoApprove={(val) =>
                    updateHostAiSetting({ aiAutoApprove: val })
                  }
                  onChangeLanguage={(lang) =>
                    updateHostAiSetting({ speechLanguage: lang })
                  }
                  onOpenPreview={(visual) => setPreviewVisual(visual)}
                />
              )}

              {activeTab === 'board' && (
                <WhiteboardPanel
                  socket={socket}
                  isHost={isHost}
                  strokes={whiteboardStrokes}
                  aiDiagram={aiDiagram}
                  onClear={() => {
                    setWhiteboardStrokes([]);
                    socket?.emit('whiteboard:clear');
                  }}
                />
              )}

              {activeTab === 'chat' && (
                <div className="flex flex-col h-full">
                  <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">
                        Send a message or question to everyone in the classroom.
                      </p>
                    ) : (
                      chatMessages.map((msg) => (
                        <div key={msg.id} className="space-y-0.5">
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <span className="font-semibold text-slate-200">
                              {msg.senderName}
                            </span>
                            <span className="capitalize">{msg.senderRole}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
                            {msg.text}
                          </p>
                        </div>
                      ))
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={handleSendChat}
                    className="p-3 border-t border-slate-800 flex gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Message the class..."
                      className="flex-1 h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center justify-center cursor-pointer"
                      aria-label="Send message"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'people' && (
                <div className="p-4 space-y-2.5 overflow-y-auto h-full custom-scrollbar">
                  <div className="flex items-center justify-between p-3 rounded-lg border border-slate-800 bg-slate-900">
                    <div>
                      <p className="text-xs font-semibold text-white">
                        {user?.name} (You)
                      </p>
                      <p className="text-[11px] text-slate-400 capitalize">
                        {isHost ? 'Host Teacher' : user?.role}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {webrtc.audioEnabled ? 'Mic On' : 'Muted'}
                    </span>
                  </div>

                  {peers.map((peer) => (
                    <div
                      key={peer.socketId}
                      className="flex items-center justify-between p-3 rounded-lg border border-slate-800 bg-slate-900"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{peer.name}</p>
                        <p className="text-[11px] text-slate-400 capitalize">
                          {peer.isHost ? 'Host Teacher' : peer.role}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isHost && peer.audioEnabled && (
                          <button
                            type="button"
                            onClick={() =>
                              socket?.emit('host:mute-participant', {
                                targetSocketId: peer.socketId,
                              })
                            }
                            className="h-7 px-2 rounded-md bg-slate-800 hover:bg-red-700 text-slate-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <VolumeX className="h-3 w-3" />
                            Mute
                          </button>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {peer.audioEnabled ? 'Mic On' : 'Muted'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Image Preview Lightbox */}
      {previewVisual && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-6"
          onClick={() => setPreviewVisual(null)}
        >
          <div
            className="max-w-4xl w-full rounded-xl border border-slate-700 bg-slate-950 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-blue-400">{previewVisual.topic}</p>
                <h3 className="text-sm font-semibold text-white truncate">
                  {previewVisual.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVisual(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[72vh] flex items-center justify-center bg-slate-900 rounded-lg overflow-hidden p-2">
              <img
                src={previewVisual.imageUrl}
                alt={previewVisual.title}
                className="max-h-[68vh] w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <p className="text-xs text-slate-400 text-center">
              {previewVisual.attribution} · {previewVisual.license}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
