import QRCode from 'qrcode';
import { getDatabaseStatus } from '../config/db.js';
import { paiseToRupees } from '../utils/paisaMath.js';
import {
  AppValidationError,
  sanitizeString,
  validatePositivePaise,
  validateUpiId,
} from '../utils/validators.js';

export function getHealth(req, res) {
  const db = getDatabaseStatus();
  res.json({
    ok: true,
    service: 'tripmate-api',
    timestamp: new Date().toISOString(),
    database: db,
  });
}

/**
 * Generates a standard NPCI UPI payment URI and QR Code DataURL (PNG).
 * Format: upi://pay?pa=<upiId>&pn=<name>&am=<amount>&cu=INR&tn=<note>
 */
export async function generateUpiQr(req, res, next) {
  try {
    const upiId = validateUpiId(req.body.upiId);
    if (!upiId) {
      throw new AppValidationError('Recipient UPI ID is required to generate a UPI payment QR.');
    }

    const payeeName = sanitizeString(req.body.payeeName || 'Tripmate Friend', {
      required: true,
      maxLength: 80,
      fieldName: 'Recipient name',
    });

    const amountPaise = validatePositivePaise(Number(req.body.amountPaise), 'Payment amount');
    const amountStr = paiseToRupees(amountPaise).toFixed(2);
    const note = sanitizeString(req.body.note || 'Tripmate settlement', {
      maxLength: 80,
      fieldName: 'Transaction note',
    });

    const params = new URLSearchParams({
      pa: upiId,
      pn: payeeName,
      am: amountStr,
      cu: 'INR',
      tn: note,
    });
    const upiUri = `upi://pay?${params.toString()}`;

    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 260,
      margin: 2,
      color: {
        dark: '#174C3C',
        light: '#FFFFFF',
      },
    });

    res.json({
      ok: true,
      upiUri,
      qrDataUrl,
      amountPaise,
      amountFormatted: amountStr,
      upiId,
      payeeName,
    });
  } catch (err) {
    next(err);
  }
}
