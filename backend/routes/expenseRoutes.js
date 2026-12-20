import { Router } from 'express';
import {
  deleteExpense,
  getExpenseById,
  updateExpense,
} from '../controllers/expenseController.js';
import { requireDatabase } from '../middleware/dbGuard.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();
router.use(requireDatabase);
router.use(requireAuth);

router.get('/:id', getExpenseById);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

export default router;
