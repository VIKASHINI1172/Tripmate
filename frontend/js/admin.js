import { api, ApiError } from './api.js';
import { escapeHtml } from './calculations.js';
import {
  destroyAdminCharts,
  renderAdminActivitySection,
  renderAdminAnalyticsCharts,
  renderAdminAnalyticsSection,
  renderAdminExpensesSection,
  renderAdminFeedbackSection,
  renderAdminOverviewSection,
  renderAdminSettingsSection,
  renderAdminTripsSection,
  renderAdminUsersSection,
} from './adminViews.js';

const ADMIN_NAV = [
  { key: 'overview', label: 'Overview', icon: 'layout-dashboard', subtitle: 'Platform KPIs, recent records & activity' },
  { key: 'users', label: 'Users', icon: 'users', subtitle: 'Manage accounts, profiles & access status' },
  { key: 'trips', label: 'Trips', icon: 'compass', subtitle: 'Read-only overview of all group trips' },
  { key: 'expenses', label: 'Expenses', icon: 'receipt', subtitle: 'Read-only platform expense ledger' },
  { key: 'feedback', label: 'Feedback', icon: 'message-square', subtitle: 'Review user reports & status workflow' },
  { key: 'analytics', label: 'Analytics', icon: 'bar-chart-3', subtitle: 'Live MongoDB platform trends & charts' },
  { key: 'activity', label: 'Activity Logs', icon: 'scroll-text', subtitle: 'Audit trail & platform event timeline' },
  { key: 'settings', label: 'Settings', icon: 'settings', subtitle: 'Administrator profile & password' },
];

const adminState = {
  admin: null,
  status: 'loading', // 'loading' | 'login' | 'denied' | 'authenticated'
  activeSection: 'overview',
  mobileSidebarOpen: false,
  loadingSection: false,
  pendingFeedbackBadge: 0,
  errorMessage: '',
  overviewData: null,
  usersState: {
    users: [],
    pagination: null,
    filters: { q: '', status: 'all', page: 1, limit: 20 },
  },
  tripsState: {
    trips: [],
    pagination: null,
    filters: { q: '', status: 'all', page: 1, limit: 20 },
  },
  expensesState: {
    expenses: [],
    trips: [],
    categories: [],
    pagination: null,
    filters: { q: '', tripId: 'all', category: 'all', startDate: '', endDate: '', page: 1, limit: 25 },
  },
  feedbackState: {
    overview: { total: 0, newCount: 0, underReviewCount: 0, resolvedCount: 0 },
    list: [],
    filters: { q: '', category: 'all', status: 'all' },
  },
  analyticsState: {
    range: '90d',
    data: null,
  },
  activityState: {
    logs: [],
    pagination: null,
    filters: { type: 'all', page: 1, limit: 30 },
  },
};

export function refreshAdminChartsOnThemeChange() {
  if (
    adminState.status === 'authenticated' &&
    adminState.activeSection === 'analytics' &&
    adminState.analyticsState.data
  ) {
    renderAdminAnalyticsCharts(adminState.analyticsState.data);
  }
}

export async function mountAdminRoute(ctx) {
  const root = document.getElementById('admin-shell-content');
  if (!root) return;

  destroyAdminCharts();
  adminState.status = 'loading';
  renderAdminShell(ctx);

  try {
    const res = await api.getAdminMe();
    adminState.admin = res.admin;
    adminState.status = 'authenticated';
    adminState.activeSection = 'overview';
    await loadAdminSection('overview', ctx);
  } catch (err) {
    adminState.admin = null;
    if (err instanceof ApiError && err.status === 403) {
      adminState.status = 'denied';
      adminState.errorMessage =
        err.message || 'Your current account does not have administrator privileges.';
    } else {
      adminState.status = 'login';
      adminState.errorMessage = '';
    }
    renderAdminShell(ctx);
  }
}

function handleAdminAuthError(err, ctx) {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    destroyAdminCharts();
    adminState.admin = null;
    adminState.status = err.status === 403 ? 'denied' : 'login';
    adminState.errorMessage = err.message || 'Access denied.';
    return true;
  }
  ctx.showToast(err?.message || 'Unable to load admin data.', 'error');
  return false;
}

async function loadAdminSection(section, ctx) {
  if (section !== 'analytics') {
    destroyAdminCharts();
  }
  adminState.activeSection = section;
  adminState.mobileSidebarOpen = false;
  adminState.loadingSection = true;
  renderAdminShell(ctx);

  try {
    if (section === 'overview') {
      const res = await api.getAdminOverview();
      adminState.overviewData = res;
      adminState.pendingFeedbackBadge = res.stats?.pendingFeedback ?? 0;
    } else if (section === 'users') {
      const res = await api.listAdminUsers(adminState.usersState.filters);
      adminState.usersState.users = res.users || [];
      adminState.usersState.pagination = res.pagination || null;
    } else if (section === 'trips') {
      const res = await api.listAdminTrips(adminState.tripsState.filters);
      adminState.tripsState.trips = res.trips || [];
      adminState.tripsState.pagination = res.pagination || null;
    } else if (section === 'expenses') {
      const res = await api.listAdminExpenses(adminState.expensesState.filters);
      adminState.expensesState.expenses = res.expenses || [];
      adminState.expensesState.trips = res.trips || [];
      adminState.expensesState.categories = res.categories || [];
      adminState.expensesState.pagination = res.pagination || null;
    } else if (section === 'feedback') {
      const res = await api.getAdminFeedback({
        q: adminState.feedbackState.filters.q.trim(),
        category: adminState.feedbackState.filters.category,
        status: adminState.feedbackState.filters.status,
      });
      adminState.feedbackState.overview = res.overview || {
        total: 0,
        newCount: 0,
        underReviewCount: 0,
        resolvedCount: 0,
      };
      adminState.feedbackState.list = res.feedback || [];
      adminState.pendingFeedbackBadge =
        (adminState.feedbackState.overview.newCount || 0) +
        (adminState.feedbackState.overview.underReviewCount || 0);
    } else if (section === 'analytics') {
      const res = await api.getAdminAnalytics(adminState.analyticsState.range);
      adminState.analyticsState.data = res;
    } else if (section === 'activity') {
      const res = await api.listAdminActivityLogs(adminState.activityState.filters);
      adminState.activityState.logs = res.logs || [];
      adminState.activityState.pagination = res.pagination || null;
    }
  } catch (err) {
    handleAdminAuthError(err, ctx);
  } finally {
    adminState.loadingSection = false;
    renderAdminShell(ctx);
  }
}

async function performAdminLogout(ctx) {
  await api.adminLogout().catch(() => {});
  destroyAdminCharts();
  adminState.admin = null;
  adminState.overviewData = null;
  adminState.status = 'login';
  adminState.activeSection = 'overview';
  adminState.pendingFeedbackBadge = 0;
  ctx.state.user = null;
  ctx.showToast('Signed out of Admin Dashboard.', 'success');
  renderAdminShell(ctx);
}

function handleQuickSearch(rawQuery, ctx) {
  const q = String(rawQuery || '').trim();
  if (!q) return;

  if (/^USR-/i.test(q)) {
    adminState.usersState.filters.q = q;
    adminState.usersState.filters.page = 1;
    loadAdminSection('users', ctx);
    return;
  }
  if (/^TM-/i.test(q)) {
    adminState.tripsState.filters.q = q;
    adminState.tripsState.filters.page = 1;
    loadAdminSection('trips', ctx);
    return;
  }

  if (adminState.activeSection === 'trips') {
    adminState.tripsState.filters.q = q;
    adminState.tripsState.filters.page = 1;
    loadAdminSection('trips', ctx);
  } else if (adminState.activeSection === 'expenses') {
    adminState.expensesState.filters.q = q;
    adminState.expensesState.filters.page = 1;
    loadAdminSection('expenses', ctx);
  } else if (adminState.activeSection === 'feedback') {
    adminState.feedbackState.filters.q = q;
    loadAdminSection('feedback', ctx);
  } else {
    adminState.usersState.filters.q = q;
    adminState.usersState.filters.page = 1;
    loadAdminSection('users', ctx);
  }
}

function renderAdminShell(ctx) {
  const root = document.getElementById('admin-shell-content');
  if (!root) return;

  if (adminState.status === 'loading') {
    root.innerHTML = `
      <div class="admin-auth-wrap">
        <div class="panel-card" style="max-width:440px;width:100%;text-align:center;padding:36px;">
          <div class="skeleton-block" style="width:60%;margin:0 auto 12px;"></div>
          <div class="skeleton-block" style="width:85%;margin:0 auto;"></div>
        </div>
      </div>`;
    return;
  }

  if (adminState.status === 'login') {
    root.innerHTML = `
      <div class="admin-auth-wrap">
        <div class="panel-card admin-login-card">
          <div class="admin-brand-row">
            <svg class="brand-emblem" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect width="24" height="24" rx="6" fill="#174C3C"></rect>
              <path d="M5 17L10.5 7L14.5 13.5L17 10.5L19.5 17H5Z" fill="#F4D58D"></path>
              <circle cx="17.5" cy="7.5" r="2" fill="#F58B45"></circle>
            </svg>
            <div>
              <h1 style="font-size:20px;font-weight:800;color:var(--heading-color);">TripMate Admin</h1>
              <p class="text-muted" style="font-size:12px;">Restricted administrator sign-in</p>
            </div>
          </div>

          <div id="admin-login-error" class="auth-error-box ${adminState.errorMessage ? '' : 'hidden'}" role="alert">
            ${escapeHtml(adminState.errorMessage)}
          </div>

          <form id="admin-login-form" class="auth-form" novalidate>
            <div class="form-field">
              <label class="form-label" for="admin-email-input">Administrator Email</label>
              <input id="admin-email-input" class="form-input" type="email" required maxlength="160" autocomplete="username" placeholder="admin@example.com" />
            </div>

            <div class="form-field">
              <label class="form-label" for="admin-password-input">Password</label>
              <input id="admin-password-input" class="form-input" type="password" required autocomplete="current-password" placeholder="Enter your password" />
            </div>

            <button type="submit" id="admin-login-submit" class="btn btn-primary btn-lg" style="width:100%;">
              <i data-lucide="shield-check"></i>
              <span>Sign In to Admin Dashboard</span>
            </button>
          </form>

          <div style="text-align:center;margin-top:8px;">
            <a href="/" data-route="/" class="inline-text-link" style="font-size:13px;">Return to TripMate</a>
          </div>
        </div>
      </div>
    `;

    document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('admin-login-error');
      const submitBtn = document.getElementById('admin-login-submit');
      errBox?.classList.add('hidden');

      const email = document.getElementById('admin-email-input')?.value.trim() || '';
      const password = document.getElementById('admin-password-input')?.value || '';
      if (!email || !password) {
        if (errBox) {
          errBox.textContent = 'Enter both your email and password.';
          errBox.classList.remove('hidden');
        }
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await api.adminLogin({ email, password });
        adminState.admin = res.admin;
        adminState.status = 'authenticated';
        adminState.errorMessage = '';
        await loadAdminSection('overview', ctx);
      } catch (err) {
        if (submitBtn) submitBtn.disabled = false;
        if (errBox) {
          errBox.textContent = err?.message || 'Unable to sign in.';
          errBox.classList.remove('hidden');
        }
      }
    });

    if (window.lucide) window.lucide.createIcons();
    return;
  }

  if (adminState.status === 'denied') {
    root.innerHTML = `
      <div class="admin-auth-wrap">
        <div class="panel-card admin-login-card" style="text-align:center;">
          <div style="display:flex;justify-content:center;color:var(--error);margin-bottom:6px;">
            <i data-lucide="shield-alert" style="width:42px;height:42px;"></i>
          </div>
          <h1 style="font-size:22px;font-weight:800;color:var(--heading-color);">Access Denied</h1>
          <p class="text-muted" style="font-size:14px;line-height:1.6;">
            ${escapeHtml(adminState.errorMessage || 'Only authorized TripMate administrators can access this page.')}
          </p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:8px;">
            <a href="/dashboard" data-route="/dashboard" class="btn btn-primary">Go to My Dashboard</a>
            <button type="button" class="btn btn-outline" id="admin-denied-logout-btn">Sign Out</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('admin-denied-logout-btn')?.addEventListener('click', async () => {
      await api.adminLogout().catch(() => {});
      ctx.state.user = null;
      adminState.admin = null;
      adminState.status = 'login';
      adminState.errorMessage = '';
      renderAdminShell(ctx);
    });

    if (window.lucide) window.lucide.createIcons();
    return;
  }

  // Authenticated Admin Panel with Forest Green Sidebar
  const activeMeta = ADMIN_NAV.find((n) => n.key === adminState.activeSection) || ADMIN_NAV[0];
  const pendingCount = adminState.pendingFeedbackBadge || 0;

  root.innerHTML = `
    <div class="admin-workspace">
      <div class="admin-sidebar-backdrop ${adminState.mobileSidebarOpen ? 'open' : ''}" id="admin-sidebar-backdrop"></div>

      <aside class="admin-sidebar ${adminState.mobileSidebarOpen ? 'open' : ''}" aria-label="Admin navigation">
        <div class="admin-sidebar-brand">
          <svg class="brand-emblem" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect width="24" height="24" rx="6" fill="#26745B"></rect>
            <path d="M5 17L10.5 7L14.5 13.5L17 10.5L19.5 17H5Z" fill="#F4D58D"></path>
            <circle cx="17.5" cy="7.5" r="2" fill="#F58B45"></circle>
          </svg>
          <div>
            <div class="admin-sidebar-title">TripMate Admin</div>
            <div class="admin-sidebar-sub">Platform Console</div>
          </div>
        </div>

        <nav class="admin-sidebar-nav">
          ${ADMIN_NAV.map(
            (item) => `
            <button type="button" class="admin-nav-item ${
              adminState.activeSection === item.key ? 'active' : ''
            }" data-admin-nav="${item.key}">
              <i data-lucide="${item.icon}"></i>
              <span>${escapeHtml(item.label)}</span>
              ${
                item.key === 'feedback' && pendingCount > 0
                  ? `<span class="admin-nav-badge">${pendingCount > 99 ? '99+' : pendingCount}</span>`
                  : ''
              }
            </button>`
          ).join('')}
        </nav>

        <div class="admin-sidebar-footer">
          <div class="sidebar-user-card">
            <span class="sidebar-user-name">${escapeHtml(adminState.admin?.name || 'Admin')}</span>
            <span class="sidebar-user-email">${escapeHtml(adminState.admin?.email || '')}</span>
          </div>
          <button type="button" class="admin-nav-item admin-sidebar-logout" id="admin-sidebar-logout-btn">
            <i data-lucide="log-out"></i>
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      <div class="admin-main-shell">
        <header class="admin-topbar">
          <div class="admin-topbar-left">
            <button type="button" class="theme-icon-btn mobile-only" id="admin-mobile-menu-btn" aria-label="Toggle admin menu">
              <i data-lucide="menu"></i>
            </button>
            <div>
              <h1 class="topbar-title" style="font-size:18px;">${escapeHtml(activeMeta.label)}</h1>
              <p class="topbar-subtitle">${escapeHtml(activeMeta.subtitle)}</p>
            </div>
          </div>

          <form class="admin-topbar-search" id="admin-quick-search-form" role="search">
            <div class="input-with-icon">
              <i data-lucide="search" class="input-lead-icon"></i>
              <input id="admin-quick-search-input" class="form-input" type="search" placeholder="Quick search USR-..., TM-..., or name..." />
            </div>
          </form>

          <div class="admin-topbar-actions">
            <button type="button" class="notif-btn" id="admin-notif-btn" aria-label="Pending feedback notifications" title="View pending feedback">
              <i data-lucide="bell"></i>
              ${
                pendingCount > 0
                  ? `<span class="notif-badge">${pendingCount > 99 ? '99+' : pendingCount}</span>`
                  : ''
              }
            </button>
            <button type="button" class="theme-icon-btn" data-action="toggle-theme" aria-label="Toggle Dark Mode" aria-pressed="false" title="Switch theme">
              <i data-lucide="${document.documentElement.classList.contains('dark') ? 'sun' : 'moon'}"></i>
            </button>
            <button type="button" class="btn btn-outline btn-sm admin-profile-btn" id="admin-profile-btn" title="Admin profile & settings">
              <i data-lucide="user-circle"></i>
              <span class="admin-profile-label">${escapeHtml(adminState.admin?.name || 'Admin')}</span>
            </button>
            <button type="button" class="btn btn-danger-outline btn-sm" id="admin-logout-btn">
              <i data-lucide="log-out"></i>
              <span>Log Out</span>
            </button>
          </div>
        </header>

        <main class="admin-content" id="admin-section-body"></main>
      </div>
    </div>
  `;

  // Wire shell controls
  document.getElementById('admin-mobile-menu-btn')?.addEventListener('click', () => {
    adminState.mobileSidebarOpen = !adminState.mobileSidebarOpen;
    root.querySelector('.admin-sidebar')?.classList.toggle('open', adminState.mobileSidebarOpen);
    root.querySelector('#admin-sidebar-backdrop')?.classList.toggle('open', adminState.mobileSidebarOpen);
  });

  document.getElementById('admin-sidebar-backdrop')?.addEventListener('click', () => {
    adminState.mobileSidebarOpen = false;
    root.querySelector('.admin-sidebar')?.classList.remove('open');
    root.querySelector('#admin-sidebar-backdrop')?.classList.remove('open');
  });

  root.querySelectorAll('[data-admin-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadAdminSection(btn.dataset.adminNav, ctx);
    });
  });

  document.getElementById('admin-quick-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = document.getElementById('admin-quick-search-input')?.value || '';
    handleQuickSearch(val, ctx);
  });

  document.getElementById('admin-notif-btn')?.addEventListener('click', () => {
    adminState.feedbackState.filters.status = 'New';
    loadAdminSection('feedback', ctx);
  });

  document.getElementById('admin-profile-btn')?.addEventListener('click', () => {
    loadAdminSection('settings', ctx);
  });

  document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
    performAdminLogout(ctx);
  });

  document.getElementById('admin-sidebar-logout-btn')?.addEventListener('click', () => {
    performAdminLogout(ctx);
  });

  // Render active section
  const body = document.getElementById('admin-section-body');
  const helpers = {
    ctx,
    switchSection: (sec) => loadAdminSection(sec, ctx),
    loadSection: (sec) => loadAdminSection(sec, ctx),
    refreshSection: () => loadAdminSection(adminState.activeSection, ctx),
    renderShell: () => renderAdminShell(ctx),
    logout: () => performAdminLogout(ctx),
  };

  if (body) {
    switch (adminState.activeSection) {
      case 'overview':
        renderAdminOverviewSection(body, adminState, helpers);
        break;
      case 'users':
        renderAdminUsersSection(body, adminState, helpers);
        break;
      case 'trips':
        renderAdminTripsSection(body, adminState, helpers);
        break;
      case 'expenses':
        renderAdminExpensesSection(body, adminState, helpers);
        break;
      case 'feedback':
        renderAdminFeedbackSection(body, adminState, helpers);
        break;
      case 'analytics':
        renderAdminAnalyticsSection(body, adminState, helpers);
        break;
      case 'activity':
        renderAdminActivitySection(body, adminState, helpers);
        break;
      case 'settings':
        renderAdminSettingsSection(body, adminState, helpers);
        break;
      default:
        renderAdminOverviewSection(body, adminState, helpers);
    }
  }

  if (window.lucide) window.lucide.createIcons();
}

