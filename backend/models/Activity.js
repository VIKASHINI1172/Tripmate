import mongoose from 'mongoose';

export const ACTIVITY_ACTIONS = [
  'trip_created',
  'trip_updated',
  'member_joined',
  'participant_added',
  'participant_updated',
  'participant_removed',
  'expense_added',
  'expense_updated',
  'expense_deleted',
  'itemized_bill_added',
  'itemized_bill_updated',
  'settlement_paid',
  'reminder_sent',
];

const activitySchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    action: {
      type: String,
      enum: ACTIVITY_ACTIONS,
      required: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    amountPaise: {
      type: Number,
      default: null,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

activitySchema.index({ tripId: 1, createdAt: -1 });

export const Activity = mongoose.model('Activity', activitySchema);
