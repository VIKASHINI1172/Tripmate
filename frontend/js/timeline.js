import { api } from './api.js';
import {
  escapeHtml,
  formatDateTimeShort,
  formatINR,
  formatTime12h,
  formatTimelineDateHeading,
  getCategoryMeta,
  toDateInputValue,
} from './calculations.js';
import { openExpenseModal } from './expenses.js';

let timelineOrder = 'asc';

export function renderTimelineGroupsHtml(expenses = [], { limit = 0, order = 'asc' } = {}) {
  if (!expenses.length) {
    return `
      <div class="empty-state" style="border:none;">
        <i data-lucide="clock"></i>
        <h3>No trip timeline entries yet</h3>
        <p>Add expenses with dates and times to build a chronological story of your trip.</p>
      </div>`;
  }

  let list = [...expenses].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  if (order === 'desc') {
    list.reverse();
  }

  if (limit > 0 && list.length > limit) {
    // For preview, take the latest `limit` items sorted chronologically
    const latest = [...expenses]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit)
      .reverse();
    list = latest;
  }

  const groups = new Map();
  for (const exp of list) {
    const key = toDateInputValue(exp.date);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        heading: formatTimelineDateHeading(exp.date),
        totalPaise: 0,
        items: [],
      });
    }
    const group = groups.get(key);
    group.totalPaise += Number(exp.amountPaise) || 0;
    group.items.push(exp);
  }

  return `
    <div class="timeline-groups">
      ${Array.from(groups.values())
        .map(
          (group) => `
        <div class="timeline-day-group">
          <div class="timeline-day-heading">
            <span>${escapeHtml(group.heading)}</span>
            <span class="timeline-day-total">${formatINR(group.totalPaise)}</span>
          </div>
          <div class="timeline-list">
            ${group.items
              .map((exp) => {
                const meta = getCategoryMeta(exp.category);
                const timeStr = formatTime12h(exp.date) || '—';
                const payerName = exp.paidBy?.name || 'Friend';
                const involvedNames = (exp.participantsInvolved || [])
                  .map((p) => p?.name)
                  .filter(Boolean);
                const involvedText =
                  involvedNames.length > 0
                    ? involvedNames.length <= 3
                      ? involvedNames.join(', ')
                      : `${involvedNames.slice(0, 3).join(', ')} +${involvedNames.length - 3}`
                    : 'Group';
                const splitTag =
                  exp.splitMethod === 'itemized'
                    ? 'Itemized GST'
                    : exp.splitMethod === 'subset'
                    ? 'Selected split'
                    : 'Equal split';

                return `
                  <button type="button" class="timeline-entry" data-expense-id="${escapeHtml(exp._id)}">
                    <span class="timeline-time">${escapeHtml(timeStr)}</span>
                    <span class="timeline-icon-box tone-${escapeHtml(meta.tone)}" aria-hidden="true">
                      <i data-lucide="${escapeHtml(meta.icon)}"></i>
                    </span>
                    <span class="timeline-body">
                      <span class="timeline-title">${escapeHtml(exp.title)}</span>
                      <span class="timeline-meta">
                        ${escapeHtml(exp.category)} · Paid by ${escapeHtml(payerName)} · ${escapeHtml(splitTag)} (${escapeHtml(involvedText)})
                      </span>
                    </span>
                    <span class="timeline-amount">${formatINR(exp.amountPaise)}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

export function openExpenseDetailModal(ctx, expense) {
  if (!expense) return;
  const meta = getCategoryMeta(expense.category);
  const payerName = expense.paidBy?.name || 'Friend';
  const involved = (expense.participantsInvolved || [])
    .map((p) => escapeHtml(p?.name || 'Friend'))
    .join(', ');
  const splitLabel =
    expense.splitMethod === 'itemized'
      ? 'Itemized Restaurant Bill (with GST)'
      : expense.splitMethod === 'subset'
      ? 'Subset Split (Selected Participants)'
      : 'Equal Split (All Participants)';

  const sharesHtml = (expense.participantShares || [])
    .map(
      (s) => `
      <div class="reconciliation-row">
        <span>${escapeHtml(s.participantId?.name || 'Friend')}</span>
        <span class="mono-figure">${formatINR(s.sharePaise)}</span>
      </div>`
    )
    .join('');

  let itemizedHtml = '';
  if (expense.splitMethod === 'itemized' && expense.itemizedBill?.items?.length) {
    const itemsRows = expense.itemizedBill.items
      .map((item) => {
        const assigned = (item.assignedTo || [])
          .map((p) => escapeHtml(p?.name || 'Friend'))
          .join(', ');
        return `
          <tr>
            <td><strong>${escapeHtml(item.name)}</strong><div class="list-row-meta">${assigned || '—'}</div></td>
            <td class="num-col mono-figure">${formatINR(item.basePricePaise)}</td>
            <td class="num-col mono-figure">${escapeHtml(item.gstRate)}% (${formatINR(item.gstPaise)})</td>
            <td class="num-col mono-figure" style="font-weight:600;">${formatINR(item.itemTotalPaise)}</td>
          </tr>`;
      })
      .join('');

    itemizedHtml = `
      <div>
        <p class="form-label" style="margin-bottom:8px;">Itemized GST Breakdown</p>
        <div style="overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius-md);">
          <table class="data-table">
            <thead>
              <tr>
                <th>Item &amp; Diners</th>
                <th class="num-col">Base</th>
                <th class="num-col">GST</th>
                <th class="num-col">Total</th>
              </tr>
            </thead>
            <tbody>${itemsRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="timeline-icon-box tone-${escapeHtml(meta.tone)}">
            <i data-lucide="${escapeHtml(meta.icon)}"></i>
          </span>
          <div>
            <div style="font-weight:700;font-size:17px;color:var(--heading-color);">${escapeHtml(expense.title)}</div>
            <div class="list-row-meta">${escapeHtml(expense.category)} · ${escapeHtml(formatDateTimeShort(expense.date))}</div>
          </div>
        </div>
        <div class="mono-figure" style="font-size:24px;font-weight:700;color:var(--heading-color);">
          ${formatINR(expense.amountPaise)}
        </div>
      </div>

      <div class="reconciliation-box">
        <div class="reconciliation-row">
          <span>Paid By</span>
          <strong>${escapeHtml(payerName)}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Split Method</span>
          <strong>${escapeHtml(splitLabel)}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Participants Involved</span>
          <span style="text-align:right;max-width:60%;">${involved || '—'}</span>
        </div>
        ${
          expense.description
            ? `<div class="reconciliation-row">
                 <span>Notes</span>
                 <span style="text-align:right;max-width:65%;">${escapeHtml(expense.description)}</span>
               </div>`
            : ''
        }
      </div>

      ${itemizedHtml}

      <div>
        <p class="form-label" style="margin-bottom:8px;">Individual Participant Shares</p>
        <div class="reconciliation-box">
          ${sharesHtml || '<div class="text-muted">No share breakdown stored.</div>'}
          <div class="reconciliation-row reconciliation-total">
            <span>Total</span>
            <span class="mono-figure">${formatINR(expense.amountPaise)}</span>
          </div>
        </div>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-danger-outline" id="detail-delete-exp-btn">Delete</button>
        <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
        <button type="button" class="btn btn-primary" id="detail-edit-exp-btn">
          <i data-lucide="pencil"></i>
          <span>Edit Expense</span>
        </button>
      </div>
    </div>
  `;

  ctx.openModal('Expense Details', bodyHtml);

  document.getElementById('detail-edit-exp-btn')?.addEventListener('click', () => {
    ctx.closeModal();
    openExpenseModal(ctx, expense);
  });

  document.getElementById('detail-delete-exp-btn')?.addEventListener('click', () => {
    ctx.openConfirmModal(
      'Delete Expense',
      `Delete "${expense.title}" and recalculate all trip balances and settlements?`,
      async () => {
        await api.deleteExpense(expense._id);
        ctx.showToast(`Deleted "${expense.title}" and recalculated balances.`, 'success');
        await ctx.refreshActiveTripData();
      }
    );
  });
}

export function bindTimelineEvents(container, ctx) {
  if (!container) return;
  container.querySelectorAll('.timeline-entry').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.expenseId;
      const target = (ctx.state.expenses || []).find((e) => String(e._id) === String(id));
      if (target) openExpenseDetailModal(ctx, target);
    });
  });
}

export function renderTimelineView(ctx) {
  const container = document.getElementById('view-timeline');
  if (!container) return;

  const { activeTrip, expenses } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="clock"></i>
        <h3>No trip selected</h3>
        <p>Open a trip to explore its chronological expense timeline.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:14px;">
      <div>
        <h2 class="panel-title">Interactive Trip Timeline</h2>
        <p class="panel-subtitle">
          ${expenses.length} recorded expense(s) grouped by date · click any entry for complete shares and GST details
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <select id="timeline-order-select" class="form-select" style="width:auto;min-height:38px;">
          <option value="asc" ${timelineOrder === 'asc' ? 'selected' : ''}>Chronological (Oldest First)</option>
          <option value="desc" ${timelineOrder === 'desc' ? 'selected' : ''}>Newest First</option>
        </select>
        <button type="button" class="btn btn-primary btn-sm" id="timeline-add-exp-btn">
          <i data-lucide="plus"></i>
          <span>Add Expense</span>
        </button>
      </div>
    </div>

    <div class="panel-card">
      ${renderTimelineGroupsHtml(expenses, { order: timelineOrder })}
    </div>
  `;

  document.getElementById('timeline-order-select')?.addEventListener('change', (e) => {
    timelineOrder = e.target.value;
    renderTimelineView(ctx);
  });

  document.getElementById('timeline-add-exp-btn')?.addEventListener('click', () => {
    openExpenseModal(ctx);
  });

  bindTimelineEvents(container, ctx);
  if (window.lucide) window.lucide.createIcons();
}
