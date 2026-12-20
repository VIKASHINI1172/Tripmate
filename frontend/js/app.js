import { api, ApiError } from './api.js';
import {
  escapeHtml,
  formatDateShort,
  formatDateTimeShort,
  formatINR,
} from './calculations.js';
import { applyTheme, initThemeFromCache, toggleTheme } from './theme.js';
import {
  openCreateTripModal,
  openJoinCodeModal,
  renderTripPeopleView,
  renderTripsPageView,
} from './trips.js';
import { bindParticipantEvents } from './participants.js';
import { openExpenseModal, renderExpensesView } from './expenses.js';
import {
  createEmptyItemizedDraft,
  expenseToItemizedDraft,
  renderItemizedBillView,
} from './itemized-bill.js';
import {
  bindSettlementActionButtons,
  renderSettlementsView,
  renderUserObligationsHtml,
} from './settlements.js';
import { renderAnalyticsView, renderDashboardCategoryChart } from './analytics.js';
import {
  bindTimelineEvents,
  renderTimelineGroupsHtml,
  renderTimelineView,
} from './timeline.js';
import {
  openNotificationsModal,
  renderAccountInvitationsPanel,
  updateNotificationBadges,
} from './invitations.js';
import {
  renderFaqPage,
  renderFeedbackPage,
  renderPrivacyPage,
  renderTermsPage,
} from './contentPages.js';
import { mountAdminRoute, refreshAdminChartsOnThemeChange } from './admin.js';

// Apply cached theme immediately to avoid flash before API response
initThemeFromCache();

const PUBLIC_PAGES = new Set([
  '/',
  '/trips',
  '/account',
  '/faq',
  '/feedback',
  '/privacy',
  '/terms',
]);

const ROUTE_TITLES = {
  '/': 'Tripmate — Smart Group Expense Splitter',
  '/dashboard': 'Dashboard · Tripmate',
  '/trips': 'Your Trips · Tripmate',
  '/account': 'Account · Tripmate',
  '/faq': 'FAQ · Tripmate',
  '/feedback': 'Feedback · Tripmate',
  '/privacy': 'Privacy Policy · Tripmate',
  '/terms': 'Terms of Service · Tripmate',
  '/admin': 'Admin Dashboard · Tripmate',
};

const ACTIVITY_ICON_MAP = {
  trip_created: 'compass',
  trip_updated: 'pencil',
  member_joined: 'user-plus',
  participant_added: 'user-plus',
  participant_updated: 'user-check',
  participant_removed: 'user-minus',
  expense_added: 'receipt',
  itemized_bill_added: 'utensils',
  expense_updated: 'edit-3',
  itemized_bill_updated: 'utensils',
  expense_deleted: 'trash-2',
  settlement_paid: 'check-circle-2',
  reminder_sent: 'bell-ring',
};

const state = {
  route: '/',
  screen: 'public', // 'public' | 'workspace'
  workspaceMode: 'overall', // 'overall' (/dashboard) | 'trip' (/trips/:id)
  authTab: 'login', // 'login' | 'signup'
  activeNav: 'dashboard',
  user: null,
  sessionChecked: false,
  pendingPostLoginAction: null,
  dbConnected: true,
  dbError: '',
  dbHint: '',
  trips: [],
  tripsLoading: false,
  tripsFilters: { q: '', status: 'all', sort: 'recent' },
  overall: null,
  overallLoading: false,
  activeTrip: null,
  expenses: [],
  balances: null,
  settlements: [],
  settlementHistory: [],
  activities: [],
  activitiesHasMore: false,
  activitiesCursor: '',
  activitiesLoadingMore: false,
  expenseFilters: { q: '', category: '', participantId: '', startDate: '', endDate: '' },
  itemizedDraft: null,
  loading: false,
  carouselIndex: 0,
  carouselTimer: null,
  carouselPaused: false,
  notifications: [],
  unreadNotificationsCount: 0,
  incomingInvitations: [],
  pendingInvitationsCount: 0,
  notifPollTimer: null,
};

function getMyParticipant() {
  const myUserId = state.user?.id ? String(state.user.id) : '';
  if (!myUserId) return null;
  const participants = state.activeTrip?.participants || [];
  return participants.find((p) => p.userId && String(p.userId) === myUserId) || null;
}

function getMyParticipantId() {
  const me = getMyParticipant();
  return me ? String(me._id) : '';
}

function getInitials(name) {
  const parts = String(name || 'TM')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'TM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const ctx = {
  state,
  showToast,
  handleError,
  openModal,
  closeModal,
  openConfirmModal,
  navigateTo,
  navigateToTrip,
  setActiveNav,
  loadTripsList,
  refreshActiveTripData,
  refreshNotifications,
  loadArunachalSample,
  getMyParticipant,
  getMyParticipantId,
  onThemeChanged() {
    if (state.screen === 'workspace') {
      if (state.activeNav === 'dashboard') {
        const breakdown =
          state.workspaceMode === 'overall'
            ? state.overall?.categoryBreakdown || []
            : state.balances?.categoryBreakdown || [];
        renderDashboardCategoryChart('chart-dash-category', breakdown);
      } else if (state.activeNav === 'analytics') {
        renderAnalyticsView(ctx);
      }
    } else if (state.screen === 'admin') {
      refreshAdminChartsOnThemeChange();
    }
  },
  resetItemizedDraft() {
    state.itemizedDraft = createEmptyItemizedDraft(
      state.activeTrip?.participants || [],
      getMyParticipantId()
    );
  },
  loadItemizedBillForEdit(expense) {
    state.itemizedDraft = expenseToItemizedDraft(expense);
  },
};

function parseRoute(rawPath) {
  const cleaned = String(rawPath || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (cleaned === '/admin') {
    return { path: '/admin', authTab: null, tripId: null, isOverall: false, isAdmin: true };
  }
  if (cleaned === '/login') {
    return { path: '/account', authTab: 'login', tripId: null, isOverall: false, isAdmin: false };
  }
  if (cleaned === '/signup') {
    return { path: '/account', authTab: 'signup', tripId: null, isOverall: false, isAdmin: false };
  }
  if (cleaned === '/dashboard') {
    return { path: '/dashboard', authTab: null, tripId: null, isOverall: true, isAdmin: false };
  }
  const tripMatch = cleaned.match(/^\/trips\/([a-zA-Z0-9_-]+)$/);
  if (tripMatch) {
    return { path: `/trips/${tripMatch[1]}`, authTab: null, tripId: tripMatch[1], isOverall: false, isAdmin: false };
  }
  if (PUBLIC_PAGES.has(cleaned)) {
    return { path: cleaned, authTab: null, tripId: null, isOverall: false, isAdmin: false };
  }
  return { path: '/', authTab: null, tripId: null, isOverall: false, isAdmin: false };
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4400);
}

function handleError(err) {
  if (err instanceof ApiError && err.code === 'DB_UNAVAILABLE') {
    state.dbConnected = false;
    state.dbError = err.message || '';
    state.dbHint = typeof err.details === 'string' ? err.details : '';
    updateDbBanner();
  }
  if (err instanceof ApiError && err.status === 401) {
    state.user = null;
    syncAuthUi();
    if (state.screen === 'workspace' || state.route === '/trips') {
      state.authTab = 'login';
      navigateTo('/account');
    }
  }
  showToast(err?.message || 'Something went wrong.', 'error');
}

function updateDbBanner() {
  const banner = document.getElementById('db-alert-banner');
  const msgEl = document.getElementById('db-alert-message');
  const publicNotice = document.getElementById('public-db-notice');
  const publicText = document.getElementById('public-db-notice-text');

  const combined =
    state.dbHint && state.dbError
      ? `${state.dbError} — ${state.dbHint}`
      : state.dbHint || state.dbError || 'Check MONGODB_URI and Atlas Network Access settings.';

  if (banner) {
    banner.classList.toggle('hidden', state.dbConnected);
    if (msgEl && !state.dbConnected) {
      msgEl.textContent = combined;
    }
  }

  if (publicNotice) {
    publicNotice.classList.toggle('hidden', state.dbConnected);
    if (publicText && !state.dbConnected) {
      publicText.textContent = `Database offline: ${combined}`;
    }
  }
}

async function checkHealth() {
  try {
    const health = await api.getHealth();
    state.dbConnected = Boolean(health?.database?.connected);
    state.dbError = health?.database?.error || '';
    state.dbHint = health?.database?.hint || '';
    updateDbBanner();
  } catch (err) {
    state.dbConnected = false;
    state.dbError = err?.message || 'Health check failed.';
    state.dbHint = '';
    updateDbBanner();
  }
}

async function restoreSession() {
  if (!state.dbConnected) {
    state.sessionChecked = true;
    state.user = null;
    syncAuthUi();
    return;
  }
  try {
    const res = await api.getMe();
    state.user = res?.user || null;
    if (state.user?.themePreference) {
      applyTheme(state.user.themePreference);
    }
  } catch (err) {
    state.user = null;
    if (err instanceof ApiError && err.code === 'DB_UNAVAILABLE') {
      state.dbConnected = false;
      state.dbError = err.message;
      state.dbHint = typeof err.details === 'string' ? err.details : '';
      updateDbBanner();
    }
  } finally {
    state.sessionChecked = true;
    syncAuthUi();
    if (state.user) {
      await refreshNotifications();
      startNotificationPolling();
    } else {
      stopNotificationPolling();
    }
  }
}

async function refreshNotifications() {
  if (!state.user || !state.dbConnected) {
    state.notifications = [];
    state.unreadNotificationsCount = 0;
    state.incomingInvitations = [];
    state.pendingInvitationsCount = 0;
    updateNotificationBadges(0, 0);
    return;
  }
  try {
    const [notifRes, invRes] = await Promise.all([
      api.listNotifications(30).catch(() => null),
      api.listIncomingInvitations().catch(() => null),
    ]);
    if (notifRes) {
      state.notifications = notifRes.notifications || [];
      state.unreadNotificationsCount = notifRes.unreadCount || 0;
    }
    if (invRes) {
      state.incomingInvitations = invRes.invitations || [];
      state.pendingInvitationsCount = invRes.pendingCount || 0;
    }
    updateNotificationBadges(state.unreadNotificationsCount, state.pendingInvitationsCount);
    if (state.route === '/account' && state.user) {
      renderAccountInvitationsPanel(ctx);
    }
  } catch {
    // Non-blocking background sync
  }
}

function stopNotificationPolling() {
  if (state.notifPollTimer) {
    clearInterval(state.notifPollTimer);
    state.notifPollTimer = null;
  }
}

function startNotificationPolling() {
  stopNotificationPolling();
  if (!state.user) return;
  state.notifPollTimer = setInterval(() => {
    if (state.user && state.dbConnected && !document.hidden) {
      refreshNotifications();
    }
  }, 30000);
}

function syncAuthUi() {
  const accountLabel = document.getElementById('header-account-label');
  const userCard = document.getElementById('sidebar-user-card');
  const userNameEl = document.getElementById('sidebar-user-name');
  const userEmailEl = document.getElementById('sidebar-user-email');

  if (accountLabel) {
    accountLabel.textContent = 'Account';
  }

  document.querySelectorAll('.authed-only-nav').forEach((el) => {
    el.classList.toggle('hidden', !state.user);
  });

  if (userCard && userNameEl && userEmailEl) {
    if (state.user) {
      userCard.classList.remove('hidden');
      userNameEl.textContent = state.user.name;
      userEmailEl.textContent = state.user.email;
    } else {
      userCard.classList.add('hidden');
    }
  }

  syncAccountPageView();
}

function syncAccountPageView() {
  const authPanel = document.getElementById('account-auth-panel');
  const profilePanel = document.getElementById('account-profile-panel');
  if (!authPanel || !profilePanel) return;

  if (state.user) {
    authPanel.classList.add('hidden');
    profilePanel.classList.remove('hidden');
    const avatar = document.getElementById('profile-avatar');
    const displayName = document.getElementById('profile-display-name');
    const displayEmail = document.getElementById('profile-display-email');
    const accountIdEl = document.getElementById('profile-account-id');
    const nameInput = document.getElementById('profile-name-input');
    const upiInput = document.getElementById('profile-upi-input');

    if (avatar) avatar.textContent = getInitials(state.user.name);
    if (displayName) displayName.textContent = state.user.name;
    if (displayEmail) displayEmail.textContent = state.user.email;
    if (accountIdEl) accountIdEl.textContent = state.user.accountId || 'Pending';
    if (nameInput) nameInput.value = state.user.name || '';
    if (upiInput) upiInput.value = state.user.upiId || '';
    renderAccountInvitationsPanel(ctx);
  } else {
    profilePanel.classList.add('hidden');
    authPanel.classList.remove('hidden');
    setAuthTab(state.authTab);
  }
}

function setAuthTab(tab) {
  state.authTab = tab === 'signup' ? 'signup' : 'login';
  const loginTab = document.getElementById('tab-login-btn');
  const signupTab = document.getElementById('tab-signup-btn');
  const loginPane = document.getElementById('auth-pane-login');
  const signupPane = document.getElementById('auth-pane-signup');

  loginTab?.classList.toggle('active', state.authTab === 'login');
  loginTab?.setAttribute('aria-selected', String(state.authTab === 'login'));
  signupTab?.classList.toggle('active', state.authTab === 'signup');
  signupTab?.setAttribute('aria-selected', String(state.authTab === 'signup'));
  loginPane?.classList.toggle('hidden', state.authTab !== 'login');
  signupPane?.classList.toggle('hidden', state.authTab !== 'signup');
  clearAuthError('login-error-box');
  clearAuthError('signup-error-box');
}

function closePublicMobileNav() {
  const nav = document.getElementById('public-mobile-nav');
  const toggle = document.getElementById('public-mobile-toggle');
  if (nav) nav.classList.add('hidden');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

function updateActiveRouteLinks(path) {
  document
    .querySelectorAll('.landing-nav a[data-route], .public-mobile-nav a[data-route], #header-account-link')
    .forEach((link) => {
      const isActive = link.dataset.route === path;
      link.classList.toggle('active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
}

function renderRoute(rawPath) {
  const parsed = parseRoute(rawPath);
  if (parsed.authTab) state.authTab = parsed.authTab;

  state.route = parsed.path;
  document.title = parsed.tripId
    ? `${state.activeTrip?.name || 'Trip Dashboard'} · Tripmate`
    : ROUTE_TITLES[parsed.path] || ROUTE_TITLES['/'];

  const publicShell = document.getElementById('public-shell');
  const workspaceView = document.getElementById('workspace-view');
  const adminShell = document.getElementById('admin-shell');

  closePublicMobileNav();
  closeMobileSidebar();

  publicShell?.classList.add('hidden');
  workspaceView?.classList.add('hidden');
  adminShell?.classList.add('hidden');

  if (parsed.isAdmin) {
    stopCarouselAutoplay();
    state.screen = 'admin';
    adminShell?.classList.remove('hidden');
    mountAdminRoute(ctx);
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  if (parsed.tripId) {
    stopCarouselAutoplay();
    if (!state.user && state.sessionChecked) {
      state.authTab = 'login';
      state.pendingPostLoginAction = async () => {
        await navigateToTrip(parsed.tripId);
      };
      navigateTo('/account', { replace: true });
      showToast('Please sign in to open your trip dashboard.', 'warning');
      return;
    }
    state.screen = 'workspace';
    state.workspaceMode = 'trip';
    workspaceView?.classList.remove('hidden');
    syncAuthUi();
    syncSidebarSelectors();
    renderActiveView();
    if (state.user && (!state.activeTrip || String(state.activeTrip._id) !== String(parsed.tripId))) {
      loadTripWorkspace(parsed.tripId);
    }
  } else if (parsed.isOverall) {
    stopCarouselAutoplay();
    if (!state.user && state.sessionChecked) {
      state.authTab = 'login';
      state.pendingPostLoginAction = async () => {
        navigateTo('/dashboard');
        await loadOverallDashboardData();
      };
      navigateTo('/account', { replace: true });
      showToast('Please sign in to access your dashboard.', 'warning');
      return;
    }
    state.screen = 'workspace';
    state.workspaceMode = 'overall';
    workspaceView?.classList.remove('hidden');
    syncAuthUi();
    syncSidebarSelectors();
    renderActiveView();
    if (state.user) {
      loadOverallDashboardData();
    }
  } else {
    state.screen = 'public';
    publicShell?.classList.remove('hidden');

    if (parsed.path === '/trips' && !state.user && state.sessionChecked) {
      state.authTab = 'login';
      state.pendingPostLoginAction = async () => {
        navigateTo('/trips');
        await loadTripsList();
      };
      navigateTo('/account', { replace: true });
      showToast('Please sign in to view your trips.', 'warning');
      return;
    }

    const pageMap = {
      '/': 'page-home',
      '/trips': 'page-trips',
      '/account': 'page-account',
      '/faq': 'page-faq',
      '/feedback': 'page-feedback',
      '/privacy': 'page-privacy',
      '/terms': 'page-terms',
    };
    document.querySelectorAll('.public-page').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== pageMap[parsed.path]);
    });

    updateActiveRouteLinks(parsed.path);

    if (parsed.path === '/') {
      startCarouselAutoplay();
    } else {
      stopCarouselAutoplay();
    }

    if (parsed.path === '/trips' && state.user) {
      renderTripsPageView(ctx);
      loadTripsList();
    } else if (parsed.path === '/account') {
      syncAccountPageView();
      if (state.user) refreshNotifications();
    } else if (parsed.path === '/faq') {
      renderFaqPage();
    } else if (parsed.path === '/feedback') {
      renderFeedbackPage(ctx);
    } else if (parsed.path === '/privacy') {
      renderPrivacyPage();
    } else if (parsed.path === '/terms') {
      renderTermsPage();
    }
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
  if (window.lucide) window.lucide.createIcons();
}

function navigateTo(path, { replace = false, skipHistory = false } = {}) {
  const parsed = parseRoute(path);
  const target = parsed.path;
  if (parsed.authTab) state.authTab = parsed.authTab;

  if (!skipHistory) {
    const current = parseRoute(window.location.pathname).path;
    if (target !== current) {
      if (replace) {
        window.history.replaceState({ path: target }, '', target);
      } else {
        window.history.pushState({ path: target }, '', target);
      }
    }
  }
  renderRoute(target);
}

async function navigateToTrip(tripId) {
  state.workspaceMode = 'trip';
  state.activeNav = 'dashboard';
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === 'dashboard');
  });
  document.querySelectorAll('.app-view').forEach((view) => {
    view.classList.toggle('hidden', view.id !== 'view-dashboard');
  });
  navigateTo(`/trips/${tripId}`);
  if (state.user) {
    await loadTripWorkspace(tripId);
  }
}

function clearAuthError(boxId) {
  const box = document.getElementById(boxId);
  if (box) {
    box.textContent = '';
    box.classList.add('hidden');
  }
}

function showAuthError(boxId, message) {
  const box = document.getElementById(boxId);
  if (box) {
    box.textContent = message;
    box.classList.remove('hidden');
  }
}

function requireSignedIn(actionAfterLogin) {
  if (state.user) return true;
  state.pendingPostLoginAction = actionAfterLogin || null;
  state.authTab = 'login';
  navigateTo('/account');
  showToast('Please sign in or create an account to continue.', 'warning');
  return false;
}

async function signOut() {
  try {
    await api.logout();
  } catch {
    // Clear local state regardless
  }
  state.user = null;
  state.trips = [];
  state.activeTrip = null;
  state.expenses = [];
  state.balances = null;
  state.settlements = [];
  state.settlementHistory = [];
  state.activities = [];
  state.activitiesHasMore = false;
  state.activitiesCursor = '';
  state.notifications = [];
  state.unreadNotificationsCount = 0;
  state.incomingInvitations = [];
  state.pendingInvitationsCount = 0;
  stopNotificationPolling();
  updateNotificationBadges(0, 0);
  state.pendingPostLoginAction = null;
  syncAuthUi();
  navigateTo('/');
  showToast('Signed out successfully.', 'success');
}

function setActiveNav(navKey) {
  state.activeNav = navKey;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === navKey);
  });
  document.querySelectorAll('.app-view').forEach((view) => {
    view.classList.toggle('hidden', view.id !== `view-${navKey}`);
  });
  closeMobileSidebar();
  renderActiveView();
}

/* =========================================================
   3-IMAGE HOMEPAGE CAROUSEL / SLIDESHOW
   ========================================================= */
function showSlide(index) {
  const slides = document.querySelectorAll('#hero-carousel .carousel-slide');
  const dots = document.querySelectorAll('#hero-carousel .carousel-dot');
  if (slides.length === 0) return;

  const total = slides.length;
  state.carouselIndex = ((index % total) + total) % total;

  slides.forEach((slide, i) => {
    slide.classList.toggle('active', i === state.carouselIndex);
  });
  dots.forEach((dot, i) => {
    const active = i === state.carouselIndex;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-selected', String(active));
  });
}

function stopCarouselAutoplay() {
  if (state.carouselTimer) {
    clearInterval(state.carouselTimer);
    state.carouselTimer = null;
  }
}

function startCarouselAutoplay() {
  stopCarouselAutoplay();
  if (state.route !== '/' || state.carouselPaused) return;
  state.carouselTimer = setInterval(() => {
    showSlide(state.carouselIndex + 1);
  }, 4500);
}

function bindCarouselEvents() {
  const carousel = document.getElementById('hero-carousel');
  if (!carousel) return;

  document.getElementById('carousel-prev')?.addEventListener('click', () => {
    showSlide(state.carouselIndex - 1);
    startCarouselAutoplay();
  });

  document.getElementById('carousel-next')?.addEventListener('click', () => {
    showSlide(state.carouselIndex + 1);
    startCarouselAutoplay();
  });

  carousel.querySelectorAll('.carousel-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = Number(dot.dataset.slideTo);
      if (!Number.isNaN(idx)) {
        showSlide(idx);
        startCarouselAutoplay();
      }
    });
  });

  carousel.addEventListener('mouseenter', () => {
    state.carouselPaused = true;
    stopCarouselAutoplay();
  });

  carousel.addEventListener('mouseleave', () => {
    state.carouselPaused = false;
    startCarouselAutoplay();
  });
}

/* =========================================================
   MODALS
   ========================================================= */
function openModal(title, bodyHtml) {
  const root = document.getElementById('modal-root');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (!root || !titleEl || !bodyEl) return;
  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  root.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

function closeModal() {
  document.getElementById('modal-root')?.classList.add('hidden');
}

function openConfirmModal(title, message, onConfirm) {
  openModal(
    title,
    `
    <p style="font-size:15px;line-height:1.6;color:var(--text-primary);">${escapeHtml(message)}</p>
    <div class="modal-actions">
      <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
      <button type="button" class="btn btn-primary" id="confirm-modal-ok-btn">Confirm</button>
    </div>
  `
  );
  document.getElementById('confirm-modal-ok-btn')?.addEventListener('click', async () => {
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      handleError(err);
    }
  });
}

/* =========================================================
   DATA LOADING & INDEPENDENT TRIP WORKSPACE
   ========================================================= */
async function loadTripsList() {
  await checkHealth();
  if (!state.dbConnected || !state.user) {
    state.trips = [];
    if (state.route === '/trips') renderTripsPageView(ctx);
    return;
  }

  state.tripsLoading = true;
  if (state.route === '/trips') renderTripsPageView(ctx);

  try {
    const res = await api.listTrips({
      q: state.tripsFilters.q.trim(),
      status: state.tripsFilters.status,
      sort: state.tripsFilters.sort,
    });
    state.trips = res.trips || [];
  } catch (err) {
    handleError(err);
  } finally {
    state.tripsLoading = false;
    if (state.route === '/trips') {
      renderTripsPageView(ctx);
    }
    syncSidebarSelectors();
  }
}

async function loadTripWorkspace(tripId) {
  await checkHealth();
  if (!state.dbConnected) {
    state.activeTrip = null;
    syncSidebarSelectors();
    renderActiveView();
    return;
  }

  state.loading = true;
  renderActiveView();

  try {
    const [tripsRes, tripRes] = await Promise.all([api.listTrips(), api.getTrip(tripId)]);
    state.trips = tripsRes.trips || [];
    state.activeTrip = tripRes.trip;
    document.title = `${state.activeTrip.name} · Tripmate`;
    state.itemizedDraft = createEmptyItemizedDraft(
      state.activeTrip.participants || [],
      getMyParticipantId()
    );
    await refreshActiveTripData();
  } catch (err) {
    state.loading = false;
    state.activeTrip = null;
    handleError(err);
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      navigateTo('/trips', { replace: true });
    }
  }
}

async function loadOverallDashboardData() {
  await checkHealth();
  if (!state.dbConnected || !state.user) {
    state.overall = null;
    syncSidebarSelectors();
    renderActiveView();
    return;
  }

  state.overallLoading = true;
  renderActiveView();

  try {
    const tripsRes = await api.listTrips();
    const trips = tripsRes.trips || [];
    state.trips = trips;

    if (trips.length === 0) {
      state.activeTrip = null;
      state.expenses = [];
      state.balances = null;
      state.settlements = [];
      state.settlementHistory = [];
      state.activities = [];
      state.overall = {
        totalTrips: 0,
        totalExpenditurePaise: 0,
        totalPaidPaise: 0,
        totalSharePaise: 0,
        amountToReceivePaise: 0,
        amountToPayPaise: 0,
        totalExpensesCount: 0,
        categoryBreakdown: [],
        tripSummaries: [],
        pendingSettlements: [],
        recentExpenses: [],
        recentActivities: [],
      };
      return;
    }

    const myUserId = state.user?.id ? String(state.user.id) : '';
    const perTrip = await Promise.all(
      trips.map(async (trip) => {
        const [balRes, expRes, setRes, actRes] = await Promise.all([
          api.getBalances(trip._id).catch(() => ({ balances: null })),
          api.listExpenses(trip._id).catch(() => ({ expenses: [] })),
          api.getSettlements(trip._id).catch(() => ({ settlements: [] })),
          api.listActivities(trip._id, { limit: 6 }).catch(() => ({ activities: [] })),
        ]);
        return {
          trip,
          balances: balRes.balances || null,
          expenses: expRes.expenses || [],
          settlements: setRes.settlements || [],
          activities: actRes.activities || [],
        };
      })
    );

    let totalExpenditurePaise = 0;
    let totalPaidPaise = 0;
    let totalSharePaise = 0;
    let amountToReceivePaise = 0;
    let amountToPayPaise = 0;
    let totalExpensesCount = 0;
    const catMap = new Map();
    const pendingSettlements = [];
    const recentExpenses = [];
    const recentActivities = [];
    const tripSummaries = [];

    for (const bundle of perTrip) {
      const { trip, balances, expenses, settlements, activities } = bundle;
      const tripExpPaise = balances?.totalExpenditurePaise ?? trip.totalExpenditurePaise ?? 0;
      totalExpenditurePaise += tripExpPaise;
      totalExpensesCount += expenses.length;

      const participantBalances = balances?.participantBalances || [];
      const meBal =
        myUserId &&
        participantBalances.find((b) => b.userId && String(b.userId) === myUserId);

      // Fallback match by participant array userId if balance projection omits userId
      let resolvedMeBal = meBal || null;
      if (!resolvedMeBal && myUserId) {
        const matchedParticipant = (trip.participants || []).find(
          (p) => p.userId && String(p.userId) === myUserId
        );
        if (matchedParticipant) {
          resolvedMeBal = participantBalances.find(
            (b) => String(b.participantId) === String(matchedParticipant._id)
          );
        }
      }

      const paid = resolvedMeBal?.totalPaidPaise || 0;
      const share = resolvedMeBal?.actualSharePaise || 0;
      const net = resolvedMeBal?.netBalancePaise || 0;
      totalPaidPaise += paid;
      totalSharePaise += share;

      for (const c of balances?.categoryBreakdown || []) {
        catMap.set(c.category, (catMap.get(c.category) || 0) + (c.amountPaise || 0));
      }

      for (const s of settlements) {
        if (s.status !== 'completed') {
          const decorated = { ...s, _tripId: trip._id, _tripName: trip.name };
          pendingSettlements.push(decorated);
          if (myUserId && s.receiver?.userId && String(s.receiver.userId) === myUserId) {
            amountToReceivePaise += s.remainingAmountPaise || 0;
          }
          if (myUserId && s.sender?.userId && String(s.sender.userId) === myUserId) {
            amountToPayPaise += s.remainingAmountPaise || 0;
          }
        }
      }

      for (const exp of expenses) {
        recentExpenses.push({ ...exp, _tripId: trip._id, _tripName: trip.name });
      }
      for (const act of activities) {
        recentActivities.push({ ...act, _tripId: trip._id, _tripName: trip.name });
      }

      tripSummaries.push({
        _id: trip._id,
        name: trip.name,
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        participantCount: trip.participantCount ?? trip.participants?.length ?? 0,
        expenseCount: expenses.length,
        totalExpenditurePaise: tripExpPaise,
        myPaidPaise: paid,
        mySharePaise: share,
        myNetPaise: net,
      });
    }

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, amountPaise]) => ({ category, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise);

    recentExpenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    recentActivities.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    state.overall = {
      totalTrips: trips.length,
      totalExpenditurePaise,
      totalPaidPaise,
      totalSharePaise,
      amountToReceivePaise,
      amountToPayPaise,
      totalExpensesCount,
      categoryBreakdown,
      tripSummaries,
      pendingSettlements,
      recentExpenses: recentExpenses.slice(0, 8),
      recentActivities: recentActivities.slice(0, 10),
    };

    // Keep an active trip selected so sidebar sub-tabs (Expenses, Itemized GST, etc.) always work seamlessly
    const preferredId =
      state.activeTrip && trips.some((t) => String(t._id) === String(state.activeTrip._id))
        ? state.activeTrip._id
        : trips[0]._id;
    const activeRes = await api.getTrip(preferredId);
    const activeBundle = perTrip.find((b) => String(b.trip._id) === String(preferredId));
    state.activeTrip = activeRes.trip;
    state.expenses = activeBundle?.expenses || [];
    state.balances = activeBundle?.balances || null;
    state.settlements = activeBundle?.settlements || [];
    state.activities = activeBundle?.activities || [];
    if (!state.itemizedDraft) {
      state.itemizedDraft = createEmptyItemizedDraft(
        state.activeTrip.participants || [],
        getMyParticipantId()
      );
    }
  } catch (err) {
    handleError(err);
  } finally {
    state.overallLoading = false;
    syncSidebarSelectors();
    renderActiveView();
  }
}

async function refreshActiveTripData() {
  if (state.workspaceMode === 'overall') {
    await loadOverallDashboardData();
    return;
  }

  if (!state.activeTrip?._id) {
    syncSidebarSelectors();
    renderActiveView();
    return;
  }

  state.loading = true;
  renderActiveView();

  try {
    const tripId = state.activeTrip._id;
    const [tripsRes, tripRes, expRes, balRes, setRes, histRes, actRes] = await Promise.all([
      api.listTrips(),
      api.getTrip(tripId),
      api.listExpenses(tripId),
      api.getBalances(tripId),
      api.getSettlements(tripId),
      api.getSettlementHistory(tripId),
      api.listActivities(tripId, { limit: 12 }),
    ]);

    state.trips = tripsRes.trips || [];
    state.activeTrip = tripRes.trip;
    state.expenses = expRes.expenses || [];
    state.balances = balRes.balances || null;
    state.settlements = setRes.settlements || [];
    state.settlementHistory = histRes.history || [];
    state.activities = actRes.activities || [];
    state.activitiesHasMore = Boolean(actRes.hasMore);
    state.activitiesCursor = actRes.nextCursor || '';
    document.title = `${state.activeTrip.name} · Tripmate`;
  } catch (err) {
    handleError(err);
  } finally {
    state.loading = false;
    syncSidebarSelectors();
    renderActiveView();
  }
}

async function loadMoreActivities() {
  if (!state.activeTrip?._id || !state.activitiesHasMore || state.activitiesLoadingMore) return;
  state.activitiesLoadingMore = true;
  const btn = document.getElementById('dash-load-more-activities');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Loading...';
  }
  try {
    const res = await api.listActivities(state.activeTrip._id, {
      limit: 12,
      before: state.activitiesCursor,
    });
    const incoming = res.activities || [];
    const seen = new Set(state.activities.map((a) => String(a._id)));
    for (const item of incoming) {
      if (!seen.has(String(item._id))) state.activities.push(item);
    }
    state.activitiesHasMore = Boolean(res.hasMore);
    state.activitiesCursor = res.nextCursor || '';
  } catch (err) {
    handleError(err);
  } finally {
    state.activitiesLoadingMore = false;
    if (state.activeNav === 'dashboard') renderDashboardView();
  }
}

async function loadArunachalSample() {
  if (!requireSignedIn(() => loadArunachalSample())) return;
  await checkHealth();
  if (!state.dbConnected) {
    navigateTo('/trips');
    showToast('MongoDB Atlas is not connected yet. Check the banner for details.', 'warning');
    return;
  }
  try {
    const res = await api.createArunachalSample();
    showToast('Loaded Arunachal Pradesh reference trip (₹2,410 across 4 friends).', 'success');
    await navigateToTrip(res.trip._id);
  } catch (err) {
    handleError(err);
  }
}

function syncSidebarSelectors() {
  const tripSelect = document.getElementById('active-trip-select');
  const topTitle = document.getElementById('topbar-trip-title');
  const topSub = document.getElementById('topbar-trip-subtitle');
  const copyBtn = document.getElementById('copy-trip-code-btn');
  const copyText = document.getElementById('topbar-trip-code-text');
  const dashLink = document.getElementById('topbar-dashboard-link');
  const tripsLink = document.getElementById('topbar-trips-link');

  if (dashLink) {
    dashLink.classList.toggle('btn-secondary', state.workspaceMode === 'overall');
    dashLink.classList.toggle('btn-outline', state.workspaceMode !== 'overall');
  }
  if (tripsLink) {
    tripsLink.classList.remove('btn-secondary');
    tripsLink.classList.add('btn-outline');
  }

  if (tripSelect) {
    tripSelect.innerHTML =
      state.trips.length === 0
        ? '<option value="">No trips created</option>'
        : state.trips
            .map(
              (t) =>
                `<option value="${escapeHtml(t._id)}" ${
                  state.activeTrip && String(t._id) === String(state.activeTrip._id)
                    ? 'selected'
                    : ''
                }>${escapeHtml(t.name)}</option>`
            )
            .join('');
  }

  if (state.workspaceMode === 'overall') {
    const count = state.trips.length;
    if (topTitle) topTitle.textContent = 'Overall Dashboard';
    if (topSub) {
      topSub.textContent =
        count > 0
          ? `Combined expenses, balances, and activity across all ${count} trip${count === 1 ? '' : 's'}`
          : 'Create your first trip to start tracking shared expenses.';
    }
    copyBtn?.classList.add('hidden');
  } else if (state.activeTrip) {
    if (topTitle) topTitle.textContent = state.activeTrip.name;
    if (topSub) {
      topSub.textContent = `${state.activeTrip.destination} · ${formatDateShort(
        state.activeTrip.startDate
      )} – ${formatDateShort(state.activeTrip.endDate)}`;
    }
    if (copyBtn && copyText) {
      copyBtn.classList.remove('hidden');
      copyText.textContent = state.activeTrip.tripCode;
    }
  } else {
    if (topTitle) topTitle.textContent = 'Trip Dashboard';
    if (topSub) topSub.textContent = 'Open a trip from your Trips list or create a new one.';
    copyBtn?.classList.add('hidden');
  }
}

function renderActiveView() {
  if (state.screen !== 'workspace') return;

  switch (state.activeNav) {
    case 'dashboard':
      renderDashboardView();
      break;
    case 'timeline':
      renderTimelineView(ctx);
      break;
    case 'expenses':
      renderExpensesView(ctx);
      break;
    case 'itemized':
      renderItemizedBillView(ctx);
      break;
    case 'settlements':
      renderSettlementsView(ctx);
      break;
    case 'analytics':
      renderAnalyticsView(ctx);
      break;
    case 'people':
      renderTripPeopleView(ctx);
      bindParticipantEvents(ctx);
      break;
    default:
      renderDashboardView();
  }
}

function renderOverallDashboardView() {
  const container = document.getElementById('view-dashboard');
  if (!container) return;

  if (state.overallLoading && !state.overall) {
    container.innerHTML = `
      <div class="kpi-grid-5">
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
      </div>
    `;
    return;
  }

  const overall = state.overall;
  if (!overall || overall.totalTrips === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding:56px 24px;">
        <i data-lucide="compass"></i>
        <h3 style="font-size:22px;">No trips yet? Your next adventure starts here!</h3>
        <p>Create your first trip or join a friend's trip using a sharing code to see combined stats and settlements.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:8px;">
          <button type="button" class="btn btn-primary btn-lg" id="overall-empty-create">
            <i data-lucide="plus"></i>
            <span>Create Your First Trip</span>
          </button>
          <button type="button" class="btn btn-outline btn-lg" id="overall-empty-join">
            <i data-lucide="key-round"></i>
            <span>Join by Code</span>
          </button>
        </div>
      </div>
    `;
    document.getElementById('overall-empty-create')?.addEventListener('click', () => openCreateTripModal(ctx));
    document.getElementById('overall-empty-join')?.addEventListener('click', () => openJoinCodeModal(ctx));
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const topSettlements = overall.pendingSettlements.slice(0, 6);

  container.innerHTML = `
    <!-- Overall 5-KPI Strip Across All Trips -->
    <div class="kpi-grid-5">
      <div class="kpi-card">
        <span class="kpi-label">Total Expenditure</span>
        <span class="kpi-value">${formatINR(overall.totalExpenditurePaise)}</span>
        <span class="kpi-subtext">${overall.totalTrips} trip${overall.totalTrips === 1 ? '' : 's'} · ${overall.totalExpensesCount} expense(s)</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Paid by You</span>
        <span class="kpi-value">${formatINR(overall.totalPaidPaise)}</span>
        <span class="kpi-subtext">Across all trips</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Your Actual Share</span>
        <span class="kpi-value">${formatINR(overall.totalSharePaise)}</span>
        <span class="kpi-subtext">Splits &amp; itemized GST</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Total to Receive</span>
        <span class="kpi-value ${overall.amountToReceivePaise > 0 ? 'text-success' : ''}">${formatINR(overall.amountToReceivePaise)}</span>
        <span class="kpi-subtext">${overall.amountToReceivePaise > 0 ? 'Owed to you' : 'All settled'}</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Total to Pay</span>
        <span class="kpi-value ${overall.amountToPayPaise > 0 ? 'text-danger' : ''}">${formatINR(overall.amountToPayPaise)}</span>
        <span class="kpi-subtext">${overall.amountToPayPaise > 0 ? 'You owe others' : 'All settled'}</span>
      </div>
    </div>

    <div class="meta-strip">
      <div class="meta-strip-stats">
        <span>Showing <strong>all ${overall.totalTrips} trip${overall.totalTrips === 1 ? '' : 's'}</strong> combined</span>
        <span><strong>${overall.pendingSettlements.length}</strong> pending transfer(s)</span>
      </div>
      <div class="meta-strip-actions">
        <a href="/trips" data-route="/trips" class="btn btn-outline btn-sm">View Trip Cards</a>
        <button type="button" class="btn btn-secondary btn-sm" id="overall-create-trip-btn">+ New Trip</button>
        <button type="button" class="btn btn-primary btn-sm" id="overall-add-exp-btn">+ Add Expense</button>
      </div>
    </div>

    <!-- Trip-by-Trip Summary & Combined Category Chart -->
    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Your Trips Summary</h3>
            <p class="panel-subtitle">Click any trip to open its dedicated dashboard</p>
          </div>
          <a href="/trips" data-route="/trips" class="btn btn-outline btn-sm">All Trips</a>
        </div>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Trip</th>
                <th class="num-col">People</th>
                <th class="num-col">Total Spend</th>
                <th class="num-col">Your Net</th>
                <th class="num-col">Open</th>
              </tr>
            </thead>
            <tbody>
              ${overall.tripSummaries
                .map(
                  (t) => `
                <tr>
                  <td>
                    <div style="font-weight:600;">${escapeHtml(t.name)}</div>
                    <div class="list-row-meta">${escapeHtml(t.destination)} · ${formatDateShort(t.startDate)}</div>
                  </td>
                  <td class="num-col mono-figure">${t.participantCount}</td>
                  <td class="num-col mono-figure" style="font-weight:600;">${formatINR(t.totalExpenditurePaise)}</td>
                  <td class="num-col mono-figure ${
                    t.myNetPaise > 0 ? 'text-success' : t.myNetPaise < 0 ? 'text-danger' : 'text-muted'
                  }" style="font-weight:700;">
                    ${formatINR(t.myNetPaise, { showPlus: true })}
                  </td>
                  <td class="num-col">
                    <button type="button" class="btn btn-outline btn-sm open-trip-row-btn" data-trip-id="${escapeHtml(t._id)}">
                      View
                    </button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Overall Spending by Category</h3>
            <p class="panel-subtitle">Combined across all trips</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="overall-view-analytics">Analytics</button>
        </div>
        ${
          overall.categoryBreakdown.length === 0
            ? `<div class="empty-state" style="border:none;"><p>Add expenses to any trip to see combined category spending.</p></div>`
            : `<div class="chart-wrapper"><canvas id="chart-dash-category"></canvas></div>`
        }
      </div>
    </div>

    <!-- Pending Settlements & Recent Activity Across All Trips -->
    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Pending Settlements</h3>
            <p class="panel-subtitle">Open transfers across your trips</p>
          </div>
        </div>
        ${
          topSettlements.length === 0
            ? `<div class="empty-state" style="border:none;"><p>All settled up across every trip!</p></div>`
            : `<div class="obligation-list">
                ${topSettlements
                  .map((s) => {
                    const senderName = s.sender?.name || 'Sender';
                    const receiverName = s.receiver?.name || 'Receiver';
                    return `
                      <div class="obligation-item">
                        <div class="obligation-item-main">
                          <span class="obligation-item-title">
                            ${escapeHtml(senderName)} pays ${escapeHtml(receiverName)} · <span class="mono-figure">${formatINR(s.remainingAmountPaise)}</span>
                          </span>
                          <span class="obligation-item-meta">${escapeHtml(s._tripName)}</span>
                        </div>
                        <div class="obligation-item-actions">
                          <button type="button" class="btn btn-outline btn-sm remind-settlement-btn" data-id="${escapeHtml(s._id)}">Remind</button>
                          <button type="button" class="btn btn-outline btn-sm upi-qr-btn" data-id="${escapeHtml(s._id)}">UPI</button>
                          <button type="button" class="btn btn-primary btn-sm pay-settlement-btn" data-id="${escapeHtml(s._id)}">Record</button>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Recent Activity</h3>
            <p class="panel-subtitle">Latest updates across all your trips</p>
          </div>
        </div>
        ${
          overall.recentActivities.length === 0
            ? `<div class="empty-state" style="border:none;"><i data-lucide="activity"></i><p>No recent activity yet.</p></div>`
            : `<div class="activity-list">
                ${overall.recentActivities
                  .map((act) => {
                    const iconName = ACTIVITY_ICON_MAP[act.action] || 'activity';
                    return `
                      <div class="activity-row">
                        <span class="activity-icon" aria-hidden="true">
                          <i data-lucide="${iconName}"></i>
                        </span>
                        <div class="activity-content">
                          <div class="activity-message">${escapeHtml(act.message)}</div>
                          <div class="activity-time">${escapeHtml(act._tripName)} · ${escapeHtml(formatDateTimeShort(act.createdAt))}</div>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>
    </div>

    <!-- Recent Expenses Across All Trips -->
    <div class="panel-card" style="margin-top:20px;">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Recent Expenses Across Trips</h3>
          <p class="panel-subtitle">Latest recorded expenses from all your trips</p>
        </div>
      </div>
      ${
        overall.recentExpenses.length === 0
          ? `<div class="empty-state" style="border:none;"><p>No expenses recorded yet.</p></div>`
          : `<div class="list-rows">
              ${overall.recentExpenses
                .map(
                  (exp) => `
                <div class="list-row">
                  <div class="list-row-main">
                    <span class="list-row-title">${escapeHtml(exp.title)}</span>
                    <span class="list-row-meta">
                      ${escapeHtml(exp._tripName)} · ${escapeHtml(exp.category)} · Paid by ${escapeHtml(exp.paidBy?.name || 'Friend')} · ${escapeHtml(formatDateTimeShort(exp.date))}
                    </span>
                  </div>
                  <div class="list-row-right">
                    <span class="mono-figure" style="font-weight:700;">${formatINR(exp.amountPaise)}</span>
                    <button type="button" class="btn btn-outline btn-sm open-trip-row-btn" data-trip-id="${escapeHtml(exp._tripId)}">Open Trip</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>`
      }
    </div>
  `;

  document.getElementById('overall-create-trip-btn')?.addEventListener('click', () => openCreateTripModal(ctx));
  document.getElementById('overall-add-exp-btn')?.addEventListener('click', () => openExpenseModal(ctx));
  document.getElementById('overall-view-analytics')?.addEventListener('click', () => setActiveNav('analytics'));

  container.querySelectorAll('.open-trip-row-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tripId;
      if (id) navigateToTrip(id);
    });
  });

  bindSettlementActionButtons(container, ctx, overall.pendingSettlements);
  renderDashboardCategoryChart('chart-dash-category', overall.categoryBreakdown);
  if (window.lucide) window.lucide.createIcons();
}

function renderDashboardView() {
  if (state.workspaceMode === 'overall') {
    renderOverallDashboardView();
    return;
  }

  const container = document.getElementById('view-dashboard');
  if (!container) return;

  if (state.loading) {
    container.innerHTML = `
      <div class="kpi-grid-5">
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
        <div class="kpi-card"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>
      </div>
    `;
    return;
  }

  if (!state.activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="compass"></i>
        <h3>No active trip loaded</h3>
        <p>Head back to your Trips list to pick a trip or create a new group adventure.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
          <a href="/trips" data-route="/trips" class="btn btn-primary">Go to My Trips</a>
          <button type="button" class="btn btn-outline" id="dash-empty-create">Create New Trip</button>
        </div>
      </div>
    `;
    document.getElementById('dash-empty-create')?.addEventListener('click', () => openCreateTripModal(ctx));
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const participantBalances = state.balances?.participantBalances || [];
  const myParticipantId = getMyParticipantId();
  const myBal = participantBalances.find(
    (b) => String(b.participantId) === String(myParticipantId)
  ) || {
    name: state.user?.name || 'You',
    totalPaidPaise: 0,
    actualSharePaise: 0,
    netBalancePaise: 0,
  };

  const totalExpPaise = state.balances?.totalExpenditurePaise || 0;
  const activeSettlements = (state.settlements || []).filter((s) => s.status !== 'completed');
  const amountToReceivePaise = myParticipantId
    ? activeSettlements
        .filter((s) => String(s.receiver?._id) === String(myParticipantId))
        .reduce((acc, s) => acc + (s.remainingAmountPaise || 0), 0)
    : 0;
  const amountToPayPaise = myParticipantId
    ? activeSettlements
        .filter((s) => String(s.sender?._id) === String(myParticipantId))
        .reduce((acc, s) => acc + (s.remainingAmountPaise || 0), 0)
    : 0;

  container.innerHTML = `
    <!-- 1. Overview KPI Strip (5 clear cards) -->
    <div class="kpi-grid-5">
      <div class="kpi-card">
        <span class="kpi-label">Total Expenditure</span>
        <span class="kpi-value">${formatINR(totalExpPaise)}</span>
        <span class="kpi-subtext">${state.expenses.length} recorded expense(s)</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Paid by You</span>
        <span class="kpi-value">${formatINR(myBal.totalPaidPaise)}</span>
        <span class="kpi-subtext">${escapeHtml(myBal.name)}</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Your Actual Share</span>
        <span class="kpi-value">${formatINR(myBal.actualSharePaise)}</span>
        <span class="kpi-subtext">Splits &amp; itemized GST</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Amount to Receive</span>
        <span class="kpi-value ${amountToReceivePaise > 0 ? 'text-success' : ''}">${formatINR(amountToReceivePaise)}</span>
        <span class="kpi-subtext">${amountToReceivePaise > 0 ? 'Owed to you' : 'Nothing pending'}</span>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">Amount to Pay</span>
        <span class="kpi-value ${amountToPayPaise > 0 ? 'text-danger' : ''}">${formatINR(amountToPayPaise)}</span>
        <span class="kpi-subtext">${amountToPayPaise > 0 ? 'You owe others' : 'All settled'}</span>
      </div>
    </div>

    <div class="meta-strip">
      <div class="meta-strip-stats">
        <span><strong>${state.activeTrip.participants?.length || 0}</strong> Participants</span>
        <span><strong>${state.expenses.length}</strong> Expenses</span>
        <span>Code: <strong class="mono-figure">${escapeHtml(state.activeTrip.tripCode)}</strong></span>
      </div>
      <div class="meta-strip-actions">
        <button type="button" class="btn btn-outline btn-sm" id="dash-add-person-btn">+ Add Participant</button>
        <button type="button" class="btn btn-secondary btn-sm" id="dash-itemized-btn">+ Itemized GST Bill</button>
        <button type="button" class="btn btn-primary btn-sm" id="dash-add-exp-btn">+ Add Expense</button>
      </div>
    </div>

    <!-- 2. Settlement Relationships & Friendly Reminders -->
    ${renderUserObligationsHtml(ctx)}

    <!-- 3. Participant Summary & Spending Breakdown -->
    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Participant Summary</h3>
            <p class="panel-subtitle">Paid upfront vs actual share</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="dash-view-settlements">Settlements</button>
        </div>
        ${
          participantBalances.length === 0
            ? `<div class="empty-state" style="border:none;"><p>No participants added yet.</p></div>`
            : `<div style="overflow-x:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Friend</th>
                      <th class="num-col">Paid</th>
                      <th class="num-col">Share</th>
                      <th class="num-col">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${participantBalances
                      .map((b) => {
                        const isMe = String(b.participantId) === String(myParticipantId);
                        return `
                      <tr>
                        <td style="font-weight:600;">${escapeHtml(b.name)}${isMe ? ' · You' : ''}</td>
                        <td class="num-col mono-figure">${formatINR(b.totalPaidPaise)}</td>
                        <td class="num-col mono-figure">${formatINR(b.actualSharePaise)}</td>
                        <td class="num-col mono-figure ${
                          b.netBalancePaise > 0
                            ? 'text-success'
                            : b.netBalancePaise < 0
                            ? 'text-danger'
                            : 'text-muted'
                        }" style="font-weight:700;">
                          ${formatINR(b.netBalancePaise, { showPlus: true })}
                        </td>
                      </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Spending Breakdown by Category</h3>
            <p class="panel-subtitle">Distribution across trip expense categories</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="dash-view-analytics">Full Analytics</button>
        </div>
        ${
          (state.balances?.categoryBreakdown || []).length === 0
            ? `<div class="empty-state" style="border:none;"><p>Add expenses to see category distribution.</p></div>`
            : `<div class="chart-wrapper"><canvas id="chart-dash-category"></canvas></div>`
        }
      </div>
    </div>

    <!-- 4. Interactive Trip Timeline & Recent Activity Feed -->
    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Interactive Trip Timeline</h3>
            <p class="panel-subtitle">Click any expense to inspect shares &amp; GST details</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="dash-view-timeline">Full Timeline</button>
        </div>
        ${renderTimelineGroupsHtml(state.expenses, { limit: 6, order: 'asc' })}
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Recent Activity</h3>
            <p class="panel-subtitle">Live audit log for this trip</p>
          </div>
        </div>
        ${
          state.activities.length === 0
            ? `<div class="empty-state" style="border:none;"><i data-lucide="activity"></i><p>No activity recorded yet for this trip.</p></div>`
            : `<div class="activity-list">
                ${state.activities
                  .map((act) => {
                    const iconName = ACTIVITY_ICON_MAP[act.action] || 'activity';
                    return `
                      <div class="activity-row">
                        <span class="activity-icon" aria-hidden="true">
                          <i data-lucide="${iconName}"></i>
                        </span>
                        <div class="activity-content">
                          <div class="activity-message">${escapeHtml(act.message)}</div>
                          <div class="activity-time">${escapeHtml(formatDateTimeShort(act.createdAt))}</div>
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>
              ${
                state.activitiesHasMore
                  ? `<div style="margin-top:14px;text-align:center;">
                       <button type="button" class="btn btn-outline btn-sm" id="dash-load-more-activities">
                         Load Older Activities
                       </button>
                     </div>`
                  : ''
              }`
        }
      </div>
    </div>
  `;

  document.getElementById('dash-add-person-btn')?.addEventListener('click', () => setActiveNav('people'));
  document.getElementById('dash-itemized-btn')?.addEventListener('click', () => {
    ctx.resetItemizedDraft();
    setActiveNav('itemized');
  });
  document.getElementById('dash-add-exp-btn')?.addEventListener('click', () => openExpenseModal(ctx));
  document.getElementById('dash-view-analytics')?.addEventListener('click', () => setActiveNav('analytics'));
  document.getElementById('dash-view-settlements')?.addEventListener('click', () => setActiveNav('settlements'));
  document.getElementById('dash-view-timeline')?.addEventListener('click', () => setActiveNav('timeline'));
  document.getElementById('dash-load-more-activities')?.addEventListener('click', loadMoreActivities);

  bindSettlementActionButtons(container, ctx);
  bindTimelineEvents(container, ctx);
  renderDashboardCategoryChart('chart-dash-category', state.balances?.categoryBreakdown || []);
  if (window.lucide) window.lucide.createIcons();
}

function openMobileSidebar() {
  document.getElementById('workspace-sidebar')?.classList.add('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('hidden');
}

function closeMobileSidebar() {
  document.getElementById('workspace-sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.add('hidden');
}

/* =========================================================
   GLOBAL EVENT BINDINGS
   ========================================================= */
function bindGlobalEvents() {
  // Delegated SPA route links
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-route]');
    if (!link) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigateTo(link.dataset.route || link.getAttribute('href') || '/');
  });

  // Delegated Dark/Light theme toggles everywhere
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="toggle-theme"]');
    if (!btn) return;
    toggleTheme(ctx);
  });

  // Delegated Notifications & Invitations modal button
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="open-notifications"]');
    if (!btn) return;
    openNotificationsModal(ctx);
  });

  // Delegated Copy Account ID button
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="copy-account-id"]');
    if (!btn) return;
    const accountId = state.user?.accountId;
    if (!accountId) return;
    try {
      await navigator.clipboard.writeText(accountId);
      showToast(`Account ID ${accountId} copied to clipboard.`, 'success');
    } catch {
      showToast(`Account ID: ${accountId}`, 'warning');
    }
  });

  // Browser back / forward
  window.addEventListener('popstate', () => {
    renderRoute(window.location.pathname);
  });

  // Public mobile menu toggle
  document.getElementById('public-mobile-toggle')?.addEventListener('click', () => {
    const nav = document.getElementById('public-mobile-nav');
    const toggle = document.getElementById('public-mobile-toggle');
    if (!nav || !toggle) return;
    const isOpen = !nav.classList.contains('hidden');
    nav.classList.toggle('hidden', isOpen);
    toggle.setAttribute('aria-expanded', String(!isOpen));
  });

  // Account auth tab switcher (Login / Sign Up on unified /account page)
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setAuthTab(btn.dataset.authTab);
    });
  });

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.togglePassword;
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(isHidden));
      btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      btn.innerHTML = `<i data-lucide="${isHidden ? 'eye-off' : 'eye'}"></i>`;
      if (window.lucide) window.lucide.createIcons();
    });
  });

  // Login form submission
  document.getElementById('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError('login-error-box');

    const email = document.getElementById('login-email')?.value.trim() || '';
    const password = document.getElementById('login-password')?.value || '';
    const submitBtn = document.getElementById('login-submit-btn');

    if (!email || !password) {
      showAuthError('login-error-box', 'Please enter both your email address and password.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await api.login({ email, password });
      state.user = res.user;
      if (res.user?.themePreference) applyTheme(res.user.themePreference);
      syncAuthUi();
      await refreshNotifications();
      startNotificationPolling();
      showToast(`Welcome back, ${res.user.name}.`, 'success');

      const pending = state.pendingPostLoginAction;
      state.pendingPostLoginAction = null;
      if (typeof pending === 'function') {
        await pending();
      } else {
        navigateTo('/dashboard');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DB_UNAVAILABLE') {
        state.dbConnected = false;
        state.dbError = err.message;
        state.dbHint = typeof err.details === 'string' ? err.details : '';
        updateDbBanner();
      }
      showAuthError('login-error-box', err?.message || 'Unable to sign in right now.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Sign Up form submission
  document.getElementById('signup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError('signup-error-box');

    const name = document.getElementById('signup-name')?.value.trim() || '';
    const email = document.getElementById('signup-email')?.value.trim() || '';
    const password = document.getElementById('signup-password')?.value || '';
    const confirmPassword = document.getElementById('signup-confirm-password')?.value || '';
    const submitBtn = document.getElementById('signup-submit-btn');

    if (!name) {
      showAuthError('signup-error-box', 'Please enter your full name.');
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAuthError('signup-error-box', 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      showAuthError('signup-error-box', 'Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      showAuthError('signup-error-box', 'Password and confirm password do not match.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await api.register({ name, email, password, confirmPassword });
      state.user = res.user;
      if (res.user?.themePreference) applyTheme(res.user.themePreference);
      syncAuthUi();
      await refreshNotifications();
      startNotificationPolling();
      showToast(`Account created! Welcome, ${res.user.name}.`, 'success');

      const pending = state.pendingPostLoginAction;
      state.pendingPostLoginAction = null;
      if (typeof pending === 'function') {
        await pending();
      } else {
        navigateTo('/dashboard');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DB_UNAVAILABLE') {
        state.dbConnected = false;
        state.dbError = err.message;
        state.dbHint = typeof err.details === 'string' ? err.details : '';
        updateDbBanner();
      }
      showAuthError('signup-error-box', err?.message || 'Unable to create your account right now.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Account profile update form
  document.getElementById('profile-update-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('profile-name-input')?.value.trim() || '';
    const upiId = document.getElementById('profile-upi-input')?.value.trim() || '';
    const btn = document.getElementById('profile-save-btn');
    if (!name) {
      showToast('Name cannot be empty.', 'error');
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const res = await api.updateProfile({ name, upiId });
      state.user = res.user;
      syncAuthUi();
      showToast('Profile and UPI ID updated across your trips.', 'success');
    } catch (err) {
      handleError(err);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.querySelectorAll('[data-action="sign-out"]').forEach((btn) => {
    btn.addEventListener('click', signOut);
  });

  document.querySelectorAll('[data-action="open-workspace"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!requireSignedIn(() => navigateTo('/dashboard'))) return;
      navigateTo('/dashboard');
    });
  });

  document.querySelectorAll('[data-action="landing-create-trip"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!requireSignedIn(() => navigateTo('/dashboard'))) {
        return;
      }
      navigateTo('/dashboard');
      openCreateTripModal(ctx);
    });
  });

  // Delegated Join a Trip button (reveals & focuses existing Trip Code input & Open Trip form)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="hero-join-trip"]');
    if (!btn) return;
    const revealTripCodeBar = () => {
      const input = document.getElementById('landing-trip-code');
      const form = document.getElementById('landing-join-form');
      const heroBtn = document.getElementById('hero-join-trip-btn');
      if (!input || !form) return;

      const wasHidden = form.classList.contains('hidden');
      if (!wasHidden && input.value.trim()) {
        form.requestSubmit();
        return;
      }

      form.classList.remove('hidden');
      heroBtn?.setAttribute('aria-expanded', 'true');
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      form.classList.add('is-focused-highlight');
      setTimeout(() => {
        input.focus({ preventScroll: true });
      }, 120);
      setTimeout(() => {
        form.classList.remove('is-focused-highlight');
      }, 1300);
    };

    if (state.route !== '/') {
      navigateTo('/');
      setTimeout(revealTripCodeBar, 100);
    } else {
      revealTripCodeBar();
    }
  });

  document.getElementById('landing-join-close')?.addEventListener('click', () => {
    const form = document.getElementById('landing-join-form');
    const heroBtn = document.getElementById('hero-join-trip-btn');
    form?.classList.add('hidden');
    form?.classList.remove('is-focused-highlight');
    heroBtn?.setAttribute('aria-expanded', 'false');
  });

  document.querySelectorAll('[data-action="load-arunachal-sample"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadArunachalSample();
    });
  });

  document.getElementById('landing-join-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('landing-trip-code').value.trim().toUpperCase();
    if (!code) {
      showToast('Enter a trip sharing code first.', 'warning');
      return;
    }
    const joinTask = async () => {
      try {
        const res = await api.getTripByCode(code);
        showToast(`Joined trip "${res.trip.name}".`, 'success');
        await navigateToTrip(res.trip._id);
      } catch (err) {
        handleError(err);
      }
    };
    if (!requireSignedIn(joinTask)) return;
    await joinTask();
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setActiveNav(btn.dataset.nav));
  });

  document.getElementById('active-trip-select')?.addEventListener('change', async (e) => {
    const id = e.target.value;
    if (id) await navigateToTrip(id);
  });

  document.querySelector('[data-action="open-create-trip-modal"]')?.addEventListener('click', () => {
    openCreateTripModal(ctx);
  });

  document.querySelector('[data-action="open-join-code-modal"]')?.addEventListener('click', () => {
    openJoinCodeModal(ctx);
  });

  document.querySelector('[data-action="open-add-expense-modal"]')?.addEventListener('click', () => {
    openExpenseModal(ctx);
  });

  document.querySelector('[data-action="copy-trip-code"]')?.addEventListener('click', async () => {
    const code = state.activeTrip?.tripCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Trip code ${code} copied to clipboard.`, 'success');
    } catch {
      showToast(`Trip code: ${code}`, 'warning');
    }
  });

  document.querySelector('[data-action="retry-db-health"]')?.addEventListener('click', () => {
    if (state.workspaceMode === 'overall') {
      loadOverallDashboardData();
    } else if (state.activeTrip?._id) {
      loadTripWorkspace(state.activeTrip._id);
    } else if (state.route === '/trips') {
      loadTripsList();
    } else {
      checkHealth();
    }
  });

  document.getElementById('mobile-menu-toggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('mobile-sidebar-close')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);

  document.getElementById('modal-root')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-root' || e.target.closest('[data-action="close-modal"]')) {
      closeModal();
    }
  });

  bindCarouselEvents();
}

async function init() {
  bindGlobalEvents();
  renderRoute(window.location.pathname);
  await checkHealth();
  await restoreSession();

  const parsed = parseRoute(window.location.pathname);
  if (parsed.isAdmin) {
    // mountAdminRoute already ran inside renderRoute; leave completely separate from user workspace
    return;
  } else if (parsed.tripId) {
    if (state.user) {
      await loadTripWorkspace(parsed.tripId);
    } else {
      state.authTab = 'login';
      navigateTo('/account', { replace: true });
    }
  } else if (parsed.isOverall) {
    if (state.user) {
      await loadOverallDashboardData();
    } else {
      state.authTab = 'login';
      navigateTo('/account', { replace: true });
    }
  } else if (parsed.path === '/trips') {
    if (state.user) {
      await loadTripsList();
    } else {
      state.authTab = 'login';
      navigateTo('/account', { replace: true });
    }
  } else if (parsed.path === '/account') {
    syncAccountPageView();
  } else if (parsed.path === '/feedback') {
    renderFeedbackPage(ctx);
  }
}

init();
