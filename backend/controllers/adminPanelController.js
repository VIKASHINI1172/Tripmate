import { User } from '../models/User.js';
import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { Feedback, FEEDBACK_CATEGORIES } from '../models/Feedback.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { hashPassword, verifyPassword } from '../utils/auth.js';
import { logAdminAction } from '../utils/adminAudit.js';
import {
  AppValidationError,
  EXPENSE_CATEGORIES,
  isValidObjectId,
  sanitizeString,
  validateDate,
} from '../utils/validators.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query, defaultLimit = 20, maxLimit = 100) {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), maxLimit)
      : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

function computeTripStatus(startDate, endDate, now = new Date()) {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (end < todayStart) return 'completed';
  if (start > todayEnd) return 'upcoming';
  return 'ongoing';
}

/* =========================================================
   1. OVERVIEW DASHBOARD
   ========================================================= */
export async function getAdminOverview(req, res, next) {
  try {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);

    const [
      totalUsers,
      totalTrips,
      activeTrips,
      totalExpenses,
      expAgg,
      pendingFeedback,
      newFeedback,
      recentUsersRaw,
      recentTripsRaw,
      recentExpensesRaw,
      recentFeedbackRaw,
      recentAuditRaw,
    ] = await Promise.all([
      User.countDocuments(),
      Trip.countDocuments(),
      Trip.countDocuments({ startDate: { $lte: todayEnd }, endDate: { $gte: todayStart } }),
      Expense.countDocuments(),
      Expense.aggregate([{ $group: { _id: null, total: { $sum: '$amountPaise' } } }]),
      Feedback.countDocuments({ status: { $in: ['New', 'Under Review'] } }),
      Feedback.countDocuments({ status: 'New' }),
      User.find()
        .select('name email accountId role isActive createdAt')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Trip.find()
        .populate('createdBy', 'name accountId')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Expense.find()
        .populate('tripId', 'name tripCode')
        .populate('paidBy', 'name')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Feedback.find().sort({ createdAt: -1 }).limit(5).lean(),
      AdminAuditLog.find().sort({ createdAt: -1 }).limit(6).lean(),
    ]);

    const recentTripIds = recentTripsRaw.map((t) => t._id);
    const tripSpendAgg = recentTripIds.length
      ? await Expense.aggregate([
          { $match: { tripId: { $in: recentTripIds } } },
          { $group: { _id: '$tripId', total: { $sum: '$amountPaise' } } },
        ])
      : [];
    const tripSpendMap = new Map(tripSpendAgg.map((r) => [String(r._id), r.total]));

    const recentUsers = recentUsersRaw.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      accountId: u.accountId || '',
      isActive: u.isActive !== false,
      createdAt: u.createdAt,
    }));

    const recentTrips = recentTripsRaw.map((t) => ({
      id: String(t._id),
      name: t.name,
      destination: t.destination,
      tripCode: t.tripCode,
      creatorName: t.createdBy?.name || 'Unknown',
      participantCount: Array.isArray(t.participants) ? t.participants.length : 0,
      totalExpenditurePaise: tripSpendMap.get(String(t._id)) || 0,
      status: computeTripStatus(t.startDate, t.endDate, now),
      createdAt: t.createdAt,
    }));

    const recentExpenses = recentExpensesRaw.map((e) => ({
      id: String(e._id),
      title: e.title,
      amountPaise: e.amountPaise,
      category: e.category,
      payerName: e.paidBy?.name || 'Unknown',
      tripId: e.tripId ? String(e.tripId._id) : null,
      tripName: e.tripId?.name || 'Deleted Trip',
      date: e.date,
      createdAt: e.createdAt,
    }));

    const recentFeedback = recentFeedbackRaw.map((f) => ({
      id: String(f._id),
      subject: f.subject,
      category: f.category,
      status: f.status,
      submittedByName: f.submittedByName,
      createdAt: f.createdAt,
    }));

    // Merge recent platform events into one chronological feed
    const activity = [
      ...recentAuditRaw.map((a) => ({
        id: `audit-${a._id}`,
        source: 'admin',
        title: a.action.replace(/_/g, ' '),
        message: a.details,
        timestamp: a.createdAt,
      })),
      ...recentUsersRaw.slice(0, 3).map((u) => ({
        id: `user-${u._id}`,
        source: 'registration',
        title: 'User registered',
        message: `${u.name} joined TripMate${u.accountId ? ` (${u.accountId})` : ''}.`,
        timestamp: u.createdAt,
      })),
      ...recentTripsRaw.slice(0, 3).map((t) => ({
        id: `trip-${t._id}`,
        source: 'trip',
        title: 'Trip created',
        message: `"${t.name}" (${t.tripCode}) was created by ${t.createdBy?.name || 'a user'}.`,
        timestamp: t.createdAt,
      })),
      ...recentFeedbackRaw.slice(0, 3).map((f) => ({
        id: `fb-${f._id}`,
        source: 'feedback',
        title: 'Feedback received',
        message: `${f.submittedByName} submitted ${f.category}: "${f.subject}".`,
        timestamp: f.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 12);

    res.json({
      ok: true,
      stats: {
        totalUsers,
        totalTrips,
        activeTrips,
        totalExpenses,
        totalExpenditurePaise: expAgg[0]?.total || 0,
        pendingFeedback,
        newFeedback,
      },
      recentUsers,
      recentTrips,
      recentExpenses,
      recentFeedback,
      activity,
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   2. USER MANAGEMENT
   ========================================================= */
export async function listAdminUsers(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const query = {};

    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    if (rawStatus === 'active') {
      query.isActive = { $ne: false };
    } else if (rawStatus === 'disabled') {
      query.isActive = false;
    }

    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawSearch) {
      const rx = new RegExp(escapeRegex(rawSearch), 'i');
      query.$or = [{ name: rx }, { email: rx }, { accountId: rx }];
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .select('name email accountId role isActive disabledAt createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
    ]);

    const userIds = users.map((u) => u._id);
    const tripsAgg = userIds.length
      ? await Trip.find({
          $or: [{ createdBy: { $in: userIds } }, { members: { $in: userIds } }],
        })
          .select('createdBy members')
          .lean()
      : [];

    const tripsCountMap = new Map();
    for (const trip of tripsAgg) {
      const unique = new Set();
      if (trip.createdBy) unique.add(String(trip.createdBy));
      for (const m of trip.members || []) unique.add(String(m));
      for (const uid of unique) {
        tripsCountMap.set(uid, (tripsCountMap.get(uid) || 0) + 1);
      }
    }

    res.json({
      ok: true,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      users: users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        accountId: u.accountId || '',
        role: u.role || 'user',
        isActive: u.isActive !== false,
        disabledAt: u.disabledAt || null,
        tripsCount: tripsCountMap.get(String(u._id)) || 0,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminUserById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid user ID.');
    }

    const user = await User.findById(id)
      .select('name email accountId role isActive disabledAt createdAt')
      .lean();
    if (!user) {
      return res.status(404).json({ ok: false, message: 'User account not found.' });
    }

    const [trips, feedbackCount] = await Promise.all([
      Trip.find({ $or: [{ createdBy: user._id }, { members: user._id }] })
        .sort({ createdAt: -1 })
        .lean(),
      Feedback.countDocuments({ userId: user._id }),
    ]);

    const now = new Date();
    res.json({
      ok: true,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        accountId: user.accountId || '',
        role: user.role || 'user',
        isActive: user.isActive !== false,
        disabledAt: user.disabledAt || null,
        feedbackCount,
        createdAt: user.createdAt,
      },
      trips: trips.map((t) => ({
        id: String(t._id),
        name: t.name,
        destination: t.destination,
        tripCode: t.tripCode,
        startDate: t.startDate,
        endDate: t.endDate,
        status: computeTripStatus(t.startDate, t.endDate, now),
        participantCount: Array.isArray(t.participants) ? t.participants.length : 0,
        isCreator: String(t.createdBy) === String(user._id),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAdminUserStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid user ID.');
    }

    if (typeof req.body.isActive !== 'boolean') {
      throw new AppValidationError('Account status (isActive) must be true or false.');
    }

    const target = await User.findById(id).select('name email accountId role isActive');
    if (!target) {
      return res.status(404).json({ ok: false, message: 'User account not found.' });
    }

    if (String(target._id) === String(req.adminUser._id)) {
      throw new AppValidationError('You cannot disable your own administrator account.');
    }

    if (target.role === 'admin' && req.body.isActive === false) {
      throw new AppValidationError('Administrator accounts cannot be disabled from this panel.');
    }

    target.isActive = req.body.isActive;
    target.disabledAt = req.body.isActive ? null : new Date();
    await target.save();

    await logAdminAction({
      admin: req.adminUser,
      action: req.body.isActive ? 'user_reactivated' : 'user_disabled',
      targetType: 'user',
      targetId: String(target._id),
      targetLabel: `${target.name} (${target.accountId || target.email})`,
      details: `${req.adminUser.name} ${req.body.isActive ? 'reactivated' : 'disabled'} account for ${target.name} (${target.email}).`,
    });

    res.json({
      ok: true,
      message: `${target.name}'s account has been ${req.body.isActive ? 'reactivated' : 'disabled'}.`,
      user: {
        id: String(target._id),
        isActive: target.isActive,
        disabledAt: target.disabledAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   3. TRIP MANAGEMENT (Read-Only)
   ========================================================= */
export async function listAdminTrips(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);

    const query = {};
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
    if (rawStatus === 'upcoming') {
      query.startDate = { $gt: todayEnd };
    } else if (rawStatus === 'completed') {
      query.endDate = { $lt: todayStart };
    } else if (rawStatus === 'ongoing' || rawStatus === 'active') {
      query.startDate = { $lte: todayEnd };
      query.endDate = { $gte: todayStart };
    }

    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawSearch) {
      const rx = new RegExp(escapeRegex(rawSearch), 'i');
      query.$or = [{ name: rx }, { destination: rx }, { tripCode: rx }];
    }

    const [trips, total] = await Promise.all([
      Trip.find(query)
        .populate('createdBy', 'name accountId')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Trip.countDocuments(query),
    ]);

    const tripIds = trips.map((t) => t._id);
    const spendAgg = tripIds.length
      ? await Expense.aggregate([
          { $match: { tripId: { $in: tripIds } } },
          {
            $group: {
              _id: '$tripId',
              totalPaise: { $sum: '$amountPaise' },
              expenseCount: { $sum: 1 },
            },
          },
        ])
      : [];
    const spendMap = new Map(spendAgg.map((r) => [String(r._id), r]));

    res.json({
      ok: true,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      trips: trips.map((t) => {
        const s = spendMap.get(String(t._id));
        return {
          id: String(t._id),
          name: t.name,
          destination: t.destination,
          tripCode: t.tripCode,
          currency: t.currency || 'INR',
          creatorName: t.createdBy?.name || 'Unknown',
          creatorAccountId: t.createdBy?.accountId || '',
          participantCount: Array.isArray(t.participants) ? t.participants.length : 0,
          totalExpenditurePaise: s?.totalPaise || 0,
          expenseCount: s?.expenseCount || 0,
          startDate: t.startDate,
          endDate: t.endDate,
          status: computeTripStatus(t.startDate, t.endDate, now),
          createdAt: t.createdAt,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminTripById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid trip ID.');
    }

    const trip = await Trip.findById(id)
      .populate('createdBy', 'name accountId')
      .lean();
    if (!trip) {
      return res.status(404).json({ ok: false, message: 'Trip not found.' });
    }

    const [participants, expenses, settlements] = await Promise.all([
      Participant.find({ tripId: trip._id }).sort({ createdAt: 1 }).lean(),
      Expense.find({ tripId: trip._id })
        .populate('paidBy', 'name')
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      Settlement.find({ tripId: trip._id })
        .populate('sender', 'name')
        .populate('receiver', 'name')
        .lean(),
    ]);

    const totalExpenditurePaise = expenses.reduce((sum, e) => sum + (e.amountPaise || 0), 0);
    const totalSettledPaise = settlements.reduce((sum, s) => sum + (s.amountPaidPaise || 0), 0);
    const totalRemainingPaise = settlements
      .filter((s) => s.status !== 'completed')
      .reduce((sum, s) => sum + (s.remainingAmountPaise || 0), 0);

    res.json({
      ok: true,
      trip: {
        id: String(trip._id),
        name: trip.name,
        destination: trip.destination,
        tripCode: trip.tripCode,
        currency: trip.currency || 'INR',
        startDate: trip.startDate,
        endDate: trip.endDate,
        status: computeTripStatus(trip.startDate, trip.endDate),
        creatorName: trip.createdBy?.name || 'Unknown',
        creatorAccountId: trip.createdBy?.accountId || '',
        totalExpenditurePaise,
        expenseCount: expenses.length,
        createdAt: trip.createdAt,
      },
      participants: participants.map((p) => ({
        id: String(p._id),
        name: p.name,
        hasAccount: Boolean(p.userId),
      })),
      expenses: expenses.map((e) => ({
        id: String(e._id),
        title: e.title,
        category: e.category,
        amountPaise: e.amountPaise,
        payerName: e.paidBy?.name || 'Unknown',
        splitMethod: e.splitMethod,
        date: e.date,
      })),
      settlementSummary: {
        totalRecords: settlements.length,
        pendingCount: settlements.filter((s) => s.status === 'pending').length,
        partialCount: settlements.filter((s) => s.status === 'partial').length,
        completedCount: settlements.filter((s) => s.status === 'completed').length,
        totalSettledPaise,
        totalRemainingPaise,
        items: settlements.map((s) => ({
          id: String(s._id),
          senderName: s.sender?.name || 'Sender',
          receiverName: s.receiver?.name || 'Receiver',
          originalAmountPaise: s.originalAmountPaise,
          amountPaidPaise: s.amountPaidPaise,
          remainingAmountPaise: s.remainingAmountPaise,
          status: s.status,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   4. EXPENSE MANAGEMENT (Read-Only)
   ========================================================= */
export async function listAdminExpenses(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, 25, 100);
    const query = {};

    if (typeof req.query.tripId === 'string' && req.query.tripId !== 'all' && req.query.tripId.trim()) {
      if (!isValidObjectId(req.query.tripId.trim())) {
        throw new AppValidationError('Invalid trip filter.');
      }
      query.tripId = req.query.tripId.trim();
    }

    if (typeof req.query.category === 'string' && req.query.category !== 'all' && req.query.category.trim()) {
      query.category = req.query.category.trim();
    }

    if (req.query.startDate || req.query.endDate) {
      query.date = {};
      if (req.query.startDate) {
        query.date.$gte = validateDate(req.query.startDate, 'Start date');
      }
      if (req.query.endDate) {
        const end = validateDate(req.query.endDate, 'End date');
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }

    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawSearch) {
      const rx = new RegExp(escapeRegex(rawSearch), 'i');
      query.$or = [{ title: rx }, { description: rx }, { category: rx }];
    }

    const [expenses, total, tripOptions] = await Promise.all([
      Expense.find(query)
        .populate('tripId', 'name tripCode')
        .populate('paidBy', 'name')
        .populate('participantsInvolved', 'name')
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Expense.countDocuments(query),
      Trip.find().select('name tripCode').sort({ createdAt: -1 }).limit(100).lean(),
    ]);

    res.json({
      ok: true,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      categories: EXPENSE_CATEGORIES,
      trips: tripOptions.map((t) => ({
        id: String(t._id),
        name: t.name,
        tripCode: t.tripCode,
      })),
      expenses: expenses.map((e) => ({
        id: String(e._id),
        title: e.title,
        description: e.description || '',
        amountPaise: e.amountPaise,
        category: e.category,
        splitMethod: e.splitMethod,
        payerName: e.paidBy?.name || 'Unknown',
        tripId: e.tripId ? String(e.tripId._id) : null,
        tripName: e.tripId?.name || 'Deleted Trip',
        tripCode: e.tripId?.tripCode || '',
        participants: (e.participantsInvolved || []).map((p) => p?.name).filter(Boolean),
        date: e.date,
        createdAt: e.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminExpenseById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid expense ID.');
    }

    const expense = await Expense.findById(id)
      .populate('tripId', 'name tripCode destination')
      .populate('paidBy', 'name')
      .populate('participantsInvolved', 'name')
      .populate('participantShares.participantId', 'name')
      .lean();

    if (!expense) {
      return res.status(404).json({ ok: false, message: 'Expense record not found.' });
    }

    res.json({
      ok: true,
      expense: {
        id: String(expense._id),
        title: expense.title,
        description: expense.description || '',
        amountPaise: expense.amountPaise,
        category: expense.category,
        splitMethod: expense.splitMethod,
        date: expense.date,
        createdAt: expense.createdAt,
        payerName: expense.paidBy?.name || 'Unknown',
        trip: expense.tripId
          ? {
              id: String(expense.tripId._id),
              name: expense.tripId.name,
              tripCode: expense.tripId.tripCode,
              destination: expense.tripId.destination,
            }
          : null,
        participants: (expense.participantsInvolved || []).map((p) => p?.name).filter(Boolean),
        participantShares: (expense.participantShares || []).map((s) => ({
          name: s.participantId?.name || 'Participant',
          sharePaise: s.sharePaise,
        })),
        itemizedBill: expense.itemizedBill || null,
      },
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   5. PLATFORM ANALYTICS
   ========================================================= */
export async function getAdminAnalytics(req, res, next) {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : '90d';
    const now = new Date();
    let startDate = null;
    let dateFormat = '%Y-%m-%d';

    if (range === '30d') {
      startDate = new Date(now.getTime() - 30 * 86400000);
      dateFormat = '%Y-%m-%d';
    } else if (range === '90d') {
      startDate = new Date(now.getTime() - 90 * 86400000);
      dateFormat = '%Y-%m-%d';
    } else if (range === '12m') {
      startDate = new Date(now.getFullYear() - 1, now.getMonth(), 1);
      dateFormat = '%Y-%m';
    } else {
      startDate = null;
      dateFormat = '%Y-%m';
    }

    const createdMatch = startDate ? { createdAt: { $gte: startDate } } : {};
    const expDateMatch = startDate ? { date: { $gte: startDate } } : {};

    const [
      registrationsOverTime,
      tripsOverTime,
      expensesOverTime,
      allTimeExpAgg,
      rangeExpAgg,
      topDestinations,
      expenseCategoryDistribution,
      feedbackCategoryDistribution,
    ] = await Promise.all([
      User.aggregate([
        { $match: createdMatch },
        { $group: { _id: { $dateToString: { format: dateFormat, date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Trip.aggregate([
        { $match: createdMatch },
        { $group: { _id: { $dateToString: { format: dateFormat, date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Expense.aggregate([
        { $match: expDateMatch },
        {
          $group: {
            _id: { $dateToString: { format: dateFormat, date: '$date' } },
            count: { $sum: 1 },
            amountPaise: { $sum: '$amountPaise' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Expense.aggregate([{ $group: { _id: null, total: { $sum: '$amountPaise' }, count: { $sum: 1 } } }]),
      Expense.aggregate([
        { $match: expDateMatch },
        { $group: { _id: null, total: { $sum: '$amountPaise' }, count: { $sum: 1 } } },
      ]),
      Trip.aggregate([
        { $match: createdMatch },
        { $group: { _id: '$destination', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 8 },
      ]),
      Expense.aggregate([
        { $match: expDateMatch },
        { $group: { _id: '$category', amountPaise: { $sum: '$amountPaise' }, count: { $sum: 1 } } },
        { $sort: { amountPaise: -1 } },
      ]),
      Feedback.aggregate([
        { $match: createdMatch },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    res.json({
      ok: true,
      range,
      summary: {
        allTimeExpenditurePaise: allTimeExpAgg[0]?.total || 0,
        allTimeExpensesCount: allTimeExpAgg[0]?.count || 0,
        rangeExpenditurePaise: rangeExpAgg[0]?.total || 0,
        rangeExpensesCount: rangeExpAgg[0]?.count || 0,
      },
      registrationsOverTime: registrationsOverTime.map((r) => ({ label: r._id, count: r.count })),
      tripsOverTime: tripsOverTime.map((r) => ({ label: r._id, count: r.count })),
      expensesOverTime: expensesOverTime.map((r) => ({
        label: r._id,
        count: r.count,
        amountPaise: r.amountPaise,
      })),
      topDestinations: topDestinations.map((r) => ({ destination: r._id, count: r.count })),
      expenseCategoryDistribution: expenseCategoryDistribution.map((r) => ({
        category: r._id,
        amountPaise: r.amountPaise,
        count: r.count,
      })),
      feedbackCategoryDistribution: FEEDBACK_CATEGORIES.map((cat) => {
        const hit = feedbackCategoryDistribution.find((f) => f._id === cat);
        return { category: cat, count: hit?.count || 0 };
      }),
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   6. ACTIVITY & AUDIT LOGS
   ========================================================= */
export async function listAdminActivityLogs(req, res, next) {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : 'all';
    const { page, limit } = parsePagination(req.query, 30, 100);
    const fetchCap = 120;

    const events = [];

    if (type === 'all' || type === 'admin') {
      const logs = await AdminAuditLog.find().sort({ createdAt: -1 }).limit(fetchCap).lean();
      for (const a of logs) {
        events.push({
          id: `audit-${a._id}`,
          source: 'admin',
          actorName: a.adminName,
          action: a.action,
          details: a.details,
          targetLabel: a.targetLabel || '',
          timestamp: a.createdAt,
        });
      }
    }

    if (type === 'all' || type === 'registration') {
      const users = await User.find()
        .select('name accountId createdAt')
        .sort({ createdAt: -1 })
        .limit(60)
        .lean();
      for (const u of users) {
        events.push({
          id: `user-${u._id}`,
          source: 'registration',
          actorName: u.name,
          action: 'user_registered',
          details: `${u.name} registered a new TripMate account${u.accountId ? ` (${u.accountId})` : ''}.`,
          targetLabel: u.accountId || '',
          timestamp: u.createdAt,
        });
      }
    }

    if (type === 'all' || type === 'trip') {
      const trips = await Trip.find()
        .populate('createdBy', 'name')
        .sort({ createdAt: -1 })
        .limit(60)
        .lean();
      for (const t of trips) {
        events.push({
          id: `trip-${t._id}`,
          source: 'trip',
          actorName: t.createdBy?.name || 'User',
          action: 'trip_created',
          details: `New trip "${t.name}" to ${t.destination} created (${t.tripCode}).`,
          targetLabel: t.tripCode,
          timestamp: t.createdAt,
        });
      }
    }

    if (type === 'all' || type === 'feedback') {
      const feedbacks = await Feedback.find()
        .sort({ createdAt: -1 })
        .limit(60)
        .lean();
      for (const f of feedbacks) {
        events.push({
          id: `fb-${f._id}`,
          source: 'feedback',
          actorName: f.submittedByName,
          action: 'feedback_submitted',
          details: `Feedback received (${f.category}): "${f.subject}".`,
          targetLabel: f.status,
          timestamp: f.createdAt,
        });
      }
    }

    events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const total = events.length;
    const paged = events.slice((page - 1) * limit, page * limit);

    res.json({
      ok: true,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      logs: paged,
    });
  } catch (err) {
    next(err);
  }
}

/* =========================================================
   7. ADMIN PROFILE & PASSWORD SETTINGS
   ========================================================= */
export async function updateAdminProfile(req, res, next) {
  try {
    const name = sanitizeString(req.body.name, {
      required: true,
      maxLength: 80,
      fieldName: 'Admin name',
    });

    const admin = await User.findById(req.adminUser._id);
    if (!admin || admin.role !== 'admin') {
      return res.status(403).json({ ok: false, message: 'Administrator account not found.' });
    }

    admin.name = name;
    await admin.save();

    await logAdminAction({
      admin,
      action: 'admin_profile_updated',
      targetType: 'admin',
      targetId: String(admin._id),
      targetLabel: admin.email,
      details: `Updated administrator display name to "${name}".`,
    });

    res.json({
      ok: true,
      message: 'Admin profile updated.',
      admin: {
        id: String(admin._id),
        accountId: admin.accountId || '',
        name: admin.name,
        email: admin.email,
        role: 'admin',
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function changeAdminPassword(req, res, next) {
  try {
    const currentPassword =
      typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!currentPassword) {
      throw new AppValidationError('Current password is required.');
    }
    if (newPassword.length < 8) {
      throw new AppValidationError('New password must be at least 8 characters long.');
    }
    if (newPassword !== confirmPassword) {
      throw new AppValidationError('New password and confirmation do not match.');
    }

    const admin = await User.findById(req.adminUser._id).select(
      '+passwordHash +passwordSalt +passwordAlgo'
    );
    if (!admin || admin.role !== 'admin') {
      return res.status(403).json({ ok: false, message: 'Administrator account not found.' });
    }

    const matches = await verifyPassword(currentPassword, admin);
    if (!matches) {
      throw new AppValidationError('Current password is incorrect.', 400);
    }

    const { hash, salt, algo } = await hashPassword(newPassword);
    admin.passwordHash = hash;
    admin.passwordSalt = salt;
    admin.passwordAlgo = algo;
    await admin.save();

    await logAdminAction({
      admin,
      action: 'admin_password_changed',
      targetType: 'admin',
      targetId: String(admin._id),
      targetLabel: admin.email,
      details: `${admin.name} changed their administrator password.`,
    });

    res.json({
      ok: true,
      message: 'Password updated successfully.',
    });
  } catch (err) {
    next(err);
  }
}
