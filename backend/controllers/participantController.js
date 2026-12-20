import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import {
  AppValidationError,
  isValidObjectId,
  sanitizeString,
  validateUpiId,
} from '../utils/validators.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';
import { logActivity } from '../utils/activityLogger.js';

export async function addParticipant(req, res, next) {
  try {
    const { id } = req.params;
    const trip = await assertTripAccess(id, req.user.userId);

    const name = sanitizeString(req.body.name, {
      required: true,
      maxLength: 80,
      fieldName: 'Participant name',
    });
    const upiId = req.body.upiId ? validateUpiId(req.body.upiId) : '';

    const duplicate = await Participant.findOne({
      tripId: trip._id,
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    if (duplicate) {
      throw new AppValidationError(`Participant "${name}" already exists in this trip.`, 409);
    }

    const participant = await Participant.create({
      name,
      upiId,
      tripId: trip._id,
      userId: req.body.linkSelf === true ? req.user.userId : null,
    });

    trip.participants.push(participant._id);
    await trip.save();

    await logActivity({
      tripId: trip._id,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'participant_added',
      message: `${req.user.name} added participant ${participant.name}.`,
    });

    res.status(201).json({ ok: true, participant });
  } catch (err) {
    next(err);
  }
}

export async function listParticipants(req, res, next) {
  try {
    const { id } = req.params;
    await assertTripAccess(id, req.user.userId);

    const participants = await Participant.find({ tripId: id }).sort({ createdAt: 1, _id: 1 });
    res.json({ ok: true, participants });
  } catch (err) {
    next(err);
  }
}

export async function updateParticipant(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid participant ID.');
    }

    const participant = await Participant.findById(id);
    if (!participant) {
      return res.status(404).json({ ok: false, message: 'Participant not found.' });
    }
    await assertTripAccess(participant.tripId, req.user.userId);

    if (req.body.name !== undefined) {
      participant.name = sanitizeString(req.body.name, {
        required: true,
        maxLength: 80,
        fieldName: 'Participant name',
      });
    }
    if (req.body.upiId !== undefined) {
      participant.upiId = validateUpiId(req.body.upiId);
    }

    await participant.save();

    await logActivity({
      tripId: participant.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'participant_updated',
      message: `${req.user.name} updated details for ${participant.name}.`,
    });

    res.json({ ok: true, participant });
  } catch (err) {
    next(err);
  }
}

export async function deleteParticipant(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid participant ID.');
    }

    const participant = await Participant.findById(id);
    if (!participant) {
      return res.status(404).json({ ok: false, message: 'Participant not found.' });
    }
    await assertTripAccess(participant.tripId, req.user.userId);

    const hasExpenses = await Expense.exists({
      tripId: participant.tripId,
      $or: [{ paidBy: participant._id }, { participantsInvolved: participant._id }],
    });
    if (hasExpenses) {
      return res.status(409).json({
        ok: false,
        message: `${participant.name} is linked to existing expenses. Edit or delete those expenses before removing this participant.`,
      });
    }

    const hasSettlements = await Settlement.exists({
      tripId: participant.tripId,
      amountPaidPaise: { $gt: 0 },
      $or: [{ sender: participant._id }, { receiver: participant._id }],
    });
    if (hasSettlements) {
      return res.status(409).json({
        ok: false,
        message: `${participant.name} has recorded settlement transactions and cannot be removed.`,
      });
    }

    await Promise.all([
      Trip.updateOne({ _id: participant.tripId }, { $pull: { participants: participant._id } }),
      Settlement.deleteMany({
        tripId: participant.tripId,
        amountPaidPaise: 0,
        $or: [{ sender: participant._id }, { receiver: participant._id }],
      }),
      Participant.deleteOne({ _id: participant._id }),
    ]);

    await logActivity({
      tripId: participant.tripId,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'participant_removed',
      message: `${req.user.name} removed participant ${participant.name}.`,
    });

    res.json({ ok: true, message: 'Participant removed.' });
  } catch (err) {
    next(err);
  }
}
