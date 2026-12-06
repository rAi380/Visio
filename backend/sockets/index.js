import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../middleware/auth.js';
import {
  DetectedTopic,
  Meeting,
  Participant,
  Transcript,
  User,
  VisualResource,
} from '../models/index.js';
import { processTeacherTranscript } from '../services/aiPipelineService.js';
import {
  isDeepgramConfigured,
  sendAudioToDeepgram,
  startDeepgramStream,
  stopDeepgramStream,
} from '../services/deepgramService.js';
import { cleanString } from '../utils/sanitize.js';

// Map<meetingId, Map<socketId, peerState>>
const roomPeers = new Map();

function parseCookieHeader(cookieHeader = '') {
  const result = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function getRoomMap(meetingId) {
  if (!roomPeers.has(meetingId)) {
    roomPeers.set(meetingId, new Map());
  }
  return roomPeers.get(meetingId);
}

export function setupSocketIO(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
    maxHttpBufferSize: 5 * 1024 * 1024,
  });

  // Authenticate every socket connection
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
      const token =
        socket.handshake.auth?.token || cookies[AUTH_COOKIE_NAME] || null;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const payload = verifyAuthToken(token);
      const user = await User.findById(payload.sub);
      if (!user) {
        return next(new Error('User not found'));
      }
      socket.user = {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
      };
      return next();
    } catch {
      return next(new Error('Invalid session token'));
    }
  });

  io.on('connection', (socket) => {
    let activeMeetingId = null;

    const cleanupCurrentRoom = async () => {
      stopDeepgramStream(socket.id);
      if (!activeMeetingId) return;
      const roomId = activeMeetingId;
      activeMeetingId = null;

      const peersMap = roomPeers.get(roomId);
      if (peersMap && peersMap.has(socket.id)) {
        peersMap.delete(socket.id);
        socket.to(roomId).emit('room:user-left', {
          socketId: socket.id,
          userId: socket.user._id,
        });
        if (peersMap.size === 0) {
          roomPeers.delete(roomId);
        }
      }

      try {
        await Participant.findOneAndUpdate(
          { meetingId: roomId, userId: socket.user._id },
          { leftAt: new Date().toISOString() }
        );
      } catch {
        // non-fatal
      }
      socket.leave(roomId);
    };

    socket.on('room:join', async ({ meetingId, mediaState } = {}) => {
      try {
        const cleanMeetingId = cleanString(meetingId, 40).toUpperCase();
        if (!cleanMeetingId) return;

        const meeting = await Meeting.findOne({ meetingId: cleanMeetingId });
        if (!meeting) {
          socket.emit('room:error', { message: 'Meeting not found.' });
          return;
        }
        if (meeting.status === 'ended') {
          socket.emit('room:error', { message: 'This meeting has already ended.' });
          return;
        }

        await cleanupCurrentRoom();
        activeMeetingId = cleanMeetingId;
        socket.join(cleanMeetingId);

        const isHost = String(meeting.hostId) === String(socket.user._id);
        const peersMap = getRoomMap(cleanMeetingId);

        const peerInfo = {
          socketId: socket.id,
          userId: socket.user._id,
          name: socket.user.name,
          role: socket.user.role,
          isHost,
          audioEnabled: mediaState?.audioEnabled ?? true,
          videoEnabled: mediaState?.videoEnabled ?? true,
          screenSharing: Boolean(mediaState?.screenSharing),
          handRaised: false,
        };

        // Gather existing peers BEFORE inserting self so client initiates offers cleanly
        const existingPeers = Array.from(peersMap.values());
        peersMap.set(socket.id, peerInfo);

        const [transcripts, detectedTopics, visualResources] = await Promise.all([
          Transcript.find({ meetingId: cleanMeetingId }, { sort: { timestamp: 1 } }),
          DetectedTopic.find({ meetingId: cleanMeetingId }, { sort: { detectedAt: -1 } }),
          VisualResource.find({ meetingId: cleanMeetingId }, { sort: { createdAt: -1 } }),
        ]);

        const visibleVisuals = isHost
          ? visualResources.filter((v) => v.status !== 'dismissed')
          : visualResources.filter((v) => v.status === 'approved');

        socket.emit('room:state', {
          meeting,
          isHost,
          selfSocketId: socket.id,
          peers: existingPeers,
          chatMessages: meeting.chatMessages || [],
          whiteboardStrokes: meeting.whiteboardStrokes || [],
          transcripts,
          detectedTopics,
          visualResources: visibleVisuals,
          deepgramAvailable: isDeepgramConfigured(),
        });

        socket.to(cleanMeetingId).emit('room:user-joined', peerInfo);
      } catch (err) {
        console.error('[Socket] room:join error:', err);
        socket.emit('room:error', { message: 'Failed to join meeting room.' });
      }
    });

    socket.on('room:leave', async () => {
      await cleanupCurrentRoom();
    });

    // WebRTC Signaling
    socket.on('webrtc:offer', ({ targetSocketId, offer }) => {
      if (!targetSocketId || !offer) return;
      io.to(targetSocketId).emit('webrtc:offer', {
        fromSocketId: socket.id,
        offer,
      });
    });

    socket.on('webrtc:answer', ({ targetSocketId, answer }) => {
      if (!targetSocketId || !answer) return;
      io.to(targetSocketId).emit('webrtc:answer', {
        fromSocketId: socket.id,
        answer,
      });
    });

    socket.on('webrtc:ice-candidate', ({ targetSocketId, candidate }) => {
      if (!targetSocketId || !candidate) return;
      io.to(targetSocketId).emit('webrtc:ice-candidate', {
        fromSocketId: socket.id,
        candidate,
      });
    });

    // Media & Raise Hand state
    socket.on('media:state-change', (updates = {}) => {
      if (!activeMeetingId) return;
      const peersMap = roomPeers.get(activeMeetingId);
      const current = peersMap?.get(socket.id);
      if (!current) return;

      if (typeof updates.audioEnabled === 'boolean') current.audioEnabled = updates.audioEnabled;
      if (typeof updates.videoEnabled === 'boolean') current.videoEnabled = updates.videoEnabled;
      if (typeof updates.screenSharing === 'boolean') current.screenSharing = updates.screenSharing;
      if (typeof updates.handRaised === 'boolean') current.handRaised = updates.handRaised;

      io.to(activeMeetingId).emit('media:peer-updated', {
        socketId: socket.id,
        audioEnabled: current.audioEnabled,
        videoEnabled: current.videoEnabled,
        screenSharing: current.screenSharing,
        handRaised: current.handRaised,
      });
    });

    // Host Moderation
    socket.on('host:mute-participant', async ({ targetSocketId }) => {
      if (!activeMeetingId || !targetSocketId) return;
      const meeting = await Meeting.findOne({ meetingId: activeMeetingId });
      if (!meeting || String(meeting.hostId) !== String(socket.user._id)) return;

      const peersMap = roomPeers.get(activeMeetingId);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer) return;

      targetPeer.audioEnabled = false;
      io.to(targetSocketId).emit('host:force-mute');
      io.to(activeMeetingId).emit('media:peer-updated', {
        socketId: targetSocketId,
        audioEnabled: false,
      });
    });

    // Real-time Chat
    socket.on('chat:send', async ({ text } = {}) => {
      if (!activeMeetingId) return;
      const cleanText = cleanString(text, 1000);
      if (!cleanText) return;

      const message = {
        id: crypto.randomUUID(),
        senderId: socket.user._id,
        senderName: socket.user.name,
        senderRole: socket.user.role,
        text: cleanText,
        timestamp: new Date().toISOString(),
      };

      const meeting = await Meeting.findOne({ meetingId: activeMeetingId });
      if (meeting) {
        const updatedMessages = [...(meeting.chatMessages || []), message].slice(-200);
        await Meeting.findByIdAndUpdate(meeting._id, { chatMessages: updatedMessages });
      }

      io.to(activeMeetingId).emit('chat:message', message);
    });

    // Collaborative Whiteboard
    socket.on('whiteboard:draw', async (stroke) => {
      if (!activeMeetingId || !stroke) return;
      const meeting = await Meeting.findOne({ meetingId: activeMeetingId });
      if (meeting) {
        const strokes = [...(meeting.whiteboardStrokes || []), stroke].slice(-300);
        await Meeting.findByIdAndUpdate(meeting._id, { whiteboardStrokes: strokes });
      }
      socket.to(activeMeetingId).emit('whiteboard:draw', stroke);
    });

    socket.on('whiteboard:clear', async () => {
      if (!activeMeetingId) return;
      const meeting = await Meeting.findOne({ meetingId: activeMeetingId });
      if (!meeting || String(meeting.hostId) !== String(socket.user._id)) return;
      await Meeting.findByIdAndUpdate(meeting._id, { whiteboardStrokes: [] });
      io.to(activeMeetingId).emit('whiteboard:clear');
    });

    // Real-time Deepgram Live Audio Streaming (for Teacher)
    socket.on('deepgram:start', async ({ language = 'en-US' } = {}) => {
      if (!activeMeetingId) return;
      const meeting = await Meeting.findOne({ meetingId: activeMeetingId });
      if (!meeting || String(meeting.hostId) !== String(socket.user._id)) return;
      if (!isDeepgramConfigured()) {
        socket.emit('deepgram:unavailable');
        return;
      }

      startDeepgramStream({
        socketId: socket.id,
        meetingId: activeMeetingId,
        language,
        onTranscript: async ({ text, isFinal }) => {
          if (!isFinal) {
            io.to(activeMeetingId).emit('ai:transcript-interim', {
              speakerName: socket.user.name,
              text,
            });
            return;
          }
          await processTeacherTranscript({
            io,
            meetingId: activeMeetingId,
            speakerId: socket.user._id,
            speakerName: socket.user.name,
            text,
            language,
            source: 'deepgram',
          });
        },
        onError: (err) => {
          socket.emit('deepgram:error', {
            message: `Deepgram stream error: ${err.message}`,
          });
        },
        onClose: ({ code, reason }) => {
          socket.emit('deepgram:error', {
            message: reason || `Deepgram stream closed (${code})`,
          });
        },
      });
    });

    socket.on('deepgram:audio', (chunk) => {
      if (!activeMeetingId || !chunk) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      sendAudioToDeepgram(socket.id, buf);
    });

    socket.on('deepgram:stop', () => {
      stopDeepgramStream(socket.id);
    });

    socket.on('disconnect', async () => {
      await cleanupCurrentRoom();
    });
  });

  return io;
}
