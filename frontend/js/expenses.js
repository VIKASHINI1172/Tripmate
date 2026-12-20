import { api } from './api.js';
import {
  EXPENSE_CATEGORIES,
  combineDateAndTimeISO,
  escapeHtml,
  formatDateTimeShort,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  splitAmountEqually,
  toDateInputValue,
  toTimeInputValue,
} from './calculations.js';

export function openExpenseModal(ctx, expenseToEdit = null) {
  const trip = ctx.state.activeTrip;
  if (!trip) {
    ctx.showToast('Select or create a trip first.', 'warning');
    return;
  }
  const participants = trip.participants || [];
  if (participants.length === 0) {
    ctx.showToast('Add participants to the trip before logging expenses.', 'warning');
    return;
  }

  // If editing an itemized bill expense, route to the dedicated Itemized Bill tab
  if (expenseToEdit && expenseToEdit.splitMethod === 'itemized') {
    ctx.loadItemizedBillForEdit(expenseToEdit);
    ctx.setActiveNav('itemized');
    return;
  }

  const isEdit = Boolean(expenseToEdit);
  const defaultPayerId =
    expenseToEdit?.paidBy?._id ||
    expenseToEdit?.paidBy ||
    ctx.getMyParticipantId?.() ||
    participants[0]._id;
  const splitMethod = expenseToEdit?.splitMethod === 'subset' ? 'subset' : 'equal';
  const involvedSet = new Set(
    isEdit
      ? (expenseToEdit.participantsInvolved || []).map((p) => String(p._id || p))
      : participants.map((p) => String(p._id))
  );

  const bodyHtml = `
    <form id="expense-modal-form" class="form-grid">
      <div class="form-field full-span">
        <label class="form-label" for="exp-title">Expense Title</label>
        <input id="exp-title" class="form-input" type="text" required maxlength="140"
          placeholder="e.g. Tawang Roadside Momos"
          value="${escapeHtml(expenseToEdit?.title || '')}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="exp-amount">Amount (₹ INR)</label>
        <input id="exp-amount" class="form-input mono-figure" type="number" step="0.01" min="0.01" required
          placeholder="400.00"
          value="${expenseToEdit ? paiseToRupeesInput(expenseToEdit.amountPaise) : ''}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="exp-category">Category</label>
        <select id="exp-category" class="form-select" required>
          ${EXPENSE_CATEGORIES.map(
            (cat) =>
              `<option value="${escapeHtml(cat)}" ${
                expenseToEdit?.category === cat ? 'selected' : ''
              }>${escapeHtml(cat)}</option>`
          ).join('')}
        </select>
      </div>

      <div class="form-field">
        <label class="form-label" for="exp-paid-by">Paid By</label>
        <select id="exp-paid-by" class="form-select" required>
          ${participants
            .map(
              (p) =>
                `<option value="${escapeHtml(p._id)}" ${
                  String(p._id) === String(defaultPayerId) ? 'selected' : ''
                }>${escapeHtml(p.name)}</option>`
            )
            .join('')}
        </select>
      </div>

      <div class="form-field">
        <label class="form-label" for="exp-date">Date</label>
        <input id="exp-date" class="form-input" type="date" required
          value="${escapeHtml(toDateInputValue(expenseToEdit?.date))}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="exp-time">Time</label>
        <input id="exp-time" class="form-input" type="time"
          value="${escapeHtml(toTimeInputValue(expenseToEdit?.date))}" />
      </div>

      <div class="form-field full-span">
        <span class="form-label">Splitting Method</span>
        <div class="segmented-control" id="exp-split-method-group">
          <button type="button" class="segmented-btn ${splitMethod === 'equal' ? 'active' : ''}" data-method="equal">
            Equal Split (All)
          </button>
          <button type="button" class="segmented-btn ${splitMethod === 'subset' ? 'active' : ''}" data-method="subset">
            Subset Split (Selected)
          </button>
        </div>
      </div>

      <div class="form-field full-span">
        <label class="form-label">Participants Involved</label>
        <div id="exp-participants-grid" class="checkbox-grid">
          ${participants
            .map(
              (p) => `
              <label class="checkbox-chip">
                <input type="checkbox" name="exp-involved" value="${escapeHtml(p._id)}"
                  ${involvedSet.has(String(p._id)) ? 'checked' : ''} />
                <span>${escapeHtml(p.name)}</span>
              </label>`
            )
            .join('')}
        </div>
      </div>

      <div class="form-field full-span">
        <div id="exp-live-preview" class="reconciliation-box"></div>
      </div>

      <div class="form-field full-span">
        <label class="form-label" for="exp-desc">Description (optional)</label>
        <textarea id="exp-desc" class="form-textarea" rows="2" maxlength="500"
          placeholder="Notes about this expense">${escapeHtml(expenseToEdit?.description || '')}</textarea>
      </div>

      <div class="form-field full-span modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Update Expense' : 'Save Expense'}</button>
      </div>
    </form>
  `;

  ctx.openModal(isEdit ? 'Edit Expense' : 'Record New Expense', bodyHtml);

  let currentMethod = splitMethod;
  const methodGroup = document.getElementById('exp-split-method-group');
  const amountInput = document.getElementById('exp-amount');
  const checkboxes = Array.from(document.querySelectorAll('input[name="exp-involved"]'));
  const previewBox = document.getElementById('exp-live-preview');

  function updateLivePreview() {
    const paise = rupeesToPaise(amountInput.value);
    const selectedIds = checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);

    if (!Number.isInteger(paise) || paise <= 0 || selectedIds.length === 0) {
      previewBox.innerHTML = `<span class="text-muted">Enter a positive amount and select at least one participant to preview exact paisa shares.</span>`;
      return;
    }

    const shares = splitAmountEqually(paise, selectedIds);
    const rows = selectedIds
      .map((id) => {
        const p = participants.find((item) => String(item._id) === String(id));
        return `<div class="reconciliation-row"><span>${escapeHtml(p?.name || 'Friend')}</span><span class="mono-figure">${formatINR(
          shares[id]
        )}</span></div>`;
      })
      .join('');

    previewBox.innerHTML = `
      <div class="reconciliation-row" style="font-weight:600;color:var(--forest);">
        <span>Exact Split Preview (${selectedIds.length} selected)</span>
        <span class="mono-figure">${formatINR(paise)}</span>
      </div>
      ${rows}
    `;
  }

  methodGroup?.addEventListener('click', (e) => {
    const btn = e.target.closest('.segmented-btn');
    if (!btn) return;
    currentMethod = btn.dataset.method;
    methodGroup.querySelectorAll('.segmented-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    if (currentMethod === 'equal') {
      checkboxes.forEach((cb) => {
        cb.checked = true;
      });
    }
    updateLivePreview();
  });

  amountInput?.addEventListener('input', updateLivePreview);
  checkboxes.forEach((cb) => cb.addEventListener('change', () => {
    const checkedCount = checkboxes.filter((c) => c.checked).length;
    if (checkedCount < participants.length && currentMethod === 'equal') {
      currentMethod = 'subset';
      methodGroup.querySelectorAll('.segmented-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.method === 'subset');
      });
    }
    updateLivePreview();
  }));

  updateLivePreview();

  document.getElementById('expense-modal-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('exp-title').value.trim();
    const amountPaise = rupeesToPaise(amountInput.value);
    const category = document.getElementById('exp-category').value;
    const paidBy = document.getElementById('exp-paid-by').value;
    const dateStr = document.getElementById('exp-date').value;
    const timeStr = document.getElementById('exp-time')?.value || '12:00';
    const date = combineDateAndTimeISO(dateStr, timeStr);
    const description = document.getElementById('exp-desc').value.trim();
    const participantsInvolved = checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);

    if (!title) {
      ctx.showToast('Expense title is required.', 'error');
      return;
    }
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      ctx.showToast('Amount must be greater than ₹0.00.', 'error');
      return;
    }
    if (participantsInvolved.length === 0) {
      ctx.showToast('Select at least one participant.', 'error');
      return;
    }

    const payload = {
      title,
      amountPaise,
      category,
      paidBy,
      date,
      description,
      splitMethod: participantsInvolved.length === participants.length ? 'equal' : 'subset',
      participantsInvolved,
    };

    try {
      if (isEdit) {
        await api.updateExpense(expenseToEdit._id, payload);
        ctx.showToast('Expense updated and balances recalculated.', 'success');
      } else {
        await api.createExpense(trip._id, payload);
        ctx.showToast('Expense recorded and balances updated.', 'success');
      }
      ctx.closeModal();
      await ctx.refreshActiveTripData();
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

export function renderExpensesView(ctx) {
  const container = document.getElementById('view-expenses');
  if (!container) return;

  const { activeTrip, expenses, expenseFilters } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="receipt"></i>
        <h3>No trip selected</h3>
        <p>Create a trip or select an existing trip to view and filter its expenses.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const participants = activeTrip.participants || [];
  const filtered = filterExpensesLocally(expenses, expenseFilters);

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:14px;">
      <div>
        <h2 class="panel-title">Expense History</h2>
        <p class="panel-subtitle">${filtered.length} of ${expenses.length} recorded expenses shown</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline" id="exp-open-itemized-btn">
          <i data-lucide="utensils"></i>
          <span>New Itemized Restaurant Bill</span>
        </button>
        <button type="button" class="btn btn-primary" id="exp-open-add-btn">
          <i data-lucide="plus"></i>
          <span>Add Expense</span>
        </button>
      </div>
    </div>

    <div class="filter-toolbar">
      <input id="filter-search" class="form-input" type="search" placeholder="Search expense title..."
        value="${escapeHtml(expenseFilters.q)}" />

      <select id="filter-category" class="form-select">
        <option value="">All Categories</option>
        ${EXPENSE_CATEGORIES.map(
          (cat) =>
            `<option value="${escapeHtml(cat)}" ${
              expenseFilters.category === cat ? 'selected' : ''
            }>${escapeHtml(cat)}</option>`
        ).join('')}
      </select>

      <select id="filter-participant" class="form-select">
        <option value="">All Participants</option>
        ${participants
          .map(
            (p) =>
              `<option value="${escapeHtml(p._id)}" ${
                expenseFilters.participantId === String(p._id) ? 'selected' : ''
              }>${escapeHtml(p.name)}</option>`
          )
          .join('')}
      </select>

      <input id="filter-start" class="form-input" type="date" value="${escapeHtml(
        expenseFilters.startDate
      )}" title="From date" />
      <input id="filter-end" class="form-input" type="date" value="${escapeHtml(
        expenseFilters.endDate
      )}" title="To date" />

      <button type="button" class="btn btn-outline" id="filter-reset-btn">Reset</button>
    </div>

    <div class="panel-card">
      ${
        filtered.length === 0
          ? `<div class="empty-state" style="border:none;">
              <i data-lucide="receipt"></i>
              <h3>${expenses.length === 0 ? 'No expenses recorded yet' : 'No matching expenses'}</h3>
              <p>${
                expenses.length === 0
                  ? 'Add your first cab ride, meal, or itemized restaurant bill to start tracking shares.'
                  : 'Try clearing one of your search, category, participant, or date filters.'
              }</p>
            </div>`
          : `<table class="data-table">
              <thead>
                <tr>
                  <th>Expense</th>
                  <th>Date</th>
                  <th>Paid By</th>
                  <th>Split &amp; Individual Shares</th>
                  <th class="num-col">Amount</th>
                  <th class="num-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map((exp) => {
                    const payerName = exp.paidBy?.name || 'Unknown';
                    const shareSummary = (exp.participantShares || [])
                      .map((s) => {
                        const name = s.participantId?.name || 'Friend';
                        return `${escapeHtml(name)}: ${formatINR(s.sharePaise)}`;
                      })
                      .join(' · ');

                    const splitLabel =
                      exp.splitMethod === 'itemized'
                        ? `Itemized GST (${exp.itemizedBill?.items?.length || 0} items)`
                        : exp.splitMethod === 'subset'
                        ? `Subset (${exp.participantsInvolved?.length || 0})`
                        : `Equal (${exp.participantsInvolved?.length || 0})`;

                    return `
                      <tr>
                        <td>
                          <div style="font-weight:600;">${escapeHtml(exp.title)}</div>
                          <div class="list-row-meta">${escapeHtml(exp.category)} · ${splitLabel}</div>
                        </td>
                        <td style="white-space:nowrap;">${escapeHtml(formatDateTimeShort(exp.date))}</td>
                        <td>${escapeHtml(payerName)}</td>
                        <td style="max-width:340px;">
                          <div class="list-row-meta mono-figure">${shareSummary || '—'}</div>
                        </td>
                        <td class="num-col mono-figure" style="font-weight:600;">${formatINR(
                          exp.amountPaise
                        )}</td>
                        <td class="num-col">
                          <div style="display:inline-flex;gap:6px;">
                            <button type="button" class="btn btn-outline btn-sm edit-expense-btn" data-id="${escapeHtml(
                              exp._id
                            )}">Edit</button>
                            <button type="button" class="btn btn-danger-outline btn-sm delete-expense-btn" data-id="${escapeHtml(
                              exp._id
                            )}" data-title="${escapeHtml(exp.title)}">Delete</button>
                          </div>
                        </td>
                      </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`
      }
    </div>
  `;

  document.getElementById('exp-open-add-btn')?.addEventListener('click', () => openExpenseModal(ctx));
  document.getElementById('exp-open-itemized-btn')?.addEventListener('click', () => {
    ctx.resetItemizedDraft();
    ctx.setActiveNav('itemized');
  });

  const bindFilter = (id, key) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      ctx.state.expenseFilters[key] = e.target.value;
      renderExpensesView(ctx);
    });
  };
  bindFilter('filter-search', 'q');
  bindFilter('filter-category', 'category');
  bindFilter('filter-participant', 'participantId');
  bindFilter('filter-start', 'startDate');
  bindFilter('filter-end', 'endDate');

  document.getElementById('filter-reset-btn')?.addEventListener('click', () => {
    ctx.state.expenseFilters = { q: '', category: '', participantId: '', startDate: '', endDate: '' };
    renderExpensesView(ctx);
  });

  container.querySelectorAll('.edit-expense-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = expenses.find((e) => String(e._id) === String(btn.dataset.id));
      if (target) openExpenseModal(ctx, target);
    });
  });

  container.querySelectorAll('.delete-expense-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const title = btn.dataset.title;
      ctx.openConfirmModal(
        'Delete Expense',
        `Delete "${title}" and recalculate all trip balances and settlements?`,
        async () => {
          await api.deleteExpense(id);
          ctx.showToast(`Deleted "${title}" and recalculated balances.`, 'success');
          await ctx.refreshActiveTripData();
        }
      );
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

function filterExpensesLocally(expenses, filters) {
  return expenses.filter((exp) => {
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const matchTitle = (exp.title || '').toLowerCase().includes(q);
      const matchDesc = (exp.description || '').toLowerCase().includes(q);
      if (!matchTitle && !matchDesc) return false;
    }
    if (filters.category && exp.category !== filters.category) return false;
    if (filters.participantId) {
      const pid = String(filters.participantId);
      const isPayer = String(exp.paidBy?._id || exp.paidBy) === pid;
      const isInvolved = (exp.participantsInvolved || []).some(
        (p) => String(p._id || p) === pid
      );
      if (!isPayer && !isInvolved) return false;
    }
    if (filters.startDate) {
      const expDay = toDateInputValue(exp.date);
      if (expDay < filters.startDate) return false;
    }
    if (filters.endDate) {
      const expDay = toDateInputValue(exp.date);
      if (expDay > filters.endDate) return false;
    }
    return true;
  });
}
