import mongoose from 'mongoose';

let connectionState = {
  connected: false,
  error: null,
  hint: null,
  lastAttempt: null,
};

let pendingConnectionPromise = null;

function sanitizeMongoError(err) {
  const raw = String(err?.message || 'Unable to connect to MongoDB Atlas.');
  return raw.replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb$1://[redacted]');
}

function classifyMongoError(sanitizedMessage) {
  const lower = sanitizedMessage.toLowerCase();
  if (
    lower.includes('ssl alert number 80') ||
    lower.includes('tlsv1 alert internal error') ||
    lower.includes('ip that isn\'t whitelisted') ||
    lower.includes('whitelist')
  ) {
    return 'MongoDB Atlas rejected the TLS handshake. In Atlas → Security → Network Access, add 0.0.0.0/0 (Allow Access From Anywhere) so the cloud preview server IP can connect, then retry.';
  }
  if (lower.includes('authentication failed') || lower.includes('bad auth')) {
    return 'MongoDB Atlas rejected the username or password. Verify the credentials and URL-encoding in your MONGODB_URI secret.';
  }
  if (lower.includes('enotfound') || lower.includes('querysrv')) {
    return 'Could not resolve the MongoDB Atlas cluster hostname. Confirm the cluster address in MONGODB_URI and ensure the cluster is active (not paused).';
  }
  if (lower.includes('etimedout') || lower.includes('server selection timed out')) {
    return 'Timed out reaching MongoDB Atlas. Check that the cluster is running and Network Access allows this server.';
  }
  return null;
}

/**
 * Establishes and reuses a singleton connection to MongoDB Atlas via Mongoose.
 * Reads process.env.MONGODB_URI strictly on the server and avoids opening a new
 * connection per API request by checking readyState and sharing in-flight promises.
 */
export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    connectionState.connected = true;
    connectionState.error = null;
    connectionState.hint = null;
    return true;
  }

  if (pendingConnectionPromise) {
    return pendingConnectionPromise;
  }

  const uri = (process.env.MONGODB_URI || '').trim();
  connectionState.lastAttempt = new Date().toISOString();

  if (!uri) {
    connectionState = {
      connected: false,
      error: 'MONGODB_URI environment variable is not configured.',
      hint: 'Add your MongoDB Atlas connection string as a secret named MONGODB_URI and restart the server.',
      lastAttempt: connectionState.lastAttempt,
    };
    console.warn('[DB] MONGODB_URI is not set. Database-backed API endpoints will return 503.');
    return false;
  }

  if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    connectionState = {
      connected: false,
      error: 'MONGODB_URI must start with mongodb:// or mongodb+srv://.',
      hint: 'Check that the MONGODB_URI secret contains a complete MongoDB connection string.',
      lastAttempt: connectionState.lastAttempt,
    };
    console.error('[DB] Invalid MONGODB_URI scheme.');
    return false;
  }

  const dbName = (process.env.MONGODB_DB_NAME || 'tripmate').trim();

  pendingConnectionPromise = (async () => {
    try {
      mongoose.set('strictQuery', true);
      await mongoose.connect(uri, {
        dbName,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 45000,
        tls: uri.startsWith('mongodb+srv://') ? true : undefined,
      });

      connectionState = {
        connected: true,
        error: null,
        hint: null,
        lastAttempt: new Date().toISOString(),
      };
      console.log(`[DB] Connected to MongoDB Atlas (db: ${dbName}, pooled singleton).`);
      return true;
    } catch (err) {
      const safeErr = sanitizeMongoError(err);
      const hint = classifyMongoError(safeErr);
      connectionState = {
        connected: false,
        error: safeErr,
        hint,
        lastAttempt: connectionState.lastAttempt,
      };
      console.error('[DB] MongoDB Atlas connection failed:', safeErr);
      if (hint) {
        console.error('[DB] Diagnostic hint:', hint);
      }
      return false;
    } finally {
      pendingConnectionPromise = null;
    }
  })();

  return pendingConnectionPromise;
}

mongoose.connection.on('connected', () => {
  connectionState.connected = true;
  connectionState.error = null;
  connectionState.hint = null;
});

mongoose.connection.on('disconnected', () => {
  connectionState.connected = false;
});

mongoose.connection.on('error', (err) => {
  const safeErr = sanitizeMongoError(err);
  connectionState.connected = false;
  connectionState.error = safeErr;
  connectionState.hint = classifyMongoError(safeErr);
});

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseStatus() {
  return {
    connected: isDatabaseConnected(),
    readyState: mongoose.connection.readyState,
    uriConfigured: Boolean((process.env.MONGODB_URI || '').trim()),
    dbName: (process.env.MONGODB_DB_NAME || 'tripmate').trim(),
    error: connectionState.error,
    hint: connectionState.hint,
    lastAttempt: connectionState.lastAttempt,
  };
}
