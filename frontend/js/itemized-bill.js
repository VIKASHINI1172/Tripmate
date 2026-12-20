import { api } from './api.js';
import {
  EXPENSE_CATEGORIES,
  calculateGstPaise,
  combineDateAndTimeISO,
  escapeHtml,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  splitItemWithGst,
  toDateInputValue,
  toTimeInputValue,
} from './calculations.js';

export function createEmptyItemizedDraft(participants = [], defaultPayerId = '') {
  const defaultAssigned = participants.map((p) => String(p._id));
  const resolvedPayer =
    defaultPayerId && participants.some((p) => String(p._id) === String(defaultPayerId))
      ? String(defaultPayerId)
      : participants[0]?._id
      ? String(participants[0]._id)
      : '';
  return {
    editingExpenseId: null,
    title: '',
    category: 'Food and restaurants',
    paidBy: resolvedPayer,
    date: toDateInputValue(new Date()),
    time: toTimeInputValue(new Date()),
    description: '',
    items: [
      {
        name: '',
        priceRupees: '',
        gstRate: 5,
        assignedTo: [...defaultAssigned],
      },
    ],
  };
}

export function expenseToItemizedDraft(expense) {
  return {
    editingExpenseId: expense._id,
    title: expense.title || '',
    category: expense.category || 'Food and restaurants',
    paidBy: String(expense.paidBy?._id || expense.paidBy || ''),
    date: toDateInputValue(expense.date),
    time: toTimeInputValue(expense.date),
    description: expense.description || '',
    items: (expense.itemizedBill?.items || []).map((item) => ({
      name: item.name || '',
      priceRupees: paiseToRupeesInput(item.basePricePaise),
      gstRate: Number(item.gstRate ?? 0),
      assignedTo: (item.assignedTo || []).map((id) => String(id._id || id)),
    })),
  };
}

export function renderItemizedBillView(ctx) {
  const container = document.getElementById('view-itemized');
  if (!container) return;

  const { activeTrip, itemizedDraft } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="utensils"></i>
        <h3>No trip selected</h3>
        <p>Create or select a trip to build an itemized restaurant bill with item-level GST rates.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const participants = activeTrip.participants || [];
  if (participants.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="users"></i>
        <h3>Add participants first</h3>
        <p>Add friends to "${escapeHtml(activeTrip.name)}" in People &amp; Settings before splitting an itemized bill.</p>
        <button type="button" class="btn btn-primary" id="itemized-go-people">Go to People &amp; Settings</button>
      </div>`;
    document.getElementById('itemized-go-people')?.addEventListener('click', () => ctx.setActiveNav('people'));
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const draft = itemizedDraft || createEmptyItemizedDraft(participants);
  if (!draft.paidBy) draft.paidBy = String(participants[0]._id);

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:14px;">
      <div>
        <h2 class="panel-title">${
          draft.editingExpenseId ? 'Edit Itemized Restaurant Bill' : 'Itemized Restaurant Bill Mode'
        }</h2>
        <p class="panel-subtitle">
          Assign individual dishes, specify 0%, 5%, 12%, or 18% GST per item, and allocate taxes proportionally.
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" id="itemized-load-bomdila">
          Fill Bomdila Example
        </button>
        <button type="button" class="btn btn-outline btn-sm" id="itemized-reset-btn">
          Reset Form
        </button>
      </div>
    </div>

    <div class="itemized-layout">
      <!-- Left: Bill Metadata & Dynamic Items -->
      <div class="panel-card">
        <div class="form-grid" style="margin-bottom:18px;">
          <div class="form-field full-span">
            <label class="form-label" for="ib-title">Restaurant / Bill Title</label>
            <input id="ib-title" class="form-input" type="text" maxlength="140"
              placeholder="e.g. Bomdila Restaurant" value="${escapeHtml(draft.title)}" />
          </div>

          <div class="form-field">
            <label class="form-label" for="ib-paid-by">Paid By</label>
            <select id="ib-paid-by" class="form-select">
              ${participants
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p._id)}" ${
                      String(p._id) === String(draft.paidBy) ? 'selected' : ''
                    }>${escapeHtml(p.name)}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="form-field">
            <label class="form-label" for="ib-date">Bill Date</label>
            <input id="ib-date" class="form-input" type="date" value="${escapeHtml(draft.date)}" />
          </div>

          <div class="form-field">
            <label class="form-label" for="ib-time">Bill Time</label>
            <input id="ib-time" class="form-input" type="time" value="${escapeHtml(draft.time || '19:30')}" />
          </div>

          <div class="form-field">
            <label class="form-label" for="ib-category">Category</label>
            <select id="ib-category" class="form-select">
              ${EXPENSE_CATEGORIES.map(
                (cat) =>
                  `<option value="${escapeHtml(cat)}" ${
                    draft.category === cat ? 'selected' : ''
                  }>${escapeHtml(cat)}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-field">
            <label class="form-label" for="ib-desc">Notes (optional)</label>
            <input id="ib-desc" class="form-input" type="text" maxlength="500"
              placeholder="Dinner with separate GST rates" value="${escapeHtml(draft.description)}" />
          </div>
        </div>

        <div class="panel-header" style="margin-bottom:8px;">
          <h3 class="panel-title" style="font-size:16px;">Bill Items (${draft.items.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="ib-add-item-btn">
            <i data-lucide="plus"></i>
            <span>Add Food Item</span>
          </button>
        </div>

        <div id="ib-items-list">
          ${draft.items
            .map((item, idx) => renderItemRowHtml(item, idx, participants))
            .join('')}
        </div>
      </div>

      <!-- Right: Live GST & Participant Reconciliation Summary -->
      <div class="panel-card" style="position:sticky;top:20px;">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Live Bill Reconciliation</h3>
            <p class="panel-subtitle">Exact paisa + proportional GST summary</p>
          </div>
        </div>

        <div id="ib-summary-content"></div>

        <div style="margin-top:18px;display:flex;flex-direction:column;gap:8px;">
          <button type="button" class="btn btn-primary" id="ib-save-btn">
            <i data-lucide="check-circle-2"></i>
            <span>${draft.editingExpenseId ? 'Update Itemized Expense' : 'Save Itemized Expense'}</span>
          </button>
          ${
            draft.editingExpenseId
              ? `<button type="button" class="btn btn-outline" id="ib-cancel-edit-btn">Cancel Edit</button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  bindItemizedEvents(ctx, participants, draft);
  updateItemizedSummary(participants, draft);
  if (window.lucide) window.lucide.createIcons();
}

function renderItemRowHtml(item, idx, participants) {
  const basePaise = rupeesToPaise(item.priceRupees);
  const validBase = Number.isInteger(basePaise) && basePaise > 0 ? basePaise : 0;
  const gstRate = Number(item.gstRate ?? 0);
  const gstPaise = calculateGstPaise(validBase, gstRate);
  const itemTotalPaise = validBase + gstPaise;
  const assignedSet = new Set((item.assignedTo || []).map(String));

  return `
    <div class="item-line-block" data-item-index="${idx}">
      <div class="item-line-inputs">
        <div class="form-field">
          <label class="form-label">Item Name</label>
          <input class="form-input ib-item-name" data-idx="${idx}" type="text"
            placeholder="e.g. Thukpa" value="${escapeHtml(item.name)}" />
        </div>

        <div class="form-field">
          <label class="form-label">Base Price (₹)</label>
          <input class="form-input mono-figure ib-item-price" data-idx="${idx}" type="number"
            step="0.01" min="0.01" placeholder="600" value="${escapeHtml(item.priceRupees)}" />
        </div>

        <div class="form-field">
          <label class="form-label">GST %</label>
          <input class="form-input mono-figure ib-item-gst" data-idx="${idx}" type="number"
            step="0.5" min="0" max="100" value="${escapeHtml(gstRate)}" />
        </div>

        <button type="button" class="btn btn-danger-outline btn-sm ib-remove-item" data-idx="${idx}">
          Remove
        </button>
      </div>

      <div class="item-line-summary">
        <span>Assigned to (${assignedSet.size} selected):</span>
        <span class="mono-figure ib-row-totals" data-idx="${idx}">
          Base ${formatINR(validBase)} + GST (${gstRate}%) ${formatINR(gstPaise)} = <strong>${formatINR(itemTotalPaise)}</strong>
        </span>
      </div>

      <div class="checkbox-grid">
        ${participants
          .map(
            (p) => `
          <label class="checkbox-chip">
            <input type="checkbox" class="ib-item-assign" data-idx="${idx}" value="${escapeHtml(p._id)}"
              ${assignedSet.has(String(p._id)) ? 'checked' : ''} />
            <span>${escapeHtml(p.name)}</span>
          </label>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function bindItemizedEvents(ctx, participants, draft) {
  document.getElementById('ib-title')?.addEventListener('input', (e) => {
    draft.title = e.target.value;
  });
  document.getElementById('ib-paid-by')?.addEventListener('change', (e) => {
    draft.paidBy = e.target.value;
  });
  document.getElementById('ib-date')?.addEventListener('change', (e) => {
    draft.date = e.target.value;
  });
  document.getElementById('ib-time')?.addEventListener('change', (e) => {
    draft.time = e.target.value;
  });
  document.getElementById('ib-category')?.addEventListener('change', (e) => {
    draft.category = e.target.value;
  });
  document.getElementById('ib-desc')?.addEventListener('input', (e) => {
    draft.description = e.target.value;
  });

  document.getElementById('ib-add-item-btn')?.addEventListener('click', () => {
    draft.items.push({
      name: '',
      priceRupees: '',
      gstRate: 5,
      assignedTo: participants.map((p) => String(p._id)),
    });
    renderItemizedBillView(ctx);
  });

  document.getElementById('itemized-reset-btn')?.addEventListener('click', () => {
    ctx.resetItemizedDraft();
    renderItemizedBillView(ctx);
  });

  document.getElementById('itemized-load-bomdila')?.addEventListener('click', () => {
    const pIds = participants.map((p) => String(p._id));
    const firstThree = pIds.slice(0, Math.min(3, pIds.length));
    const fourth = pIds.length >= 4 ? [pIds[3]] : [pIds[0]];
    ctx.state.itemizedDraft = {
      editingExpenseId: null,
      title: 'Bomdila Restaurant',
      category: 'Food and restaurants',
      paidBy: pIds[Math.min(2, pIds.length - 1)],
      date: toDateInputValue(new Date()),
      time: '19:45',
      description: 'Thukpa (5% GST), Special Platter (18% GST), Bottled Water (0% GST)',
      items: [
        { name: 'Thukpa', priceRupees: '600', gstRate: 5, assignedTo: firstThree },
        { name: 'Special Platter', priceRupees: '400', gstRate: 18, assignedTo: fourth },
        { name: 'Bottled Water', priceRupees: '8', gstRate: 0, assignedTo: [...pIds] },
      ],
    };
    renderItemizedBillView(ctx);
  });

  document.getElementById('ib-cancel-edit-btn')?.addEventListener('click', () => {
    ctx.resetItemizedDraft();
    ctx.setActiveNav('expenses');
  });

  document.querySelectorAll('.ib-item-name').forEach((input) => {
    input.addEventListener('input', (e) => {
      draft.items[Number(e.target.dataset.idx)].name = e.target.value;
    });
  });

  document.querySelectorAll('.ib-item-price').forEach((input) => {
    input.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      draft.items[idx].priceRupees = e.target.value;
      refreshItemRowMeta(idx, draft);
      updateItemizedSummary(participants, draft);
    });
  });

  document.querySelectorAll('.ib-item-gst').forEach((input) => {
    input.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      draft.items[idx].gstRate = Number(e.target.value || 0);
      refreshItemRowMeta(idx, draft);
      updateItemizedSummary(participants, draft);
    });
  });

  document.querySelectorAll('.ib-item-assign').forEach((cb) => {
    cb.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.idx);
      const checked = Array.from(
        document.querySelectorAll(`.ib-item-assign[data-idx="${idx}"]:checked`)
      ).map((el) => el.value);
      draft.items[idx].assignedTo = checked;
      updateItemizedSummary(participants, draft);
    });
  });

  document.querySelectorAll('.ib-remove-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (draft.items.length <= 1) {
        ctx.showToast('An itemized bill must have at least one item.', 'warning');
        return;
      }
      draft.items.splice(Number(btn.dataset.idx), 1);
      renderItemizedBillView(ctx);
    });
  });

  document.getElementById('ib-save-btn')?.addEventListener('click', async () => {
    if (!draft.title.trim()) {
      ctx.showToast('Please enter a restaurant or bill title.', 'error');
      return;
    }

    const preparedItems = [];
    for (let i = 0; i < draft.items.length; i += 1) {
      const it = draft.items[i];
      const basePricePaise = rupeesToPaise(it.priceRupees);
      if (!it.name.trim()) {
        ctx.showToast(`Item #${i + 1} needs a name.`, 'error');
        return;
      }
      if (!Number.isInteger(basePricePaise) || basePricePaise <= 0) {
        ctx.showToast(`Item "${it.name}" must have a price greater than ₹0.00.`, 'error');
        return;
      }
      if (!Number.isFinite(Number(it.gstRate)) || Number(it.gstRate) < 0 || Number(it.gstRate) > 100) {
        ctx.showToast(`Item "${it.name}" must have a GST rate between 0% and 100%.`, 'error');
        return;
      }
      if (!it.assignedTo || it.assignedTo.length === 0) {
        ctx.showToast(`Select at least one person for "${it.name}".`, 'error');
        return;
      }
      preparedItems.push({
        name: it.name.trim(),
        basePricePaise,
        gstRate: Number(it.gstRate),
        assignedTo: it.assignedTo,
      });
    }

    const payload = {
      title: draft.title.trim(),
      category: draft.category,
      paidBy: draft.paidBy,
      date: combineDateAndTimeISO(draft.date, draft.time || '19:30'),
      description: draft.description.trim(),
      splitMethod: 'itemized',
      items: preparedItems,
    };

    try {
      if (draft.editingExpenseId) {
        await api.updateExpense(draft.editingExpenseId, payload);
        ctx.showToast('Itemized restaurant bill updated and balances recalculated.', 'success');
      } else {
        await api.createExpense(ctx.state.activeTrip._id, payload);
        ctx.showToast('Itemized restaurant bill saved.', 'success');
      }
      ctx.resetItemizedDraft();
      await ctx.refreshActiveTripData();
      ctx.setActiveNav('expenses');
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

function refreshItemRowMeta(idx, draft) {
  const item = draft.items[idx];
  const basePaise = rupeesToPaise(item.priceRupees);
  const validBase = Number.isInteger(basePaise) && basePaise > 0 ? basePaise : 0;
  const gstRate = Number(item.gstRate ?? 0);
  const gstPaise = calculateGstPaise(validBase, gstRate);
  const itemTotalPaise = validBase + gstPaise;
  const el = document.querySelector(`.ib-row-totals[data-idx="${idx}"]`);
  if (el) {
    el.innerHTML = `Base ${formatINR(validBase)} + GST (${gstRate}%) ${formatINR(gstPaise)} = <strong>${formatINR(itemTotalPaise)}</strong>`;
  }
}

function updateItemizedSummary(participants, draft) {
  const summaryEl = document.getElementById('ib-summary-content');
  if (!summaryEl) return;

  let subtotalPaise = 0;
  let totalGstPaise = 0;
  let grandTotalPaise = 0;
  const personMap = new Map(
    participants.map((p) => [String(p._id), { name: p.name, totalPaise: 0 }])
  );

  for (const item of draft.items) {
    const basePaise = rupeesToPaise(item.priceRupees);
    const validBase = Number.isInteger(basePaise) && basePaise > 0 ? basePaise : 0;
    const gstRate = Number(item.gstRate ?? 0);
    const assigned = (item.assignedTo || []).filter((id) => personMap.has(String(id)));
    if (validBase > 0 && assigned.length > 0) {
      const split = splitItemWithGst(validBase, gstRate, assigned);
      subtotalPaise += split.basePricePaise;
      totalGstPaise += split.gstPaise;
      grandTotalPaise += split.itemTotalPaise;
      for (const pid of assigned) {
        personMap.get(String(pid)).totalPaise += split.totalShares[pid] || 0;
      }
    }
  }

  const personRows = Array.from(personMap.values())
    .map(
      (entry) => `
      <div class="reconciliation-row">
        <span>${escapeHtml(entry.name)}</span>
        <span class="mono-figure">${formatINR(entry.totalPaise)}</span>
      </div>`
    )
    .join('');

  summaryEl.innerHTML = `
    <div class="reconciliation-box" style="margin-bottom:14px;">
      <div class="reconciliation-row">
        <span>Items Subtotal (Excl. GST)</span>
        <span class="mono-figure">${formatINR(subtotalPaise)}</span>
      </div>
      <div class="reconciliation-row">
        <span>Total GST</span>
        <span class="mono-figure">${formatINR(totalGstPaise)}</span>
      </div>
      <div class="reconciliation-row reconciliation-total">
        <span>Final Restaurant Bill</span>
        <span class="mono-figure">${formatINR(grandTotalPaise)}</span>
      </div>
    </div>

    <p class="form-label" style="margin-bottom:8px;">Individual Participant Share</p>
    <div class="reconciliation-box">
      ${personRows}
    </div>
  `;
}
