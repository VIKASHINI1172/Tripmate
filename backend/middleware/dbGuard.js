import { connectDatabase, getDatabaseStatus, isDatabaseConnected } from '../config/db.js';

/**
 * Ensures an active MongoDB Atlas connection is available before running DB queries.
 * Reuses the existing pooled connection when already connected, or attempts a single
 * shared connection if disconnected, returning 503 with safe diagnostics if unreachable.
 */
export async function requireDatabase(req, res, next) {
  if (isDatabaseConnected()) {
    return next();
  }

  const connected = await connectDatabase();
  if (connected && isDatabaseConnected()) {
    return next();
  }

  const status = getDatabaseStatus();
  return res.status(503).json({
    ok: false,
    code: 'DB_UNAVAILABLE',
    message:
      status.hint ||
      'MongoDB Atlas is not connected. Verify your MONGODB_URI secret and Atlas network access.',
    details: status.error || 'Database disconnected.',
  });
}
