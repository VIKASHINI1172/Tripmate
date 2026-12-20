import mongoose from 'mongoose';

const tripSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Trip name is required.'],
      trim: true,
      maxlength: [120, 'Trip name cannot exceed 120 characters.'],
    },
    destination: {
      type: String,
      required: [true, 'Destination is required.'],
      trim: true,
      maxlength: [120, 'Destination cannot exceed 120 characters.'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required.'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required.'],
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
      trim: true,
      maxlength: [8, 'Currency code cannot exceed 8 characters.'],
    },
    coverImage: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Cover image URL cannot exceed 500 characters.'],
    },
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Participant',
      },
    ],
    tripCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    timestamps: true,
  }
);

tripSchema.pre('validate', function validateDates() {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date cannot be earlier than start date.');
  }
});

export const Trip = mongoose.model('Trip', tripSchema);
