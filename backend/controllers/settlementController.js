import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { computeTripBalances, toIdString } from '../services/calculationService.js';
import { calculateMinimumTransfers } from '../services/settlementService.js';
import { rupeesToPaise } from '../utils/paisaMath.js';
import {
  AppValidationError,
  isValidObjectId,
  sanitizeString,
  validatePositivePaise,
} from '../utils/validators.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';
import { formatRupees, logActivity } from '../utils/activityLogger.js';
import { notifyTripMembers } from '../utils/notifier.js';

/**
 * Synchronizes persisted pending Settlement documents with the latest
 * minimum-transfer plan derived from expenses minus any recorded repayments.
 *
 * Strategy:
 * - Any Settlement record with `amountPaidPaise > 0` represents real payment history.
 *   If an obligation was `partial` and expenses changed so its pair no longer matches
 *   or changed amount, we preserve its paid transactions by finalizing it at `amountPaidPaise`
 *   and generating clean pending transfers for the remaining live balances.
 * - Any untouched `pending` records (`amountPaidPaise === 0`) are cleanly replaced with the
 *   latest optimal minimum-transfer transfers.
 */
export async function syncTripSettlements(tripId) {
  const [participants, expenses, existingSettlements] = await Promise.all([
    Participant.find({ tripId }).sort({ createdAt: 1, _id: 1 }).lean(),
    Expense.find({ tripId }).lean(),
    Settlement.find({ tripId }),
  ]);

  const paidSettlements = existingSettlements.filter((s) => s.amountPaidPaise > 0);

  // Compute remaining net balances after accounting for all paid amounts so far
  const summary = computeTripBalances(participants, expenses, paidSettlements);
  const suggestedTransfers = calculateMinimumTransfers(summary.participantBalances);

  // Remove old unpaid pending settlements
  const unpaidIds = existingSettlements
    .filter((s) => s.amountPaidPaise === 0)
    .map((s) => s._id);
  if (unpaidIds.length > 0) {
    await Settlement.deleteMany({ _id: { $in: unpaidIds } });
  }

  // Reconcile partially paid settlements against the newly needed remaining transfers
  const remainingMap = new Map(
    suggestedTransfers.map((t) => [`${t.senderId}->${t.receiverId}`, t])
  );

  for (const partial of paidSettlements.filter((s) => s.status === 'partial')) {
    const key = `${toIdString(partial.sender)}->${toIdString(partial.receiver)}`;
    const matchedTransfer = remainingMap.get(key);
    if (matchedTransfer && matchedTransfer.amountPaise > 0) {
      // Keep this partial settlement active with updated remaining amount
      partial.originalAmountPaise = partial.amountPaidPaise + matchedTransfer.amountPaise;
      partial.remainingAmountPaise = matchedTransfer.amountPaise;
      partial.status = 'partial';
      await partial.save();
      remainingMap.delete(key);
    } else {
      // Expenses shifted so this sender->receiver pair has 0 remaining debt; archive paid part as completed
      partial.originalAmountPaise = partial.amountPaidPaise;
      partial.remainingAmountPaise = 0;
      partial.status = 'completed';
      await partial.save();
    }
  }

  // Insert new pending settlements for remaining transfers not already covered by an active partial record
  const toInsert = Array.from(remainingMap.values()).map((t) => ({
    tripId,
    sender: t.senderId,
    receiver: t.receiverId,
    originalAmountPaise: t.amountPaise,
    amountPaidPaise: 0,
    remainingAmountPaise: t.amountPaise,
    status: 'pending',
    paymentDate: null,
    transactions: [],
  }));

  if (toInsert.length > 0) {
    await Settlement.insertMany(toInsert);
  }

  return { summary, suggestedTransfers };
}

export async function getTripBalances(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const [participants, expenses, settlements] = await Promise.all([
      Participant.find({ tripId }).sort({ createdAt: 1, _id: 1 }).lean(),
      Expense.find({ tripId }).lean(),
      Settlement.find({ tripId, amountPaidPaise: { $gt: 0 } }).lean(),
    ]);

    const summary = computeTripBalances(participants, expenses, settlements);
    const suggestedTransfers = calculateMinimumTransfers(summary.participantBalances);

    res.json({
      ok: true,
      balances: {
        ...summary,
        suggestedTransfers,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getTripSettlements(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const { summary, suggestedTransfers } = await syncTripSettlements(tripId);

    const settlements = await Settlement.find({ tripId })
      .populate('sender')
      .populate('receiver')
      .sort({ status: 1, updatedAt: -1 });

    res.json({
      ok: true,
      settlements,
      suggestedTransfers,
      summary: {
        totalExpenditurePaise: summary.totalExpenditurePaise,
        totalSettledPaymentsPaise: summary.totalSettledPaymentsPaise,
        totalOutstandingDebtPaise: summary.totalOutstandingDebtPaise,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createOrRecordSettlement(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    // If sender & receiver & amount are supplied, record a direct repayment immediately
    if (req.body.sender && req.body.receiver) {
      const senderId = String(req.body.sender);
      const receiverId = String(req.body.receiver);
      if (!isValidObjectId(senderId) || !isValidObjectId(receiverId)) {
        throw new AppValidationError('Valid sender and receiver participant IDs are required.');
      }
      if (senderId === receiverId) {
        throw new AppValidationError('Sender and receiver cannot be the same participant.');
      }

      const amountPaise =
        req.body.amountPaise !== undefined
          ? validatePositivePaise(Number(req.body.amountPaise), 'Payment amount')
          : validatePositivePaise(
              rupeesToPaise(req.body.amountRupees ?? req.body.amount),
              'Payment amount'
            );

      const note = sanitizeString(req.body.note || '', { maxLength: 200, fieldName: 'Note' });
      const method = ['upi', 'cash', 'bank', 'other'].includes(req.body.method)
        ? req.body.method
        : 'upi';

      // Check if an active pending/partial settlement exists for this sender -> receiver
      let settlement = await Settlement.findOne({
        tripId,
        sender: senderId,
        receiver: receiverId,
        status: { $in: ['pending', 'partial'] },
      });

      if (settlement) {
        if (amountPaise > settlement.remainingAmountPaise) {
          throw new AppValidationError(
            'Payment amount exceeds the remaining balance owed on this settlement.'
          );
        }
        settlement.amountPaidPaise += amountPaise;
        settlement.remainingAmountPaise -= amountPaise;
        settlement.status = settlement.remainingAmountPaise === 0 ? 'completed' : 'partial';
        settlement.paymentDate = new Date();
        settlement.transactions.push({ amountPaise, paidAt: new Date(), method, note });
        await settlement.save();
      } else {
        settlement = await Settlement.create({
          tripId,
          sender: senderId,
          receiver: receiverId,
          originalAmountPaise: amountPaise,
          amountPaidPaise: amountPaise,
          remainingAmountPaise: 0,
          status: 'completed',
          paymentDate: new Date(),
          transactions: [{ amountPaise, paidAt: new Date(), method, note }],
        });
      }

      await syncTripSettlements(tripId);
      const populated = await Settlement.findById(settlement._id)
        .populate('sender')
        .populate('receiver');

      await logActivity({
        tripId,
        actorUserId: req.user.userId,
        actorName: req.user.name,
        action: 'settlement_paid',
        message: `${populated.sender?.name || 'Sender'} settled ${formatRupees(amountPaise)} with ${populated.receiver?.name || 'Receiver'}.`,
        amountPaise,
        meta: { method, settlementId: String(settlement._id) },
      });

      await notifyTripMembers({
        tripId,
        actorUserId: req.user.userId,
        actorName: req.user.name,
        type: 'settlement_paid',
        title: `Settlement payment recorded`,
        message: `${populated.sender?.name || 'Sender'} paid ${formatRupees(amountPaise)} to ${populated.receiver?.name || 'Receiver'}.`,
      });

      return res.status(201).json({ ok: true, settlement: populated });
    }

    // Otherwise sync and return current settlement plan
    await syncTripSettlements(tripId);
    const settlements = await Settlement.find({ tripId })
      .populate('sender')
      .populate('receiver')
      .sort({ status: 1, updatedAt: -1 });

    res.status(201).json({ ok: true, settlements });
  } catch (err) {
    next(err);
  }
}

export async function recordSettlementPayment(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid settlement ID.');
    }

    const settlement = await Settlement.findById(id);
    if (!settlement) {
      return res.status(404).json({ ok: false, message: 'Settlement record not found.' });
    }
    await assertTripAccess(settlement.tripId, req.user.userId);
    if (settlement.status === 'completed' || settlement.remainingAmountPaise === 0) {
      throw new AppValidationError('This settlement has already been fully paid.');
    }

    let payPaise = settlement.remainingAmountPaise;
    if (req.body.fullPayment !== true) {
      payPaise =
        req.body.amountPaise !== undefined
          ? validatePositivePaise(Number(req.body.amountPaise), 'Payment amount')
          : validatePositivePaise(
              rupeesToPaise(req.body.amountRupees ?? req.body.amount),
              'Payment amount'
            );
    }

    if (payPaise > settlement.remainingAmountPaise) {
      throw new AppValidationError(
        `Payment exceeds remaining amount (max ${settlement.remainingAmountPaise / 100} INR).`
      );
    }

    const note = sanitizeString(req.body.note || '', { maxLength: 200, fieldName: 'Note' });
    const method = ['upi', 'cash', 'bank', 'other'].includes(req.body.method)
      ? req.body.method
      : 'upi';

    const now = new Date();
    settlement.amountPaidPaise += payPaise;
    settlement.remainingAmountPaise -= payPaise;
    settlement.status = settlement.remainingAmountPaise === 0 ? 'completed' : 'partial';
    settlement.paymentDate = now;
    settlement.transactions.push({
      amountPaise: payPaise,
      paidAt: now,
      method,
      note,
    });

    await settlement.save();
    await syncTripSettlements(settlement.tripId);

    const populated = await Settlement.findById(settlement._id)
      .populate('sender')
      .populate('receiver');

    await logActivity({
      tripId: settlement.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'settlement_paid',
      message: `${populated.sender?.name || 'Sender'} settled ${formatRupees(payPaise)} with ${populated.receiver?.name || 'Receiver'} (${method.toUpperCase()}).`,
      amountPaise: payPaise,
      meta: { method, settlementId: String(settlement._id), status: populated.status },
    });

    await notifyTripMembers({
      tripId: settlement.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      type: 'settlement_paid',
      title: `Settlement payment recorded`,
      message: `${populated.sender?.name || 'Sender'} paid ${formatRupees(payPaise)} to ${populated.receiver?.name || 'Receiver'} (${method.toUpperCase()}).`,
    });

    res.json({ ok: true, settlement: populated });
  } catch (err) {
    next(err);
  }
}

export async function getSettlementHistory(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const settlements = await Settlement.find({
      tripId,
      amountPaidPaise: { $gt: 0 },
    })
      .populate('sender')
      .populate('receiver')
      .lean();

    const history = [];
    for (const s of settlements) {
      for (const tx of s.transactions || []) {
        history.push({
          settlementId: s._id,
          sender: s.sender,
          receiver: s.receiver,
          amountPaise: tx.amountPaise,
          paidAt: tx.paidAt,
          method: tx.method || 'upi',
          note: tx.note || '',
          settlementStatus: s.status,
        });
      }
    }

    history.sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
    res.json({ ok: true, history });
  } catch (err) {
    next(err);
  }
}

export async function markReminderSent(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid settlement ID.');
    }

    const settlement = await Settlement.findById(id)
      .populate('sender')
      .populate('receiver');
    if (!settlement) {
      return res.status(404).json({ ok: false, message: 'Settlement record not found.' });
    }
    await assertTripAccess(settlement.tripId, req.user.userId);

    const now = new Date();
    settlement.lastReminderSentAt = now;
    settlement.reminderCount = (settlement.reminderCount || 0) + 1;
    settlement.lastReminderBy = req.user.userId;
    await settlement.save();

    await logActivity({
      tripId: settlement.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'reminder_sent',
      message: `${req.user.name} sent a payment reminder to ${settlement.sender?.name || 'friend'} for ${formatRupees(settlement.remainingAmountPaise)}.`,
      amountPaise: settlement.remainingAmountPaise,
      meta: { settlementId: String(settlement._id) },
    });

    await notifyTripMembers({
      tripId: settlement.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      type: 'reminder_sent',
      title: `Payment reminder sent`,
      message: `${req.user.name} sent a friendly reminder to ${settlement.sender?.name || 'a friend'} for ${formatRupees(settlement.remainingAmountPaise)}.`,
    });

    res.json({ ok: true, settlement });
  } catch (err) {
    next(err);
  }
}
