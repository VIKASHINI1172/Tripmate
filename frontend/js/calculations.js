export const EXPENSE_CATEGORIES = [
  'Food and restaurants',
  'Transportation',
  'Accommodation',
  'Shopping',
  'Activities',
  'Groceries',
  'Miscellaneous',
];

export const CATEGORY_META = {
  'Food and restaurants': { icon: 'utensils', tone: 'food' },
  Transportation: { icon: 'car', tone: 'transport' },
  Accommodation: { icon: 'bed-double', tone: 'stay' },
  Shopping: { icon: 'shopping-bag', tone: 'shopping' },
  Activities: { icon: 'mountain', tone: 'activity' },
  Groceries: { icon: 'shopping-cart', tone: 'grocery' },
  Miscellaneous: { icon: 'receipt', tone: 'misc' },
};

export function getCategoryMeta(category) {
  return CATEGORY_META[category] || { icon: 'receipt', tone: 'misc' };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeImageUrl(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (trimmed.startsWith('/assets/images/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    return '';
  }
  return '';
}

const DEFAULT_COVERS = [
  '/assets/images/hero_arunachal_roadtrip_1797339319964.jpg',
  '/assets/images/slide_friends_roadtrip_1797614203369.jpg',
  '/assets/images/slide_mountain_camp_lakes_1797614204161.jpg',
  '/assets/images/auth_travel_journal_1797614204712.jpg',
  '/assets/images/card_tawang_cafe_1797339321346.jpg',
];

export function getTripCoverImage(trip) {
  const custom = safeImageUrl(trip?.coverImage);
  if (custom) return custom;
  const seed = String(trip?.name || trip?.destination || 'trip');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return DEFAULT_COVERS[hash % DEFAULT_COVERS.length];
}

export function rupeesToPaise(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return NaN;
    return Math.round(value * 100);
  }
  const cleaned = String(value ?? '').trim().replace(/,/g, '');
  if (!cleaned) return NaN;
  if (/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    const negative = cleaned.startsWith('-');
    const unsigned = negative ? cleaned.slice(1) : cleaned;
    const [whole, frac = ''] = unsigned.split('.');
    const paise = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
    return negative ? -paise : paise;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : NaN;
}

export function paiseToRupeesInput(paise) {
  const safe = Math.round(Number(paise) || 0);
  return (safe / 100).toFixed(safe % 100 === 0 ? 0 : 2);
}

export function formatINR(paise, { showPlus = false, alwaysDecimals = false } = {}) {
  const safe = Math.round(Number(paise) || 0);
  const abs = Math.abs(safe);
  const hasCents = abs % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: alwaysDecimals || hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs / 100);
  const sign = safe < 0 ? '-' : showPlus && safe > 0 ? '+' : '';
  return `${sign}₹${formatted}`;
}

export function formatDateShort(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimelineDateHeading(dateVal) {
  if (!dateVal) return 'Unknown date';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatTime12h(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

export function formatDateTimeShort(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return `${formatDateShort(d)} · ${formatTime12h(d)}`;
}

export function toDateInputValue(dateVal) {
  const d = dateVal ? new Date(dateVal) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toTimeInputValue(dateVal) {
  const d = dateVal ? new Date(dateVal) : new Date();
  if (Number.isNaN(d.getTime())) return '12:00';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function combineDateAndTimeISO(dateStr, timeStr) {
  if (!dateStr) return new Date().toISOString();
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '12:00').split(':').map(Number);
  const combined = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  return Number.isNaN(combined.getTime()) ? new Date().toISOString() : combined.toISOString();
}

export function computeTripStatus(startDate, endDate) {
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

/**
 * Exact integer paisa remainder-distribution split (mirrors backend calculation engine).
 */
export function splitAmountEqually(totalPaise, participantIds) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0 || !participantIds.length) {
    return {};
  }
  const count = participantIds.length;
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  const shares = {};
  participantIds.forEach((id, idx) => {
    shares[id] = base + (idx < remainder ? 1 : 0);
  });
  return shares;
}

export function calculateGstPaise(basePricePaise, gstRate) {
  if (!Number.isInteger(basePricePaise) || basePricePaise < 0) return 0;
  const rate = Number(gstRate) || 0;
  return Math.round((basePricePaise * rate) / 100);
}

export function splitItemWithGst(basePricePaise, gstRate, participantIds) {
  const gstPaise = calculateGstPaise(basePricePaise, gstRate);
  const itemTotalPaise = basePricePaise + gstPaise;
  const totalShares = splitAmountEqually(itemTotalPaise, participantIds);
  return { basePricePaise, gstPaise, itemTotalPaise, totalShares };
}
