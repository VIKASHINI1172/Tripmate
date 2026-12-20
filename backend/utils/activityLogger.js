import { Activity } from '../models/Activity.js';

function formatRupees(paise) {
  const safe = Math.round(Number(paise) || 0);
  const abs = Math.abs(safe);
  const hasCents = abs % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs / 100);
  return `₹${formatted}`;
}

export async function logActivity({
  tripId,
  actorUserId = null,
  actorName = 'A member',
  action,
  message,
  amountPaise = null,
  meta = null,
}) {
  try {
    await Activity.create({
      tripId,
      actorUserId: actorUserId || null,
      actorName: String(actorName || 'A member').trim().slice(0, 100),
      action,
      message: String(message || '').trim().slice(0, 300),
      amountPaise: Number.isInteger(amountPaise) ? amountPaise : null,
      meta,
    });
  } catch (err) {
    console.warn('[ActivityLog] Failed to record activity:', err?.message);
  }
}

export { formatRupees };
