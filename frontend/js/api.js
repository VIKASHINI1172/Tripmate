export class ApiError extends Error {
  constructor(message, status = 500, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers || {}),
  };

  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const config = {
    ...options,
    method,
    headers,
    credentials: 'include',
  };

  let response;
  try {
    response = await fetch(path, config);
  } catch {
    throw new ApiError(
      'Unable to reach the Tripmate backend server. Check that the Express server is running.',
      0,
      'NETWORK_ERROR'
    );
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok || (data && data.ok === false)) {
    throw new ApiError(
      data?.message || `Request failed with HTTP ${response.status}`,
      response.status,
      data?.code || 'API_ERROR',
      data?.details || data?.hint || null
    );
  }

  return data;
}

export const api = {
  getHealth: () => request('/api/health'),

  // Auth & Profile (HTTP-only cookie sessions)
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () =>
    request('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }),
  getMe: () => request('/api/auth/me'),
  updateProfile: (payload) =>
    request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }),

  // Trips
  listTrips: (params = {}) => {
    if (typeof params === 'string') {
      return request(`/api/trips${params ? `?code=${encodeURIComponent(params)}` : ''}`);
    }
    const qs = new URLSearchParams();
    if (params.code) qs.set('code', params.code);
    if (params.q) qs.set('q', params.q);
    if (params.status) qs.set('status', params.status);
    if (params.sort) qs.set('sort', params.sort);
    const queryStr = qs.toString();
    return request(`/api/trips${queryStr ? `?${queryStr}` : ''}`);
  },
  getTrip: (id) => request(`/api/trips/${encodeURIComponent(id)}`),
  getTripByCode: (code) => request(`/api/trips/code/${encodeURIComponent(code)}`),
  createTrip: (payload) =>
    request('/api/trips', { method: 'POST', body: JSON.stringify(payload) }),
  updateTrip: (id, payload) =>
    request(`/api/trips/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteTrip: (id) =>
    request(`/api/trips/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createArunachalSample: () =>
    request('/api/trips/sample-arunachal', { method: 'POST', body: JSON.stringify({}) }),

  // Participants
  addParticipant: (tripId, payload) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/participants`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateParticipant: (id, payload) =>
    request(`/api/participants/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteParticipant: (id) =>
    request(`/api/participants/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Expenses
  listExpenses: (tripId, filters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category) params.set('category', filters.category);
    if (filters.participantId) params.set('participantId', filters.participantId);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    const qs = params.toString();
    return request(`/api/trips/${encodeURIComponent(tripId)}/expenses${qs ? `?${qs}` : ''}`);
  },
  createExpense: (tripId, payload) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateExpense: (id, payload) =>
    request(`/api/expenses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteExpense: (id) =>
    request(`/api/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Balances, Settlements & Reminders
  getBalances: (tripId) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/balances`),
  getSettlements: (tripId) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/settlements`),
  getSettlementHistory: (tripId) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/settlement-history`),
  createSettlement: (tripId, payload) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordSettlementPayment: (settlementId, payload) =>
    request(`/api/settlements/${encodeURIComponent(settlementId)}/pay`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  markReminderSent: (settlementId) =>
    request(`/api/settlements/${encodeURIComponent(settlementId)}/reminder`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Trip Activities
  listActivities: (tripId, { limit = 12, before = '' } = {}) => {
    const qs = new URLSearchParams();
    if (limit) qs.set('limit', String(limit));
    if (before) qs.set('before', before);
    return request(`/api/trips/${encodeURIComponent(tripId)}/activities?${qs.toString()}`);
  },

  // Account ID Lookup & Trip Invitations
  lookupUserByAccountId: (accountId, tripId = '') => {
    const qs = new URLSearchParams({ accountId });
    if (tripId) qs.set('tripId', tripId);
    return request(`/api/invitations/lookup?${qs.toString()}`);
  },
  createInvitation: (tripId, accountId) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/invitations`, {
      method: 'POST',
      body: JSON.stringify({ accountId }),
    }),
  listTripInvitations: (tripId) =>
    request(`/api/trips/${encodeURIComponent(tripId)}/invitations`),
  listIncomingInvitations: () => request('/api/invitations/incoming'),
  acceptInvitation: (id) =>
    request(`/api/invitations/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  declineInvitation: (id) =>
    request(`/api/invitations/${encodeURIComponent(id)}/decline`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  cancelInvitation: (id) =>
    request(`/api/invitations/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // In-App Notifications
  listNotifications: (limit = 30) =>
    request(`/api/notifications?limit=${encodeURIComponent(limit)}`),
  markNotificationRead: (id) =>
    request(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),
  markAllNotificationsRead: () =>
    request('/api/notifications/read-all', {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  // Feedback
  submitFeedback: (payload) =>
    request('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMyFeedbackById: (id) =>
    request(`/api/feedback/${encodeURIComponent(id)}`),

  // Admin Dashboard (strictly backend role-protected)
  adminLogin: (payload) =>
    request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminLogout: () =>
    request('/api/admin/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  getAdminMe: () => request('/api/admin/me'),
  getAdminFeedback: (filters = {}) => {
    const qs = new URLSearchParams();
    if (filters.category && filters.category !== 'all') qs.set('category', filters.category);
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters.q) qs.set('q', filters.q);
    const queryStr = qs.toString();
    return request(`/api/admin/feedback${queryStr ? `?${queryStr}` : ''}`);
  },
  getAdminFeedbackById: (id) =>
    request(`/api/admin/feedback/${encodeURIComponent(id)}`),
  updateFeedbackStatus: (id, status) =>
    request(`/api/admin/feedback/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getAdminOverview: () => request('/api/admin/overview'),
  listAdminUsers: (filters = {}) => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters.page) qs.set('page', String(filters.page));
    if (filters.limit) qs.set('limit', String(filters.limit));
    const queryStr = qs.toString();
    return request(`/api/admin/users${queryStr ? `?${queryStr}` : ''}`);
  },
  getAdminUserById: (id) =>
    request(`/api/admin/users/${encodeURIComponent(id)}`),
  updateAdminUserStatus: (id, isActive) =>
    request(`/api/admin/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  listAdminTrips: (filters = {}) => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters.page) qs.set('page', String(filters.page));
    if (filters.limit) qs.set('limit', String(filters.limit));
    const queryStr = qs.toString();
    return request(`/api/admin/trips${queryStr ? `?${queryStr}` : ''}`);
  },
  getAdminTripById: (id) =>
    request(`/api/admin/trips/${encodeURIComponent(id)}`),
  listAdminExpenses: (filters = {}) => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.tripId && filters.tripId !== 'all') qs.set('tripId', filters.tripId);
    if (filters.category && filters.category !== 'all') qs.set('category', filters.category);
    if (filters.startDate) qs.set('startDate', filters.startDate);
    if (filters.endDate) qs.set('endDate', filters.endDate);
    if (filters.page) qs.set('page', String(filters.page));
    if (filters.limit) qs.set('limit', String(filters.limit));
    const queryStr = qs.toString();
    return request(`/api/admin/expenses${queryStr ? `?${queryStr}` : ''}`);
  },
  getAdminExpenseById: (id) =>
    request(`/api/admin/expenses/${encodeURIComponent(id)}`),
  getAdminAnalytics: (range = '90d') =>
    request(`/api/admin/analytics?range=${encodeURIComponent(range)}`),
  listAdminActivityLogs: (filters = {}) => {
    const qs = new URLSearchParams();
    if (filters.type && filters.type !== 'all') qs.set('type', filters.type);
    if (filters.page) qs.set('page', String(filters.page));
    if (filters.limit) qs.set('limit', String(filters.limit));
    const queryStr = qs.toString();
    return request(`/api/admin/activity-logs${queryStr ? `?${queryStr}` : ''}`);
  },
  updateAdminProfile: (payload) =>
    request('/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changeAdminPassword: (payload) =>
    request('/api/admin/password', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Utilities
  generateUpiQr: (payload) =>
    request('/api/utils/upi-qr', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
