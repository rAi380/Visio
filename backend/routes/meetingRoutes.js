import { Router } from 'express';
import {
  createMeeting,
  downloadMeetingNotes,
  endMeeting,
  generateMeetingSummaryHandler,
  getMeetingDetails,
  joinMeeting,
  listMeetings,
  updateMeetingSettings,
} from '../controllers/meetingController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', listMeetings);
router.post('/', createMeeting);
router.get('/:meetingId', getMeetingDetails);
router.patch('/:meetingId', updateMeetingSettings);
router.post('/:meetingId/join', joinMeeting);
router.post('/:meetingId/end', endMeeting);
router.post('/:meetingId/summary', generateMeetingSummaryHandler);
router.get('/:meetingId/notes/download', downloadMeetingNotes);

export default router;
