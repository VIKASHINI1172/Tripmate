import mongoose from 'mongoose';
import { EXPENSE_CATEGORIES, SPLIT_METHODS } from '../utils/validators.js';

const itemParticipantShareSchema = new mongoose.Schema(
  {
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Participant',
      required: true,
    },
    basePaise: { type: Number, required: true, min: 0 },
    gstPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const itemizedLineSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Item name is required.'],
      trim: true,
      maxlength: 120,
    },
    basePricePaise: {
      type: Number,
      required: true,
      min: [1, 'Item price must be greater than 0.'],
    },
    gstRate: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    gstPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    itemTotalPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    assignedTo: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Participant',
        required: true,
      },
    ],
    shares: [itemParticipantShareSchema],
  },
  { _id: false }
);

const itemizedBillSchema = new mongoose.Schema(
  {
    items: {
      type: [itemizedLineSchema],
      default: [],
    },
    subtotalPaise: { type: Number, default: 0, min: 0 },
    totalGstPaise: { type: Number, default: 0, min: 0 },
    grandTotalPaise: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const expenseShareSchema = new mongoose.Schema(
  {
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Participant',
      required: true,
    },
    sharePaise: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: [true, 'Trip reference is required.'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Expense title is required.'],
      trim: true,
      maxlength: [140, 'Expense title cannot exceed 140 characters.'],
    },
    category: {
      type: String,
      required: [true, 'Expense category is required.'],
      enum: {
        values: EXPENSE_CATEGORIES,
        message: 'Invalid expense category.',
      },
    },
    amountPaise: {
      type: Number,
      required: [true, 'Amount in paise is required.'],
      min: [1, 'Expense amount must be greater than ₹0.00.'],
      validate: {
        validator: Number.isInteger,
        message: 'Amount must be stored as an integer in paise.',
      },
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Participant',
      required: [true, 'Payer is required.'],
    },
    participantsInvolved: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Participant',
        },
      ],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one participant must be involved in the expense.',
      },
    },
    splitMethod: {
      type: String,
      required: true,
      enum: SPLIT_METHODS,
      default: 'equal',
    },
    itemizedBill: {
      type: itemizedBillSchema,
      default: null,
    },
    participantShares: {
      type: [expenseShareSchema],
      default: [],
    },
    date: {
      type: Date,
      required: [true, 'Expense date is required.'],
      default: Date.now,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters.'],
    },
  },
  {
    timestamps: true,
  }
);

expenseSchema.index({ tripId: 1, date: -1 });

export const Expense = mongoose.model('Expense', expenseSchema);
