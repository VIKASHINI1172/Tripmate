import { Router } from 'express';
import {
  adminLogin,
  adminLogout,
  getAdminFeedbackById,
  getAdminMe,
  listAdminFeedback,
  updateFeedbackStatus,
} from '../controllers/adminController.js';
import {
  changeAdminPassword,
  getAdminAnalytics,
  getAdminExpenseById,
  getAdminOverview,
  getAdminTripById,
  getAdminUserById,
  listAdminActivityLogs,
  listAdminExpenses,
  listAdminTrips,
  listAdminUsers,
  updateAdminProfile,
  updateAdminUserStatus,
} from '../controllers/adminPanelController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAdmin, requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/logout', adminLogout);
router.post('/login', requireDatabase, adminLogin);

// All remaining admin routes strictly require verified live admin role in MongoDB
router.use(requireDatabase);
router.use(requireAuth);
router.use(requireAdmin);

router.get('/me', getAdminMe);
router.patch('/profile', updateAdminProfile);
router.patch('/password', changeAdminPassword);

router.get('/overview', getAdminOverview);

router.get('/users', listAdminUsers);
router.get('/users/:id', getAdminUserById);
router.patch('/users/:id/status', updateAdminUserStatus);

router.get('/trips', listAdminTrips);
router.get('/trips/:id', getAdminTripById);

router.get('/expenses', listAdminExpenses);
router.get('/expenses/:id', getAdminExpenseById);

router.get('/feedback', listAdminFeedback);
router.get('/feedback/:id', getAdminFeedbackById);
router.patch('/feedback/:id/status', updateFeedbackStatus);

router.get('/analytics', getAdminAnalytics);
router.get('/activity-logs', listAdminActivityLogs);

export default router;
