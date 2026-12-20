import { Router } from 'express';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  updateProfile,
} from '../controllers/authController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

// Logout can always clear the session cookie even if DB is temporarily unreachable
router.post('/logout', logoutUser);

router.post('/register', requireDatabase, registerUser);
router.post('/login', requireDatabase, loginUser);
router.get('/me', requireDatabase, requireAuth, getCurrentUser);
router.patch('/profile', requireDatabase, requireAuth, updateProfile);

export default router;
