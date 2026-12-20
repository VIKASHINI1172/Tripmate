import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { Activity } from '../models/Activity.js';
import { generateTripCode } from '../utils/tripCode.js';
import {
  AppValidationError,
  sanitizeString,
  validateCoverImageUrl,
  validateDate,
  validateUpiId,
} from '../utils/validators.js';
import { rupeesToPaise } from '../utils/paisaMath.js';
import { computeExpenseAllocation } from '../services/calculationService.js';
import { syncTripSettlements } from './settlementController.js';
import { assertTripAccess } from '../middleware/authMiddleware.js';
import { logActivity } from '../utils/activityLogger.js';

function computeTripStatus(startDate, endDate) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(startDate);
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const end = new Date(endDate);
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);

  if (todayStart < startDay) return 'upcoming';
  if (now > endDay) return 'completed';
  return 'ongoing';
}

async function generateUniqueTripCode() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateTripCode('TM');
    const exists = await Trip.exists({ tripCode: code });
    if (!exists) return code;
  }
  return generateTripCode('TR');
}

export async function createTrip(req, res, next) {
  try {
    const name = sanitizeString(req.body.name, {
      required: true,
      maxLength: 120,
      fieldName: 'Trip name',
    });
    const destination = sanitizeString(req.body.destination, {
      required: true,
      maxLength: 120,
      fieldName: 'Destination',
    });
    const startDate = validateDate(req.body.startDate, 'Start date');
    const endDate = validateDate(req.body.endDate, 'End date');
    const currency = sanitizeString(req.body.currency || 'INR', {
      maxLength: 8,
      fieldName: 'Currency',
    }).toUpperCase() || 'INR';
    const coverImage = validateCoverImageUrl(req.body.coverImage || '');

    if (endDate < startDate) {
      throw new AppValidationError('End date cannot be earlier than start date.');
    }

    const userDoc = await User.findById(req.user.userId).lean();
    const creatorName = userDoc?.name || req.user.name || 'Creator';
    const creatorUpi = userDoc?.upiId || '';

    const tripCode = await generateUniqueTripCode();
    const trip = await Trip.create({
      name,
      destination,
      startDate,
      endDate,
      currency,
      coverImage,
      tripCode,
      participants: [],
      createdBy: req.user.userId,
      members: [req.user.userId],
    });

    const initialParticipants = Array.isArray(req.body.participants) ? req.body.participants : [];
    const createdParticipants = [];
    let creatorLinked = false;

    for (const raw of initialParticipants) {
      const pName =
        typeof raw === 'string'
          ? sanitizeString(raw, { required: true, maxLength: 80, fieldName: 'Participant name' })
          : sanitizeString(raw?.name, {
              required: true,
              maxLength: 80,
              fieldName: 'Participant name',
            });
      const upiId =
        typeof raw === 'object' && raw?.upiId ? validateUpiId(raw.upiId) : '';
      const isSelf =
        (typeof raw === 'object' && raw?.isSelf === true) ||
        (!creatorLinked && pName.toLowerCase() === creatorName.toLowerCase());

      const participant = await Participant.create({
        name: pName,
        upiId: upiId || (isSelf ? creatorUpi : ''),
        tripId: trip._id,
        userId: isSelf && !creatorLinked ? req.user.userId : null,
      });
      if (isSelf && !creatorLinked) creatorLinked = true;
      createdParticipants.push(participant);
    }

    // Ensure the trip creator always has their own participant record linked
    if (!creatorLinked) {
      const selfParticipant = await Participant.create({
        name: creatorName,
        upiId: creatorUpi,
        tripId: trip._id,
        userId: req.user.userId,
      });
      createdParticipants.unshift(selfParticipant);
    }

    trip.participants = createdParticipants.map((p) => p._id);
    await trip.save();

    await logActivity({
      tripId: trip._id,
      actorUserId: req.user.userId,
      actorName: creatorName,
      action: 'trip_created',
      message: `${creatorName} created the trip "${trip.name}".`,
    });

    const populated = await Trip.findById(trip._id).populate('participants');
    res.status(201).json({
      ok: true,
      trip: {
        ...populated.toObject(),
        status: computeTripStatus(populated.startDate, populated.endDate),
        isOwner: true,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listTrips(req, res, next) {
  try {
    const codeQuery = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
    const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const sortBy = req.query.sort === 'date' ? 'date' : 'recent';

    const userId = req.user.userId;
    const accessFilter = {
      $or: [
        { createdBy: userId },
        { members: userId },
      ],
    };
    const filter = codeQuery ? { $and: [{ tripCode: codeQuery }, accessFilter] } : accessFilter;

    const trips = await Trip.find(filter)
      .populate('participants')
      .sort(sortBy === 'date' ? { startDate: 1, createdAt: -1 } : { createdAt: -1 })
      .lean();

    const tripIds = trips.map((t) => t._id);
    const expenseStats = tripIds.length > 0
      ? await Expense.aggregate([
          { $match: { tripId: { $in: tripIds } } },
          {
            $group: {
              _id: '$tripId',
              expenseCount: { $sum: 1 },
              totalExpenditurePaise: { $sum: '$amountPaise' },
            },
          },
        ])
      : [];

    const statsMap = new Map(expenseStats.map((s) => [String(s._id), s]));
    let enriched = trips.map((t) => {
      const stats = statsMap.get(String(t._id)) || {
        expenseCount: 0,
        totalExpenditurePaise: 0,
      };
      const status = computeTripStatus(t.startDate, t.endDate);
      return {
        ...t,
        currency: t.currency || 'INR',
        coverImage: t.coverImage || '',
        status,
        isOwner: String(t.createdBy) === String(userId),
        participantCount: Array.isArray(t.participants) ? t.participants.length : 0,
        expenseCount: stats.expenseCount,
        totalExpenditurePaise: stats.totalExpenditurePaise,
      };
    });

    if (searchQuery) {
      enriched = enriched.filter(
        (t) =>
          (t.name || '').toLowerCase().includes(searchQuery) ||
          (t.destination || '').toLowerCase().includes(searchQuery) ||
          (t.tripCode || '').toLowerCase().includes(searchQuery)
      );
    }

    if (['upcoming', 'ongoing', 'completed'].includes(statusFilter)) {
      enriched = enriched.filter((t) => t.status === statusFilter);
    }

    res.json({
      ok: true,
      trips: enriched,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTripById(req, res, next) {
  try {
    const { id } = req.params;
    await assertTripAccess(id, req.user.userId);
    const trip = await Trip.findById(id).populate('participants').lean();
    res.json({
      ok: true,
      trip: {
        ...trip,
        currency: trip.currency || 'INR',
        coverImage: trip.coverImage || '',
        status: computeTripStatus(trip.startDate, trip.endDate),
        isOwner: String(trip.createdBy) === String(req.user.userId),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getTripByCode(req, res, next) {
  try {
    const code = sanitizeString(req.params.code, {
      required: true,
      maxLength: 20,
      fieldName: 'Trip code',
    }).toUpperCase();

    const trip = await Trip.findOne({ tripCode: code });
    if (!trip) {
      return res.status(404).json({
        ok: false,
        message: `No trip found with sharing code "${code}".`,
      });
    }

    const uid = String(req.user.userId);
    const isAlreadyMember =
      String(trip.createdBy) === uid || trip.members.some((m) => String(m) === uid);

    if (!isAlreadyMember) {
      trip.members.push(req.user.userId);
      await trip.save();

      const userDoc = await User.findById(req.user.userId).lean();
      const memberName = userDoc?.name || req.user.name || 'A traveller';

      // Link existing unlinked participant with matching name, or add new participant for this member
      const existingParticipants = await Participant.find({ tripId: trip._id });
      const alreadyLinked = existingParticipants.some((p) => String(p.userId) === uid);
      if (!alreadyLinked) {
        const matchByName = existingParticipants.find(
          (p) => !p.userId && p.name.trim().toLowerCase() === memberName.trim().toLowerCase()
        );
        if (matchByName) {
          matchByName.userId = req.user.userId;
          if (!matchByName.upiId && userDoc?.upiId) {
            matchByName.upiId = userDoc.upiId;
          }
          await matchByName.save();
        } else {
          const added = await Participant.create({
            name: memberName,
            upiId: userDoc?.upiId || '',
            tripId: trip._id,
            userId: req.user.userId,
          });
          trip.participants.push(added._id);
          await trip.save();
        }
      }

      await logActivity({
        tripId: trip._id,
        actorUserId: req.user.userId,
        actorName: memberName,
        action: 'member_joined',
        message: `${memberName} joined the trip using code ${trip.tripCode}.`,
      });
    }

    const populated = await Trip.findById(trip._id).populate('participants').lean();
    res.json({
      ok: true,
      trip: {
        ...populated,
        currency: populated.currency || 'INR',
        coverImage: populated.coverImage || '',
        status: computeTripStatus(populated.startDate, populated.endDate),
        isOwner: String(populated.createdBy) === uid,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateTrip(req, res, next) {
  try {
    const { id } = req.params;
    const trip = await assertTripAccess(id, req.user.userId);

    if (req.body.name !== undefined) {
      trip.name = sanitizeString(req.body.name, {
        required: true,
        maxLength: 120,
        fieldName: 'Trip name',
      });
    }
    if (req.body.destination !== undefined) {
      trip.destination = sanitizeString(req.body.destination, {
        required: true,
        maxLength: 120,
        fieldName: 'Destination',
      });
    }
    if (req.body.startDate !== undefined) {
      trip.startDate = validateDate(req.body.startDate, 'Start date');
    }
    if (req.body.endDate !== undefined) {
      trip.endDate = validateDate(req.body.endDate, 'End date');
    }
    if (req.body.currency !== undefined) {
      trip.currency = sanitizeString(req.body.currency || 'INR', {
        maxLength: 8,
        fieldName: 'Currency',
      }).toUpperCase() || 'INR';
    }
    if (req.body.coverImage !== undefined) {
      trip.coverImage = validateCoverImageUrl(req.body.coverImage);
    }

    if (trip.endDate < trip.startDate) {
      throw new AppValidationError('End date cannot be earlier than start date.');
    }

    await trip.save();

    await logActivity({
      tripId: trip._id,
      actorUserId: req.user.userId,
      actorName: req.user.name,
      action: 'trip_updated',
      message: `${req.user.name} updated trip details for "${trip.name}".`,
    });

    const populated = await Trip.findById(trip._id).populate('participants').lean();
    res.json({
      ok: true,
      trip: {
        ...populated,
        currency: populated.currency || 'INR',
        coverImage: populated.coverImage || '',
        status: computeTripStatus(populated.startDate, populated.endDate),
        isOwner: String(populated.createdBy) === String(req.user.userId),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteTrip(req, res, next) {
  try {
    const { id } = req.params;
    const trip = await assertTripAccess(id, req.user.userId);

    if (trip.createdBy && String(trip.createdBy) !== String(req.user.userId)) {
      throw new AppValidationError('Only the trip owner can delete this trip.', 403);
    }

    await Promise.all([
      Participant.deleteMany({ tripId: trip._id }),
      Expense.deleteMany({ tripId: trip._id }),
      Settlement.deleteMany({ tripId: trip._id }),
      Activity.deleteMany({ tripId: trip._id }),
      Trip.deleteOne({ _id: trip._id }),
    ]);

    res.json({ ok: true, message: 'Trip and all associated records deleted.' });
  } catch (err) {
    next(err);
  }
}

/**
 * Seeds the exact Arunachal Pradesh reference worked example (Aarav, Bhavya, Charan, Diya
 * + 3 expenses totaling ₹2,410) into MongoDB Atlas for 1-click verification.
 */
export async function createArunachalSampleTrip(req, res, next) {
  try {
    const tripCode = await generateUniqueTripCode();
    const trip = await Trip.create({
      name: 'Arunachal Pradesh Expedition',
      destination: 'Tawang & Bomdila, Arunachal Pradesh',
      startDate: new Date('2026-11-12'),
      endDate: new Date('2026-11-18'),
      currency: 'INR',
      coverImage: '/assets/images/hero_arunachal_roadtrip_1797339319964.jpg',
      tripCode,
      participants: [],
      createdBy: req.user.userId,
      members: [req.user.userId],
    });

    const participantDocs = await Participant.insertMany([
      { name: 'Aarav', upiId: 'aarav@okaxis', tripId: trip._id, userId: req.user.userId },
      { name: 'Bhavya', upiId: 'bhavya@okicici', tripId: trip._id },
      { name: 'Charan', upiId: 'charan@oksbi', tripId: trip._id },
      { name: 'Diya', upiId: 'diya@okhdfcbank', tripId: trip._id },
    ]);

    const [aarav, bhavya, charan, diya] = participantDocs;
    const order = participantDocs.map((p) => String(p._id));

    trip.participants = participantDocs.map((p) => p._id);
    await trip.save();

    const exp1Alloc = computeExpenseAllocation(
      {
        category: 'Food and restaurants',
        amountPaise: rupeesToPaise('400'),
        paidBy: aarav._id,
        participantsInvolved: order,
        splitMethod: 'equal',
      },
      order
    );

    const exp2Alloc = computeExpenseAllocation(
      {
        category: 'Transportation',
        amountPaise: rupeesToPaise('900'),
        paidBy: bhavya._id,
        participantsInvolved: [bhavya._id, charan._id, diya._id],
        splitMethod: 'subset',
      },
      order
    );

    const exp3Alloc = computeExpenseAllocation(
      {
        category: 'Food and restaurants',
        paidBy: charan._id,
        splitMethod: 'itemized',
        items: [
          {
            name: 'Thukpa',
            basePricePaise: rupeesToPaise('600'),
            gstRate: 5,
            assignedTo: [aarav._id, bhavya._id, charan._id],
          },
          {
            name: 'Special Platter',
            basePricePaise: rupeesToPaise('400'),
            gstRate: 18,
            assignedTo: [diya._id],
          },
          {
            name: 'Bottled Water',
            basePricePaise: rupeesToPaise('8'),
            gstRate: 0,
            assignedTo: order,
          },
        ],
      },
      order
    );

    await Expense.insertMany([
      {
        tripId: trip._id,
        title: 'Tawang Roadside Momos',
        category: 'Food and restaurants',
        date: new Date('2026-11-13T10:30:00.000Z'),
        description: 'Steamed momos near Tawang market shared equally by all four.',
        ...exp1Alloc,
      },
      {
        tripId: trip._id,
        title: 'Shared Sumo Cab',
        category: 'Transportation',
        date: new Date('2026-11-14T08:00:00.000Z'),
        description: 'Sela Pass cab ride shared by Bhavya, Charan, and Diya.',
        ...exp2Alloc,
      },
      {
        tripId: trip._id,
        title: 'Bomdila Restaurant',
        category: 'Food and restaurants',
        date: new Date('2026-11-15T19:45:00.000Z'),
        description: 'Itemized mountain dinner with 5% and 18% GST rates.',
        ...exp3Alloc,
      },
    ]);

    await syncTripSettlements(trip._id);

    await Activity.insertMany([
      {
        tripId: trip._id,
        actorUserId: req.user.userId,
        actorName: req.user.name,
        action: 'trip_created',
        message: `${req.user.name} loaded the Arunachal Pradesh reference trip.`,
      },
      {
        tripId: trip._id,
        actorUserId: req.user.userId,
        actorName: 'Charan',
        action: 'itemized_bill_added',
        message: 'Charan recorded an itemized restaurant bill of ₹1,110 at Bomdila Restaurant.',
        amountPaise: 111000,
      },
    ]);

    const populated = await Trip.findById(trip._id).populate('participants').lean();
    res.status(201).json({
      ok: true,
      trip: {
        ...populated,
        status: computeTripStatus(populated.startDate, populated.endDate),
        isOwner: true,
      },
    });
  } catch (err) {
    next(err);
  }
}
