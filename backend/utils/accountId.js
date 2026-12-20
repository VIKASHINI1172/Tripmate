import crypto from 'node:crypto';
import { User } from '../models/User.js';

const ACCOUNT_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACCOUNT_ID_REGEX = /^USR-[A-Z0-9]{6}$/;

/**
 * Generates a readable 6-character Account ID prefixed with "USR-"
 * (visually distinct from Trip Code "TM-XXXXXX").
 */
export function generateAccountIdCandidate() {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += ACCOUNT_ID_ALPHABET[crypto.randomInt(0, ACCOUNT_ID_ALPHABET.length)];
  }
  return `USR-${code}`;
}

export function normalizeAccountId(rawValue) {
  if (typeof rawValue !== 'string') return '';
  return rawValue.trim().toUpperCase();
}

export function isValidAccountId(value) {
  return ACCOUNT_ID_REGEX.test(normalizeAccountId(value));
}

export async function generateUniqueAccountId(maxAttempts = 12) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateAccountIdCandidate();
    const exists = await User.exists({ accountId: candidate });
    if (!exists) return candidate;
  }
  throw new Error('Unable to generate a unique Account ID. Please try again.');
}

/**
 * Lazily backfills an Account ID for existing user accounts created before
 * the Account ID feature existed. Safe to call on login, /me, or profile updates.
 */
export async function ensureUserAccountId(user) {
  if (!user || (user.accountId && ACCOUNT_ID_REGEX.test(user.accountId))) {
    return user?.accountId || '';
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = await generateUniqueAccountId();
    try {
      const updated = await User.findOneAndUpdate(
        {
          _id: user._id,
          $or: [{ accountId: { $exists: false } }, { accountId: null }, { accountId: '' }],
        },
        { $set: { accountId: candidate } },
        { new: true }
      ).lean();

      if (updated?.accountId) {
        user.accountId = updated.accountId;
        return updated.accountId;
      }

      const reloaded = await User.findById(user._id).select('accountId').lean();
      if (reloaded?.accountId) {
        user.accountId = reloaded.accountId;
        return reloaded.accountId;
      }
    } catch (err) {
      if (err?.code === 11000) continue;
      throw err;
    }
  }
  return user.accountId || '';
}
