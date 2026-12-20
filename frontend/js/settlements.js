import { api } from './api.js';
import {
  escapeHtml,
  formatDateShort,
  formatDateTimeShort,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
} from './calculations.js';

export function formatSettlementStatus(status) {
  if (status === 'completed') return 'Settled';
  if (status === 'partial') return 'Partially Paid';
  return 'Pending';
}

function getStatusMeta(status) {
  if (status === 'completed') {
    return { label: 'Settled', cls: 'status-completed', icon: 'check-circle-2' };
  }
  if (status === 'partial') {
    return { label: 'Partially Paid', cls: 'status-partial', icon: 'clock' };
  }
  return { label: 'Pending', cls: 'status-pending', icon: 'alert-circle' };
}

export function renderUserObligationsHtml(ctx) {
  const { activeTrip, settlements } = ctx.state;
  const myParticipantId = ctx.getMyParticipantId ? ctx.getMyParticipantId() : '';
  const active = (settlements || []).filter((s) => s.status !== 'completed');

  if (!activeTrip) return '';

  if (!myParticipantId) {
    return `
      <div class="panel-card" style="margin-bottom:20px;">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Your Settlement Relationships</h3>
            <p class="panel-subtitle">Your account is not yet linked to a participant in this trip.</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-nav-shortcut="people">People &amp; Settings</button>
        </div>
        <p class="text-muted" style="font-size:14px;">
          Open <strong>Settlements</strong> to see all group transfers or join with your friend name in <strong>People &amp; Settings</strong>.
        </p>
      </div>
    `;
  }

  const toReceive = active.filter((s) => String(s.receiver?._id) === String(myParticipantId));
  const toPay = active.filter((s) => String(s.sender?._id) === String(myParticipantId));

  return `
    <div class="obligation-split-grid">
      <!-- Money You Need to Receive -->
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title text-success">Money you need to receive</h3>
            <p class="panel-subtitle">${toReceive.length} pending transfer(s) owed to you</p>
          </div>
        </div>
        ${
          toReceive.length === 0
            ? `<p class="text-muted" style="font-size:14px;">No one currently owes you money on this trip.</p>`
            : `<div class="obligation-list">
                ${toReceive
                  .map((s) => {
                    const senderName = s.sender?.name || 'Friend';
                    const reminderMeta = s.lastReminderSentAt
                      ? ` · Reminded ${escapeHtml(formatDateTimeShort(s.lastReminderSentAt))}`
                      : '';
                    return `
                      <div class="obligation-item">
                        <div class="obligation-item-main">
                          <span class="obligation-item-title">
                            <span class="mono-figure text-success">${formatINR(s.remainingAmountPaise)}</span> from ${escapeHtml(senderName)}
                          </span>
                          <span class="obligation-item-meta">
                            ${escapeHtml(formatSettlementStatus(s.status))}${reminderMeta}
                          </span>
                        </div>
                        <div class="obligation-item-actions">
                          <button type="button" class="btn btn-outline btn-sm remind-settlement-btn" data-id="${escapeHtml(s._id)}">
                            <i data-lucide="bell-ring"></i>
                            <span>Remind</span>
                          </button>
                          <button type="button" class="btn btn-primary btn-sm pay-settlement-btn" data-id="${escapeHtml(s._id)}">
                            Mark Paid
                          </button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <!-- Money You Need to Pay -->
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title text-danger">Money you need to pay</h3>
            <p class="panel-subtitle">${toPay.length} pending transfer(s) you owe</p>
          </div>
        </div>
        ${
          toPay.length === 0
            ? `<p class="text-muted" style="font-size:14px;">You are all settled up on this trip!</p>`
            : `<div class="obligation-list">
                ${toPay
                  .map((s) => {
                    const receiverName = s.receiver?.name || 'Friend';
                    const hasUpi = Boolean(s.receiver?.upiId);
                    return `
                      <div class="obligation-item">
                        <div class="obligation-item-main">
                          <span class="obligation-item-title">
                            <span class="mono-figure text-danger">${formatINR(s.remainingAmountPaise)}</span> to ${escapeHtml(receiverName)}
                          </span>
                          <span class="obligation-item-meta">
                            ${escapeHtml(formatSettlementStatus(s.status))} · ${hasUpi ? escapeHtml(s.receiver.upiId) : 'UPI ID missing'}
                          </span>
                        </div>
                        <div class="obligation-item-actions">
                          <button type="button" class="btn btn-outline btn-sm upi-qr-btn" data-id="${escapeHtml(s._id)}">
                            <i data-lucide="qr-code"></i>
                            <span>Pay via UPI</span>
                          </button>
                          <button type="button" class="btn btn-primary btn-sm pay-settlement-btn" data-id="${escapeHtml(s._id)}">
                            Record
                          </button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;
}

export function bindSettlementActionButtons(container, ctx, settlementsList = null) {
  if (!container) return;
  const list = settlementsList || ctx.state.settlements;

  container.querySelectorAll('.pay-settlement-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = list.find((s) => String(s._id) === String(btn.dataset.id));
      if (target) openRecordPaymentModal(ctx, target);
    });
  });

  container.querySelectorAll('.upi-qr-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = list.find((s) => String(s._id) === String(btn.dataset.id));
      if (target) openUpiPaymentModal(ctx, target);
    });
  });

  container.querySelectorAll('.remind-settlement-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = list.find((s) => String(s._id) === String(btn.dataset.id));
      if (target) openReminderModal(ctx, target);
    });
  });

  container.querySelectorAll('[data-nav-shortcut]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.setActiveNav(btn.dataset.navShortcut));
  });
}

export function renderSettlementsView(ctx) {
  const container = document.getElementById('view-settlements');
  if (!container) return;

  const { activeTrip, balances, settlements, settlementHistory } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="arrow-left-right"></i>
        <h3>No trip selected</h3>
        <p>Select or create a trip to calculate minimum-transfer settlements and record repayments.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const participantBalances = balances?.participantBalances || [];
  const activeObligations = settlements.filter((s) => s.status !== 'completed');
  const completedObligations = settlements.filter((s) => s.status === 'completed');

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:16px;">
      <div>
        <h2 class="panel-title">Settlement Tracker, Reminders &amp; UPI Helper</h2>
        <p class="panel-subtitle">
          Minimized direct transfers derived from live net balances (Total Paid − Actual Share − Repayments).
        </p>
      </div>
      <button type="button" class="btn btn-outline btn-sm" id="recalc-settlements-btn">
        <i data-lucide="refresh-cw"></i>
        <span>Sync Settlement Plan</span>
      </button>
    </div>

    ${renderUserObligationsHtml(ctx)}

    <!-- Participant Balance Ledger -->
    <div class="panel-card" style="margin-bottom:20px;">
      <div class="panel-header">
        <h3 class="panel-title">Participant Net Balances</h3>
        <span class="panel-subtitle mono-figure">
          Outstanding Debt: ${formatINR(balances?.totalOutstandingDebtPaise || 0)}
        </span>
      </div>

      ${
        participantBalances.length === 0
          ? `<div class="empty-state" style="border:none;"><p>No participants in this trip yet.</p></div>`
          : `<div style="overflow-x:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Participant</th>
                    <th>UPI ID</th>
                    <th class="num-col">Total Paid</th>
                    <th class="num-col">Actual Share</th>
                    <th class="num-col">Repaid / Recv</th>
                    <th class="num-col">Remaining Net Balance</th>
                  </tr>
                </thead>
                <tbody>
                  ${participantBalances
                    .map((b) => {
                      const netClass =
                        b.netBalancePaise > 0
                          ? 'text-success'
                          : b.netBalancePaise < 0
                          ? 'text-danger'
                          : 'text-muted';
                      const statusText =
                        b.netBalancePaise > 0
                          ? 'Should receive'
                          : b.netBalancePaise < 0
                          ? 'Owes group'
                          : 'Settled';
                      const netAdjustment = b.repaymentsSentPaise - b.repaymentsReceivedPaise;
                      return `
                        <tr>
                          <td style="font-weight:600;">${escapeHtml(b.name)}</td>
                          <td class="mono-figure text-muted">${b.upiId ? escapeHtml(b.upiId) : 'Not set'}</td>
                          <td class="num-col mono-figure">${formatINR(b.totalPaidPaise)}</td>
                          <td class="num-col mono-figure">${formatINR(b.actualSharePaise)}</td>
                          <td class="num-col mono-figure text-muted">${
                            netAdjustment === 0 ? '—' : formatINR(netAdjustment, { showPlus: true })
                          }</td>
                          <td class="num-col mono-figure ${netClass}" style="font-weight:700;">
                            ${formatINR(b.netBalancePaise, { showPlus: true })}
                            <div style="font-size:11px;font-weight:500;">${statusText}</div>
                          </td>
                        </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </div>

    <!-- Active Transfers & Completed -->
    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">All Pending &amp; Partially Paid Transfers</h3>
            <p class="panel-subtitle">${activeObligations.length} transfer(s) remaining</p>
          </div>
        </div>

        ${
          activeObligations.length === 0
            ? `<div class="empty-state" style="border:none;">
                <i data-lucide="check-circle-2"></i>
                <h3>All settled up</h3>
                <p>No pending balances remain for ${escapeHtml(activeTrip.name)}.</p>
              </div>`
            : `<div class="list-rows">
                ${activeObligations.map((s) => renderSettlementRowHtml(s)).join('')}
              </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Repayment History</h3>
            <p class="panel-subtitle">${settlementHistory.length} recorded payment transaction(s)</p>
          </div>
        </div>

        ${
          settlementHistory.length === 0 && completedObligations.length === 0
            ? `<div class="empty-state" style="border:none;">
                <i data-lucide="history"></i>
                <h3>No repayments recorded yet</h3>
                <p>Use "Record Payment" or pay via UPI QR and confirm once settled.</p>
              </div>`
            : `<div class="list-rows">
                ${settlementHistory
                  .map(
                    (tx) => `
                  <div class="list-row">
                    <div class="list-row-main">
                      <span class="list-row-title">
                        ${escapeHtml(tx.sender?.name || 'Sender')} → ${escapeHtml(
                      tx.receiver?.name || 'Receiver'
                    )}
                      </span>
                      <span class="list-row-meta">
                        ${formatDateShort(tx.paidAt)} · ${escapeHtml((tx.method || 'upi').toUpperCase())}${
                      tx.note ? ` · ${escapeHtml(tx.note)}` : ''
                    }
                      </span>
                    </div>
                    <div class="list-row-right">
                      <span class="mono-figure text-success" style="font-weight:700;">
                        ${formatINR(tx.amountPaise)}
                      </span>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;

  document.getElementById('recalc-settlements-btn')?.addEventListener('click', async () => {
    try {
      await ctx.refreshActiveTripData();
      ctx.showToast('Settlement plan synced with latest expenses.', 'success');
    } catch (err) {
      ctx.handleError(err);
    }
  });

  bindSettlementActionButtons(container, ctx);
  if (window.lucide) window.lucide.createIcons();
}

function renderSettlementRowHtml(s) {
  const senderName = s.sender?.name || 'Sender';
  const receiverName = s.receiver?.name || 'Receiver';
  const st = getStatusMeta(s.status);
  const reminderLine = s.lastReminderSentAt
    ? ` · Reminded (${s.reminderCount || 1}x)`
    : '';

  return `
    <div class="list-row" style="flex-direction:column;align-items:stretch;gap:10px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <div class="list-row-main">
          <span class="list-row-title">${escapeHtml(senderName)} pays ${escapeHtml(receiverName)}</span>
          <span class="list-row-meta">
            <span class="status-label ${st.cls}">
              <i data-lucide="${st.icon}"></i>
              <span>${st.label}</span>
            </span>
            · Original <span class="mono-figure">${formatINR(s.originalAmountPaise)}</span>
            ${
              s.amountPaidPaise > 0
                ? ` · Paid <span class="mono-figure">${formatINR(s.amountPaidPaise)}</span>`
                : ''
            }${reminderLine}
          </span>
        </div>
        <div style="text-align:right;">
          <div class="mono-figure" style="font-size:18px;font-weight:700;color:var(--heading-color);">
            ${formatINR(s.remainingAmountPaise)}
          </div>
          <div style="font-size:11px;color:var(--text-secondary);">Remaining</div>
        </div>
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm remind-settlement-btn" data-id="${escapeHtml(s._id)}">
          <i data-lucide="bell-ring"></i>
          <span>Remind</span>
        </button>
        <button type="button" class="btn btn-outline btn-sm upi-qr-btn" data-id="${escapeHtml(s._id)}">
          <i data-lucide="qr-code"></i>
          <span>UPI Pay / QR</span>
        </button>
        <button type="button" class="btn btn-primary btn-sm pay-settlement-btn" data-id="${escapeHtml(s._id)}">
          <i data-lucide="check"></i>
          <span>Record Payment</span>
        </button>
      </div>
    </div>
  `;
}

export function openReminderModal(ctx, settlement) {
  const senderName = settlement.sender?.name || 'Friend';
  const receiverName = settlement.receiver?.name || 'Friend';
  const receiverUpi = settlement.receiver?.upiId || '';
  const tripName = settlement._tripName || ctx.state.activeTrip?.name || 'our trip';
  const amountText = formatINR(settlement.remainingAmountPaise);
  const upiSuffix = receiverUpi ? ` You can pay to my UPI ID: ${receiverUpi}.` : '';
  const defaultMessage = `Hey ${senderName}! Friendly reminder that you still owe ${amountText} to ${receiverName} from our ${tripName}.${upiSuffix} Let's settle up whenever you're free!`;
  const lastSentInfo = settlement.lastReminderSentAt
    ? `Last marked as sent: ${formatDateTimeShort(settlement.lastReminderSentAt)} (${settlement.reminderCount || 1} total).`
    : 'No reminder logged yet for this balance.';

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="reconciliation-box">
        <div class="reconciliation-row">
          <span>Who owes whom</span>
          <strong>${escapeHtml(senderName)} → ${escapeHtml(receiverName)}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Exact Outstanding Amount</span>
          <strong class="mono-figure">${amountText}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Status</span>
          <strong>${escapeHtml(formatSettlementStatus(settlement.status))}</strong>
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="reminder-message-text">Friendly Reminder Message</label>
        <textarea id="reminder-message-text" class="form-textarea" rows="4" maxlength="600">${escapeHtml(defaultMessage)}</textarea>
        <span class="list-row-meta">${escapeHtml(lastSentInfo)}</span>
      </div>

      <div class="reminder-actions-row">
        <button type="button" class="btn btn-outline" id="reminder-copy-btn">
          <i data-lucide="copy"></i>
          <span>Copy Message</span>
        </button>
        <a
          id="reminder-whatsapp-link"
          class="btn btn-whatsapp"
          href="https://wa.me/?text=${encodeURIComponent(defaultMessage)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          <i data-lucide="message-circle"></i>
          <span>Share on WhatsApp</span>
        </a>
        <button type="button" class="btn btn-primary" id="reminder-mark-sent-btn">
          <i data-lucide="check-check"></i>
          <span>Mark Reminder as Sent</span>
        </button>
      </div>

      <p class="text-muted" style="font-size:12px;">
        Tripmate never sends messages automatically. Review your note above, share it via WhatsApp or copy it, and optionally mark it as sent for trip activity tracking.
      </p>

      <div class="modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
      </div>
    </div>
  `;

  ctx.openModal(`Friendly Reminder · ${senderName}`, bodyHtml);

  const textarea = document.getElementById('reminder-message-text');
  const waLink = document.getElementById('reminder-whatsapp-link');

  textarea?.addEventListener('input', () => {
    if (waLink) {
      waLink.href = `https://wa.me/?text=${encodeURIComponent(textarea.value)}`;
    }
  });

  document.getElementById('reminder-copy-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(textarea?.value || defaultMessage);
      ctx.showToast('Reminder message copied to clipboard.', 'success');
    } catch {
      ctx.showToast('Select the message text above and copy it.', 'warning');
    }
  });

  document.getElementById('reminder-mark-sent-btn')?.addEventListener('click', async () => {
    try {
      await api.markReminderSent(settlement._id);
      ctx.showToast(`Reminder for ${senderName} logged in Recent Activity.`, 'success');
      ctx.closeModal();
      await ctx.refreshActiveTripData();
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

export function openRecordPaymentModal(ctx, settlement) {
  const senderName = settlement.sender?.name || 'Sender';
  const receiverName = settlement.receiver?.name || 'Receiver';
  const remainingRupees = paiseToRupeesInput(settlement.remainingAmountPaise);

  const bodyHtml = `
    <form id="record-payment-form" class="form-grid">
      <div class="form-field full-span">
        <div class="reconciliation-box">
          <div class="reconciliation-row">
            <span>Transfer Direction</span>
            <strong>${escapeHtml(senderName)} pays ${escapeHtml(receiverName)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Current Status</span>
            <strong>${escapeHtml(formatSettlementStatus(settlement.status))}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Remaining Amount Due</span>
            <strong class="mono-figure">${formatINR(settlement.remainingAmountPaise)}</strong>
          </div>
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="pay-amount">Amount Paid Now (₹ INR)</label>
        <input id="pay-amount" class="form-input mono-figure" type="number" step="0.01" min="0.01"
          max="${escapeHtml(remainingRupees)}" required value="${escapeHtml(remainingRupees)}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="pay-method">Payment Method</label>
        <select id="pay-method" class="form-select">
          <option value="upi">UPI</option>
          <option value="cash">Cash</option>
          <option value="bank">Bank Transfer</option>
          <option value="other">Other</option>
        </select>
      </div>

      <div class="form-field full-span">
        <label class="form-label" for="pay-note">Note (optional)</label>
        <input id="pay-note" class="form-input" type="text" maxlength="200"
          placeholder="e.g. Paid first ₹200 via GPay" />
      </div>

      <div class="form-field full-span modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">Confirm Payment Recorded</button>
      </div>
    </form>
  `;

  ctx.openModal('Record Full or Partial Payment', bodyHtml);
  document.getElementById('record-payment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(document.getElementById('pay-amount').value);
    const method = document.getElementById('pay-method').value;
    const note = document.getElementById('pay-note').value.trim();

    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      ctx.showToast('Enter a positive repayment amount.', 'error');
      return;
    }
    if (amountPaise > settlement.remainingAmountPaise) {
      ctx.showToast(
        `Amount cannot exceed remaining ${formatINR(settlement.remainingAmountPaise)}.`,
        'error'
      );
      return;
    }

    try {
      await api.recordSettlementPayment(settlement._id, {
        amountPaise,
        method,
        note,
        fullPayment: amountPaise === settlement.remainingAmountPaise,
      });
      ctx.closeModal();
      ctx.showToast(
        amountPaise === settlement.remainingAmountPaise
          ? 'Settlement marked as Settled.'
          : `Recorded partial payment of ${formatINR(amountPaise)}.`,
        'success'
      );
      await ctx.refreshActiveTripData();
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

export async function openUpiPaymentModal(ctx, settlement) {
  const receiver = settlement.receiver || {};
  const sender = settlement.sender || {};
  const tripName = settlement._tripName || ctx.state.activeTrip?.name || 'Tripmate';
  const myUserId = ctx.state.user?.id ? String(ctx.state.user.id) : '';
  const receiverIsMe = myUserId && receiver.userId && String(receiver.userId) === myUserId;
  let currentUpi = (receiver.upiId || '').trim();
  const paymentNote = `${tripName} settlement (${sender.name || 'Friend'} to ${receiver.name || 'Friend'})`;

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="reconciliation-box">
        <div class="reconciliation-row">
          <span>Payer (Sender)</span>
          <strong>${escapeHtml(sender.name || 'Friend')}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Recipient (Payee)</span>
          <strong>${escapeHtml(receiver.name || 'Friend')}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Exact Amount</span>
          <strong class="mono-figure">${formatINR(settlement.remainingAmountPaise)}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Status</span>
          <strong>${escapeHtml(formatSettlementStatus(settlement.status))}</strong>
        </div>
        <div class="reconciliation-row">
          <span>Payment Note</span>
          <span style="text-align:right;max-width:65%;">${escapeHtml(paymentNote)}</span>
        </div>
      </div>

      ${
        receiverIsMe
          ? `<div class="auth-error-box" style="background:var(--bg-notice);border-color:var(--border-notice);color:var(--warning-text);display:${currentUpi ? 'none' : 'block'};" id="upi-self-notice">
               You are the recipient of this transfer. Add your UPI ID in your <a href="/account" data-route="/account" id="upi-go-account-link" style="text-decoration:underline;font-weight:700;">Account Profile</a> so friends can pay you directly.
             </div>`
          : ''
      }

      <form id="upi-generate-form" style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;">
        <div class="form-field">
          <label class="form-label" for="upi-id-input">${escapeHtml(receiver.name || 'Recipient')}'s UPI ID</label>
          <input id="upi-id-input" class="form-input mono-figure" type="text" required
            placeholder="e.g. name@okaxis" value="${escapeHtml(currentUpi)}" />
        </div>
        <button type="submit" class="btn btn-secondary">Save &amp; Enable UPI</button>
      </form>

      <div id="upi-qr-result"></div>

      <div class="modal-actions" style="margin-top:4px;">
        <button type="button" class="btn btn-outline" data-action="close-modal">Close</button>
        <button type="button" class="btn btn-primary" id="upi-confirm-paid-btn">
          I Have Completed This Payment
        </button>
      </div>
    </div>
  `;

  ctx.openModal(`Pay via UPI · ${sender.name || 'Friend'} → ${receiver.name || 'Friend'}`, bodyHtml);

  document.getElementById('upi-go-account-link')?.addEventListener('click', () => {
    ctx.closeModal();
  });

  async function loadQr(upiId) {
    const resultEl = document.getElementById('upi-qr-result');
    if (!resultEl) return;
    if (!upiId) {
      resultEl.innerHTML = `
        <div class="reconciliation-box" style="text-align:center;">
          <p style="font-weight:600;color:var(--warning-text);margin-bottom:4px;">UPI payment link is paused until ${escapeHtml(receiver.name || 'the recipient')} has a UPI ID.</p>
          <p class="text-muted" style="font-size:13px;">
            Enter ${escapeHtml(receiver.name || 'the recipient')}'s verified UPI ID above (never your own) to generate the exact payment link and QR code.
          </p>
        </div>`;
      return;
    }

    resultEl.innerHTML = `<div class="skeleton-block" style="height:220px;"></div>`;
    try {
      const res = await api.generateUpiQr({
        upiId,
        payeeName: receiver.name || 'Tripmate Friend',
        amountPaise: settlement.remainingAmountPaise,
        note: paymentNote,
      });

      resultEl.innerHTML = `
        <div class="upi-qr-box">
          <img src="${res.qrDataUrl}" alt="UPI QR code to pay ${escapeHtml(res.payeeName)}" />
          <div class="mono-figure" style="font-weight:700;color:var(--heading-color);">
            ${escapeHtml(sender.name || 'Sender')} pays ${formatINR(res.amountPaise)} to ${escapeHtml(res.payeeName)} (${escapeHtml(upiId)})
          </div>
          <div class="upi-uri-text">${escapeHtml(res.upiUri)}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(res.upiUri)}">Open UPI App</a>
            <button type="button" class="btn btn-outline btn-sm" id="copy-upi-uri-btn">Copy Payment Link</button>
          </div>
          <p class="text-muted" style="font-size:12px;">
            Opening a UPI app or scanning this QR code does <strong>not</strong> automatically mark the balance Settled. Return here and click "I Have Completed This Payment" after confirming the transfer.
          </p>
        </div>
      `;

      document.getElementById('copy-upi-uri-btn')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(res.upiUri);
          ctx.showToast('UPI payment link copied.', 'success');
        } catch {
          ctx.showToast('Copy the UPI URI text shown above.', 'warning');
        }
      });
    } catch (err) {
      resultEl.innerHTML = `<p class="text-danger" style="font-size:13px;">${escapeHtml(err.message)}</p>`;
    }
  }

  document.getElementById('upi-generate-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const upiId = document.getElementById('upi-id-input').value.trim();
    if (!upiId) return;

    if (receiver._id && upiId !== currentUpi) {
      try {
        await api.updateParticipant(receiver._id, { upiId });
        receiver.upiId = upiId;
        currentUpi = upiId;
        const notice = document.getElementById('upi-self-notice');
        if (notice) notice.style.display = 'none';
        ctx.showToast(`Saved UPI ID for ${receiver.name}.`, 'success');
      } catch (err) {
        ctx.handleError(err);
        return;
      }
    }
    await loadQr(upiId);
  });

  document.getElementById('upi-confirm-paid-btn')?.addEventListener('click', () => {
    openRecordPaymentModal(ctx, settlement);
  });

  await loadQr(currentUpi);
}
