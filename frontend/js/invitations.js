import { api } from './api.js';
import { escapeHtml, formatDateShort, formatDateTimeShort } from './calculations.js';

const NOTIF_ICON_MAP = {
  trip_invite: 'mail-plus',
  invite_accepted: 'user-check',
  invite_declined: 'user-x',
  invite_cancelled: 'ban',
  expense_added: 'receipt',
  expense_updated: 'edit-3',
  expense_deleted: 'trash-2',
  settlement_paid: 'check-circle-2',
  reminder_sent: 'bell-ring',
  feedback_status_updated: 'message-square',
};

const STATUS_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export function updateNotificationBadges(unreadCount = 0, pendingInvitationsCount = 0) {
  const total = Number(unreadCount) || 0;
  const label = total > 99 ? '99+' : String(total);

  document.querySelectorAll('.notif-badge').forEach((badge) => {
    badge.textContent = label;
    badge.classList.toggle('hidden', total <= 0);
  });

  document.querySelectorAll('[data-action="open-notifications"]').forEach((btn) => {
    btn.setAttribute(
      'aria-label',
      total > 0 ? `Notifications (${total} unread)` : 'Notifications'
    );
    btn.setAttribute(
      'title',
      total > 0 ? `${total} unread notification${total === 1 ? '' : 's'}` : 'Notifications'
    );
  });

  const pendingBadge = document.getElementById('account-pending-invite-count');
  if (pendingBadge) {
    const pCount = Number(pendingInvitationsCount) || 0;
    pendingBadge.textContent = pCount > 0 ? `${pCount} pending` : '';
    pendingBadge.classList.toggle('hidden', pCount <= 0);
  }
}

function buildIncomingInvitationCardHtml(inv) {
  const trip = inv.trip;
  const inviter = inv.inviter;
  const status = inv.status || 'pending';
  const statusLabel = STATUS_LABELS[status] || status;
  const isPending = status === 'pending';

  const dateLine =
    trip?.startDate && trip?.endDate
      ? `${formatDateShort(trip.startDate)} – ${formatDateShort(trip.endDate)}`
      : '';
  const metaParts = [];
  if (trip?.destination) metaParts.push(escapeHtml(trip.destination));
  if (dateLine) metaParts.push(escapeHtml(dateLine));
  if (trip?.memberCount) {
    metaParts.push(`${trip.memberCount} traveller${trip.memberCount === 1 ? '' : 's'}`);
  }

  return `
    <div class="invitation-card ${isPending ? 'is-pending' : ''}">
      <div class="invitation-card-main">
        <div class="invitation-card-top">
          <strong class="invitation-trip-name">${escapeHtml(trip?.name || 'Shared Trip')}</strong>
          <span class="invite-status-text invite-status-${escapeHtml(status)}">${escapeHtml(statusLabel)}</span>
        </div>
        <div class="invitation-meta">
          Invited by <strong>${escapeHtml(inviter?.name || 'A Tripmate user')}</strong>${
            inviter?.accountId ? ` (<span class="mono-figure">${escapeHtml(inviter.accountId)}</span>)` : ''
          }
        </div>
        ${
          metaParts.length
            ? `<div class="invitation-meta">${metaParts.join(' · ')}</div>`
            : ''
        }
        <div class="invitation-time">Sent ${escapeHtml(formatDateTimeShort(inv.createdAt))}</div>
      </div>

      <div class="invitation-card-actions">
        ${
          isPending
            ? `
          <button type="button" class="btn btn-primary btn-sm accept-invite-btn" data-invite-id="${escapeHtml(inv.id)}">
            Accept
          </button>
          <button type="button" class="btn btn-danger-outline btn-sm decline-invite-btn" data-invite-id="${escapeHtml(inv.id)}">
            Decline
          </button>
        `
            : status === 'accepted' && trip?.id
            ? `
          <button type="button" class="btn btn-outline btn-sm open-invited-trip-btn" data-trip-id="${escapeHtml(trip.id)}">
            Open Trip
          </button>
        `
            : ''
        }
      </div>
    </div>
  `;
}

function bindIncomingInvitationActions(container, ctx, onAfterChange) {
  container.querySelectorAll('.accept-invite-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.inviteId;
      if (!id) return;
      btn.disabled = true;
      try {
        const res = await api.acceptInvitation(id);
        ctx.showToast(res.message || 'Invitation accepted!', 'success');
        if (typeof onAfterChange === 'function') await onAfterChange();
        await ctx.refreshNotifications();
        if (res.tripId) {
          ctx.closeModal();
          await ctx.navigateToTrip(res.tripId);
        }
      } catch (err) {
        btn.disabled = false;
        ctx.handleError(err);
      }
    });
  });

  container.querySelectorAll('.decline-invite-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.inviteId;
      if (!id) return;
      btn.disabled = true;
      try {
        const res = await api.declineInvitation(id);
        ctx.showToast(res.message || 'Invitation declined.', 'success');
        await ctx.refreshNotifications();
        if (typeof onAfterChange === 'function') await onAfterChange();
      } catch (err) {
        btn.disabled = false;
        ctx.handleError(err);
      }
    });
  });

  container.querySelectorAll('.open-invited-trip-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tripId = btn.dataset.tripId;
      if (!tripId) return;
      ctx.closeModal();
      await ctx.navigateToTrip(tripId);
    });
  });
}

export async function renderAccountInvitationsPanel(ctx) {
  const container = document.getElementById('account-invitations-list');
  if (!container) return;

  if (!ctx.state.user) {
    container.innerHTML = '';
    return;
  }

  const invitations = ctx.state.incomingInvitations || [];
  if (invitations.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="border:none;padding:28px 16px;">
        <i data-lucide="mail"></i>
        <p>No trip invitations yet. Share your Account ID (<span class="mono-figure">${escapeHtml(ctx.state.user.accountId || '')}</span>) with friends so they can invite you to their trips.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = `<div class="invitation-list">${invitations
    .map(buildIncomingInvitationCardHtml)
    .join('')}</div>`;

  bindIncomingInvitationActions(container, ctx, async () => {
    await renderAccountInvitationsPanel(ctx);
  });
  if (window.lucide) window.lucide.createIcons();
}

function feedbackStatusClass(status) {
  if (status === 'Resolved') return 'fb-status-resolved';
  if (status === 'Under Review') return 'fb-status-review';
  return 'fb-status-new';
}

async function openMyFeedbackDetailModal(feedbackId, ctx) {
  ctx.openModal(
    'Feedback Status Details',
    `<div style="padding:18px 0;"><div class="skeleton-block"></div><div class="skeleton-block" style="width:72%;"></div></div>`
  );
  try {
    const res = await api.getMyFeedbackById(feedbackId);
    const fb = res.feedback;
    const bodyHtml = `
      <div class="admin-detail-stack">
        <div class="reconciliation-box">
          <div class="reconciliation-row">
            <span>Status</span>
            <strong class="fb-status-text ${feedbackStatusClass(fb.status)}">${escapeHtml(fb.status)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Category</span>
            <strong>${escapeHtml(fb.category)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Submitted On</span>
            <span>${escapeHtml(formatDateTimeShort(fb.createdAt))}</span>
          </div>
          <div class="reconciliation-row">
            <span>Last Updated</span>
            <span>${escapeHtml(formatDateTimeShort(fb.updatedAt))}</span>
          </div>
        </div>

        <div>
          <div class="form-label" style="margin-bottom:6px;">Subject</div>
          <div style="font-weight:700;font-size:15px;color:var(--heading-color);">${escapeHtml(fb.subject)}</div>
        </div>

        <div>
          <div class="form-label" style="margin-bottom:6px;">Your Message</div>
          <div class="reminder-preview-box">${escapeHtml(fb.description)}</div>
        </div>

        <div class="modal-actions" style="justify-content:space-between;">
          <button type="button" class="btn btn-outline btn-sm" id="fb-detail-back-notifs">Back to Notifications</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Close</button>
        </div>
      </div>
    `;
    ctx.openModal('Feedback Status Details', bodyHtml);
    document.getElementById('fb-detail-back-notifs')?.addEventListener('click', () => {
      openNotificationsModal(ctx, 'notifications');
    });
  } catch (err) {
    ctx.openModal(
      'Feedback Status Details',
      `<p class="text-danger" style="font-size:14px;">${escapeHtml(err?.message || 'Unable to load feedback submission details.')}</p>
       <div class="modal-actions">
         <button type="button" class="btn btn-outline btn-sm" id="fb-detail-back-notifs">Back to Notifications</button>
         <button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Close</button>
       </div>`
    );
    document.getElementById('fb-detail-back-notifs')?.addEventListener('click', () => {
      openNotificationsModal(ctx, 'notifications');
    });
  }
}

export async function openNotificationsModal(ctx, initialTab = 'notifications') {
  if (!ctx.state.user) return;
  await ctx.refreshNotifications();

  let activeTab = initialTab === 'invitations' ? 'invitations' : 'notifications';

  const renderModalContent = () => {
    const notifications = ctx.state.notifications || [];
    const unreadCount = ctx.state.unreadNotificationsCount || 0;
    const invitations = ctx.state.incomingInvitations || [];
    const pendingCount = ctx.state.pendingInvitationsCount || 0;

    const notificationsHtml =
      notifications.length === 0
        ? `<div class="empty-state" style="border:none;padding:28px 16px;">
             <i data-lucide="bell-off"></i>
             <p>You're all caught up! No notifications yet.</p>
           </div>`
        : `<div class="notif-list">
             ${notifications
               .map((n) => {
                 const icon = NOTIF_ICON_MAP[n.type] || 'bell';
                 const isInvite = n.type === 'trip_invite';
                 const isFeedbackUpdate = n.type === 'feedback_status_updated' && Boolean(n.feedbackId);
                 const clickable = Boolean(n.tripId) || isInvite || isFeedbackUpdate;
                 return `
                   <div class="notif-row ${n.isRead ? '' : 'unread'} ${clickable ? 'is-clickable' : ''}"
                        data-notif-id="${escapeHtml(n.id)}"
                        data-notif-type="${escapeHtml(n.type)}"
                        data-trip-id="${escapeHtml(n.tripId || '')}"
                        data-feedback-id="${escapeHtml(n.feedbackId || '')}">
                     <span class="activity-icon" aria-hidden="true">
                       <i data-lucide="${icon}"></i>
                     </span>
                     <div class="notif-content">
                       <div class="notif-title">${escapeHtml(n.title)}</div>
                       <div class="notif-message">${escapeHtml(n.message)}</div>
                       <div class="notif-time">${escapeHtml(formatDateTimeShort(n.createdAt))}</div>
                     </div>
                     ${n.isRead ? '' : '<span class="notif-unread-dot" aria-label="Unread"></span>'}
                   </div>`;
               })
               .join('')}
           </div>`;

    const invitationsHtml =
      invitations.length === 0
        ? `<div class="empty-state" style="border:none;padding:28px 16px;">
             <i data-lucide="mail"></i>
             <p>No trip invitations received yet.</p>
           </div>`
        : `<div class="invitation-list">${invitations
            .map(buildIncomingInvitationCardHtml)
            .join('')}</div>`;

    const bodyHtml = `
      <div class="notif-modal-header-bar">
        <div class="auth-tabs-bar" style="flex:1;">
          <button type="button" class="auth-tab-btn ${activeTab === 'notifications' ? 'active' : ''}" data-notif-tab="notifications">
            Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
          <button type="button" class="auth-tab-btn ${activeTab === 'invitations' ? 'active' : ''}" data-notif-tab="invitations">
            Invitations${pendingCount > 0 ? ` (${pendingCount})` : ''}
          </button>
        </div>
        ${
          activeTab === 'notifications' && unreadCount > 0
            ? `<button type="button" class="btn btn-outline btn-sm" id="notif-mark-all-btn">Mark all read</button>`
            : ''
        }
      </div>

      <div class="notif-modal-body-scroll">
        ${activeTab === 'notifications' ? notificationsHtml : invitationsHtml}
      </div>
    `;

    ctx.openModal('Notifications & Invitations', bodyHtml);

    const modalBody = document.getElementById('modal-body');
    if (!modalBody) return;

    modalBody.querySelectorAll('[data-notif-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.notifTab;
        renderModalContent();
      });
    });

    document.getElementById('notif-mark-all-btn')?.addEventListener('click', async () => {
      try {
        await api.markAllNotificationsRead();
        ctx.state.unreadNotificationsCount = 0;
        ctx.state.notifications = (ctx.state.notifications || []).map((n) => ({
          ...n,
          isRead: true,
        }));
        updateNotificationBadges(0, ctx.state.pendingInvitationsCount);
        renderModalContent();
      } catch (err) {
        ctx.handleError(err);
      }
    });

    modalBody.querySelectorAll('.notif-row').forEach((row) => {
      row.addEventListener('click', async () => {
        const notifId = row.dataset.notifId;
        const type = row.dataset.notifType;
        const tripId = row.dataset.tripId;
        const feedbackId = row.dataset.feedbackId;
        const target = (ctx.state.notifications || []).find((n) => n.id === notifId);

        if (target && !target.isRead) {
          try {
            const res = await api.markNotificationRead(notifId);
            target.isRead = true;
            ctx.state.unreadNotificationsCount = res.unreadCount ?? Math.max(0, ctx.state.unreadNotificationsCount - 1);
            updateNotificationBadges(ctx.state.unreadNotificationsCount, ctx.state.pendingInvitationsCount);
          } catch {
            // Non-blocking
          }
        }

        if (type === 'feedback_status_updated' && feedbackId) {
          await openMyFeedbackDetailModal(feedbackId, ctx);
        } else if (type === 'trip_invite') {
          activeTab = 'invitations';
          renderModalContent();
        } else if (type === 'invite_declined' || type === 'invite_cancelled') {
          renderModalContent();
        } else if (tripId) {
          ctx.closeModal();
          await ctx.navigateToTrip(tripId);
        } else {
          renderModalContent();
        }
      });
    });

    bindIncomingInvitationActions(modalBody, ctx, async () => {
      renderModalContent();
    });
  };

  renderModalContent();
}

export async function renderTripInviteSection(ctx) {
  const container = document.getElementById('trip-invite-panel');
  if (!container) return;

  const activeTrip = ctx.state.activeTrip;
  if (!activeTrip?._id) {
    container.innerHTML = '';
    return;
  }

  let sentInvitations = [];
  let lookupResult = null;
  let lookupError = '';
  let lastQuery = '';

  const myUserId = ctx.state.user?.id ? String(ctx.state.user.id) : '';
  const isOwner = myUserId && String(activeTrip.createdBy) === myUserId;

  const loadSent = async () => {
    try {
      const res = await api.listTripInvitations(activeTrip._id);
      sentInvitations = res.invitations || [];
    } catch {
      sentInvitations = [];
    }
  };

  const draw = () => {
    let lookupHtml = '';
    if (lookupError) {
      lookupHtml = `<div class="lookup-result-box is-error">${escapeHtml(lookupError)}</div>`;
    } else if (lookupResult) {
      let actionHtml = '';
      if (lookupResult.isSelf) {
        actionHtml = `<span class="text-muted" style="font-size:13px;font-weight:600;">This is your Account ID</span>`;
      } else if (lookupResult.alreadyMember) {
        actionHtml = `<span class="invite-status-text invite-status-accepted">Already a member</span>`;
      } else if (lookupResult.hasPendingInvite) {
        actionHtml = `<span class="invite-status-text invite-status-pending">Invitation pending</span>`;
      } else {
        actionHtml = `<button type="button" class="btn btn-primary btn-sm" id="send-account-invite-btn" data-account-id="${escapeHtml(lookupResult.accountId)}">Send Invitation</button>`;
      }

      lookupHtml = `
        <div class="lookup-result-box">
          <div>
            <strong>${escapeHtml(lookupResult.name)}</strong>
            <span class="mono-figure text-muted" style="margin-left:8px;font-size:12px;">${escapeHtml(lookupResult.accountId)}</span>
          </div>
          <div>${actionHtml}</div>
        </div>`;
    }

    const sentHtml =
      sentInvitations.length === 0
        ? `<p class="text-muted" style="font-size:13px;margin-top:8px;">No Account ID invitations sent for this trip yet.</p>`
        : `<div class="list-rows" style="margin-top:10px;">
             ${sentInvitations
               .map((inv) => {
                 const status = inv.status || 'pending';
                 const label = STATUS_LABELS[status] || status;
                 const canCancel =
                   status === 'pending' &&
                   (isOwner || (inv.inviter?.id && String(inv.inviter.id) === myUserId));
                 return `
                   <div class="list-row">
                     <div class="list-row-main">
                       <span class="list-row-title">
                         ${escapeHtml(inv.invitee?.name || inv.inviteeAccountId)}
                         <span class="mono-figure text-muted" style="font-size:12px;font-weight:500;margin-left:6px;">${escapeHtml(inv.inviteeAccountId)}</span>
                       </span>
                       <span class="list-row-meta">
                         Invited by ${escapeHtml(inv.inviter?.name || 'Member')} · ${escapeHtml(formatDateTimeShort(inv.createdAt))}
                       </span>
                     </div>
                     <div class="list-row-right">
                       <span class="invite-status-text invite-status-${escapeHtml(status)}">${escapeHtml(label)}</span>
                       ${
                         canCancel
                           ? `<button type="button" class="btn btn-danger-outline btn-sm cancel-trip-invite-btn" data-invite-id="${escapeHtml(inv.id)}">Cancel</button>`
                           : ''
                       }
                     </div>
                   </div>`;
               })
               .join('')}
           </div>`;

    container.innerHTML = `
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Invite Registered Friends by Account ID</h3>
          <p class="panel-subtitle">Search using a friend's Account ID (e.g. USR-K8P492) to send an in-app trip invitation</p>
        </div>
      </div>

      <form id="invite-lookup-form" style="display:grid;grid-template-columns:1fr auto;gap:8px;margin-bottom:10px;">
        <input id="invite-account-id-input" class="form-input mono-figure" type="text" maxlength="20"
          placeholder="Enter Account ID (e.g. USR-K8P492)" value="${escapeHtml(lastQuery)}" autocomplete="off" />
        <button type="submit" class="btn btn-secondary">Search User</button>
      </form>

      ${lookupHtml}

      <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);">
        <h4 style="font-size:14px;font-weight:700;color:var(--heading-color);">Trip Invitations</h4>
        ${sentHtml}
      </div>
    `;

    document.getElementById('invite-lookup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('invite-account-id-input');
      const raw = (input?.value || '').trim().toUpperCase();
      lastQuery = raw;
      lookupResult = null;
      lookupError = '';

      if (!raw) {
        lookupError = 'Enter an Account ID to search.';
        draw();
        return;
      }

      try {
        const res = await api.lookupUserByAccountId(raw, activeTrip._id);
        lookupResult = res.user;
      } catch (err) {
        lookupError = err?.message || 'Unable to find that Account ID.';
      }
      draw();
    });

    document.getElementById('send-account-invite-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const accountId = btn.dataset.accountId;
      if (!accountId) return;
      btn.disabled = true;
      try {
        const res = await api.createInvitation(activeTrip._id, accountId);
        ctx.showToast(res.message || 'Invitation sent!', 'success');
        lookupResult = { ...lookupResult, hasPendingInvite: true };
        await loadSent();
        draw();
      } catch (err) {
        btn.disabled = false;
        ctx.handleError(err);
      }
    });

    container.querySelectorAll('.cancel-trip-invite-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.inviteId;
        if (!id) return;
        btn.disabled = true;
        try {
          const res = await api.cancelInvitation(id);
          ctx.showToast(res.message || 'Invitation cancelled.', 'success');
          await loadSent();
          draw();
        } catch (err) {
          btn.disabled = false;
          ctx.handleError(err);
        }
      });
    });

    if (window.lucide) window.lucide.createIcons();
  };

  await loadSent();
  draw();
}
