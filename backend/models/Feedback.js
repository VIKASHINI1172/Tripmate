import mongoose from 'mongoose';

export const FEEDBACK_CATEGORIES = [
  'Bug Report',
  'Feature Suggestion',
  'General Feedback',
  'Other',
];

export const FEEDBACK_STATUSES = ['New', 'Under Review', 'Resolved'];

const feedbackSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    submittedByName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    submittedByAccountId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 20,
    },
    category: {
      type: String,
      enum: FEEDBACK_CATEGORIES,
      required: true,
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2500,
    },
    status: {
      type: String,
      enum: FEEDBACK_STATUSES,
      default: 'New',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

feedbackSchema.index({ createdAt: -1 });
feedbackSchema.index({ status: 1, category: 1, createdAt: -1 });

export const Feedback = mongoose.model('Feedback', feedbackSchema);
