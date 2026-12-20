import mongoose from 'mongoose';

const repaymentTxSchema = new mongoose.Schema(
  {
    amountPaise: {
      type: Number,
      required: true,
      min: [1, 'Repayment amount must be greater than ₹0.00.'],
      validate: {
        validator: Number.isInteger,
        message: 'Repayment amount must be an integer in paise.',
      },
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    method: {
      type: String,
      enum: ['upi', 'cash', 'bank', 'other'],
      default: 'upi',
    },
    note: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
  },
  { _id: true }
);

const settlementSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Participant',
      required: true,
    },
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Participant',
      required: true,
    },
    originalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Original settlement amount must be an integer in paise.',
      },
    },
    amountPaidPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Amount paid must be an integer in paise.',
      },
    },
    remainingAmountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Remaining amount must be an integer in paise.',
      },
    },
    status: {
      type: String,
      enum: ['pending', 'partial', 'completed'],
      default: 'pending',
    },
    paymentDate: {
      type: Date,
      default: null,
    },
    transactions: {
      type: [repaymentTxSchema],
      default: [],
    },
    lastReminderSentAt: {
      type: Date,
      default: null,
    },
    reminderCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastReminderBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

settlementSchema.index({ tripId: 1, status: 1 });

export const Settlement = mongoose.model('Settlement', settlementSchema);
