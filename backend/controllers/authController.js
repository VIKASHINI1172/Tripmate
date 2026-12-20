import { User } from '../models/User.js';
import { Participant } from '../models/Participant.js';
import {
  clearSessionCookie,
  hashPassword,
  setSessionCookie,
  signAuthToken,
  verifyPassword,
} from '../utils/auth.js';
import {
  AppValidationError,
  sanitizeString,
  validateUpiId,
} from '../utils/validators.js';
import { ensureUserAccountId, generateUniqueAccountId } from '../utils/accountId.js';

function validateEmail(rawEmail) {
  const email = sanitizeString(rawEmail, {
    required: true,
    maxLength: 160,
    fieldName: 'Email',
  }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppValidationError('Please enter a valid email address.');
  }
  return email;
}

function serializeUser(user) {
  return {
    id: String(user._id),
    accountId: user.accountId || '',
    name: user.name,
    email: user.email,
    upiId: user.upiId || '',
    themePreference: user.themePreference === 'dark' ? 'dark' : 'light',
  };
}

export async function registerUser(req, res, next) {
  try {
    const name = sanitizeString(req.body.name, {
      required: true,
      maxLength: 80,
      fieldName: 'Full name',
    });
    const email = validateEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const confirmPassword =
      req.body.confirmPassword !== undefined ? String(req.body.confirmPassword) : password;
    const upiId = req.body.upiId ? validateUpiId(req.body.upiId) : '';

    if (password.length < 6) {
      throw new AppValidationError('Password must be at least 6 characters long.');
    }
    if (password !== confirmPassword) {
      throw new AppValidationError('Password and confirm password do not match.');
    }

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppValidationError('An account with this email already exists. Please sign in.', 409);
    }

    const { hash, salt, algo } = await hashPassword(password);
    const accountId = await generateUniqueAccountId();
    const user = await User.create({
      accountId,
      name,
      email,
      upiId,
      themePreference: req.body.themePreference === 'dark' ? 'dark' : 'light',
      passwordHash: hash,
      passwordSalt: salt,
      passwordAlgo: algo,
    });

    const token = signAuthToken(user);
    setSessionCookie(res, token);

    res.status(201).json({
      ok: true,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function loginUser(req, res, next) {
  try {
    const email = validateEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!password) {
      throw new AppValidationError('Password is required.');
    }

    const user = await User.findOne({ email }).select('+passwordHash +passwordSalt +passwordAlgo');
    const isValid = user ? await verifyPassword(password, user) : false;
    if (!user || !isValid) {
      throw new AppValidationError('Invalid email or password.', 401);
    }

    if (user.isActive === false) {
      throw new AppValidationError(
        'Your account has been disabled by an administrator. Please contact support if you believe this is a mistake.',
        403
      );
    }

    if (!user.accountId) {
      await ensureUserAccountId(user);
    }

    const token = signAuthToken(user);
    setSessionCookie(res, token);

    res.json({
      ok: true,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export function logoutUser(req, res) {
  clearSessionCookie(res);
  res.json({ ok: true, message: 'Signed out successfully.' });
}

export async function getCurrentUser(req, res, next) {
  try {
    const user = await User.findById(req.user.userId).lean();
    if (!user) {
      clearSessionCookie(res);
      return res.status(404).json({ ok: false, message: 'User account not found.' });
    }
    if (!user.accountId) {
      await ensureUserAccountId(user);
    }
    res.json({
      ok: true,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      clearSessionCookie(res);
      return res.status(404).json({ ok: false, message: 'User account not found.' });
    }

    const participantUpdates = {};
    if (req.body.name !== undefined) {
      const name = sanitizeString(req.body.name, {
        required: true,
        maxLength: 80,
        fieldName: 'Full name',
      });
      user.name = name;
      participantUpdates.name = name;
    }

    if (req.body.upiId !== undefined) {
      const upiId = validateUpiId(req.body.upiId);
      user.upiId = upiId;
      participantUpdates.upiId = upiId;
    }

    if (req.body.themePreference !== undefined) {
      if (req.body.themePreference !== 'light' && req.body.themePreference !== 'dark') {
        throw new AppValidationError('Theme preference must be "light" or "dark".');
      }
      user.themePreference = req.body.themePreference;
    }

    await user.save();

    // Sync profile name/UPI ID across any participant entries linked to this account
    if (Object.keys(participantUpdates).length > 0) {
      await Participant.updateMany(
        { userId: user._id },
        { $set: participantUpdates }
      );
    }

    if (!user.accountId) {
      await ensureUserAccountId(user);
    }

    res.json({
      ok: true,
      user: serializeUser(user),
    });
  } catch (err) {
    next(err);
  }
}
