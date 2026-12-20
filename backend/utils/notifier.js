import { Notification } from '../models/Notification.js';
import { Trip } from '../models/Trip.js';

/**
 * Safely creates a single in-app notification without breaking primary flows.
 */
export async function createNotification({
  recipientId,
  actorId = null,
  actorName = '',
  tripId = null,
  invitationId = null,
  type,
  title,
  message,
}) {
  if (!recipientId || !type || !title || !message) return null;
  try {
    return await Notification.create({
      recipientId,
      actorId,
      actorName: String(actorName || '').slice(0, 100),
      tripId,
      invitationId,
      type,
      title: String(title).slice(0, 140),
      message: String(message).slice(0, 320),
      isRead: false,
    });
  } catch (err) {
    console.warn('[Notifier] Failed to create notification:', err?.message || err);
    return null;
  }
}

/**
 * Notifies all authorized trip members (creator + accepted members) except the actor.
 * Non-blocking so notification errors never break expense/settlement writes.
 */
export async function notifyTripMembers({
  tripId,
  actorUserId = null,
  actorName = '',
  type,
  title,
  message,
}) {
  if (!tripId || !type || !title || !message) return;
  try {
    const trip = await Trip.findById(tripId).select('name createdBy members').lean();
    if (!trip) return;

    const actorStr = actorUserId ? String(actorUserId) : '';
    const recipientSet = new Set();
    if (trip.createdBy) recipientSet.add(String(trip.createdBy));
    for (const memberId of trip.members || []) {
      if (memberId) recipientSet.add(String(memberId));
    }
    if (actorStr) recipientSet.delete(actorStr);

    if (recipientSet.size === 0) return;

    const docs = Array.from(recipientSet).map((recipientId) => ({
      recipientId,
      actorId: actorUserId || null,
      actorName: String(actorName || '').slice(0, 100),
      tripId: trip._id,
      invitationId: null,
      type,
      title: String(title).slice(0, 140),
      message: String(message).slice(0, 320),
      isRead: false,
    }));

    await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    console.warn('[Notifier] Failed to notify trip members:', err?.message || err);
  }
}
