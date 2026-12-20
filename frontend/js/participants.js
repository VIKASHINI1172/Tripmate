import { api } from './api.js';
import { escapeHtml } from './calculations.js';

export function bindParticipantEvents(ctx) {
  const container = document.getElementById('view-people');
  if (!container) return;

  const addForm = document.getElementById('add-participant-form');
  addForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tripId = ctx.state.activeTrip?._id;
    if (!tripId) return;

    const name = document.getElementById('new-participant-name').value.trim();
    const upiId = document.getElementById('new-participant-upi').value.trim();
    if (!name) {
      ctx.showToast('Participant name is required.', 'error');
      return;
    }

    try {
      await api.addParticipant(tripId, { name, upiId });
      ctx.showToast(`Added ${name} to the trip.`, 'success');
      await ctx.refreshActiveTripData();
    } catch (err) {
      ctx.handleError(err);
    }
  });

  container.querySelectorAll('.edit-participant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = (ctx.state.activeTrip?.participants || []).find(
        (item) => String(item._id) === String(btn.dataset.id)
      );
      if (!p) return;
      openEditParticipantModal(ctx, p);
    });
  });

  container.querySelectorAll('.delete-participant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = (ctx.state.activeTrip?.participants || []).find(
        (item) => String(item._id) === String(btn.dataset.id)
      );
      if (!p) return;
      ctx.openConfirmModal(
        'Remove Participant',
        `Remove ${p.name} from this trip? Participants linked to existing expenses cannot be removed until those expenses are updated.`,
        async () => {
          await api.deleteParticipant(p._id);
          ctx.showToast(`Removed ${p.name}.`, 'success');
          await ctx.refreshActiveTripData();
        }
      );
    });
  });
}

export function openEditParticipantModal(ctx, participant) {
  const bodyHtml = `
    <form id="edit-participant-form" class="form-grid">
      <div class="form-field full-span">
        <label class="form-label" for="edit-p-name">Participant Name</label>
        <input id="edit-p-name" class="form-input" type="text" required maxlength="80"
          value="${escapeHtml(participant.name)}" />
      </div>
      <div class="form-field full-span">
        <label class="form-label" for="edit-p-upi">UPI ID (for payment links &amp; QR)</label>
        <input id="edit-p-upi" class="form-input mono-figure" type="text" maxlength="100"
          placeholder="e.g. aarav@okaxis"
          value="${escapeHtml(participant.upiId || '')}" />
      </div>
      <div class="form-field full-span modal-actions">
        <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Participant</button>
      </div>
    </form>
  `;

  ctx.openModal(`Edit ${participant.name}`, bodyHtml);
  document.getElementById('edit-participant-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('edit-p-name').value.trim();
    const upiId = document.getElementById('edit-p-upi').value.trim();
    try {
      await api.updateParticipant(participant._id, { name, upiId });
      ctx.closeModal();
      ctx.showToast('Participant updated.', 'success');
      await ctx.refreshActiveTripData();
    } catch (err) {
      ctx.handleError(err);
    }
  });
}
