import { Router } from 'express';
import {
  deleteParticipant,
  updateParticipant,
} from '../controllers/participantController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.patch('/:id', updateParticipant);
router.delete('/:id', deleteParticipant);

export default router;
