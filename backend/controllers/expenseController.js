import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import {
  AppValidationError,
  isValidObjectId,
  sanitizeString,
  validateDate,
} from '../utils/validators.js';
import { rupeesToPaise } from '../utils/paisaMath.js';
import { computeExpenseAllocation } from '../services/calculationService.js';
import { syncTripSettlements } from './settlementController.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';
import { formatRupees, logActivity } from '../utils/activityLogger.js';
import { notifyTripMembers } from '../utils/notifier.js';

function resolveAmountPaise(body) {
  if (body.amountPaise !== undefined && body.amountPaise !== null && body.amountPaise !== '') {
    const val = Number(body.amountPaise);
    if (!Number.isInteger(val) || val <= 0) {
      throw new AppValidationError('Expense amount must be greater than ₹0.00.');
    }
    return val;
  }
  if (body.amountRupees !== undefined || body.amount !== undefined) {
    const raw = body.amountRupees !== undefined ? body.amountRupees : body.amount;
    const paise = rupeesToPaise(raw);
    if (paise <= 0) {
      throw new AppValidationError('Expense amount must be greater than ₹0.00.');
    }
    return paise;
  }
  return 0;
}

function normalizeItemizedPayload(body) {
  const rawItems = body.itemizedBill?.items || body.items || [];
  return rawItems.map((item) => {
    const basePricePaise =
      item.basePricePaise !== undefined
        ? Number(item.basePricePaise)
        : rupeesToPaise(item.basePriceRupees ?? item.price ?? 0);
    return {
      name: sanitizeString(item.name, { required: true, maxLength: 120, fieldName: 'Item name' }),
      basePricePaise,
      gstRate: Number(item.gstRate ?? 0),
      assignedTo: Array.isArray(item.assignedTo) ? item.assignedTo : [],
    };
  });
}

export async function createExpense(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const participants = await Participant.find({ tripId }).sort({ createdAt: 1, _id: 1 });
    if (participants.length === 0) {
      throw new AppValidationError('Add at least one participant to the trip before recording expenses.');
    }
    const canonicalIds = participants.map((p) => String(p._id));

    const title = sanitizeString(req.body.title, {
      required: true,
      maxLength: 140,
      fieldName: 'Expense title',
    });
    const category = sanitizeString(req.body.category, {
      required: true,
      maxLength: 60,
      fieldName: 'Category',
    });
    const description = sanitizeString(req.body.description || '', {
      maxLength: 500,
      fieldName: 'Description',
    });
    const date = req.body.date ? validateDate(req.body.date, 'Expense date') : new Date();
    const splitMethod = req.body.splitMethod || 'equal';

    const allocationInput = {
      category,
      paidBy: req.body.paidBy,
      participantsInvolved: req.body.participantsInvolved,
      splitMethod,
      amountPaise: splitMethod === 'itemized' ? undefined : resolveAmountPaise(req.body),
      items: splitMethod === 'itemized' ? normalizeItemizedPayload(req.body) : undefined,
    };

    const allocated = computeExpenseAllocation(allocationInput, canonicalIds);

    const expense = await Expense.create({
      tripId,
      title,
      category,
      date,
      description,
      ...allocated,
    });

    await syncTripSettlements(tripId);

    const populated = await Expense.findById(expense._id)
      .populate('paidBy')
      .populate('participantsInvolved')
      .populate('participantShares.participantId');

    const isItemized = splitMethod === 'itemized';
    await logActivity({
      tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: isItemized ? 'itemized_bill_added' : 'expense_added',
      message: isItemized
        ? `${req.user.name} recorded an itemized restaurant bill "${title}" of ${formatRupees(expense.amountPaise)}.`
        : `${req.user.name} added a new expense "${title}" of ${formatRupees(expense.amountPaise)}.`,
      amountPaise: expense.amountPaise,
      meta: { expenseId: String(expense._id), category },
    });

    await notifyTripMembers({
      tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      type: 'expense_added',
      title: isItemized ? `New itemized bill: ${title}` : `New expense: ${title}`,
      message: `${req.user.name} added "${title}" (${formatRupees(expense.amountPaise)}) in ${category}.`,
    });

    res.status(201).json({ ok: true, expense: populated });
  } catch (err) {
    next(err);
  }
}

export async function listExpenses(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const query = { tripId };

    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      query.category = req.query.category.trim();
    }

    if (typeof req.query.participantId === 'string' && isValidObjectId(req.query.participantId)) {
      query.$or = [
        { paidBy: req.query.participantId },
        { participantsInvolved: req.query.participantId },
      ];
    }

    if (req.query.startDate || req.query.endDate) {
      query.date = {};
      if (req.query.startDate) {
        query.date.$gte = validateDate(req.query.startDate, 'Start date filter');
      }
      if (req.query.endDate) {
        const end = validateDate(req.query.endDate, 'End date filter');
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }

    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const escaped = req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.title = new RegExp(escaped, 'i');
    }

    const expenses = await Expense.find(query)
      .populate('paidBy')
      .populate('participantsInvolved')
      .populate('participantShares.participantId')
      .sort({ date: -1, createdAt: -1 });

    res.json({ ok: true, expenses });
  } catch (err) {
    next(err);
  }
}

export async function getExpenseById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid expense ID.');
    }

    const expense = await Expense.findById(id)
      .populate('paidBy')
      .populate('participantsInvolved')
      .populate('participantShares.participantId');

    if (!expense) {
      return res.status(404).json({ ok: false, message: 'Expense not found.' });
    }
    await assertTripAccess(expense.tripId, req.user.userId);

    res.json({ ok: true, expense });
  } catch (err) {
    next(err);
  }
}

export async function updateExpense(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid expense ID.');
    }

    const existing = await Expense.findById(id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Expense not found.' });
    }
    await assertTripAccess(existing.tripId, req.user.userId);

    const participants = await Participant.find({ tripId: existing.tripId }).sort({
      createdAt: 1,
      _id: 1,
    });
    const canonicalIds = participants.map((p) => String(p._id));

    const title =
      req.body.title !== undefined
        ? sanitizeString(req.body.title, {
            required: true,
            maxLength: 140,
            fieldName: 'Expense title',
          })
        : existing.title;
    const category =
      req.body.category !== undefined
        ? sanitizeString(req.body.category, {
            required: true,
            maxLength: 60,
            fieldName: 'Category',
          })
        : existing.category;
    const description =
      req.body.description !== undefined
        ? sanitizeString(req.body.description, { maxLength: 500, fieldName: 'Description' })
        : existing.description;
    const date = req.body.date ? validateDate(req.body.date, 'Expense date') : existing.date;
    const splitMethod = req.body.splitMethod || existing.splitMethod;

    const allocationInput = {
      category,
      paidBy: req.body.paidBy || existing.paidBy,
      participantsInvolved:
        req.body.participantsInvolved !== undefined
          ? req.body.participantsInvolved
          : existing.participantsInvolved,
      splitMethod,
      amountPaise:
        splitMethod === 'itemized'
          ? undefined
          : req.body.amountPaise !== undefined ||
            req.body.amountRupees !== undefined ||
            req.body.amount !== undefined
          ? resolveAmountPaise(req.body)
          : existing.amountPaise,
      items:
        splitMethod === 'itemized'
          ? req.body.items || req.body.itemizedBill
            ? normalizeItemizedPayload(req.body)
            : existing.itemizedBill?.items || []
          : undefined,
    };

    const allocated = computeExpenseAllocation(allocationInput, canonicalIds);

    existing.title = title;
    existing.category = category;
    existing.description = description;
    existing.date = date;
    existing.amountPaise = allocated.amountPaise;
    existing.paidBy = allocated.paidBy;
    existing.participantsInvolved = allocated.participantsInvolved;
    existing.splitMethod = allocated.splitMethod;
    existing.itemizedBill = allocated.itemizedBill;
    existing.participantShares = allocated.participantShares;

    await existing.save();
    await syncTripSettlements(existing.tripId);

    const populated = await Expense.findById(existing._id)
      .populate('paidBy')
      .populate('participantsInvolved')
      .populate('participantShares.participantId');

    const isItemized = existing.splitMethod === 'itemized';
    await logActivity({
      tripId: existing.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: isItemized ? 'itemized_bill_updated' : 'expense_updated',
      message: isItemized
        ? `${req.user.name} updated itemized bill "${title}" (${formatRupees(existing.amountPaise)}).`
        : `${req.user.name} edited expense "${title}" (${formatRupees(existing.amountPaise)}).`,
      amountPaise: existing.amountPaise,
      meta: { expenseId: String(existing._id), category },
    });

    await notifyTripMembers({
      tripId: existing.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      type: 'expense_updated',
      title: `Expense updated: ${title}`,
      message: `${req.user.name} updated "${title}" (${formatRupees(existing.amountPaise)}).`,
    });

    res.json({ ok: true, expense: populated });
  } catch (err) {
    next(err);
  }
}

export async function deleteExpense(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid expense ID.');
    }

    const expense = await Expense.findById(id);
    if (!expense) {
      return res.status(404).json({ ok: false, message: 'Expense not found.' });
    }
    await assertTripAccess(expense.tripId, req.user.userId);

    const { tripId, title: expTitle, amountPaise: expAmount } = expense;
    await Expense.deleteOne({ _id: id });
    await syncTripSettlements(tripId);

    await logActivity({
      tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'expense_deleted',
      message: `${req.user.name} deleted expense "${expTitle}" (${formatRupees(expAmount)}).`,
      amountPaise: expAmount,
    });

    await notifyTripMembers({
      tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      type: 'expense_deleted',
      title: `Expense removed: ${expTitle}`,
      message: `${req.user.name} removed "${expTitle}" (${formatRupees(expAmount)}).`,
    });

    res.json({ ok: true, message: 'Expense deleted and trip balances recalculated.' });
  } catch (err) {
    next(err);
  }
}
