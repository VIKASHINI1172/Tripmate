import mongoose from 'mongoose';

const participantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Participant name is required.'],
      trim: true,
      maxlength: [80, 'Participant name cannot exceed 80 characters.'],
    },
    upiId: {
      type: String,
      default: '',
      trim: true,
      maxlength: [100, 'UPI ID cannot exceed 100 characters.'],
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: [true, 'Associated trip is required.'],
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

participantSchema.index({ tripId: 1, name: 1 });

export const Participant = mongoose.model('Participant', participantSchema);
