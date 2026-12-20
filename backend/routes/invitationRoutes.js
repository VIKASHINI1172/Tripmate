import { Router } from 'express';
import {
  acceptInvitation,
  cancelInvitation,
  declineInvitation,
  listIncomingInvitations,
  lookupUserByAccountId,
} from '../controllers/invitationController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.get('/lookup', lookupUserByAccountId);
router.get('/incoming', listIncomingInvitations);
router.post('/:id/accept', acceptInvitation);
router.post('/:id/decline', declineInvitation);
router.post('/:id/cancel', cancelInvitation);

export default router;
