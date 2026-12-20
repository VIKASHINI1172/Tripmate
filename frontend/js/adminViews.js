import { api } from './api.js';
import {
  escapeHtml,
  formatDateShort,
  formatDateTimeShort,
  formatINR,
} from './calculations.js';

export const FEEDBACK_CATEGORIES = [
  'Bug Report',
  'Feature Suggestion',
  'General Feedback',
  'Other',
];

export const FEEDBACK_STATUSES = ['New', 'Under Review', 'Resolved'];

const CHART_PALETTE = [
  '#174C3C',
  '#F58B45',
  '#26745B',
  '#F4D58D',
  '#239B75',
  '#4E8D7C',
  '#D95757',
];

const adminCharts = {};

export function destroyAdminCharts() {
  Object.keys(adminCharts).forEach((key) => {
    adminCharts[key]?.destroy();
    delete adminCharts[key];
  });
}

function getChartTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    textColor: isDark ? '#DCE7E2' : '#20352E',
    mutedColor: isDark ? '#9BB0A8' : '#586962',
    borderColor: isDark ? '#162520' : '#FFFFFF',
    gridColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(23, 76, 60, 0.08)',
  };
}

function fbStatusClass(status) {
  if (status === 'Resolved') return 'fb-status-resolved';
  if (status === 'Under Review') return 'fb-status-review';
  return 'fb-status-new';
}

function tripStatusClass(status) {
  if (status === 'ongoing') return 'trip-status-ongoing';
  if (status === 'upcoming') return 'trip-status-upcoming';
  return 'trip-status-completed';
}

function tripStatusLabel(status) {
  if (status === 'ongoing') return 'Ongoing';
  if (status === 'upcoming') return 'Upcoming';
  return 'Completed';
}

function sourceMeta(source) {
  switch (source) {
    case 'admin':
      return { icon: 'shield-check', label: 'Admin Action', cls: 'source-admin' };
    case 'registration':
      return { icon: 'user-plus', label: 'Registration', cls: 'source-registration' };
    case 'trip':
      return { icon: 'compass', label: 'Trip Created', cls: 'source-trip' };
    case 'feedback':
      return { icon: 'message-square', label: 'Feedback', cls: 'source-feedback' };
    default:
      return { icon: 'activity', label: 'Event', cls: 'source-default' };
  }
}

function formatActionTitle(raw) {
  return String(raw || 'event')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderLoadingBlock(rows = 3) {
  return `
    <div class="panel-card" style="padding:24px;">
      ${Array.from({ length: rows })
        .map(
          (_, i) =>
            `<div class="skeleton-block" style="width:${i % 2 === 0 ? '96%' : '74%'};margin-bottom:12px;"></div>`
        )
        .join('')}
    </div>`;
}

function renderPagination(pagination, dataAttr) {
  if (!pagination || pagination.pages <= 1) return '';
  const { page, pages, total } = pagination;
  return `
    <div class="admin-pagination">
      <span class="text-muted" style="font-size:13px;">Page ${page} of ${pages} · ${total} total</span>
      <div class="admin-pagination-btns">
        <button type="button" class="btn btn-outline btn-sm" ${dataAttr}="${page - 1}" ${
          page <= 1 ? 'disabled' : ''
        }>Previous</button>
        <button type="button" class="btn btn-outline btn-sm" ${dataAttr}="${page + 1}" ${
          page >= pages ? 'disabled' : ''
        }>Next</button>
      </div>
    </div>`;
}

/* =========================================================
   READ-ONLY / ACTION DETAIL MODALS
   ========================================================= */
export async function openAdminUserModal(userId, adminState, ctx, onRefresh) {
  ctx.openModal('User Profile Details', renderLoadingBlock(3));
  try {
    const res = await api.getAdminUserById(userId);
    const { user, trips = [] } = res;
    const isSelf = adminState.admin && String(adminState.admin.id) === String(user.id);
    const isAdminTarget = user.role === 'admin';
    const canToggle = !isSelf && !(isAdminTarget && user.isActive);

    const bodyHtml = `
      <div class="admin-detail-stack">
        <div class="reconciliation-box">
          <div class="reconciliation-row">
            <span>Full Name</span>
            <strong>${escapeHtml(user.name)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Email</span>
            <span>${escapeHtml(user.email)}</span>
          </div>
          <div class="reconciliation-row">
            <span>Account ID</span>
            <span class="mono-figure">${escapeHtml(user.accountId || '—')}</span>
          </div>
          <div class="reconciliation-row">
            <span>Role</span>
            <strong>${escapeHtml(user.role === 'admin' ? 'Administrator' : 'Member')}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Account Status</span>
            <strong class="${user.isActive ? 'admin-status-active' : 'admin-status-disabled'}">
              ${user.isActive ? 'Active' : 'Disabled'}
            </strong>
          </div>
          <div class="reconciliation-row">
            <span>Registered On</span>
            <span>${escapeHtml(formatDateTimeShort(user.createdAt))}</span>
          </div>
          <div class="reconciliation-row">
            <span>Feedback Submitted</span>
            <span class="mono-figure">${user.feedbackCount || 0}</span>
          </div>
          ${
            !user.isActive && user.disabledAt
              ? `<div class="reconciliation-row">
                   <span>Disabled On</span>
                   <span>${escapeHtml(formatDateTimeShort(user.disabledAt))}</span>
                 </div>`
              : ''
          }
        </div>

        <div>
          <div class="form-label" style="margin-bottom:8px;">Associated Trips (${trips.length})</div>
          ${
            trips.length === 0
              ? `<p class="text-muted" style="font-size:13px;">This user has not created or joined any trips yet.</p>`
              : `<div class="admin-modal-list">
                  ${trips
                    .map(
                      (t) => `
                    <div class="admin-modal-list-row">
                      <div>
                        <div style="font-weight:600;color:var(--heading-color);font-size:14px;">${escapeHtml(t.name)}</div>
                        <div class="list-row-meta">${escapeHtml(t.destination)} · <span class="mono-figure">${escapeHtml(t.tripCode)}</span> · ${t.isCreator ? 'Creator' : 'Participant'}</div>
                      </div>
                      <button type="button" class="btn btn-outline btn-sm admin-modal-open-trip" data-trip-id="${escapeHtml(t.id)}">
                        View Trip
                      </button>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div class="modal-actions" style="justify-content:space-between;">
          <div>
            ${
              canToggle
                ? `<button type="button" class="btn ${
                    user.isActive ? 'btn-danger-outline' : 'btn-secondary'
                  }" id="admin-toggle-user-status-btn">
                     <i data-lucide="${user.isActive ? 'user-x' : 'user-check'}"></i>
                     <span>${user.isActive ? 'Disable Account' : 'Reactivate Account'}</span>
                   </button>`
                : `<span class="text-muted" style="font-size:12px;">${
                    isSelf ? 'Your own admin account cannot be disabled.' : 'Admin accounts cannot be disabled here.'
                  }</span>`
            }
          </div>
          <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
        </div>
      </div>
    `;

    ctx.openModal('User Profile Details', bodyHtml);

    document.querySelectorAll('.admin-modal-open-trip').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAdminTripModal(btn.dataset.tripId, ctx);
      });
    });

    document.getElementById('admin-toggle-user-status-btn')?.addEventListener('click', () => {
      const nextActive = !user.isActive;
      ctx.openConfirmModal(
        nextActive ? 'Reactivate User Account' : 'Disable User Account',
        nextActive
          ? `Reactivate ${user.name}'s account (${user.email}) so they can sign in and access TripMate again?`
          : `Disable ${user.name}'s account (${user.email})? They will be blocked from signing in and using active sessions until reactivated.`,
        async () => {
          const updateRes = await api.updateAdminUserStatus(user.id, nextActive);
          ctx.showToast(
            updateRes.message ||
              `Account ${nextActive ? 'reactivated' : 'disabled'} successfully.`,
            'success'
          );
          if (typeof onRefresh === 'function') await onRefresh();
        }
      );
    });
  } catch (err) {
    ctx.openModal(
      'User Profile Details',
      `<p class="text-danger">${escapeHtml(err?.message || 'Unable to load user profile.')}</p>`
    );
  }
}

export async function openAdminTripModal(tripId, ctx) {
  ctx.openModal('Trip Details (Read-Only)', renderLoadingBlock(4));
  try {
    const res = await api.getAdminTripById(tripId);
    const { trip, participants = [], expenses = [], settlementSummary } = res;

    const bodyHtml = `
      <div class="admin-detail-stack">
        <div class="reconciliation-box">
          <div class="reconciliation-row">
            <span>Trip Name</span>
            <strong>${escapeHtml(trip.name)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Destination</span>
            <span>${escapeHtml(trip.destination)}</span>
          </div>
          <div class="reconciliation-row">
            <span>Trip Code</span>
            <span class="mono-figure">${escapeHtml(trip.tripCode)}</span>
          </div>
          <div class="reconciliation-row">
            <span>Creator</span>
            <span>${escapeHtml(trip.creatorName)}${
              trip.creatorAccountId
                ? ` (<span class="mono-figure">${escapeHtml(trip.creatorAccountId)}</span>)`
                : ''
            }</span>
          </div>
          <div class="reconciliation-row">
            <span>Dates</span>
            <span>${escapeHtml(formatDateShort(trip.startDate))} – ${escapeHtml(formatDateShort(trip.endDate))}</span>
          </div>
          <div class="reconciliation-row">
            <span>Status</span>
            <strong class="trip-status-text ${tripStatusClass(trip.status)}">${tripStatusLabel(trip.status)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Total Expenditure</span>
            <strong class="mono-figure">${formatINR(trip.totalExpenditurePaise)}</strong>
          </div>
        </div>

        <div>
          <div class="form-label" style="margin-bottom:8px;">Settlement Summary (Read-Only)</div>
          <div class="admin-mini-stats">
            <div>
              <span class="kpi-label">Pending</span>
              <strong class="mono-figure text-tangerine">${settlementSummary?.pendingCount || 0}</strong>
            </div>
            <div>
              <span class="kpi-label">Partial</span>
              <strong class="mono-figure">${settlementSummary?.partialCount || 0}</strong>
            </div>
            <div>
              <span class="kpi-label">Completed</span>
              <strong class="mono-figure text-success">${settlementSummary?.completedCount || 0}</strong>
            </div>
            <div>
              <span class="kpi-label">Settled</span>
              <strong class="mono-figure text-success">${formatINR(settlementSummary?.totalSettledPaise || 0)}</strong>
            </div>
            <div>
              <span class="kpi-label">Remaining</span>
              <strong class="mono-figure text-danger">${formatINR(settlementSummary?.totalRemainingPaise || 0)}</strong>
            </div>
          </div>
          ${
            settlementSummary?.items?.length
              ? `<div class="admin-modal-list" style="margin-top:8px;">
                  ${settlementSummary.items
                    .map(
                      (s) => `
                    <div class="admin-modal-list-row">
                      <span style="font-size:13px;">${escapeHtml(s.senderName)} → ${escapeHtml(s.receiverName)}</span>
                      <span class="mono-figure" style="font-size:13px;">
                        ${formatINR(s.remainingAmountPaise)} left ·
                        <strong class="${
                          s.status === 'completed'
                            ? 'text-success'
                            : s.status === 'partial'
                            ? 'text-tangerine'
                            : 'text-danger'
                        }">${escapeHtml(s.status)}</strong>
                      </span>
                    </div>`
                    )
                    .join('')}
                </div>`
              : `<p class="text-muted" style="font-size:13px;margin-top:6px;">No settlement records recorded for this trip.</p>`
          }
        </div>

        <div>
          <div class="form-label" style="margin-bottom:8px;">Participants (${participants.length})</div>
          <div class="admin-chip-wrap">
            ${participants
              .map(
                (p) =>
                  `<span class="admin-plain-tag">${escapeHtml(p.name)}${
                    p.hasAccount ? ' · Linked' : ''
                  }</span>`
              )
              .join('') || '<span class="text-muted" style="font-size:13px;">No participants</span>'}
          </div>
        </div>

        <div>
          <div class="form-label" style="margin-bottom:8px;">Recorded Expenses (${expenses.length})</div>
          ${
            expenses.length === 0
              ? `<p class="text-muted" style="font-size:13px;">No expenses recorded for this trip yet.</p>`
              : `<div class="admin-modal-list">
                  ${expenses
                    .slice(0, 25)
                    .map(
                      (e) => `
                    <div class="admin-modal-list-row">
                      <div>
                        <div style="font-weight:600;font-size:13px;color:var(--heading-color);">${escapeHtml(e.title)}</div>
                        <div class="list-row-meta">${escapeHtml(e.category)} · Paid by ${escapeHtml(e.payerName)} · ${escapeHtml(formatDateShort(e.date))}</div>
                      </div>
                      <strong class="mono-figure" style="font-size:13px;">${formatINR(e.amountPaise)}</strong>
                    </div>`
                    )
                    .join('')}
                  ${
                    expenses.length > 25
                      ? `<p class="text-muted" style="font-size:12px;padding:6px 0;">Showing latest 25 of ${expenses.length} expenses.</p>`
                      : ''
                  }
                </div>`
          }
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
        </div>
      </div>
    `;

    ctx.openModal('Trip Details (Read-Only)', bodyHtml);
  } catch (err) {
    ctx.openModal(
      'Trip Details (Read-Only)',
      `<p class="text-danger">${escapeHtml(err?.message || 'Unable to load trip details.')}</p>`
    );
  }
}

export async function openAdminExpenseModal(expenseId, ctx) {
  ctx.openModal('Expense Details (Read-Only)', renderLoadingBlock(4));
  try {
    const res = await api.getAdminExpenseById(expenseId);
    const e = res.expense;
    const itemBill = e.itemizedBill;

    const bodyHtml = `
      <div class="admin-detail-stack">
        <div class="reconciliation-box">
          <div class="reconciliation-row">
            <span>Title</span>
            <strong>${escapeHtml(e.title)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Amount</span>
            <strong class="mono-figure">${formatINR(e.amountPaise)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Category</span>
            <span>${escapeHtml(e.category)}</span>
          </div>
          <div class="reconciliation-row">
            <span>Split Method</span>
            <span>${escapeHtml(formatActionTitle(e.splitMethod))}</span>
          </div>
          <div class="reconciliation-row">
            <span>Paid By</span>
            <strong>${escapeHtml(e.payerName)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Trip</span>
            <span>${escapeHtml(e.trip?.name || 'Deleted Trip')}${
              e.trip?.tripCode ? ` (<span class="mono-figure">${escapeHtml(e.trip.tripCode)}</span>)` : ''
            }</span>
          </div>
          <div class="reconciliation-row">
            <span>Expense Date</span>
            <span>${escapeHtml(formatDateTimeShort(e.date))}</span>
          </div>
        </div>

        ${
          e.description
            ? `<div>
                 <div class="form-label" style="margin-bottom:6px;">Notes / Description</div>
                 <div class="reminder-preview-box">${escapeHtml(e.description)}</div>
               </div>`
            : ''
        }

        <div>
          <div class="form-label" style="margin-bottom:8px;">Participant Shares (${e.participantShares?.length || e.participants?.length || 0})</div>
          ${
            e.participantShares?.length
              ? `<div class="admin-modal-list">
                   ${e.participantShares
                     .map(
                       (s) => `
                     <div class="admin-modal-list-row">
                       <span>${escapeHtml(s.name)}</span>
                       <strong class="mono-figure">${formatINR(s.sharePaise)}</strong>
                     </div>`
                     )
                     .join('')}
                 </div>`
              : `<div class="admin-chip-wrap">${(e.participants || [])
                  .map((name) => `<span class="admin-plain-tag">${escapeHtml(name)}</span>`)
                  .join('')}</div>`
          }
        </div>

        ${
          e.splitMethod === 'itemized' && itemBill?.items?.length
            ? `<div>
                 <div class="form-label" style="margin-bottom:8px;">Itemized GST Breakdown</div>
                 <div style="overflow-x:auto;">
                   <table class="data-table">
                     <thead>
                       <tr>
                         <th>Item</th>
                         <th class="num-col">Base</th>
                         <th class="num-col">GST</th>
                         <th class="num-col">Total</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${itemBill.items
                         .map(
                           (item) => `
                         <tr>
                           <td>
                             <div style="font-weight:600;">${escapeHtml(item.name)}</div>
                             <div class="list-row-meta">${item.assignedTo?.length || 0} participant(s) · ${item.gstRate}% GST</div>
                           </td>
                           <td class="num-col mono-figure">${formatINR(item.basePricePaise)}</td>
                           <td class="num-col mono-figure">${formatINR(item.gstPaise)}</td>
                           <td class="num-col mono-figure" style="font-weight:600;">${formatINR(item.itemTotalPaise)}</td>
                         </tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>
                 <div class="reconciliation-box" style="margin-top:10px;">
                   <div class="reconciliation-row"><span>Subtotal</span><span class="mono-figure">${formatINR(itemBill.subtotalPaise)}</span></div>
                   <div class="reconciliation-row"><span>Total GST</span><span class="mono-figure">${formatINR(itemBill.totalGstPaise)}</span></div>
                   <div class="reconciliation-row"><strong>Grand Total</strong><strong class="mono-figure">${formatINR(itemBill.grandTotalPaise)}</strong></div>
                 </div>
               </div>`
            : ''
        }

        <div class="modal-actions" style="justify-content:space-between;">
          <div>
            ${
              e.trip?.id
                ? `<button type="button" class="btn btn-outline" id="admin-expense-open-trip-btn">
                     <i data-lucide="compass"></i>
                     <span>Open Trip Details</span>
                   </button>`
                : ''
            }
          </div>
          <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
        </div>
      </div>
    `;

    ctx.openModal('Expense Details (Read-Only)', bodyHtml);

    document.getElementById('admin-expense-open-trip-btn')?.addEventListener('click', () => {
      if (e.trip?.id) openAdminTripModal(e.trip.id, ctx);
    });
  } catch (err) {
    ctx.openModal(
      'Expense Details (Read-Only)',
      `<p class="text-danger">${escapeHtml(err?.message || 'Unable to load expense details.')}</p>`
    );
  }
}

export function openAdminFeedbackModal(item, ctx, onUpdated) {
  const bodyHtml = `
    <div class="admin-detail-stack">
      <div class="reconciliation-box">
        <div class="reconciliation-row">
          <span>Category</span>
          <strong>${escapeHtml(item.category)}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Submitted By</span>
          <strong>${escapeHtml(item.submittedByName)}${
            item.submittedByAccountId
              ? ` (<span class="mono-figure">${escapeHtml(item.submittedByAccountId)}</span>)`
              : ''
          }</strong>
        </div>
        <div class="reconciliation-row">
          <span>Submitted On</span>
          <span>${escapeHtml(formatDateTimeShort(item.createdAt))}</span>
        </div>
        <div class="reconciliation-row">
          <span>Current Status</span>
          <strong class="fb-status-text ${fbStatusClass(item.status)}">${escapeHtml(item.status)}</strong>
        </div>
      </div>

      <div>
        <div class="form-label" style="margin-bottom:6px;">Subject</div>
        <div style="font-weight:700;font-size:15px;color:var(--heading-color);">${escapeHtml(item.subject)}</div>
      </div>

      <div>
        <div class="form-label" style="margin-bottom:6px;">Feedback Message</div>
        <div class="reminder-preview-box">${escapeHtml(item.description)}</div>
      </div>

      <div class="form-field">
        <label class="form-label" for="admin-status-select">Update Status</label>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <select id="admin-status-select" class="form-select" style="max-width:220px;">
            ${FEEDBACK_STATUSES.map(
              (s) =>
                `<option value="${escapeHtml(s)}" ${item.status === s ? 'selected' : ''}>${escapeHtml(s)}</option>`
            ).join('')}
          </select>
          <button type="button" class="btn btn-primary" id="admin-save-status-btn">Save Status</button>
        </div>
      </div>
    </div>
  `;

  ctx.openModal('Feedback Submission Details', bodyHtml);

  document.getElementById('admin-save-status-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('admin-save-status-btn');
    const newStatus = document.getElementById('admin-status-select')?.value;
    if (!newStatus) return;

    if (btn) btn.disabled = true;
    try {
      const res = await api.updateFeedbackStatus(item.id, newStatus);
      ctx.showToast(res.message || `Status updated to "${newStatus}".`, 'success');
      ctx.closeModal();
      if (typeof onUpdated === 'function') await onUpdated();
    } catch (err) {
      if (btn) btn.disabled = false;
      ctx.showToast(err?.message || 'Unable to update status.', 'error');
    }
  });
}

/* =========================================================
   1. OVERVIEW VIEW
   ========================================================= */
export function renderAdminOverviewSection(container, adminState, helpers) {
  const data = adminState.overviewData;
  if (adminState.loadingSection && !data) {
    container.innerHTML = renderLoadingBlock(5);
    return;
  }
  if (!data) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="layout-dashboard"></i>
        <h3>Unable to load overview</h3>
        <p>Click Refresh to retry loading platform metrics from MongoDB Atlas.</p>
      </div>`;
    return;
  }

  const s = data.stats || {};
  const recentUsers = data.recentUsers || [];
  const recentTrips = data.recentTrips || [];
  const recentExpenses = data.recentExpenses || [];
  const recentFeedback = data.recentFeedback || [];
  const activity = data.activity || [];

  container.innerHTML = `
    <div class="admin-kpi-grid-6">
      <div class="kpi-card">
        <span class="kpi-label">Registered Users</span>
        <span class="kpi-value">${s.totalUsers ?? 0}</span>
        <span class="kpi-subtext">Total member accounts</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Trips Created</span>
        <span class="kpi-value">${s.totalTrips ?? 0}</span>
        <span class="kpi-subtext">All time on platform</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Active Trips</span>
        <span class="kpi-value text-success">${s.activeTrips ?? 0}</span>
        <span class="kpi-subtext">Ongoing right now</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Expenses Recorded</span>
        <span class="kpi-value">${s.totalExpenses ?? 0}</span>
        <span class="kpi-subtext">Across all trips</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Total Expenditure</span>
        <span class="kpi-value">${formatINR(s.totalExpenditurePaise || 0)}</span>
        <span class="kpi-subtext">Persisted records</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Pending Feedback</span>
        <span class="kpi-value text-tangerine">${s.pendingFeedback ?? 0}</span>
        <span class="kpi-subtext">${s.newFeedback ?? 0} unreviewed new</span>
      </div>
    </div>

    <div class="admin-recent-grid">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Recently Registered Users</h2>
            <p class="panel-subtitle">Latest member sign-ups</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-admin-go="users">View All</button>
        </div>
        ${
          recentUsers.length === 0
            ? `<p class="text-muted" style="font-size:13px;">No registered users yet.</p>`
            : `<div class="admin-compact-list">
                 ${recentUsers
                   .map(
                     (u) => `
                   <button type="button" class="admin-compact-row" data-open-user="${escapeHtml(u.id)}">
                     <div>
                       <div class="admin-compact-title">${escapeHtml(u.name)}</div>
                       <div class="list-row-meta"><span class="mono-figure">${escapeHtml(u.accountId || '—')}</span> · ${escapeHtml(u.email)}</div>
                     </div>
                     <span class="${u.isActive ? 'admin-status-active' : 'admin-status-disabled'}" style="font-size:12px;font-weight:700;">
                       ${u.isActive ? 'Active' : 'Disabled'}
                     </span>
                   </button>`
                   )
                   .join('')}
               </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Recently Created Trips</h2>
            <p class="panel-subtitle">Newest group trips</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-admin-go="trips">View All</button>
        </div>
        ${
          recentTrips.length === 0
            ? `<p class="text-muted" style="font-size:13px;">No trips created yet.</p>`
            : `<div class="admin-compact-list">
                 ${recentTrips
                   .map(
                     (t) => `
                   <button type="button" class="admin-compact-row" data-open-trip="${escapeHtml(t.id)}">
                     <div>
                       <div class="admin-compact-title">${escapeHtml(t.name)}</div>
                       <div class="list-row-meta">${escapeHtml(t.destination)} · <span class="mono-figure">${escapeHtml(t.tripCode)}</span> · ${t.participantCount} people</div>
                     </div>
                     <strong class="mono-figure" style="font-size:13px;">${formatINR(t.totalExpenditurePaise)}</strong>
                   </button>`
                   )
                   .join('')}
               </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Recently Added Expenses</h2>
            <p class="panel-subtitle">Latest platform entries</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-admin-go="expenses">View All</button>
        </div>
        ${
          recentExpenses.length === 0
            ? `<p class="text-muted" style="font-size:13px;">No expenses recorded yet.</p>`
            : `<div class="admin-compact-list">
                 ${recentExpenses
                   .map(
                     (e) => `
                   <button type="button" class="admin-compact-row" data-open-expense="${escapeHtml(e.id)}">
                     <div>
                       <div class="admin-compact-title">${escapeHtml(e.title)}</div>
                       <div class="list-row-meta">${escapeHtml(e.tripName)} · Paid by ${escapeHtml(e.payerName)}</div>
                     </div>
                     <strong class="mono-figure" style="font-size:13px;">${formatINR(e.amountPaise)}</strong>
                   </button>`
                   )
                   .join('')}
               </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Latest Feedback Submissions</h2>
            <p class="panel-subtitle">Newest user reports &amp; ideas</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-admin-go="feedback">View All</button>
        </div>
        ${
          recentFeedback.length === 0
            ? `<p class="text-muted" style="font-size:13px;">No feedback submissions yet.</p>`
            : `<div class="admin-compact-list">
                 ${recentFeedback
                   .map(
                     (f) => `
                   <button type="button" class="admin-compact-row" data-admin-go="feedback">
                     <div>
                       <div class="admin-compact-title">${escapeHtml(f.subject)}</div>
                       <div class="list-row-meta">${escapeHtml(f.category)} · ${escapeHtml(f.submittedByName)}</div>
                     </div>
                     <span class="fb-status-text ${fbStatusClass(f.status)}">${escapeHtml(f.status)}</span>
                   </button>`
                   )
                   .join('')}
               </div>`
        }
      </div>
    </div>

    <div class="panel-card" style="margin-top:20px;">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Platform Activity Feed</h2>
          <p class="panel-subtitle">Recent registrations, trips, feedback, and administrator actions</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-admin-go="activity">Full Log</button>
      </div>
      ${
        activity.length === 0
          ? `<p class="text-muted" style="font-size:13px;">No recent activity recorded yet.</p>`
          : `<div class="activity-list">
               ${activity
                 .map((item) => {
                   const meta = sourceMeta(item.source);
                   return `
                     <div class="activity-row">
                       <div class="activity-icon"><i data-lucide="${meta.icon}"></i></div>
                       <div class="activity-content">
                         <div class="activity-message">
                           <span class="admin-source-tag ${meta.cls}">${escapeHtml(meta.label)}</span>
                           ${escapeHtml(item.message)}
                         </div>
                         <div class="activity-time">${escapeHtml(formatDateTimeShort(item.timestamp))}</div>
                       </div>
                     </div>`;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;

  container.querySelectorAll('[data-admin-go]').forEach((el) => {
    el.addEventListener('click', () => helpers.switchSection(el.dataset.adminGo));
  });
  container.querySelectorAll('[data-open-user]').forEach((el) => {
    el.addEventListener('click', () =>
      openAdminUserModal(el.dataset.openUser, adminState, helpers.ctx, helpers.refreshSection)
    );
  });
  container.querySelectorAll('[data-open-trip]').forEach((el) => {
    el.addEventListener('click', () => openAdminTripModal(el.dataset.openTrip, helpers.ctx));
  });
  container.querySelectorAll('[data-open-expense]').forEach((el) => {
    el.addEventListener('click', () => openAdminExpenseModal(el.dataset.openExpense, helpers.ctx));
  });
}

/* =========================================================
   2. USER MANAGEMENT VIEW
   ========================================================= */
export function renderAdminUsersSection(container, adminState, helpers) {
  const { users, pagination, filters } = adminState.usersState;

  container.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <div class="admin-filter-toolbar admin-filter-3">
        <div class="input-with-icon">
          <i data-lucide="search" class="input-lead-icon"></i>
          <input id="admin-users-search" class="form-input" type="search" placeholder="Search by name, email, or Account ID (USR-...)..." value="${escapeHtml(filters.q)}" />
        </div>
        <select id="admin-users-status" class="form-select" aria-label="Filter users by status">
          <option value="all" ${filters.status === 'all' ? 'selected' : ''}>All Statuses</option>
          <option value="active" ${filters.status === 'active' ? 'selected' : ''}>Active</option>
          <option value="disabled" ${filters.status === 'disabled' ? 'selected' : ''}>Disabled</option>
        </select>
        <button type="button" class="btn btn-outline" id="admin-users-refresh">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Registered Users (${pagination?.total ?? users.length})</h2>
          <p class="panel-subtitle">View profiles, associated trips, and manage account access</p>
        </div>
      </div>

      ${
        adminState.loadingSection
          ? renderLoadingBlock(4)
          : users.length === 0
          ? `<div class="empty-state" style="border:none;">
               <i data-lucide="users"></i>
               <h3>No users found</h3>
               <p>No accounts match your current search or filter.</p>
             </div>`
          : `<div style="overflow-x:auto;">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Name</th>
                     <th>Email</th>
                     <th>Account ID</th>
                     <th>Registered</th>
                     <th class="num-col">Trips</th>
                     <th>Status</th>
                     <th class="num-col">Action</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${users
                     .map(
                       (u) => `
                     <tr>
                       <td style="font-weight:600;">
                         ${escapeHtml(u.name)}
                         ${u.role === 'admin' ? `<span class="admin-role-note">Admin</span>` : ''}
                       </td>
                       <td class="text-muted">${escapeHtml(u.email)}</td>
                       <td class="mono-figure">${escapeHtml(u.accountId || '—')}</td>
                       <td class="text-muted" style="white-space:nowrap;">${escapeHtml(formatDateShort(u.createdAt))}</td>
                       <td class="num-col mono-figure">${u.tripsCount ?? 0}</td>
                       <td>
                         <span class="${u.isActive ? 'admin-status-active' : 'admin-status-disabled'}" style="font-size:12px;font-weight:700;">
                           ${u.isActive ? 'Active' : 'Disabled'}
                         </span>
                       </td>
                       <td class="num-col">
                         <button type="button" class="btn btn-outline btn-sm admin-view-user-btn" data-id="${escapeHtml(u.id)}">View</button>
                       </td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>
             ${renderPagination(pagination, 'data-users-page')}`
      }
    </div>
  `;

  let timer = null;
  document.getElementById('admin-users-search')?.addEventListener('input', (e) => {
    adminState.usersState.filters.q = e.target.value;
    adminState.usersState.filters.page = 1;
    clearTimeout(timer);
    timer = setTimeout(() => helpers.loadSection('users'), 260);
  });

  document.getElementById('admin-users-status')?.addEventListener('change', (e) => {
    adminState.usersState.filters.status = e.target.value;
    adminState.usersState.filters.page = 1;
    helpers.loadSection('users');
  });

  document.getElementById('admin-users-refresh')?.addEventListener('click', () => {
    helpers.loadSection('users');
  });

  container.querySelectorAll('.admin-view-user-btn').forEach((btn) => {
    btn.addEventListener('click', () =>
      openAdminUserModal(btn.dataset.id, adminState, helpers.ctx, () => helpers.loadSection('users'))
    );
  });

  container.querySelectorAll('[data-users-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = Number(btn.dataset.usersPage);
      if (next >= 1) {
        adminState.usersState.filters.page = next;
        helpers.loadSection('users');
      }
    });
  });
}

/* =========================================================
   3. TRIP MANAGEMENT VIEW (Read-Only)
   ========================================================= */
export function renderAdminTripsSection(container, adminState, helpers) {
  const { trips, pagination, filters } = adminState.tripsState;

  container.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <div class="admin-filter-toolbar admin-filter-3">
        <div class="input-with-icon">
          <i data-lucide="search" class="input-lead-icon"></i>
          <input id="admin-trips-search" class="form-input" type="search" placeholder="Search by trip name, destination, or Trip Code (TM-...)..." value="${escapeHtml(filters.q)}" />
        </div>
        <select id="admin-trips-status" class="form-select" aria-label="Filter trips by status">
          <option value="all" ${filters.status === 'all' ? 'selected' : ''}>All Statuses</option>
          <option value="ongoing" ${filters.status === 'ongoing' ? 'selected' : ''}>Ongoing</option>
          <option value="upcoming" ${filters.status === 'upcoming' ? 'selected' : ''}>Upcoming</option>
          <option value="completed" ${filters.status === 'completed' ? 'selected' : ''}>Completed</option>
        </select>
        <button type="button" class="btn btn-outline" id="admin-trips-refresh">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">All Trips (${pagination?.total ?? trips.length})</h2>
          <p class="panel-subtitle">Read-only overview of trips, participants, expenditure, and settlement status</p>
        </div>
      </div>

      ${
        adminState.loadingSection
          ? renderLoadingBlock(4)
          : trips.length === 0
          ? `<div class="empty-state" style="border:none;">
               <i data-lucide="compass"></i>
               <h3>No trips found</h3>
               <p>No trips match your current search or status filter.</p>
             </div>`
          : `<div style="overflow-x:auto;">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Trip</th>
                     <th>Trip Code</th>
                     <th>Creator</th>
                     <th class="num-col">People</th>
                     <th class="num-col">Expenditure</th>
                     <th>Dates</th>
                     <th>Status</th>
                     <th class="num-col">Action</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${trips
                     .map(
                       (t) => `
                     <tr>
                       <td>
                         <div style="font-weight:600;">${escapeHtml(t.name)}</div>
                         <div class="list-row-meta">${escapeHtml(t.destination)}</div>
                       </td>
                       <td class="mono-figure">${escapeHtml(t.tripCode)}</td>
                       <td>${escapeHtml(t.creatorName)}</td>
                       <td class="num-col mono-figure">${t.participantCount}</td>
                       <td class="num-col mono-figure" style="font-weight:600;">${formatINR(t.totalExpenditurePaise)}</td>
                       <td class="text-muted" style="white-space:nowrap;font-size:12px;">
                         ${escapeHtml(formatDateShort(t.startDate))} – ${escapeHtml(formatDateShort(t.endDate))}
                       </td>
                       <td><span class="trip-status-text ${tripStatusClass(t.status)}">${tripStatusLabel(t.status)}</span></td>
                       <td class="num-col">
                         <button type="button" class="btn btn-outline btn-sm admin-view-trip-btn" data-id="${escapeHtml(t.id)}">View</button>
                       </td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>
             ${renderPagination(pagination, 'data-trips-page')}`
      }
    </div>
  `;

  let timer = null;
  document.getElementById('admin-trips-search')?.addEventListener('input', (e) => {
    adminState.tripsState.filters.q = e.target.value;
    adminState.tripsState.filters.page = 1;
    clearTimeout(timer);
    timer = setTimeout(() => helpers.loadSection('trips'), 260);
  });

  document.getElementById('admin-trips-status')?.addEventListener('change', (e) => {
    adminState.tripsState.filters.status = e.target.value;
    adminState.tripsState.filters.page = 1;
    helpers.loadSection('trips');
  });

  document.getElementById('admin-trips-refresh')?.addEventListener('click', () => {
    helpers.loadSection('trips');
  });

  container.querySelectorAll('.admin-view-trip-btn').forEach((btn) => {
    btn.addEventListener('click', () => openAdminTripModal(btn.dataset.id, helpers.ctx));
  });

  container.querySelectorAll('[data-trips-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = Number(btn.dataset.tripsPage);
      if (next >= 1) {
        adminState.tripsState.filters.page = next;
        helpers.loadSection('trips');
      }
    });
  });
}

/* =========================================================
   4. EXPENSE MANAGEMENT VIEW (Read-Only)
   ========================================================= */
export function renderAdminExpensesSection(container, adminState, helpers) {
  const { expenses, pagination, filters, trips, categories } = adminState.expensesState;

  container.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <div class="admin-expense-filters">
        <div class="input-with-icon">
          <i data-lucide="search" class="input-lead-icon"></i>
          <input id="admin-exp-search" class="form-input" type="search" placeholder="Search expense title, notes, or category..." value="${escapeHtml(filters.q)}" />
        </div>
        <select id="admin-exp-trip" class="form-select" aria-label="Filter by trip">
          <option value="all" ${filters.tripId === 'all' ? 'selected' : ''}>All Trips</option>
          ${(trips || [])
            .map(
              (t) =>
                `<option value="${escapeHtml(t.id)}" ${filters.tripId === t.id ? 'selected' : ''}>${escapeHtml(t.name)} (${escapeHtml(t.tripCode)})</option>`
            )
            .join('')}
        </select>
        <select id="admin-exp-category" class="form-select" aria-label="Filter by category">
          <option value="all" ${filters.category === 'all' ? 'selected' : ''}>All Categories</option>
          ${(categories || [])
            .map(
              (c) =>
                `<option value="${escapeHtml(c)}" ${filters.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
            )
            .join('')}
        </select>
        <input id="admin-exp-start" class="form-input" type="date" aria-label="Start date" value="${escapeHtml(filters.startDate)}" />
        <input id="admin-exp-end" class="form-input" type="date" aria-label="End date" value="${escapeHtml(filters.endDate)}" />
        <button type="button" class="btn btn-outline" id="admin-exp-refresh">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Recorded Expenses (${pagination?.total ?? expenses.length})</h2>
          <p class="panel-subtitle">Read-only ledger across all trips (financial records cannot be altered here)</p>
        </div>
      </div>

      ${
        adminState.loadingSection
          ? renderLoadingBlock(4)
          : expenses.length === 0
          ? `<div class="empty-state" style="border:none;">
               <i data-lucide="receipt"></i>
               <h3>No expenses found</h3>
               <p>No expenses match your current filters.</p>
             </div>`
          : `<div style="overflow-x:auto;">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Description</th>
                     <th class="num-col">Amount</th>
                     <th>Payer</th>
                     <th>Trip</th>
                     <th>Category</th>
                     <th>Date</th>
                     <th class="num-col">Sharing</th>
                     <th class="num-col">Action</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${expenses
                     .map(
                       (e) => `
                     <tr>
                       <td style="font-weight:600;max-width:220px;">
                         ${escapeHtml(e.title)}
                         ${e.splitMethod === 'itemized' ? `<div class="list-row-meta">Itemized GST</div>` : ''}
                       </td>
                       <td class="num-col mono-figure" style="font-weight:700;">${formatINR(e.amountPaise)}</td>
                       <td>${escapeHtml(e.payerName)}</td>
                       <td>
                         <div>${escapeHtml(e.tripName)}</div>
                         ${e.tripCode ? `<div class="list-row-meta mono-figure">${escapeHtml(e.tripCode)}</div>` : ''}
                       </td>
                       <td class="text-muted">${escapeHtml(e.category)}</td>
                       <td class="text-muted" style="white-space:nowrap;">${escapeHtml(formatDateShort(e.date))}</td>
                       <td class="num-col mono-figure">${e.participants?.length || 0}</td>
                       <td class="num-col">
                         <button type="button" class="btn btn-outline btn-sm admin-view-exp-btn" data-id="${escapeHtml(e.id)}">View</button>
                       </td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>
             ${renderPagination(pagination, 'data-expenses-page')}`
      }
    </div>
  `;

  let timer = null;
  document.getElementById('admin-exp-search')?.addEventListener('input', (e) => {
    adminState.expensesState.filters.q = e.target.value;
    adminState.expensesState.filters.page = 1;
    clearTimeout(timer);
    timer = setTimeout(() => helpers.loadSection('expenses'), 260);
  });

  ['admin-exp-trip', 'admin-exp-category', 'admin-exp-start', 'admin-exp-end'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      if (id === 'admin-exp-trip') adminState.expensesState.filters.tripId = e.target.value;
      if (id === 'admin-exp-category') adminState.expensesState.filters.category = e.target.value;
      if (id === 'admin-exp-start') adminState.expensesState.filters.startDate = e.target.value;
      if (id === 'admin-exp-end') adminState.expensesState.filters.endDate = e.target.value;
      adminState.expensesState.filters.page = 1;
      helpers.loadSection('expenses');
    });
  });

  document.getElementById('admin-exp-refresh')?.addEventListener('click', () => {
    helpers.loadSection('expenses');
  });

  container.querySelectorAll('.admin-view-exp-btn').forEach((btn) => {
    btn.addEventListener('click', () => openAdminExpenseModal(btn.dataset.id, helpers.ctx));
  });

  container.querySelectorAll('[data-expenses-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = Number(btn.dataset.expensesPage);
      if (next >= 1) {
        adminState.expensesState.filters.page = next;
        helpers.loadSection('expenses');
      }
    });
  });
}

/* =========================================================
   5. FEEDBACK MANAGEMENT VIEW (Preserved)
   ========================================================= */
export function renderAdminFeedbackSection(container, adminState, helpers) {
  const { overview, list, filters } = adminState.feedbackState;

  container.innerHTML = `
    <div class="kpi-grid-4">
      <div class="kpi-card">
        <span class="kpi-label">Total Feedback</span>
        <span class="kpi-value">${overview.total}</span>
        <span class="kpi-subtext">All submissions</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">New</span>
        <span class="kpi-value text-tangerine">${overview.newCount}</span>
        <span class="kpi-subtext">Unreviewed submissions</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Under Review</span>
        <span class="kpi-value">${overview.underReviewCount}</span>
        <span class="kpi-subtext">Being evaluated</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Resolved</span>
        <span class="kpi-value text-success">${overview.resolvedCount}</span>
        <span class="kpi-subtext">Completed &amp; closed</span>
      </div>
    </div>

    <div class="panel-card" style="margin-bottom:20px;">
      <div class="admin-filter-toolbar">
        <div class="input-with-icon">
          <i data-lucide="search" class="input-lead-icon"></i>
          <input id="admin-search-input" class="form-input" type="search" placeholder="Search by subject, user name, or Account ID..." value="${escapeHtml(filters.q)}" />
        </div>

        <select id="admin-category-filter" class="form-select" aria-label="Filter by category">
          <option value="all" ${filters.category === 'all' ? 'selected' : ''}>All Categories</option>
          ${FEEDBACK_CATEGORIES.map(
            (c) =>
              `<option value="${escapeHtml(c)}" ${filters.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
          ).join('')}
        </select>

        <select id="admin-status-filter" class="form-select" aria-label="Filter by status">
          <option value="all" ${filters.status === 'all' ? 'selected' : ''}>All Statuses</option>
          ${FEEDBACK_STATUSES.map(
            (s) =>
              `<option value="${escapeHtml(s)}" ${filters.status === s ? 'selected' : ''}>${escapeHtml(s)}</option>`
          ).join('')}
        </select>

        <button type="button" class="btn btn-outline" id="admin-refresh-btn">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Feedback Submissions (${list.length})</h2>
          <p class="panel-subtitle">Click View to read full details or update a submission’s status</p>
        </div>
      </div>

      ${
        adminState.loadingSection
          ? renderLoadingBlock(4)
          : list.length === 0
          ? `<div class="empty-state" style="border:none;padding:36px 20px;">
               <i data-lucide="inbox"></i>
               <h3>No feedback found</h3>
               <p>No submissions match your current filters.</p>
             </div>`
          : `<div style="overflow-x:auto;">
               <table class="data-table">
                 <thead>
                   <tr>
                     <th>Subject</th>
                     <th>Category</th>
                     <th>Submitted By</th>
                     <th>Date</th>
                     <th>Status</th>
                     <th class="num-col">Action</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${list
                     .map(
                       (item) => `
                     <tr>
                       <td style="font-weight:600;max-width:280px;">${escapeHtml(item.subject)}</td>
                       <td>${escapeHtml(item.category)}</td>
                       <td>
                         <div>${escapeHtml(item.submittedByName)}</div>
                         ${
                           item.submittedByAccountId
                             ? `<div class="list-row-meta mono-figure">${escapeHtml(item.submittedByAccountId)}</div>`
                             : ''
                         }
                       </td>
                       <td class="text-muted" style="white-space:nowrap;">${escapeHtml(formatDateTimeShort(item.createdAt))}</td>
                       <td>
                         <span class="fb-status-text ${fbStatusClass(item.status)}">${escapeHtml(item.status)}</span>
                       </td>
                       <td class="num-col">
                         <button type="button" class="btn btn-outline btn-sm admin-view-fb-btn" data-id="${escapeHtml(item.id)}">
                           View
                         </button>
                       </td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>`
      }
    </div>
  `;

  let searchTimer = null;
  document.getElementById('admin-search-input')?.addEventListener('input', (e) => {
    adminState.feedbackState.filters.q = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => helpers.loadSection('feedback'), 260);
  });

  document.getElementById('admin-category-filter')?.addEventListener('change', (e) => {
    adminState.feedbackState.filters.category = e.target.value;
    helpers.loadSection('feedback');
  });

  document.getElementById('admin-status-filter')?.addEventListener('change', (e) => {
    adminState.feedbackState.filters.status = e.target.value;
    helpers.loadSection('feedback');
  });

  document.getElementById('admin-refresh-btn')?.addEventListener('click', () => {
    helpers.loadSection('feedback');
  });

  container.querySelectorAll('.admin-view-fb-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = list.find((f) => f.id === btn.dataset.id);
      if (target) {
        openAdminFeedbackModal(target, helpers.ctx, () => helpers.loadSection('feedback'));
      }
    });
  });
}

/* =========================================================
   6. PLATFORM ANALYTICS VIEW (Chart.js)
   ========================================================= */
function renderChartEmpty(text) {
  return `<div class="empty-state" style="border:none;padding:42px 16px;"><p>${escapeHtml(text)}</p></div>`;
}

export function renderAdminAnalyticsSection(container, adminState, helpers) {
  const { data, range } = adminState.analyticsState;

  container.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
        <div>
          <h2 class="panel-title">Platform Analytics</h2>
          <p class="panel-subtitle">Aggregated directly from live MongoDB Atlas collections</p>
        </div>
        <div class="admin-range-group" role="group" aria-label="Analytics date range">
          ${[
            ['30d', 'Last 30 Days'],
            ['90d', 'Last 90 Days'],
            ['12m', '12 Months'],
            ['all', 'All Time'],
          ]
            .map(
              ([val, label]) =>
                `<button type="button" class="btn btn-sm ${
                  range === val ? 'btn-primary' : 'btn-outline'
                }" data-analytics-range="${val}">${label}</button>`
            )
            .join('')}
        </div>
      </div>
    </div>

    ${
      adminState.loadingSection && !data
        ? renderLoadingBlock(6)
        : !data
        ? renderChartEmpty('Unable to load platform analytics right now.')
        : `
        <div class="kpi-grid-4">
          <div class="kpi-card">
            <span class="kpi-label">Selected Range Spend</span>
            <span class="kpi-value">${formatINR(data.summary?.rangeExpenditurePaise || 0)}</span>
            <span class="kpi-subtext">${data.summary?.rangeExpensesCount || 0} expense(s)</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">All-Time Platform Spend</span>
            <span class="kpi-value">${formatINR(data.summary?.allTimeExpenditurePaise || 0)}</span>
            <span class="kpi-subtext">${data.summary?.allTimeExpensesCount || 0} total expense(s)</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Top Destination</span>
            <span class="kpi-value" style="font-size:20px;">${escapeHtml(data.topDestinations?.[0]?.destination || '—')}</span>
            <span class="kpi-subtext">${data.topDestinations?.[0]?.count || 0} trip(s)</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Top Expense Category</span>
            <span class="kpi-value" style="font-size:18px;">${escapeHtml(data.expenseCategoryDistribution?.[0]?.category || '—')}</span>
            <span class="kpi-subtext">${formatINR(data.expenseCategoryDistribution?.[0]?.amountPaise || 0)}</span>
          </div>
        </div>

        <div class="admin-chart-grid">
          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">User Registrations Over Time</h3></div>
            ${
              data.registrationsOverTime?.length
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-registrations"></canvas></div>`
                : renderChartEmpty('No user registrations in this date range.')
            }
          </div>

          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">Trips Created Over Time</h3></div>
            ${
              data.tripsOverTime?.length
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-trips"></canvas></div>`
                : renderChartEmpty('No trips created in this date range.')
            }
          </div>

          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">Expenses &amp; Expenditure Over Time</h3></div>
            ${
              data.expensesOverTime?.length
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-expenses"></canvas></div>`
                : renderChartEmpty('No expenses recorded in this date range.')
            }
          </div>

          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">Most Selected Destinations</h3></div>
            ${
              data.topDestinations?.length
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-destinations"></canvas></div>`
                : renderChartEmpty('No destination data in this date range.')
            }
          </div>

          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">Expense Category Distribution</h3></div>
            ${
              data.expenseCategoryDistribution?.length
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-exp-cats"></canvas></div>`
                : renderChartEmpty('No categorized expenses in this date range.')
            }
          </div>

          <div class="panel-card admin-chart-card">
            <div class="panel-header"><h3 class="panel-title">Feedback Category Distribution</h3></div>
            ${
              (data.feedbackCategoryDistribution || []).some((f) => f.count > 0)
                ? `<div class="chart-wrapper-tall"><canvas id="admin-chart-fb-cats"></canvas></div>`
                : renderChartEmpty('No feedback submissions in this date range.')
            }
          </div>
        </div>`
    }
  `;

  container.querySelectorAll('[data-analytics-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      adminState.analyticsState.range = btn.dataset.analyticsRange;
      helpers.loadSection('analytics');
    });
  });

  if (data) {
    renderAdminAnalyticsCharts(data);
  }
}

export function renderAdminAnalyticsCharts(data) {
  destroyAdminCharts();
  if (!window.Chart || !data) return;
  const theme = getChartTheme();

  const regCanvas = document.getElementById('admin-chart-registrations');
  if (regCanvas && data.registrationsOverTime?.length) {
    adminCharts.registrations = new window.Chart(regCanvas, {
      type: 'line',
      data: {
        labels: data.registrationsOverTime.map((r) => r.label),
        datasets: [
          {
            label: 'New Users',
            data: data.registrationsOverTime.map((r) => r.count),
            borderColor: '#174C3C',
            backgroundColor: 'rgba(23, 76, 60, 0.16)',
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: theme.textColor } } },
        scales: {
          x: { ticks: { color: theme.mutedColor }, grid: { color: theme.gridColor } },
          y: { beginAtZero: true, ticks: { precision: 0, color: theme.mutedColor }, grid: { color: theme.gridColor } },
        },
      },
    });
  }

  const tripsCanvas = document.getElementById('admin-chart-trips');
  if (tripsCanvas && data.tripsOverTime?.length) {
    adminCharts.trips = new window.Chart(tripsCanvas, {
      type: 'bar',
      data: {
        labels: data.tripsOverTime.map((r) => r.label),
        datasets: [
          {
            label: 'Trips Created',
            data: data.tripsOverTime.map((r) => r.count),
            backgroundColor: '#26745B',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: theme.textColor } } },
        scales: {
          x: { ticks: { color: theme.mutedColor }, grid: { color: theme.gridColor } },
          y: { beginAtZero: true, ticks: { precision: 0, color: theme.mutedColor }, grid: { color: theme.gridColor } },
        },
      },
    });
  }

  const expCanvas = document.getElementById('admin-chart-expenses');
  if (expCanvas && data.expensesOverTime?.length) {
    adminCharts.expenses = new window.Chart(expCanvas, {
      type: 'bar',
      data: {
        labels: data.expensesOverTime.map((r) => r.label),
        datasets: [
          {
            label: 'Expenditure (₹)',
            data: data.expensesOverTime.map((r) => (r.amountPaise || 0) / 100),
            backgroundColor: '#F58B45',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: theme.textColor } },
          tooltip: {
            callbacks: {
              label(ctx) {
                const pt = data.expensesOverTime[ctx.dataIndex];
                return ` ${formatINR(pt?.amountPaise || 0)} (${pt?.count || 0} expenses)`;
              },
            },
          },
        },
        scales: {
          x: { ticks: { color: theme.mutedColor }, grid: { color: theme.gridColor } },
          y: { beginAtZero: true, ticks: { color: theme.mutedColor }, grid: { color: theme.gridColor } },
        },
      },
    });
  }

  const destCanvas = document.getElementById('admin-chart-destinations');
  if (destCanvas && data.topDestinations?.length) {
    adminCharts.destinations = new window.Chart(destCanvas, {
      type: 'bar',
      data: {
        labels: data.topDestinations.map((r) => r.destination),
        datasets: [
          {
            label: 'Trips',
            data: data.topDestinations.map((r) => r.count),
            backgroundColor: '#239B75',
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0, color: theme.mutedColor }, grid: { color: theme.gridColor } },
          y: { ticks: { color: theme.textColor }, grid: { display: false } },
        },
      },
    });
  }

  const expCatCanvas = document.getElementById('admin-chart-exp-cats');
  if (expCatCanvas && data.expenseCategoryDistribution?.length) {
    adminCharts.expCats = new window.Chart(expCatCanvas, {
      type: 'doughnut',
      data: {
        labels: data.expenseCategoryDistribution.map((c) => c.category),
        datasets: [
          {
            data: data.expenseCategoryDistribution.map((c) => (c.amountPaise || 0) / 100),
            backgroundColor: data.expenseCategoryDistribution.map(
              (_, i) => CHART_PALETTE[i % CHART_PALETTE.length]
            ),
            borderColor: theme.borderColor,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: { position: 'bottom', labels: { color: theme.textColor, boxWidth: 12 } },
          tooltip: {
            callbacks: {
              label(ctx) {
                const item = data.expenseCategoryDistribution[ctx.dataIndex];
                return ` ${item.category}: ${formatINR(item.amountPaise)} (${item.count})`;
              },
            },
          },
        },
      },
    });
  }

  const fbCatCanvas = document.getElementById('admin-chart-fb-cats');
  if (fbCatCanvas && (data.feedbackCategoryDistribution || []).some((f) => f.count > 0)) {
    adminCharts.fbCats = new window.Chart(fbCatCanvas, {
      type: 'bar',
      data: {
        labels: data.feedbackCategoryDistribution.map((f) => f.category),
        datasets: [
          {
            label: 'Submissions',
            data: data.feedbackCategoryDistribution.map((f) => f.count),
            backgroundColor: CHART_PALETTE,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: theme.mutedColor }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { precision: 0, color: theme.mutedColor }, grid: { color: theme.gridColor } },
        },
      },
    });
  }
}

/* =========================================================
   7. ACTIVITY & AUDIT LOGS VIEW
   ========================================================= */
export function renderAdminActivitySection(container, adminState, helpers) {
  const { logs, pagination, filters } = adminState.activityState;

  container.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <div class="admin-filter-toolbar admin-filter-2">
        <div class="admin-range-group" role="group" aria-label="Filter activity source">
          ${[
            ['all', 'All Events'],
            ['admin', 'Admin Actions'],
            ['registration', 'Registrations'],
            ['trip', 'Trips'],
            ['feedback', 'Feedback'],
          ]
            .map(
              ([val, label]) =>
                `<button type="button" class="btn btn-sm ${
                  filters.type === val ? 'btn-primary' : 'btn-outline'
                }" data-activity-type="${val}">${label}</button>`
            )
            .join('')}
        </div>
        <button type="button" class="btn btn-outline" id="admin-activity-refresh">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Activity &amp; Audit Logs (${pagination?.total ?? logs.length})</h2>
          <p class="panel-subtitle">Chronological record of administrator actions and key platform events</p>
        </div>
      </div>

      ${
        adminState.loadingSection
          ? renderLoadingBlock(5)
          : logs.length === 0
          ? `<div class="empty-state" style="border:none;">
               <i data-lucide="scroll-text"></i>
               <h3>No activity recorded</h3>
               <p>No log entries match your current filter.</p>
             </div>`
          : `<div class="activity-list">
               ${logs
                 .map((item) => {
                   const meta = sourceMeta(item.source);
                   return `
                     <div class="activity-row">
                       <div class="activity-icon"><i data-lucide="${meta.icon}"></i></div>
                       <div class="activity-content">
                         <div class="activity-message">
                           <span class="admin-source-tag ${meta.cls}">${escapeHtml(meta.label)}</span>
                           <strong>${escapeHtml(formatActionTitle(item.action))}</strong>
                           ${item.actorName ? ` · ${escapeHtml(item.actorName)}` : ''}
                         </div>
                         <div style="font-size:13px;color:var(--text-primary);margin-top:3px;">${escapeHtml(item.details)}</div>
                         <div class="activity-time">${escapeHtml(formatDateTimeShort(item.timestamp))}${
                           item.targetLabel ? ` · Target: ${escapeHtml(item.targetLabel)}` : ''
                         }</div>
                       </div>
                     </div>`;
                 })
                 .join('')}
             </div>
             ${renderPagination(pagination, 'data-activity-page')}`
      }
    </div>
  `;

  container.querySelectorAll('[data-activity-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      adminState.activityState.filters.type = btn.dataset.activityType;
      adminState.activityState.filters.page = 1;
      helpers.loadSection('activity');
    });
  });

  document.getElementById('admin-activity-refresh')?.addEventListener('click', () => {
    helpers.loadSection('activity');
  });

  container.querySelectorAll('[data-activity-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = Number(btn.dataset.activityPage);
      if (next >= 1) {
        adminState.activityState.filters.page = next;
        helpers.loadSection('activity');
      }
    });
  });
}

/* =========================================================
   8. ADMIN PROFILE & SETTINGS VIEW
   ========================================================= */
export function renderAdminSettingsSection(container, adminState, helpers) {
  const admin = adminState.admin || {};

  container.innerHTML = `
    <div class="profile-container" style="margin:0;max-width:860px;">
      <div class="profile-header-card">
        <div class="profile-identity">
          <div class="profile-avatar">AD</div>
          <div>
            <div class="profile-name">${escapeHtml(admin.name || 'Administrator')}</div>
            <div class="profile-email">${escapeHtml(admin.email || '')}</div>
          </div>
        </div>
        <div class="account-id-box" style="padding:10px 14px;">
          <div class="account-id-meta">
            <span class="account-id-label">Admin Account ID</span>
            <span class="mono-figure" style="font-weight:700;color:var(--heading-color);">${escapeHtml(admin.accountId || '—')}</span>
          </div>
        </div>
      </div>

      <div class="profile-settings-grid">
        <div class="panel-card">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Profile Details</h2>
              <p class="panel-subtitle">Update your administrator display name</p>
            </div>
          </div>
          <form id="admin-profile-form" class="auth-form">
            <div class="form-field">
              <label class="form-label" for="admin-settings-name">Display Name</label>
              <input id="admin-settings-name" class="form-input" type="text" maxlength="80" required value="${escapeHtml(admin.name || '')}" />
            </div>
            <div class="form-field">
              <label class="form-label">Administrator Email</label>
              <input class="form-input" type="email" value="${escapeHtml(admin.email || '')}" disabled />
            </div>
            <button type="submit" class="btn btn-primary" id="admin-save-profile-btn">Save Profile</button>
          </form>
        </div>

        <div class="panel-card">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Change Password</h2>
              <p class="panel-subtitle">Minimum 8 characters · stored securely hashed</p>
            </div>
          </div>
          <form id="admin-password-form" class="auth-form">
            <div class="form-field">
              <label class="form-label" for="admin-curr-pw">Current Password</label>
              <input id="admin-curr-pw" class="form-input" type="password" required autocomplete="current-password" />
            </div>
            <div class="form-field">
              <label class="form-label" for="admin-new-pw">New Password</label>
              <input id="admin-new-pw" class="form-input" type="password" required minlength="8" autocomplete="new-password" />
            </div>
            <div class="form-field">
              <label class="form-label" for="admin-confirm-pw">Confirm New Password</label>
              <input id="admin-confirm-pw" class="form-input" type="password" required minlength="8" autocomplete="new-password" />
            </div>
            <button type="submit" class="btn btn-secondary" id="admin-save-pw-btn">Update Password</button>
          </form>
        </div>
      </div>

      <div class="panel-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
          <div>
            <h3 class="panel-title">Session Controls</h3>
            <p class="panel-subtitle">Sign out of your TripMate Administrator session on this device</p>
          </div>
          <button type="button" class="btn btn-danger-outline" id="admin-settings-logout-btn">
            <i data-lucide="log-out"></i>
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('admin-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('admin-save-profile-btn');
    const name = document.getElementById('admin-settings-name')?.value.trim() || '';
    if (!name) return;
    if (btn) btn.disabled = true;
    try {
      const res = await api.updateAdminProfile({ name });
      adminState.admin = res.admin;
      helpers.ctx.showToast(res.message || 'Admin profile updated.', 'success');
      helpers.renderShell();
    } catch (err) {
      helpers.ctx.showToast(err?.message || 'Unable to update profile.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('admin-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('admin-save-pw-btn');
    const currentPassword = document.getElementById('admin-curr-pw')?.value || '';
    const newPassword = document.getElementById('admin-new-pw')?.value || '';
    const confirmPassword = document.getElementById('admin-confirm-pw')?.value || '';

    if (newPassword !== confirmPassword) {
      helpers.ctx.showToast('New password and confirmation do not match.', 'error');
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const res = await api.changeAdminPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      helpers.ctx.showToast(res.message || 'Password updated successfully.', 'success');
      e.target.reset();
    } catch (err) {
      helpers.ctx.showToast(err?.message || 'Unable to change password.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('admin-settings-logout-btn')?.addEventListener('click', () => {
    helpers.logout();
  });
}
