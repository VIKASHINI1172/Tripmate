import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { AppValidationError } from './validators.js';

export const SESSION_COOKIE_NAME = 'tripmate_session';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const TOKEN_TTL_MS = TOKEN_TTL_SECONDS * 1000;
const BCRYPT_ROUNDS = 10;

// Server-side session signing secret with ephemeral random fallback
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret() {
  return (process.env.SESSION_SECRET || '').trim() || EPHEMERAL_FALLBACK_SECRET;
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    throw new AppValidationError('Password must be at least 6 characters long.');
  }
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  return { hash, salt: '', algo: 'bcrypt' };
}

export async function verifyPassword(password, userDoc) {
  if (!password || !userDoc?.passwordHash) return false;
  const storedHash = userDoc.passwordHash;
  const isBcryptHash = storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$');

  if (isBcryptHash || userDoc.passwordAlgo === 'bcrypt') {
    return bcrypt.compare(password, storedHash);
  }

  // Legacy scrypt fallback for accounts created prior to bcrypt migration
  if (!userDoc.passwordSalt) return false;
  const derived = crypto.scryptSync(password, userDoc.passwordSalt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signAuthToken(user) {
  const payload = {
    userId: String(user._id),
    email: user.email,
    name: user.name,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload.userId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Sets an HttpOnly; Secure; SameSite=None; Partitioned session cookie directly
 * via Set-Cookie so iframe preview environments and cross-refresh persistence work safely.
 */
export function setSessionCookie(res, token) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${TOKEN_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}
