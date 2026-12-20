import { User } from '../models/User.js';
import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Invitation } from '../models/Invitation.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';
import { isValidAccountId, normalizeAccountId } from '../utils/accountId.js';
import { AppValidationError, isValidObjectId } from '../utils/validators.js';
import { logActivity } from '../utils/activityLogger.js';
import { createNotification } from '../utils/notifier.js';

function isUserMemberOfTrip(trip, userId) {
  const uid = String(userId);
  if (String(trip.createdBy) === uid) return true;
  return Array.isArray(trip.members) && trip.members.some((m) => String(m) === uid);
}

function serializeIncomingInvitation(inv) {
  const trip = inv.tripId && typeof inv.tripId === 'object' ? inv.tripId : null;
  const inviter = inv.inviterId && typeof inv.inviterId === 'object' ? inv.inviterId : null;

  return {
    id: String(inv._id),
    status: inv.status,
    inviteeAccountId: inv.inviteeAccountId,
    createdAt: inv.createdAt,
    respondedAt: inv.respondedAt,
    inviter: inviter
      ? {
          id: String(inviter._id),
          name: inviter.name,
          accountId: inviter.accountId || '',
        }
      : null,
    // Expose only basic trip summary to invitees — never leak full ledger/expenses or Trip Code
    trip: trip
      ? {
          id: String(trip._id),
          name: trip.name,
          destination: trip.destination || '',
          startDate: trip.startDate || null,
          endDate: trip.endDate || null,
          currency: trip.currency || 'INR',
          memberCount: Array.isArray(trip.participants) ? trip.participants.length : 0,
        }
      : null,
  };
}

function serializeTripInvitation(inv) {
  const inviter = inv.inviterId && typeof inv.inviterId === 'object' ? inv.inviterId : null;
  const invitee = inv.inviteeId && typeof inv.inviteeId === 'object' ? inv.inviteeId : null;

  return {
    id: String(inv._id),
    tripId: String(inv.tripId),
    status: inv.status,
    inviteeAccountId: inv.inviteeAccountId,
    createdAt: inv.createdAt,
    respondedAt: inv.respondedAt,
    inviter: inviter
      ? {
          id: String(inviter._id),
          name: inviter.name,
          accountId: inviter.accountId || '',
        }
      : null,
    invitee: invitee
      ? {
          id: String(invitee._id),
          name: invitee.name,
          accountId: invitee.accountId || inv.inviteeAccountId,
        }
      : null,
  };
}

export async function lookupUserByAccountId(req, res, next) {
  try {
    const accountId = normalizeAccountId(req.query.accountId);
    if (!isValidAccountId(accountId)) {
      throw new AppValidationError('Enter a valid Account ID (for example: USR-K8P492).');
    }

    const tripId = typeof req.query.tripId === 'string' ? req.query.tripId.trim() : '';
    let trip = null;
    if (tripId) {
      if (!isValidObjectId(tripId)) {
        throw new AppValidationError('Invalid trip ID.');
      }
      trip = await assertTripAccess(tripId, req.user.userId);
    }

    const target = await User.findOne({ accountId }).select('_id name accountId').lean();
    if (!target) {
      return res.status(404).json({
        ok: false,
        message: `No registered user found with Account ID ${accountId}.`,
      });
    }

    const isSelf = String(target._id) === String(req.user.userId);
    let alreadyMember = false;
    let hasPendingInvite = false;

    if (trip) {
      alreadyMember = isUserMemberOfTrip(trip, target._id);
      if (!alreadyMember) {
        const pending = await Invitation.exists({
          tripId: trip._id,
          inviteeId: target._id,
          status: 'pending',
        });
        hasPendingInvite = Boolean(pending);
      }
    }

    // Return only minimal safe public account identity (never email, UPI, or credentials)
    res.json({
      ok: true,
      user: {
        accountId: target.accountId,
        name: target.name,
        isSelf,
        alreadyMember,
        hasPendingInvite,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createInvitation(req, res, next) {
  try {
    const { id: tripId } = req.params;
    const trip = await assertTripAccess(tripId, req.user.userId);

    const accountId = normalizeAccountId(req.body.accountId);
    if (!isValidAccountId(accountId)) {
      throw new AppValidationError('Enter a valid Account ID (for example: USR-K8P492).');
    }

    const invitee = await User.findOne({ accountId }).select('_id name accountId').lean();
    if (!invitee) {
      return res.status(404).json({
        ok: false,
        message: `No registered user found with Account ID ${accountId}.`,
      });
    }

    if (String(invitee._id) === String(req.user.userId)) {
      throw new AppValidationError('You cannot invite your own Account ID to this trip.');
    }

    if (isUserMemberOfTrip(trip, invitee._id)) {
      return res.status(409).json({
        ok: false,
        message: `${invitee.name} is already a member of this trip.`,
      });
    }

    const existingPending = await Invitation.findOne({
      tripId: trip._id,
      inviteeId: invitee._id,
      status: 'pending',
    }).lean();
    if (existingPending) {
      return res.status(409).json({
        ok: false,
        message: `A pending invitation has already been sent to ${invitee.name} (${invitee.accountId}).`,
      });
    }

    let invitation;
    try {
      invitation = await Invitation.create({
        tripId: trip._id,
        inviterId: req.user.userId,
        inviteeId: invitee._id,
        inviteeAccountId: invitee.accountId,
        status: 'pending',
      });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({
          ok: false,
          message: `A pending invitation already exists for ${invitee.name} (${invitee.accountId}).`,
        });
      }
      throw err;
    }

    await createNotification({
      recipientId: invitee._id,
      actorId: req.user.userId,
      actorName: req.user.name,
      tripId: trip._id,
      invitationId: invitation._id,
      type: 'trip_invite',
      title: `Trip invitation: ${trip.name}`,
      message: `${req.user.name} invited you to join "${trip.name}"${trip.destination ? ` (${trip.destination})` : ''}.`,
    });

    const populated = await Invitation.findById(invitation._id)
      .populate('inviterId', 'name accountId')
      .populate('inviteeId', 'name accountId')
      .lean();

    res.status(201).json({
      ok: true,
      invitation: serializeTripInvitation(populated),
      message: `Invitation sent to ${invitee.name} (${invitee.accountId}).`,
    });
  } catch (err) {
    next(err);
  }
}

export async function listTripInvitations(req, res, next) {
  try {
    const { id: tripId } = req.params;
    await assertTripAccess(tripId, req.user.userId);

    const invitations = await Invitation.find({ tripId })
      .populate('inviterId', 'name accountId')
      .populate('inviteeId', 'name accountId')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      ok: true,
      invitations: invitations.map(serializeTripInvitation),
    });
  } catch (err) {
    next(err);
  }
}

export async function listIncomingInvitations(req, res, next) {
  try {
    const invitations = await Invitation.find({ inviteeId: req.user.userId })
      .populate('tripId', 'name destination startDate endDate currency participants')
      .populate('inviterId', 'name accountId')
      .sort({ createdAt: -1 })
      .lean();

    // Sort pending invitations to the top while keeping newest-first within each group
    const sorted = invitations.sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const pendingCount = sorted.filter((i) => i.status === 'pending').length;

    res.json({
      ok: true,
      pendingCount,
      invitations: sorted.map(serializeIncomingInvitation),
    });
  } catch (err) {
    next(err);
  }
}

export async function acceptInvitation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid invitation ID.');
    }

    const updated = await Invitation.findOneAndUpdate(
      { _id: id, inviteeId: req.user.userId, status: 'pending' },
      { $set: { status: 'accepted', respondedAt: new Date() } },
      { new: true }
    );

    if (!updated) {
      const existing = await Invitation.findById(id).lean();
      if (!existing) {
        return res.status(404).json({ ok: false, message: 'Invitation not found.' });
      }
      if (String(existing.inviteeId) !== String(req.user.userId)) {
        return res.status(403).json({ ok: false, message: 'You are not authorized to respond to this invitation.' });
      }
      return res.status(409).json({
        ok: false,
        message: `This invitation has already been ${existing.status}.`,
      });
    }

    const trip = await Trip.findById(updated.tripId);
    if (!trip) {
      return res.status(404).json({ ok: false, message: 'The invited trip no longer exists.' });
    }

    const invitee = await User.findById(req.user.userId).select('name upiId accountId').lean();
    if (!invitee) {
      return res.status(404).json({ ok: false, message: 'User account not found.' });
    }

    // Grant access to the shared trip document (never clone per user)
    await Trip.updateOne(
      { _id: trip._id },
      { $addToSet: { members: req.user.userId } }
    );

    // Ensure the accepted user has an official Participant record linked to this trip
    let participant = await Participant.findOne({ tripId: trip._id, userId: req.user.userId });
    if (!participant) {
      participant = await Participant.create({
        tripId: trip._id,
        userId: req.user.userId,
        name: invitee.name,
        upiId: invitee.upiId || '',
      });
    }

    await Trip.updateOne(
      { _id: trip._id },
      { $addToSet: { participants: participant._id } }
    );

    await logActivity({
      tripId: trip._id,
      actorUserId: req.user.userId,
      actorName: invitee.name,
      action: 'member_joined',
      message: `${invitee.name} accepted the invitation and joined the trip.`,
      meta: { invitationId: String(updated._id), accountId: invitee.accountId || '' },
    });

    await createNotification({
      recipientId: updated.inviterId,
      actorId: req.user.userId,
      actorName: invitee.name,
      tripId: trip._id,
      invitationId: updated._id,
      type: 'invite_accepted',
      title: `Invitation accepted: ${trip.name}`,
      message: `${invitee.name} (${invitee.accountId || updated.inviteeAccountId}) accepted your invitation to join "${trip.name}".`,
    });

    res.json({
      ok: true,
      tripId: String(trip._id),
      invitation: {
        id: String(updated._id),
        status: updated.status,
        respondedAt: updated.respondedAt,
      },
      message: `You joined "${trip.name}"!`,
    });
  } catch (err) {
    next(err);
  }
}

export async function declineInvitation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid invitation ID.');
    }

    const updated = await Invitation.findOneAndUpdate(
      { _id: id, inviteeId: req.user.userId, status: 'pending' },
      { $set: { status: 'declined', respondedAt: new Date() } },
      { new: true }
    );

    if (!updated) {
      const existing = await Invitation.findById(id).lean();
      if (!existing) {
        return res.status(404).json({ ok: false, message: 'Invitation not found.' });
      }
      if (String(existing.inviteeId) !== String(req.user.userId)) {
        return res.status(403).json({ ok: false, message: 'You are not authorized to respond to this invitation.' });
      }
      return res.status(409).json({
        ok: false,
        message: `This invitation has already been ${existing.status}.`,
      });
    }

    const trip = await Trip.findById(updated.tripId).select('name').lean();
    const invitee = await User.findById(req.user.userId).select('name accountId').lean();

    await createNotification({
      recipientId: updated.inviterId,
      actorId: req.user.userId,
      actorName: invitee?.name || req.user.name,
      tripId: updated.tripId,
      invitationId: updated._id,
      type: 'invite_declined',
      title: `Invitation declined${trip ? `: ${trip.name}` : ''}`,
      message: `${invitee?.name || req.user.name} (${invitee?.accountId || updated.inviteeAccountId}) declined your invitation${trip ? ` to "${trip.name}"` : ''}.`,
    });

    res.json({
      ok: true,
      invitation: {
        id: String(updated._id),
        status: updated.status,
        respondedAt: updated.respondedAt,
      },
      message: 'Invitation declined.',
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelInvitation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      throw new AppValidationError('Invalid invitation ID.');
    }

    const invitation = await Invitation.findById(id);
    if (!invitation) {
      return res.status(404).json({ ok: false, message: 'Invitation not found.' });
    }

    const trip = await Trip.findById(invitation.tripId).select('name createdBy').lean();
    const uid = String(req.user.userId);
    const isInviter = String(invitation.inviterId) === uid;
    const isOwner = trip && String(trip.createdBy) === uid;

    if (!isInviter && !isOwner) {
      return res.status(403).json({
        ok: false,
        message: 'Only the inviter or trip owner can cancel this invitation.',
      });
    }

    const updated = await Invitation.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status: 'cancelled', respondedAt: new Date() } },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        ok: false,
        message: `This invitation can no longer be cancelled (current status: ${invitation.status}).`,
      });
    }

    await createNotification({
      recipientId: invitation.inviteeId,
      actorId: req.user.userId,
      actorName: req.user.name,
      tripId: invitation.tripId,
      invitationId: updated._id,
      type: 'invite_cancelled',
      title: `Invitation cancelled${trip ? `: ${trip.name}` : ''}`,
      message: `${req.user.name} cancelled the invitation${trip ? ` to "${trip.name}"` : ''}.`,
    });

    res.json({
      ok: true,
      invitation: {
        id: String(updated._id),
        status: updated.status,
        respondedAt: updated.respondedAt,
      },
      message: 'Invitation cancelled.',
    });
  } catch (err) {
    next(err);
  }
}
