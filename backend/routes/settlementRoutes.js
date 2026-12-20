import { Router } from 'express';
import {
  markReminderSent,
  recordSettlementPayment,
} from '../controllers/settlementController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.patch('/:id/pay', recordSettlementPayment);
router.post('/:id/reminder', markReminderSent);

export default router;
