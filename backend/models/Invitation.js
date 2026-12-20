import mongoose from 'mongoose';

export const INVITATION_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'];

const invitationSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: true,
      index: true,
    },
    inviterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    inviteeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    inviteeAccountId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      default: 'pending',
      index: true,
    },
    respondedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate pending invitations for the same trip and user even under concurrent requests
invitationSchema.index(
  { tripId: 1, inviteeId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
  }
);

invitationSchema.index({ inviteeId: 1, status: 1, createdAt: -1 });
invitationSchema.index({ tripId: 1, createdAt: -1 });

export const Invitation = mongoose.model('Invitation', invitationSchema);
