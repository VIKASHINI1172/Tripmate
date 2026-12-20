import { Notification } from '../models/Notification.js';
import { Invitation } from '../models/Invitation.js';
import { AppValidationError, isValidObjectId } from '../utils/validators.js';

export async function listNotifications(req, res, next) {
  try {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 60) : 30;

    const [notifications, unreadCount, pendingInvitationsCount] = await Promise.all([
      Notification.find({ recipientId: req.user.userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Notification.countDocuments({ recipientId: req.user.userId, isRead: false }),
      Invitation.countDocuments({ inviteeId: req.user.userId, status: 'pending' }),
    ]);

    res.json({
      ok: true,
      unreadCount,
      pendingInvitationsCount,
      notifications: notifications.map((n) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        message: n.message,
        actorName: n.actorName || '',
        tripId: n.tripId ? String(n.tripId) : null,
        invitationId: n.invitationId ? String(n.invitationId) : null,
        feedbackId: n.feedbackId ? String(n.feedbackId) : null,
        isRead: Boolean(n.isRead),
        createdAt: n.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid notification ID.');
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, recipientId: req.user.userId },
      { $set: { isRead: true } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ ok: false, message: 'Notification not found.' });
    }

    const unreadCount = await Notification.countDocuments({
      recipientId: req.user.userId,
      isRead: false,
    });

    res.json({ ok: true, unreadCount, id: String(updated._id) });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(req, res, next) {
  try {
    await Notification.updateMany(
      { recipientId: req.user.userId, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ ok: true, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
}
