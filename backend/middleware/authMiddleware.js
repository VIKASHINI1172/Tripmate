import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { SESSION_COOKIE_NAME, verifyAuthToken } from '../utils/auth.js';
import { AppValidationError, isValidObjectId } from '../utils/validators.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isSameOriginRequest(req) {
  const requestedWith = String(req.headers['x-requested-with'] || '').trim();
  if (requestedWith === 'XMLHttpRequest') {
    return true;
  }

  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const expectedHost = forwardedHost || req.headers.host || '';
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

export async function requireAuth(req, res, next) {
  let token = null;
  let usedCookie = false;

  const authHeader = req.headers.authorization || '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (bearerMatch) {
    token = bearerMatch[1].trim();
  } else if (req.cookies && req.cookies[SESSION_COOKIE_NAME]) {
    token = String(req.cookies[SESSION_COOKIE_NAME]);
    usedCookie = true;
  }

  if (!token) {
    return res.status(401).json({
      ok: false,
      code: 'AUTH_REQUIRED',
      message: 'Please sign in to access trips and expenses.',
    });
  }

  if (usedCookie && MUTATING_METHODS.has(req.method) && !isSameOriginRequest(req)) {
    return res.status(403).json({
      ok: false,
      code: 'CSRF_REJECTED',
      message: 'Cross-site request blocked. Please retry from the Tripmate app.',
    });
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    return res.status(401).json({
      ok: false,
      code: 'AUTH_INVALID',
      message: 'Your session has expired or is invalid. Please sign in again.',
    });
  }

  try {
    if (isValidObjectId(String(payload.userId))) {
      const account = await User.findById(payload.userId).select('isActive').lean();
      if (account && account.isActive === false) {
        return res.status(403).json({
          ok: false,
          code: 'ACCOUNT_DISABLED',
          message: 'Your account has been disabled by an administrator.',
        });
      }
    }
  } catch (err) {
    return next(err);
  }

  req.user = payload;
  return next();
}

/**
 * Verifies the authenticated user owns or is a collaborating member of the requested trip.
 */
export async function assertTripAccess(tripId, userId) {
  if (!isValidObjectId(String(tripId))) {
    throw new AppValidationError('Invalid trip ID.');
  }

  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new AppValidationError('Trip not found.', 404);
  }

  const uid = String(userId);
  const isOwner = trip.createdBy && String(trip.createdBy) === uid;
  const isMember = Array.isArray(trip.members) && trip.members.some((m) => String(m) === uid);

  if (!isOwner && !isMember) {
    throw new AppValidationError('You do not have permission to access this trip.', 403);
  }

  return trip;
}

/**
 * Verifies the authenticated account currently holds the "admin" role in MongoDB.
 * Always reads the live database record so forged or stale tokens can never grant admin access.
 */
export async function requireAdmin(req, res, next) {
  try {
    if (!req.user?.userId || !isValidObjectId(String(req.user.userId))) {
      return res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        message: 'Administrator sign-in is required.',
      });
    }

    const user = await User.findById(req.user.userId)
      .select('_id name email accountId role isActive')
      .lean();

    if (!user) {
      return res.status(401).json({
        ok: false,
        code: 'AUTH_INVALID',
        message: 'Your session is no longer valid. Please sign in again.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({
        ok: false,
        code: 'ACCOUNT_DISABLED',
        message: 'This administrator account has been disabled.',
      });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_REQUIRED',
        message: 'Access denied. Administrator privileges are required.',
      });
    }

    req.adminUser = user;
    return next();
  } catch (err) {
    return next(err);
  }
}
