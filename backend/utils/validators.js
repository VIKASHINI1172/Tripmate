import mongoose from 'mongoose';

export const EXPENSE_CATEGORIES = [
  'Food and restaurants',
  'Transportation',
  'Accommodation',
  'Shopping',
  'Activities',
  'Groceries',
  'Miscellaneous',
];

export const SPLIT_METHODS = ['equal', 'subset', 'itemized'];

export function isValidObjectId(value) {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
}

/**
 * Blocks NoSQL operator objects ($gt, $ne, etc.) and ensures plain trimmed strings.
 */
export function sanitizeString(value, { maxLength = 200, required = false, fieldName = 'Field' } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      throw new AppValidationError(`${fieldName} is required.`);
    }
    return '';
  }
  if (typeof value !== 'string') {
    throw new AppValidationError(`${fieldName} must be a valid text value.`);
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    throw new AppValidationError(`${fieldName} cannot be empty.`);
  }
  if (trimmed.length > maxLength) {
    throw new AppValidationError(`${fieldName} must be at most ${maxLength} characters.`);
  }
  return trimmed;
}

export function validateUpiId(upiId) {
  if (!upiId) return '';
  const cleaned = sanitizeString(upiId, { maxLength: 100, fieldName: 'UPI ID' });
  if (!cleaned) return '';
  if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(cleaned)) {
    throw new AppValidationError('Please enter a valid UPI ID (e.g. aarav@okaxis).');
  }
  return cleaned;
}

export function validatePositivePaise(value, fieldName = 'Amount') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppValidationError(`${fieldName} must be greater than ₹0.00.`);
  }
  return num;
}

export function validateNonNegativePaise(value, fieldName = 'Amount') {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new AppValidationError(`${fieldName} must be a non-negative integer in paise.`);
  }
  return num;
}

export function validateDate(value, fieldName = 'Date') {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new AppValidationError(`${fieldName} must be a valid date.`);
  }
  return d;
}

export function validateCoverImageUrl(rawUrl) {
  if (!rawUrl) return '';
  const url = sanitizeString(rawUrl, { maxLength: 500, fieldName: 'Cover image URL' });
  if (!url) return '';
  if (url.startsWith('/assets/images/')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new AppValidationError('Cover image URL must use https:// or http://.');
    }
    return parsed.href;
  } catch (err) {
    if (err instanceof AppValidationError) throw err;
    throw new AppValidationError('Please enter a valid cover image URL.');
  }
}

export class AppValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AppValidationError';
    this.statusCode = statusCode;
  }
}
