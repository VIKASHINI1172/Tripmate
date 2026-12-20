import { Activity } from '../models/Activity.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';

export async function listTripActivities(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const limitRaw = Number(req.query.limit);
    const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : 12;

    const filter = { tripId };
    if (typeof req.query.before === 'string' && req.query.before.trim()) {
      const beforeDate = new Date(req.query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        filter.createdAt = { $lt: beforeDate };
      }
    }

    const docs = await Activity.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const activities = hasMore ? docs.slice(0, limit) : docs;
    const nextCursor = hasMore ? activities[activities.length - 1].createdAt.toISOString() : null;

    res.json({
      ok: true,
      activities,
      hasMore,
      nextCursor,
    });
  } catch (err) {
    next(err);
  }
}
