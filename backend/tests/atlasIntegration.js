import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { connectDatabase, isDatabaseConnected } from '../config/db.js';
import { User } from '../models/User.js';
import { Trip } from '../models/Trip.js';
import { Participant } from '../models/Participant.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { hashPassword } from '../utils/auth.js';
import { rupeesToPaise } from '../utils/paisaMath.js';
import { computeExpenseAllocation, computeTripBalances } from '../services/calculationService.js';
import { calculateMinimumTransfers } from '../services/settlementService.js';

/**
 * End-to-end MongoDB Atlas verification script.
 * Reads MONGODB_URI strictly from process.env.
 */
async function runVerification() {
  const connected1 = await connectDatabase();
  assert.equal(connected1, true, 'Expected MongoDB Atlas connection to succeed.');
  assert.equal(isDatabaseConnected(), true, 'Expected mongoose readyState === 1.');

  // Verify singleton connection reuse
  const connIdBefore = mongoose.connection.id;
  const connected2 = await connectDatabase();
  assert.equal(connected2, true);
  assert.equal(mongoose.connection.id, connIdBefore, 'Connection should be reused, not reopened.');

  const tag = Date.now();
  const { hash, salt, algo } = await hashPassword('VerifyPass123!');
  const user = await User.create({
    name: 'Verification Traveller',
    email: `verify-${tag}@tripmate.test`,
    passwordHash: hash,
    passwordSalt: salt,
    passwordAlgo: algo,
  });

  let trip;
  try {
    // 1. Create Trip
    trip = await Trip.create({
      name: 'Atlas Verification Trip',
      destination: 'Tawang, Arunachal Pradesh',
      startDate: new Date('2026-11-12'),
      endDate: new Date('2026-11-18'),
      tripCode: `TM-V${String(tag).slice(-5)}`,
      createdBy: user._id,
      members: [user._id],
      participants: [],
    });

    // 2. Add Participants
    const participants = await Participant.insertMany([
      { name: 'Aarav', upiId: 'aarav@okaxis', tripId: trip._id },
      { name: 'Bhavya', upiId: 'bhavya@okicici', tripId: trip._id },
      { name: 'Charan', upiId: 'charan@oksbi', tripId: trip._id },
      { name: 'Diya', upiId: '', tripId: trip._id },
    ]);
    trip.participants = participants.map((p) => p._id);
    await trip.save();

    const [aarav, bhavya, charan, diya] = participants;
    const order = participants.map((p) => String(p._id));

    // 3. Record Expenses (Equal, Subset, Itemized GST)
    const exp1 = await Expense.create({
      tripId: trip._id,
      title: 'Tawang Roadside Momos',
      category: 'Food and restaurants',
      date: new Date('2026-11-13'),
      ...computeExpenseAllocation(
        {
          category: 'Food and restaurants',
          amountPaise: rupeesToPaise('400'),
          paidBy: aarav._id,
          participantsInvolved: order,
          splitMethod: 'equal',
        },
        order
      ),
    });

    await Expense.create({
      tripId: trip._id,
      title: 'Shared Sumo Cab',
      category: 'Transportation',
      date: new Date('2026-11-14'),
      ...computeExpenseAllocation(
        {
          category: 'Transportation',
          amountPaise: rupeesToPaise('900'),
          paidBy: bhavya._id,
          participantsInvolved: [bhavya._id, charan._id, diya._id],
          splitMethod: 'subset',
        },
        order
      ),
    });

    await Expense.create({
      tripId: trip._id,
      title: 'Bomdila Restaurant',
      category: 'Food and restaurants',
      date: new Date('2026-11-15'),
      ...computeExpenseAllocation(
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
      ),
    });

    // 4. Retrieve persisted expense history & calculate balances
    const storedExpenses = await Expense.find({ tripId: trip._id }).lean();
    assert.equal(storedExpenses.length, 3);

    const summary = computeTripBalances(participants, storedExpenses);
    assert.equal(summary.totalExpenditurePaise, 241000);
    const transfers = calculateMinimumTransfers(summary.participantBalances);
    assert.equal(transfers.length, 3);

    // 5. Verify editing an expense updates DB & recalculates balances
    const updatedAlloc = computeExpenseAllocation(
      {
        category: 'Food and restaurants',
        amountPaise: rupeesToPaise('600'),
        paidBy: aarav._id,
        participantsInvolved: order,
        splitMethod: 'equal',
      },
      order
    );
    exp1.amountPaise = updatedAlloc.amountPaise;
    exp1.participantShares = updatedAlloc.participantShares;
    await exp1.save();

    const afterEditExpenses = await Expense.find({ tripId: trip._id }).lean();
    const afterEditSummary = computeTripBalances(participants, afterEditExpenses);
    assert.equal(afterEditSummary.totalExpenditurePaise, 261000);

    // 6. Verify deleting an expense updates DB & recalculates balances
    await Expense.deleteOne({ _id: exp1._id });
    const afterDeleteExpenses = await Expense.find({ tripId: trip._id }).lean();
    assert.equal(afterDeleteExpenses.length, 2);
    const afterDeleteSummary = computeTripBalances(participants, afterDeleteExpenses);
    assert.equal(afterDeleteSummary.totalExpenditurePaise, 201000);

    // 7. Verify Settlement model persistence
    const savedSettlement = await Settlement.create({
      tripId: trip._id,
      sender: diya._id,
      receiver: charan._id,
      originalAmountPaise: 49800,
      amountPaidPaise: 20000,
      remainingAmountPaise: 29800,
      status: 'partial',
      paymentDate: new Date(),
      transactions: [{ amountPaise: 20000, method: 'upi', note: 'Partial verification' }],
    });
    assert.equal(savedSettlement.status, 'partial');

    console.log(
      JSON.stringify({
        ok: true,
        dbConnected: true,
        reusedConnectionId: connIdBefore,
        initialTotalPaise: summary.totalExpenditurePaise,
        transfersCount: transfers.length,
        afterEditTotalPaise: afterEditSummary.totalExpenditurePaise,
        afterDeleteTotalPaise: afterDeleteSummary.totalExpenditurePaise,
        settlementPersisted: true,
      })
    );
  } finally {
    if (trip?._id) {
      await Promise.all([
        Expense.deleteMany({ tripId: trip._id }),
        Participant.deleteMany({ tripId: trip._id }),
        Settlement.deleteMany({ tripId: trip._id }),
        Trip.deleteOne({ _id: trip._id }),
      ]);
    }
    await User.deleteOne({ _id: user._id });
    await mongoose.disconnect();
  }
}

runVerification().catch((err) => {
  console.error('[Atlas Verification Failed]', err?.message || err);
  process.exit(1);
});
