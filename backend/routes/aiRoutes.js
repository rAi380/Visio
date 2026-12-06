import { Router } from 'express';
import {
  ingestAudioChunk,
  ingestTranscript,
  replaceVisual,
  searchVisualsManually,
  updateVisualStatus,
} from '../controllers/aiController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { audioUpload } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth);

router.post('/meetings/:meetingId/transcript', aiLimiter, ingestTranscript);
router.post(
  '/meetings/:meetingId/audio-chunk',
  aiLimiter,
  audioUpload.single('audio'),
  ingestAudioChunk
);
router.post('/meetings/:meetingId/search', aiLimiter, searchVisualsManually);
router.patch('/meetings/:meetingId/visuals/:visualId', updateVisualStatus);
router.post('/meetings/:meetingId/visuals/:visualId/replace', aiLimiter, replaceVisual);

export default router;
