/**
 * Exact Paisa Mathematics Utilities
 *
 * All currency values are represented and calculated in integer paise (1 INR = 100 paise)
 * to eliminate IEEE-754 floating-point drift (e.g. 0.1 + 0.2 !== 0.3).
 */

/**
 * Safely converts a rupee number or numeric string (e.g. "1110.50") to integer paise.
 * Parses string decimals directly without intermediate float multiplication drift where possible.
 */
export function rupeesToPaise(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Invalid numeric rupee amount.');
    }
    return Math.round(value * 100);
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/,/g, '');
    if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
      // Fall back for strings with more than 2 decimals, then round
      const parsed = Number(cleaned);
      if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid rupee string: ${value}`);
      }
      return Math.round(parsed * 100);
    }
    const negative = cleaned.startsWith('-');
    const unsigned = negative ? cleaned.slice(1) : cleaned;
    const [wholePart, fracPart = ''] = unsigned.split('.');
    const paddedFrac = (fracPart + '00').slice(0, 2);
    const paise = Number(wholePart) * 100 + Number(paddedFrac);
    return negative ? -paise : paise;
  }
  throw new Error('Rupee amount must be a number or string.');
}

/**
 * Converts integer paise to a numeric rupee value rounded to 2 decimals.
 */
export function paiseToRupees(paise) {
  return Math.round(paise) / 100;
}

/**
 * Formats integer paise in Indian Rupee (INR) notation (e.g., ₹2,410 or ₹33.34).
 */
export function formatINR(paise, { alwaysShowDecimals = false } = {}) {
  const safePaise = Math.round(Number(paise) || 0);
  const absPaise = Math.abs(safePaise);
  const hasCents = absPaise % 100 !== 0;
  const rupees = absPaise / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: alwaysShowDecimals || hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${safePaise < 0 ? '-' : ''}₹${formatted}`;
}

/**
 * Deterministic Remainder-Distribution Split
 *
 * Splits `totalPaise` evenly across `participantIds` in integer paise.
 * Any indivisible remainder (totalPaise % N) is distributed +1 paisa each
 * to the first `remainder` participants in deterministic array order.
 *
 * Guarantee: sum(shares) === totalPaise (no paisa lost or created).
 * Example: 10000 paise (₹100) across 3 people -> [3334, 3333, 3333].
 */
export function splitAmountEqually(totalPaise, participantIds) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('totalPaise must be a non-negative integer.');
  }
  if (!Array.isArray(participantIds) || participantIds.length === 0) {
    throw new Error('At least one participant is required to split an amount.');
  }

  const uniqueIds = participantIds.map(String);
  const count = uniqueIds.length;
  const baseShare = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;

  const shares = {};
  for (let i = 0; i < count; i += 1) {
    const id = uniqueIds[i];
    shares[id] = (shares[id] || 0) + baseShare + (i < remainder ? 1 : 0);
  }
  return shares;
}

/**
 * Computes GST in integer paise for a base price in paise and GST percentage.
 * Uses standard half-up integer rounding: Math.round((basePricePaise * gstRate) / 100).
 */
export function calculateGstPaise(basePricePaise, gstRate) {
  if (!Number.isInteger(basePricePaise) || basePricePaise < 0) {
    throw new Error('basePricePaise must be a non-negative integer.');
  }
  if (typeof gstRate !== 'number' || !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
    throw new Error('gstRate must be a valid percentage between 0 and 100.');
  }
  return Math.round((basePricePaise * gstRate) / 100);
}

/**
 * Splits an itemized bill entry (base + GST) across its assigned participants
 * so that:
 * 1) Total item cost = basePricePaise + gstPaise
 * 2) Sum of participant total shares === itemTotalPaise
 * 3) Sum of participant GST shares === gstPaise
 * 4) For every participant, baseShare + gstShare === totalShare
 */
export function splitItemWithGst(basePricePaise, gstRate, participantIds) {
  const gstPaise = calculateGstPaise(basePricePaise, gstRate);
  const itemTotalPaise = basePricePaise + gstPaise;
  const totalShares = splitAmountEqually(itemTotalPaise, participantIds);

  const ids = participantIds.map(String);
  const baseShares = {};
  const gstShares = {};

  if (itemTotalPaise === 0) {
    for (const id of ids) {
      baseShares[id] = 0;
      gstShares[id] = 0;
    }
    return { basePricePaise, gstPaise, itemTotalPaise, totalShares, baseShares, gstShares };
  }

  // Allocate proportional GST per participant, then reconcile any 1-paisa rounding diff deterministically
  let allocatedGst = 0;
  for (const id of ids) {
    const proportionalGst = Math.floor((totalShares[id] * gstPaise) / itemTotalPaise);
    gstShares[id] = proportionalGst;
    allocatedGst += proportionalGst;
  }

  let gstRemainder = gstPaise - allocatedGst;
  let idx = 0;
  while (gstRemainder > 0 && ids.length > 0) {
    const id = ids[idx % ids.length];
    if (gstShares[id] < totalShares[id]) {
      gstShares[id] += 1;
      gstRemainder -= 1;
    }
    idx += 1;
  }

  for (const id of ids) {
    baseShares[id] = totalShares[id] - gstShares[id];
  }

  return {
    basePricePaise,
    gstPaise,
    itemTotalPaise,
    totalShares,
    baseShares,
    gstShares,
  };
}
