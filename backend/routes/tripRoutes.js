import { Router } from 'express';
import {
  createArunachalSampleTrip,
  createTrip,
  deleteTrip,
  getTripByCode,
  getTripById,
  listTrips,
  updateTrip,
} from '../controllers/tripController.js';
import {
  addParticipant,
  listParticipants,
} from '../controllers/participantController.js';
import {
  createExpense,
  listExpenses,
} from '../controllers/expenseController.js';
import {
  createOrRecordSettlement,
  getSettlementHistory,
  getTripBalances,
  getTripSettlements,
} from '../controllers/settlementController.js';
import { listTripActivities } from '../controllers/activityController.js';
import {
  createInvitation,
  listTripInvitations,
} from '../controllers/invitationController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.post('/sample-arunachal', createArunachalSampleTrip);
router.get('/code/:code', getTripByCode);

router.post('/', createTrip);
router.get('/', listTrips);
router.get('/:id', getTripById);
router.put('/:id', updateTrip);
router.delete('/:id', deleteTrip);

// Trip-scoped participants
router.post('/:id/participants', addParticipant);
router.get('/:id/participants', listParticipants);

// Trip-scoped expenses
router.post('/:id/expenses', createExpense);
router.get('/:id/expenses', listExpenses);

// Trip-scoped balances & settlements
router.get('/:id/balances', getTripBalances);
router.get('/:id/settlements', getTripSettlements);
router.post('/:id/settlements', createOrRecordSettlement);
router.get('/:id/settlement-history', getSettlementHistory);

// Trip-scoped recent activities
router.get('/:id/activities', listTripActivities);

// Trip-scoped Account ID invitations
router.post('/:id/invitations', createInvitation);
router.get('/:id/invitations', listTripInvitations);

export default router;
