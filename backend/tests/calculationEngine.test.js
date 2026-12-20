import test from 'node:test';
import assert from 'node:assert/strict';

import {
  rupeesToPaise,
  splitAmountEqually,
  calculateGstPaise,
  splitItemWithGst,
  formatINR,
} from '../utils/paisaMath.js';
import {
  computeExpenseAllocation,
  computeTripBalances,
} from '../services/calculationService.js';
import { calculateMinimumTransfers } from '../services/settlementService.js';

const FRIENDS = [
  { _id: 'p1', name: 'Aarav', upiId: 'aarav@okaxis' },
  { _id: 'p2', name: 'Bhavya', upiId: 'bhavya@okicici' },
  { _id: 'p3', name: 'Charan', upiId: 'charan@oksbi' },
  { _id: 'p4', name: 'Diya', upiId: '' },
];
const ORDER = FRIENDS.map((f) => f._id);

test('Reference Worked Example: Arunachal Pradesh Trip exact reconciliation', () => {
  // Expense 1: Tawang Roadside Momos, Paid by Aarav: ₹400, equal all 4
  const exp1 = computeExpenseAllocation(
    {
      title: 'Tawang Roadside Momos',
      category: 'Food and restaurants',
      amountPaise: rupeesToPaise('400'),
      paidBy: 'p1',
      participantsInvolved: ['p1', 'p2', 'p3', 'p4'],
      splitMethod: 'equal',
    },
    ORDER
  );

  assert.equal(exp1.amountPaise, 40000);
  assert.deepEqual(
    exp1.participantShares.map((s) => s.sharePaise),
    [10000, 10000, 10000, 10000]
  );

  // Expense 2: Shared Sumo Cab, Paid by Bhavya: ₹900, only Bhavya, Charan, Diya
  const exp2 = computeExpenseAllocation(
    {
      title: 'Shared Sumo Cab',
      category: 'Transportation',
      amountPaise: rupeesToPaise('900'),
      paidBy: 'p2',
      participantsInvolved: ['p2', 'p3', 'p4'],
      splitMethod: 'subset',
    },
    ORDER
  );

  assert.equal(exp2.amountPaise, 90000);
  assert.deepEqual(exp2.participantShares, [
    { participantId: 'p2', sharePaise: 30000 },
    { participantId: 'p3', sharePaise: 30000 },
    { participantId: 'p4', sharePaise: 30000 },
  ]);

  // Expense 3: Bomdila Restaurant, Paid by Charan: ₹1,110 (Itemized GST)
  const exp3 = computeExpenseAllocation(
    {
      title: 'Bomdila Restaurant',
      category: 'Food and restaurants',
      paidBy: 'p3',
      splitMethod: 'itemized',
      items: [
        {
          name: 'Thukpa',
          basePricePaise: rupeesToPaise('600'),
          gstRate: 5,
          assignedTo: ['p1', 'p2', 'p3'],
        },
        {
          name: 'Special Platter',
          basePricePaise: rupeesToPaise('400'),
          gstRate: 18,
          assignedTo: ['p4'],
        },
        {
          name: 'Bottled Water',
          basePricePaise: rupeesToPaise('8'),
          gstRate: 0,
          assignedTo: ['p1', 'p2', 'p3', 'p4'],
        },
      ],
    },
    ORDER
  );

  assert.equal(exp3.amountPaise, 111000);
  assert.equal(exp3.itemizedBill.subtotalPaise, 100800);
  assert.equal(exp3.itemizedBill.totalGstPaise, 10200);
  assert.equal(exp3.itemizedBill.grandTotalPaise, 111000);
  assert.deepEqual(exp3.participantShares, [
    { participantId: 'p1', sharePaise: 21200 },
    { participantId: 'p2', sharePaise: 21200 },
    { participantId: 'p3', sharePaise: 21200 },
    { participantId: 'p4', sharePaise: 47400 },
  ]);

  const summary = computeTripBalances(FRIENDS, [exp1, exp2, exp3]);
  assert.equal(summary.totalExpenditurePaise, 241000);

  const byId = Object.fromEntries(summary.participantBalances.map((b) => [b.participantId, b]));
  assert.equal(byId.p1.totalPaidPaise, 40000);
  assert.equal(byId.p1.actualSharePaise, 31200);
  assert.equal(byId.p1.netBalancePaise, 8800);

  assert.equal(byId.p2.totalPaidPaise, 90000);
  assert.equal(byId.p2.actualSharePaise, 61200);
  assert.equal(byId.p2.netBalancePaise, 28800);

  assert.equal(byId.p3.totalPaidPaise, 111000);
  assert.equal(byId.p3.actualSharePaise, 61200);
  assert.equal(byId.p3.netBalancePaise, 49800);

  assert.equal(byId.p4.totalPaidPaise, 0);
  assert.equal(byId.p4.actualSharePaise, 87400);
  assert.equal(byId.p4.netBalancePaise, -87400);

  const transfers = calculateMinimumTransfers(summary.participantBalances);
  assert.equal(transfers.length, 3);
  assert.deepEqual(
    transfers.map((t) => ({ from: t.senderName, to: t.receiverName, paise: t.amountPaise })),
    [
      { from: 'Diya', to: 'Charan', paise: 49800 },
      { from: 'Diya', to: 'Bhavya', paise: 28800 },
      { from: 'Diya', to: 'Aarav', paise: 8800 },
    ]
  );

  const totalTransferred = transfers.reduce((sum, t) => sum + t.amountPaise, 0);
  assert.equal(totalTransferred, 87400);
});

test('Exact Paisa Remainder Distribution: ₹100 among 3 friends', () => {
  const shares = splitAmountEqually(10000, ['a', 'b', 'c']);
  assert.equal(shares.a, 3334);
  assert.equal(shares.b, 3333);
  assert.equal(shares.c, 3333);
  assert.equal(shares.a + shares.b + shares.c, 10000);
  assert.equal(formatINR(shares.a), '₹33.34');
});

test('GST Item Splitting reconciles base + GST + total shares to exact paisa', () => {
  const split = splitItemWithGst(10100, 5, ['p1', 'p2', 'p3']);
  assert.equal(split.gstPaise, calculateGstPaise(10100, 5)); // 505 paise
  assert.equal(split.itemTotalPaise, 10605);
  const sumTotals = Object.values(split.totalShares).reduce((a, b) => a + b, 0);
  const sumBase = Object.values(split.baseShares).reduce((a, b) => a + b, 0);
  const sumGst = Object.values(split.gstShares).reduce((a, b) => a + b, 0);
  assert.equal(sumTotals, 10605);
  assert.equal(sumBase, 10100);
  assert.equal(sumGst, 505);
  for (const id of ['p1', 'p2', 'p3']) {
    assert.equal(split.baseShares[id] + split.gstShares[id], split.totalShares[id]);
  }
});

test('Partial repayment adjusts remaining live net balances and minimum transfers', () => {
  const exp1 = computeExpenseAllocation(
    {
      title: 'Shared Cab',
      category: 'Transportation',
      amountPaise: 100000, // ₹1000
      paidBy: 'p1',
      participantsInvolved: ['p1', 'p2'],
      splitMethod: 'equal',
    },
    ['p1', 'p2']
  );

  // p2 owes ₹500 (50000), pays ₹200 (20000) partial payment -> ₹300 (30000) remaining
  const summary = computeTripBalances(FRIENDS.slice(0, 2), [exp1], [
    { sender: 'p2', receiver: 'p1', amountPaidPaise: 20000 },
  ]);

  const byId = Object.fromEntries(summary.participantBalances.map((b) => [b.participantId, b]));
  assert.equal(byId.p1.netBalancePaise, 30000);
  assert.equal(byId.p2.netBalancePaise, -30000);

  const transfers = calculateMinimumTransfers(summary.participantBalances);
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].amountPaise, 30000);
});

test('Exact-match settlement pre-pass pairs equal opposite balances cleanly', () => {
  const transfers = calculateMinimumTransfers([
    { participantId: 'a', name: 'A', netBalancePaise: 20000 },
    { participantId: 'b', name: 'B', netBalancePaise: 10000 },
    { participantId: 'c', name: 'C', netBalancePaise: -20000 },
    { participantId: 'd', name: 'D', netBalancePaise: -10000 },
  ]);
  assert.equal(transfers.length, 2);
});
