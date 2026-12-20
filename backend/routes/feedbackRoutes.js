import { Router } from 'express';
import { getMyFeedbackById, submitFeedback } from '../controllers/feedbackController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.post('/', submitFeedback);
router.get('/:id', getMyFeedbackById);

export default router;
