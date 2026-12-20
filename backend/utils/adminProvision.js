import { User } from '../models/User.js';
import { hashPassword, verifyPassword } from './auth.js';
import { ensureUserAccountId, generateUniqueAccountId } from './accountId.js';

/**
 * Provisions an administrator account strictly from server-side environment variables
 * (ADMIN_EMAIL and ADMIN_PASSWORD). Never hardcodes credentials or logs passwords.
 */
export async function provisionAdminFromEnv() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'TripMate Admin').trim().slice(0, 80) || 'TripMate Admin';

  if (!email || !password) {
    return { provisioned: false, reason: 'ADMIN_EMAIL or ADMIN_PASSWORD not configured.' };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.warn('[Admin] Skipped admin provisioning: ADMIN_EMAIL is not a valid email address.');
    return { provisioned: false, reason: 'Invalid ADMIN_EMAIL.' };
  }

  if (password.length < 6) {
    console.warn('[Admin] Skipped admin provisioning: ADMIN_PASSWORD must be at least 6 characters.');
    return { provisioned: false, reason: 'ADMIN_PASSWORD must be at least 6 characters.' };
  }

  const existing = await User.findOne({ email }).select('+passwordHash +passwordSalt +passwordAlgo');
  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }

    const passwordMatches = await verifyPassword(password, existing);
    if (!passwordMatches) {
      const { hash, salt, algo } = await hashPassword(password);
      existing.passwordHash = hash;
      existing.passwordSalt = salt;
      existing.passwordAlgo = algo;
      changed = true;
    }

    if (!existing.accountId) {
      await ensureUserAccountId(existing);
    }

    if (changed) {
      await existing.save();
      console.log('[Admin] Existing account synced with admin role and hashed credentials.');
    }
    return { provisioned: true, created: false, updated: changed, id: String(existing._id) };
  }

  const { hash, salt, algo } = await hashPassword(password);
  const accountId = await generateUniqueAccountId();
  const admin = await User.create({
    accountId,
    name,
    email,
    role: 'admin',
    passwordHash: hash,
    passwordSalt: salt,
    passwordAlgo: algo,
  });

  console.log('[Admin] Initial admin account provisioned from environment configuration.');
  return { provisioned: true, created: true, updated: false, id: String(admin._id) };
}
