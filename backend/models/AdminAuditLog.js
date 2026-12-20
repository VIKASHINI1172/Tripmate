import mongoose from 'mongoose';

const adminAuditLogSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    adminName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    adminEmail: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    targetType: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40,
    },
    targetId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    targetLabel: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    details: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
  },
  {
    timestamps: true,
  }
);

adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog = mongoose.model('AdminAuditLog', adminAuditLogSchema);
