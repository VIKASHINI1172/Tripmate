import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      maxlength: [80, 'Name cannot exceed 80 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required.'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [160, 'Email cannot exceed 160 characters.'],
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    passwordSalt: {
      type: String,
      default: '',
      select: false,
    },
    passwordAlgo: {
      type: String,
      enum: ['bcrypt', 'scrypt'],
      default: 'bcrypt',
      select: false,
    },
    upiId: {
      type: String,
      default: '',
      trim: true,
      maxlength: [100, 'UPI ID cannot exceed 100 characters.'],
    },
    themePreference: {
      type: String,
      enum: ['light', 'dark'],
      default: 'light',
    },
    accountId: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
      match: [/^USR-[A-Z0-9]{6}$/, 'Account ID must match format USR-XXXXXX.'],
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    disabledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const User = mongoose.model('User', userSchema);
