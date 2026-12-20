import { Router } from 'express';
import { generateUpiQr, getHealth } from '../controllers/utilController.js';

const router = Router();

router.get('/health', getHealth);
router.post('/utils/upi-qr', generateUpiQr);

export default router;
