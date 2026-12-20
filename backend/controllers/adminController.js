import { User } from '../models/User.js';
import {
  Feedback,
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
} from '../models/Feedback.js';
import { Notification } from '../models/Notification.js';
import {
  clearSessionCookie,
  setSessionCookie,
  signAuthToken,
  verifyPassword,
} from '../utils/auth.js';
import { ensureUserAccountId } from '../utils/accountId.js';
import {
  AppValidationError,
  isValidObjectId,
  sanitizeString,
} from '../utils/validators.js';
import { logAdminAction } from '../utils/adminAudit.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeAdmin(user) {
  return {
    id: String(user._id),
    accountId: user.accountId || '',
    name: user.name,
    email: user.email,
    role: 'admin',
  };
}

function serializeFeedback(item) {
  return {
    id: String(item._id),
    category: item.category,
    subject: item.subject,
    description: item.description,
    status: item.status,
    submittedByName: item.submittedByName,
    submittedByAccountId: item.submittedByAccountId || '',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function computeFeedbackOverview() {
  const counts = await Feedback.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const map = new Map(counts.map((c) => [c._id, c.count]));
  const newCount = map.get('New') || 0;
  const underReviewCount = map.get('Under Review') || 0;
  const resolvedCount = map.get('Resolved') || 0;
  return {
    total: newCount + underReviewCount + resolvedCount,
    newCount,
    underReviewCount,
    resolvedCount,
  };
}

export async function adminLogin(req, res, next) {
  try {
    const email = sanitizeString(req.body.email, {
      required: true,
      maxLength: 160,
      fieldName: 'Email',
    }).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppValidationError('Please enter a valid administrator email address.');
    }
    if (!password) {
      throw new AppValidationError('Password is required.');
    }

    const user = await User.findOne({ email }).select('+passwordHash +passwordSalt +passwordAlgo');
    const isValid = user ? await verifyPassword(password, user) : false;
    if (!user || !isValid) {
      throw new AppValidationError('Invalid email or password.', 401);
    }

    if (user.role !== 'admin') {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_REQUIRED',
        message: 'Access denied. This account does not have administrator privileges.',
      });
    }

    if (!user.accountId) {
      await ensureUserAccountId(user);
    }

    const token = signAuthToken(user);
    setSessionCookie(res, token);

    await logAdminAction({
      admin: user,
      action: 'admin_login',
      targetType: 'admin',
      targetId: String(user._id),
      targetLabel: user.email,
      details: `${user.name} signed in to the Admin Dashboard.`,
    });

    res.json({
      ok: true,
      admin: serializeAdmin(user),
    });
  } catch (err) {
    next(err);
  }
}

export function adminLogout(req, res) {
  clearSessionCookie(res);
  res.json({ ok: true, message: 'Signed out of admin dashboard.' });
}

export function getAdminMe(req, res) {
  res.json({
    ok: true,
    admin: serializeAdmin(req.adminUser),
  });
}

export async function listAdminFeedback(req, res, next) {
  try {
    const query = {};

    const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (rawCategory && rawCategory !== 'all') {
      if (!FEEDBACK_CATEGORIES.includes(rawCategory)) {
        throw new AppValidationError('Invalid category filter.');
      }
      query.category = rawCategory;
    }

    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (rawStatus && rawStatus !== 'all') {
      if (!FEEDBACK_STATUSES.includes(rawStatus)) {
        throw new AppValidationError('Invalid status filter.');
      }
      query.status = rawStatus;
    }

    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawSearch) {
      const rx = new RegExp(escapeRegex(rawSearch), 'i');
      query.$or = [
        { subject: rx },
        { submittedByName: rx },
        { submittedByAccountId: rx },
      ];
    }

    const [items, overview] = await Promise.all([
      Feedback.find(query).sort({ createdAt: -1 }).limit(200).lean(),
      computeFeedbackOverview(),
    ]);

    res.json({
      ok: true,
      overview,
      feedback: items.map(serializeFeedback),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminFeedbackById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid feedback ID.');
    }

    const item = await Feedback.findById(id).lean();
    if (!item) {
      return res.status(404).json({ ok: false, message: 'Feedback submission not found.' });
    }

    res.json({
      ok: true,
      feedback: serializeFeedback(item),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateFeedbackStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid feedback ID.');
    }

    const status = sanitizeString(req.body.status, {
      required: true,
      maxLength: 30,
      fieldName: 'Status',
    });
    if (!FEEDBACK_STATUSES.includes(status)) {
      throw new AppValidationError('Status must be New, Under Review, or Resolved.');
    }

    const existing = await Feedback.findById(id).lean();
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Feedback submission not found.' });
    }

    if (existing.status === status) {
      const overview = await computeFeedbackOverview();
      return res.json({
        ok: true,
        message: `Feedback is already marked as "${status}".`,
        feedback: serializeFeedback(existing),
        overview,
        statusChanged: false,
      });
    }

    const updated = await Feedback.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ ok: false, message: 'Feedback submission not found.' });
    }

    // Notify only the original feedback submitter when linked to a user account
    if (updated.userId) {
      try {
        await Notification.create({
          recipientId: updated.userId,
          actorId: req.adminUser._id,
          actorName: req.adminUser.name || 'TripMate Admin',
          feedbackId: updated._id,
          type: 'feedback_status_updated',
          title: 'Feedback Status Updated',
          message: `Your feedback '${updated.subject}' is now marked as ${status}.`,
          isRead: false,
        });
      } catch (notifErr) {
        console.error('[Admin] Failed to create feedback status notification:', notifErr?.message || notifErr);
      }
    }

    const overview = await computeFeedbackOverview();

    await logAdminAction({
      admin: req.adminUser,
      action: 'feedback_status_updated',
      targetType: 'feedback',
      targetId: String(updated._id),
      targetLabel: updated.subject,
      details: `${req.adminUser.name} marked feedback "${updated.subject}" as ${status}.`,
    });

    res.json({
      ok: true,
      message: `Feedback marked as "${status}".`,
      feedback: serializeFeedback(updated),
      overview,
      statusChanged: true,
    });
  } catch (err) {
    next(err);
  }
}
