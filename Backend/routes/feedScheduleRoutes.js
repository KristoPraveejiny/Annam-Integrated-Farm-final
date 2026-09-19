import express from 'express';
import { verifyToken, authorizeRole } from '../authMiddleware.js';
import upload from '../uploadMiddleware.js';
import {
  createFeedSchedule,
  getFeedSchedules,
  getMyFeedTasks,
  updateFeedSchedule,
  deleteFeedSchedule,
  updateFeedScheduleStatus,
  getFeedLogs,
  getFeedSummary,
  completeFeedSchedule,
  createFeedLogEntry,
  getTodayFeedSummary,
} from '../controllers/feedScheduleController.js';

const router = express.Router();

router.use(verifyToken);

// Workers read their own tasks through /my-tasks, which scopes by the token's
// user id. The farm-wide list stays with managers so one worker cannot read
// another's assignments.
router.get('/my-tasks', authorizeRole(['worker', 'farmer', 'farm_manager', 'super_admin']), getMyFeedTasks);
router.get('/', authorizeRole(['farm_manager', 'super_admin']), getFeedSchedules);
router.get('/logs', authorizeRole(['farm_manager', 'super_admin']), getFeedLogs);
router.get('/logs/summary', authorizeRole(['farm_manager', 'super_admin']), getTodayFeedSummary);
router.get('/summary', authorizeRole(['farm_manager', 'super_admin', 'worker', 'farmer']), getFeedSummary);
router.post('/', authorizeRole(['farm_manager']), createFeedSchedule);
router.post('/logs', authorizeRole(['farm_manager', 'super_admin']), createFeedLogEntry);
// The lifecycle endpoint: writes the feed_log, flips the schedule to Completed
// and closes any linked task. Assignment is enforced inside the controller.
// upload.single('image') so the worker can attach a photo of the feeding as
// evidence; the request still works as plain JSON when no photo is sent.
router.post('/:id/complete', authorizeRole(['worker', 'farmer', 'farm_manager']), upload.single('image'), completeFeedSchedule);
router.put('/:id', authorizeRole(['farm_manager']), updateFeedSchedule);
router.put('/:id/status', authorizeRole(['farm_manager']), updateFeedScheduleStatus);
router.delete('/:id', authorizeRole(['farm_manager']), deleteFeedSchedule);

export default router;
