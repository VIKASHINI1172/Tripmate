import { AdminAuditLog } from '../models/AdminAuditLog.js';

/**
 * Safely writes an administrative audit record without interrupting the primary request.
 */
export async function logAdminAction({
  admin,
  action,
  targetType = '',
  targetId = '',
  targetLabel = '',
  details,
}) {
  if (!admin?._id || !action || !details) return null;
  try {
    return await AdminAuditLog.create({
      adminId: admin._id,
      adminName: admin.name || 'Admin',
      adminEmail: admin.email || '',
      action: String(action).slice(0, 80),
      targetType: String(targetType || '').slice(0, 40),
      targetId: String(targetId || '').slice(0, 80),
      targetLabel: String(targetLabel || '').slice(0, 160),
      details: String(details).slice(0, 400),
    });
  } catch (err) {
    console.warn('[AdminAudit] Failed to record audit action:', err?.message || err);
    return null;
  }
}
