import { api } from './api.js';
import {
  computeTripStatus,
  escapeHtml,
  formatDateShort,
  formatINR,
  getTripCoverImage,
  toDateInputValue,
} from './calculations.js';
import { renderTripInviteSection } from './invitations.js';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'THB'];

export function openCreateTripModal(ctx, tripToEdit = null) {
  const isEdit = Boolean(tripToEdit);
  const today = toDateInputValue(new Date());
  const defaultEnd = toDateInputValue(new Date(Date.now() + 5 * 86400000));
  const currentCurrency = tripToEdit?.currency || 'INR';
  const myName = ctx.state.user?.name || '';
  const myUpi = ctx.state.user?.upiId || '';

  const bodyHtml = `
    <form id="trip-form" class="form-grid">
      <div class="form-field full-span">
        <label class="form-label" for="trip-name">Trip Name</label>
        <input id="trip-name" class="form-input" type="text" required maxlength="120"
          placeholder="e.g. Tawang & Sela Pass Road Trip"
          value="${escapeHtml(tripToEdit?.name || '')}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="trip-destination">Destination</label>
        <input id="trip-destination" class="form-input" type="text" required maxlength="120"
          placeholder="e.g. Arunachal Pradesh"
          value="${escapeHtml(tripToEdit?.destination || '')}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="trip-currency">Currency</label>
        <select id="trip-currency" class="form-select">
          ${CURRENCIES.map(
            (code) =>
              `<option value="${code}" ${currentCurrency === code ? 'selected' : ''}>${code}</option>`
          ).join('')}
        </select>
      </div>

      <div class="form-field">
        <label class="form-label" for="trip-start">Start Date</label>
        <input id="trip-start" class="form-input" type="date" required
          value="${escapeHtml(tripToEdit ? toDateInputValue(tripToEdit.startDate) : today)}" />
      </div>

      <div class="form-field">
        <label class="form-label" for="trip-end">End Date</label>
        <input id="trip-end" class="form-input" type="date" required
          value="${escapeHtml(tripToEdit ? toDateInputValue(tripToEdit.endDate) : defaultEnd)}" />
      </div>

      <div class="form-field full-span">
        <label class="form-label" for="trip-cover">Cover Image URL (optional)</label>
        <input id="trip-cover" class="form-input" type="url" maxlength="500"
          placeholder="https://... (leave blank for a scenic default)"
          value="${escapeHtml(tripToEdit?.coverImage || '')}" />
      </div>

      ${
        isEdit
          ? ''
          : `
        <div class="form-field full-span">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <label class="form-label">Participants (your account is included automatically)</label>
            <button type="button" id="add-initial-person-btn" class="btn btn-outline btn-sm">+ Add Person</button>
          </div>
          <div id="initial-participants-list" style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
            <div class="initial-person-row" data-is-self="true" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;">
              <input class="form-input person-name-input" type="text" placeholder="Your name" required value="${escapeHtml(myName)}" />
              <input class="form-input person-upi-input" type="text" placeholder="Your UPI ID (optional)" value="${escapeHtml(myUpi)}" />
              <span class="text-muted" style="font-size:12px;font-weight:600;padding:0 10px;">You</span>
            </div>
            <div class="initial-person-row" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
              <input class="form-input person-name-input" type="text" placeholder="Friend name (e.g. Bhavya)" />
              <input class="form-input person-upi-input" type="text" placeholder="UPI ID (optional)" />
              <button type="button" class="btn btn-danger-outline btn-sm remove-person-row" title="Remove">Remove</button>
            </div>
          </div>
        </div>
      `
      }

      <div class="form-field full-span modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Trip Changes' : 'Create Trip'}</button>
      </div>
    </form>
  `;

  ctx.openModal(isEdit ? 'Edit Trip Details' : 'Create a New Trip', bodyHtml);

  const listEl = document.getElementById('initial-participants-list');
  const addPersonBtn = document.getElementById('add-initial-person-btn');

  if (addPersonBtn && listEl) {
    addPersonBtn.addEventListener('click', () => {
      const row = document.createElement('div');
      row.className = 'initial-person-row';
      row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;';
      row.innerHTML = `
        <input class="form-input person-name-input" type="text" placeholder="Friend name" />
        <input class="form-input person-upi-input" type="text" placeholder="UPI ID (optional)" />
        <button type="button" class="btn btn-danger-outline btn-sm remove-person-row">Remove</button>
      `;
      listEl.appendChild(row);
    });

    listEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.remove-person-row');
      if (!btn) return;
      btn.closest('.initial-person-row')?.remove();
    });
  }

  document.getElementById('trip-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('trip-name').value.trim();
    const destination = document.getElementById('trip-destination').value.trim();
    const currency = document.getElementById('trip-currency')?.value || 'INR';
    const startDate = document.getElementById('trip-start').value;
    const endDate = document.getElementById('trip-end').value;
    const coverImage = document.getElementById('trip-cover')?.value.trim() || '';

    if (!name || !destination || !startDate || !endDate) {
      ctx.showToast('Please fill in all required trip fields.', 'error');
      return;
    }

    try {
      if (isEdit) {
        await api.updateTrip(tripToEdit._id, {
          name,
          destination,
          currency,
          startDate,
          endDate,
          coverImage,
        });
        ctx.closeModal();
        ctx.showToast('Trip details updated.', 'success');
        await ctx.refreshActiveTripData();
      } else {
        const rows = Array.from(document.querySelectorAll('.initial-person-row'));
        const participants = rows
          .map((row) => ({
            name: row.querySelector('.person-name-input')?.value.trim() || '',
            upiId: row.querySelector('.person-upi-input')?.value.trim() || '',
            isSelf: row.dataset.isSelf === 'true',
          }))
          .filter((p) => p.name);

        const res = await api.createTrip({
          name,
          destination,
          currency,
          startDate,
          endDate,
          coverImage,
          participants,
        });
        ctx.closeModal();
        ctx.showToast(`Trip "${res.trip.name}" created (${res.trip.tripCode}).`, 'success');
        await ctx.navigateToTrip(res.trip._id);
      }
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

export function openJoinCodeModal(ctx) {
  const bodyHtml = `
    <form id="join-code-modal-form" class="form-grid">
      <div class="form-field full-span">
        <label class="form-label" for="modal-trip-code-input">Trip Sharing Code</label>
        <input id="modal-trip-code-input" class="form-input mono-figure" type="text" required
          placeholder="e.g. TM-7K4P2M" maxlength="20" />
      </div>
      <div class="form-field full-span modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">Open Shared Trip</button>
      </div>
    </form>
  `;
  ctx.openModal('Join Trip by Sharing Code', bodyHtml);
  document.getElementById('join-code-modal-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('modal-trip-code-input').value.trim().toUpperCase();
    if (!code) return;
    try {
      const res = await api.getTripByCode(code);
      ctx.closeModal();
      ctx.showToast(`Opened trip "${res.trip.name}".`, 'success');
      await ctx.navigateToTrip(res.trip._id);
    } catch (err) {
      ctx.handleError(err);
    }
  });
}

const FALLBACK_COVER = '/assets/images/hero_arunachal_roadtrip_1797339319964.jpg';

export function renderTripsPageView(ctx) {
  const container = document.getElementById('page-trips-content');
  if (!container) return;

  const { trips, tripsFilters, tripsLoading } = ctx.state;
  const q = tripsFilters?.q || '';
  const status = tripsFilters?.status || 'all';
  const sort = tripsFilters?.sort || 'recent';

  let contentHtml = '';
  if (tripsLoading) {
    contentHtml = `
      <div class="trips-grid">
        <div class="panel-card"><div class="skeleton-block" style="height:140px;"></div><div class="skeleton-block"></div></div>
        <div class="panel-card"><div class="skeleton-block" style="height:140px;"></div><div class="skeleton-block"></div></div>
        <div class="panel-card"><div class="skeleton-block" style="height:140px;"></div><div class="skeleton-block"></div></div>
      </div>`;
  } else if (!trips || trips.length === 0) {
    const isFiltered = Boolean(q.trim()) || (status && status !== 'all');
    contentHtml = isFiltered
      ? `
        <div class="empty-state">
          <i data-lucide="search"></i>
          <h3>No matching trips found</h3>
          <p>Try clearing your search term or switching the status filter back to All Trips.</p>
          <button type="button" class="btn btn-outline" id="trips-clear-filters-btn">Clear Filters</button>
        </div>`
      : `
        <div class="empty-state" style="padding:56px 24px;">
          <i data-lucide="compass"></i>
          <h3 style="font-size:22px;">No trips yet? Your next adventure starts here!</h3>
          <p>Create a trip to invite friends, log expenses with exact paisa splits, and keep every settlement crystal clear.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:8px;">
            <button type="button" class="btn btn-primary btn-lg" id="trips-empty-create-btn">
              <i data-lucide="plus"></i>
              <span>Create Your First Trip</span>
            </button>
            <button type="button" class="btn btn-outline btn-lg" id="trips-empty-join-btn">
              <i data-lucide="key-round"></i>
              <span>Join by Code</span>
            </button>
            <button type="button" class="btn btn-secondary btn-lg" id="trips-empty-sample-btn">
              Load Arunachal Example
            </button>
          </div>
        </div>`;
  } else {
    contentHtml = `
      <div class="trips-grid">
        ${trips
          .map((t) => {
            const tripStatus = t.status || computeTripStatus(t.startDate, t.endDate);
            const statusLabel =
              tripStatus === 'upcoming'
                ? 'Upcoming'
                : tripStatus === 'completed'
                ? 'Completed'
                : 'Ongoing';
            const statusIcon =
              tripStatus === 'upcoming'
                ? 'calendar-clock'
                : tripStatus === 'completed'
                ? 'check-circle-2'
                : 'navigation';
            const pCount = t.participantCount ?? t.participants?.length ?? 0;
            const cover = getTripCoverImage(t);

            return `
              <article class="trip-card" data-trip-id="${escapeHtml(t._id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(t.name)}">
                <div class="trip-card-media">
                  <img src="${escapeHtml(cover)}" alt="${escapeHtml(t.destination)} cover" loading="lazy" referrerpolicy="no-referrer" />
                </div>
                <div class="trip-card-body">
                  <div class="trip-card-meta-line">
                    <span class="trip-status-text trip-status-${escapeHtml(tripStatus)}">
                      <i data-lucide="${statusIcon}"></i>
                      <span>${statusLabel}</span>
                    </span>
                    <span class="mono-figure">${escapeHtml(t.tripCode || '')}</span>
                  </div>
                  <h2 class="trip-card-title">${escapeHtml(t.name)}</h2>
                  <div class="trip-card-destination">
                    <i data-lucide="map-pin"></i>
                    <span>${escapeHtml(t.destination)} · ${formatDateShort(t.startDate)} – ${formatDateShort(t.endDate)}</span>
                  </div>
                  <div class="trip-card-footer">
                    <span class="text-muted">${pCount} traveller${pCount === 1 ? '' : 's'} · ${t.expenseCount || 0} expense${t.expenseCount === 1 ? '' : 's'}</span>
                    <span class="trip-card-spend">${formatINR(t.totalExpenditurePaise || 0)}</span>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>`;
  }

  container.innerHTML = `
    <div class="page-intro section-header-row" style="margin-bottom:20px;">
      <div>
        <p class="section-kicker">Your Trips</p>
        <h1 class="page-title">Manage your group adventures</h1>
        <p class="page-lead">Open any trip to view its independent expenses, timeline, settlements, and activity feed.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline" id="trips-page-join-btn">
          <i data-lucide="key-round"></i>
          <span>Join by Code</span>
        </button>
        <button type="button" class="btn btn-primary" id="trips-page-create-btn">
          <i data-lucide="plus"></i>
          <span>Create New Trip</span>
        </button>
      </div>
    </div>

    <div class="trips-toolbar">
      <div class="input-with-icon">
        <i data-lucide="search" class="input-lead-icon"></i>
        <input id="trips-search-input" class="form-input" type="search" placeholder="Search by trip name or destination..." value="${escapeHtml(q)}" />
      </div>
      <select id="trips-status-select" class="form-select" aria-label="Filter trips by status">
        <option value="all" ${status === 'all' ? 'selected' : ''}>All Statuses</option>
        <option value="upcoming" ${status === 'upcoming' ? 'selected' : ''}>Upcoming</option>
        <option value="ongoing" ${status === 'ongoing' ? 'selected' : ''}>Ongoing</option>
        <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
      </select>
      <select id="trips-sort-select" class="form-select" aria-label="Sort trips">
        <option value="recent" ${sort === 'recent' ? 'selected' : ''}>Recently Updated</option>
        <option value="date" ${sort === 'date' ? 'selected' : ''}>Trip Start Date</option>
      </select>
    </div>

    ${contentHtml}
  `;

  // Safe image fallback (avoids inline onerror handlers)
  container.querySelectorAll('.trip-card-media img').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        img.src = FALLBACK_COVER;
      },
      { once: true }
    );
  });

  document.getElementById('trips-page-create-btn')?.addEventListener('click', () => openCreateTripModal(ctx));
  document.getElementById('trips-page-join-btn')?.addEventListener('click', () => openJoinCodeModal(ctx));
  document.getElementById('trips-empty-create-btn')?.addEventListener('click', () => openCreateTripModal(ctx));
  document.getElementById('trips-empty-join-btn')?.addEventListener('click', () => openJoinCodeModal(ctx));
  document.getElementById('trips-empty-sample-btn')?.addEventListener('click', () => ctx.loadArunachalSample());

  document.getElementById('trips-clear-filters-btn')?.addEventListener('click', () => {
    ctx.state.tripsFilters = { q: '', status: 'all', sort: 'recent' };
    ctx.loadTripsList();
  });

  let searchTimer = null;
  document.getElementById('trips-search-input')?.addEventListener('input', (e) => {
    ctx.state.tripsFilters.q = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      ctx.loadTripsList();
    }, 260);
  });

  document.getElementById('trips-status-select')?.addEventListener('change', (e) => {
    ctx.state.tripsFilters.status = e.target.value;
    ctx.loadTripsList();
  });

  document.getElementById('trips-sort-select')?.addEventListener('change', (e) => {
    ctx.state.tripsFilters.sort = e.target.value;
    ctx.loadTripsList();
  });

  container.querySelectorAll('.trip-card').forEach((card) => {
    const open = () => {
      const id = card.dataset.tripId;
      if (id) ctx.navigateToTrip(id);
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

export function renderTripPeopleView(ctx) {
  const container = document.getElementById('view-people');
  if (!container) return;

  const { activeTrip, user } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="users"></i>
        <h3>No trip selected</h3>
        <p>Open a trip from your Trips list to manage its participants and settings.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const participants = activeTrip.participants || [];
  const myUserId = user?.id ? String(user.id) : '';
  const tripStatus = computeTripStatus(activeTrip.startDate, activeTrip.endDate);
  const statusLabel =
    tripStatus === 'upcoming' ? 'Upcoming' : tripStatus === 'completed' ? 'Completed' : 'Ongoing';

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:14px;">
      <div>
        <h2 class="panel-title">People &amp; Trip Settings</h2>
        <p class="panel-subtitle">Manage participants, UPI IDs, sharing code, and details for ${escapeHtml(activeTrip.name)}</p>
      </div>
    </div>

    <div class="dashboard-grid-2">
      <!-- Active Trip Participants -->
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Trip Participants (${participants.length})</h3>
            <p class="panel-subtitle">Every friend involved in splitting bills on this trip</p>
          </div>
        </div>

        <form id="add-participant-form" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:16px;">
          <input id="new-participant-name" class="form-input" type="text" placeholder="Participant name" required maxlength="80" />
          <input id="new-participant-upi" class="form-input" type="text" placeholder="UPI ID (optional)" maxlength="100" />
          <button type="submit" class="btn btn-secondary">Add</button>
        </form>

        ${
          participants.length === 0
            ? `<div class="empty-state" style="border:none;"><p>No participants in this trip yet. Add your first travel companion above.</p></div>`
            : `<div class="list-rows">
                ${participants
                  .map((p) => {
                    const isMe = myUserId && p.userId && String(p.userId) === myUserId;
                    return `
                  <div class="list-row">
                    <div class="list-row-main">
                      <span class="list-row-title">${escapeHtml(p.name)}${isMe ? ' · You' : ''}</span>
                      <span class="list-row-meta mono-figure">${
                        p.upiId ? escapeHtml(p.upiId) : 'No UPI ID saved'
                      }</span>
                    </div>
                    <div class="list-row-right">
                      <button type="button" class="btn btn-outline btn-sm edit-participant-btn" data-id="${escapeHtml(
                        p._id
                      )}">Edit</button>
                      <button type="button" class="btn btn-danger-outline btn-sm delete-participant-btn" data-id="${escapeHtml(
                        p._id
                      )}">Remove</button>
                    </div>
                  </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <!-- Active Trip Settings -->
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Trip Details &amp; Access</h3>
            <p class="panel-subtitle">Share this code only with friends joining this trip</p>
          </div>
          <span class="trip-status-text trip-status-${escapeHtml(tripStatus)}">${statusLabel}</span>
        </div>

        <div class="reconciliation-box" style="margin-bottom:16px;">
          <div class="reconciliation-row">
            <span>Destination</span>
            <strong>${escapeHtml(activeTrip.destination)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Dates</span>
            <strong>${formatDateShort(activeTrip.startDate)} – ${formatDateShort(activeTrip.endDate)}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Currency</span>
            <strong class="mono-figure">${escapeHtml(activeTrip.currency || 'INR')}</strong>
          </div>
          <div class="reconciliation-row">
            <span>Invite / Sharing Code</span>
            <strong class="mono-figure">${escapeHtml(activeTrip.tripCode)}</strong>
          </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" id="people-copy-code-btn">
            <i data-lucide="copy"></i>
            <span>Copy Invite Code</span>
          </button>
          <button type="button" class="btn btn-secondary" id="people-edit-trip-btn">
            <i data-lucide="pencil"></i>
            <span>Edit Trip</span>
          </button>
          <button type="button" class="btn btn-danger-outline" id="people-delete-trip-btn">
            <i data-lucide="trash-2"></i>
            <span>Delete Trip</span>
          </button>
        </div>
      </div>
    </div>

    <div id="trip-invite-panel" class="panel-card" style="margin-top:20px;"></div>
  `;

  document.getElementById('people-copy-code-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(activeTrip.tripCode);
      ctx.showToast(`Trip code ${activeTrip.tripCode} copied.`, 'success');
    } catch {
      ctx.showToast(`Trip code: ${activeTrip.tripCode}`, 'warning');
    }
  });

  document.getElementById('people-edit-trip-btn')?.addEventListener('click', () => {
    openCreateTripModal(ctx, activeTrip);
  });

  document.getElementById('people-delete-trip-btn')?.addEventListener('click', () => {
    ctx.openConfirmModal(
      'Delete Trip',
      `Permanently delete "${activeTrip.name}" along with all participants, expenses, activities, and settlement records?`,
      async () => {
        await api.deleteTrip(activeTrip._id);
        ctx.showToast(`Deleted "${activeTrip.name}".`, 'success');
        ctx.navigateTo('/trips');
      }
    );
  });

  renderTripInviteSection(ctx);
  if (window.lucide) window.lucide.createIcons();
}
