import { splitAmountEqually, splitItemWithGst } from '../utils/paisaMath.js';
import { AppValidationError, EXPENSE_CATEGORIES, SPLIT_METHODS } from '../utils/validators.js';

/**
 * Normalizes a participant reference (ObjectId, populated object, or string) to a string ID.
 */
export function toIdString(ref) {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  if (typeof ref === 'object' && ref._id) return String(ref._id);
  return String(ref);
}

/**
 * Orders a subset of participant IDs according to the canonical trip participant list
 * so remainder distribution is 100% deterministic across edits and recalculations.
 */
export function orderParticipantsDeterministically(subsetIds, canonicalOrderIds) {
  const uniqueSet = new Set(subsetIds.map(toIdString).filter(Boolean));
  const ordered = [];
  for (const id of canonicalOrderIds.map(toIdString)) {
    if (uniqueSet.has(id)) {
      ordered.push(id);
      uniqueSet.delete(id);
    }
  }
  for (const remaining of uniqueSet) {
    ordered.push(remaining);
  }
  return ordered;
}

/**
 * Computes exact paise allocations for a single expense (equal, subset, or itemized GST).
 */
export function computeExpenseAllocation(input, canonicalParticipantIds) {
  const validSet = new Set(canonicalParticipantIds.map(toIdString));
  const splitMethod = input.splitMethod || 'equal';

  if (!SPLIT_METHODS.includes(splitMethod)) {
    throw new AppValidationError(`Invalid split method: ${splitMethod}`);
  }
  if (!EXPENSE_CATEGORIES.includes(input.category)) {
    throw new AppValidationError(`Invalid expense category: ${input.category}`);
  }

  const paidById = toIdString(input.paidBy);
  if (!validSet.has(paidById)) {
    throw new AppValidationError('Payer must be a valid participant in this trip.');
  }

  if (splitMethod === 'itemized') {
    const rawItems = input.itemizedBill?.items || input.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new AppValidationError('Itemized bill mode requires at least one food/bill item.');
    }

    let subtotalPaise = 0;
    let totalGstPaise = 0;
    let grandTotalPaise = 0;
    const perParticipantTotals = new Map();
    const processedItems = [];

    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i];
      const itemName = typeof item.name === 'string' ? item.name.trim() : '';
      if (!itemName) {
        throw new AppValidationError(`Item #${i + 1} must have a name.`);
      }

      const basePricePaise = Number(item.basePricePaise);
      if (!Number.isInteger(basePricePaise) || basePricePaise <= 0) {
        throw new AppValidationError(`Item "${itemName}" must have a price greater than ₹0.00.`);
      }

      const gstRate = Number(item.gstRate ?? 0);
      if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
        throw new AppValidationError(`Item "${itemName}" must have a GST rate between 0% and 100%.`);
      }

      const rawAssigned = Array.isArray(item.assignedTo) ? item.assignedTo.map(toIdString) : [];
      const uniqueAssigned = [...new Set(rawAssigned)].filter((id) => validSet.has(id));
      if (uniqueAssigned.length === 0) {
        throw new AppValidationError(`Item "${itemName}" must be assigned to at least one participant.`);
      }

      const orderedAssigned = orderParticipantsDeterministically(uniqueAssigned, canonicalParticipantIds);
      const splitResult = splitItemWithGst(basePricePaise, gstRate, orderedAssigned);

      subtotalPaise += splitResult.basePricePaise;
      totalGstPaise += splitResult.gstPaise;
      grandTotalPaise += splitResult.itemTotalPaise;

      const itemShares = orderedAssigned.map((pid) => {
        const totalShare = splitResult.totalShares[pid];
        perParticipantTotals.set(pid, (perParticipantTotals.get(pid) || 0) + totalShare);
        return {
          participantId: pid,
          basePaise: splitResult.baseShares[pid],
          gstPaise: splitResult.gstShares[pid],
          totalPaise: totalShare,
        };
      });

      processedItems.push({
        name: itemName,
        basePricePaise: splitResult.basePricePaise,
        gstRate,
        gstPaise: splitResult.gstPaise,
        itemTotalPaise: splitResult.itemTotalPaise,
        assignedTo: orderedAssigned,
        shares: itemShares,
      });
    }

    const participantsInvolved = orderParticipantsDeterministically(
      Array.from(perParticipantTotals.keys()),
      canonicalParticipantIds
    );

    const participantShares = participantsInvolved.map((pid) => ({
      participantId: pid,
      sharePaise: perParticipantTotals.get(pid) || 0,
    }));

    return {
      amountPaise: grandTotalPaise,
      paidBy: paidById,
      participantsInvolved,
      splitMethod: 'itemized',
      itemizedBill: {
        items: processedItems,
        subtotalPaise,
        totalGstPaise,
        grandTotalPaise,
      },
      participantShares,
    };
  }

  // Equal or Subset split
  const amountPaise = Number(input.amountPaise);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new AppValidationError('Expense amount must be greater than ₹0.00.');
  }

  let involvedIds = [];
  if (splitMethod === 'equal') {
    involvedIds = Array.isArray(input.participantsInvolved) && input.participantsInvolved.length > 0
      ? input.participantsInvolved.map(toIdString)
      : [...canonicalParticipantIds.map(toIdString)];
  } else {
    involvedIds = Array.isArray(input.participantsInvolved) ? input.participantsInvolved.map(toIdString) : [];
  }

  const validInvolved = [...new Set(involvedIds)].filter((id) => validSet.has(id));
  if (validInvolved.length === 0) {
    throw new AppValidationError('At least one valid trip participant must be selected for this split.');
  }

  const orderedInvolved = orderParticipantsDeterministically(validInvolved, canonicalParticipantIds);
  const shareMap = splitAmountEqually(amountPaise, orderedInvolved);

  const participantShares = orderedInvolved.map((pid) => ({
    participantId: pid,
    sharePaise: shareMap[pid],
  }));

  return {
    amountPaise,
    paidBy: paidById,
    participantsInvolved: orderedInvolved,
    splitMethod,
    itemizedBill: null,
    participantShares,
  };
}

/**
 * Computes comprehensive trip financial metrics, per-participant balances,
 * category analytics, and daily spending series in exact integer paise.
 *
 * Net Balance Formula:
 *   Expense Net Balance = Total Paid - Actual Expense Share
 *   Live Net Balance    = Expense Net Balance + Repayments Sent - Repayments Received
 *
 * Positive balance -> participant should receive money.
 * Negative balance -> participant owes money.
 * Zero balance     -> participant is settled.
 */
export function computeTripBalances(participants, expenses, recordedSettlements = []) {
  const participantMap = new Map();
  const orderedIds = [];

  for (const p of participants) {
    const id = toIdString(p._id || p.id);
    orderedIds.push(id);
    participantMap.set(id, {
      participantId: id,
      name: p.name,
      upiId: p.upiId || '',
      totalPaidPaise: 0,
      actualSharePaise: 0,
      expenseNetBalancePaise: 0,
      repaymentsSentPaise: 0,
      repaymentsReceivedPaise: 0,
      netBalancePaise: 0,
    });
  }

  let totalExpenditurePaise = 0;
  const categoryTotals = new Map();
  const dateTotals = new Map();

  for (const exp of expenses) {
    const amount = Number(exp.amountPaise) || 0;
    totalExpenditurePaise += amount;

    const payerId = toIdString(exp.paidBy);
    if (participantMap.has(payerId)) {
      participantMap.get(payerId).totalPaidPaise += amount;
    }

    // Use persisted participantShares when available; otherwise recompute cleanly
    let shares = Array.isArray(exp.participantShares) && exp.participantShares.length > 0
      ? exp.participantShares
      : null;

    if (!shares) {
      try {
        const computed = computeExpenseAllocation(exp, orderedIds);
        shares = computed.participantShares;
      } catch {
        shares = [];
      }
    }

    for (const entry of shares) {
      const pid = toIdString(entry.participantId);
      if (participantMap.has(pid)) {
        participantMap.get(pid).actualSharePaise += Number(entry.sharePaise) || 0;
      }
    }

    // Category aggregation
    const cat = exp.category || 'Miscellaneous';
    const prevCat = categoryTotals.get(cat) || { category: cat, amountPaise: 0, count: 0 };
    prevCat.amountPaise += amount;
    prevCat.count += 1;
    categoryTotals.set(cat, prevCat);

    // Date aggregation (YYYY-MM-DD)
    const d = new Date(exp.date || exp.createdAt || Date.now());
    const dateKey = Number.isNaN(d.getTime()) ? 'Unknown' : d.toISOString().slice(0, 10);
    const prevDate = dateTotals.get(dateKey) || { date: dateKey, amountPaise: 0, count: 0 };
    prevDate.amountPaise += amount;
    prevDate.count += 1;
    dateTotals.set(dateKey, prevDate);
  }

  // Apply recorded settlement repayments
  let totalSettledPaymentsPaise = 0;
  for (const s of recordedSettlements) {
    const paid = Number(s.amountPaidPaise) || 0;
    if (paid <= 0) continue;
    totalSettledPaymentsPaise += paid;
    const senderId = toIdString(s.sender);
    const receiverId = toIdString(s.receiver);
    if (participantMap.has(senderId)) {
      participantMap.get(senderId).repaymentsSentPaise += paid;
    }
    if (participantMap.has(receiverId)) {
      participantMap.get(receiverId).repaymentsReceivedPaise += paid;
    }
  }

  const participantBalances = [];
  let totalOutstandingDebtPaise = 0;

  for (const id of orderedIds) {
    const row = participantMap.get(id);
    row.expenseNetBalancePaise = row.totalPaidPaise - row.actualSharePaise;
    row.netBalancePaise =
      row.expenseNetBalancePaise + row.repaymentsSentPaise - row.repaymentsReceivedPaise;
    if (row.netBalancePaise < 0) {
      totalOutstandingDebtPaise += -row.netBalancePaise;
    }
    participantBalances.push(row);
  }

  const categoryBreakdown = Array.from(categoryTotals.values())
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .map((item) => ({
      ...item,
      percentage: totalExpenditurePaise > 0
        ? Math.round((item.amountPaise / totalExpenditurePaise) * 1000) / 10
        : 0,
    }));

  const spendingOverTime = Array.from(dateTotals.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    totalExpenditurePaise,
    totalSettledPaymentsPaise,
    totalOutstandingDebtPaise,
    participantCount: participants.length,
    expenseCount: expenses.length,
    participantBalances,
    categoryBreakdown,
    spendingOverTime,
  };
}
