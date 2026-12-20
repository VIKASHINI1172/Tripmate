import { formatINR } from './calculations.js';

const chartInstances = {};

const CHART_PALETTE = [
  '#174C3C',
  '#F58B45',
  '#26745B',
  '#F4D58D',
  '#239B75',
  '#4E8D7C',
  '#D95757',
];

function destroyChart(key) {
  if (chartInstances[key]) {
    chartInstances[key].destroy();
    delete chartInstances[key];
  }
}

function getChartTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    textColor: isDark ? '#DCE7E2' : '#20352E',
    mutedColor: isDark ? '#9BB0A8' : '#586962',
    borderColor: isDark ? '#162520' : '#FFFFFF',
    gridColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(23, 76, 60, 0.08)',
  };
}

function escapeText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderDashboardCategoryChart(canvasId, categoryBreakdown) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart || !categoryBreakdown?.length) return;
  const theme = getChartTheme();

  chartInstances[canvasId] = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: categoryBreakdown.map((c) => c.category),
      datasets: [
        {
          data: categoryBreakdown.map((c) => c.amountPaise / 100),
          backgroundColor: categoryBreakdown.map((_, i) => CHART_PALETTE[i % CHART_PALETTE.length]),
          borderColor: theme.borderColor,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: theme.textColor, boxWidth: 12, padding: 14 },
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const paise = Math.round(ctx.raw * 100);
              return ` ${ctx.label}: ${formatINR(paise)}`;
            },
          },
        },
      },
    },
  });
}

export function renderAnalyticsView(ctx) {
  const container = document.getElementById('view-analytics');
  if (!container) return;

  const { activeTrip, balances, expenses } = ctx.state;
  if (!activeTrip) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="bar-chart-3"></i>
        <h3>No trip selected</h3>
        <p>Select or create a trip to explore category breakdowns, spending timelines, and participant shares.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  if (!expenses || expenses.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="bar-chart-3"></i>
        <h3>No expenses to analyze yet</h3>
        <p>Record expenses in "${escapeText(activeTrip.name)}" to populate category, timeline, and participant charts.</p>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = `
    <div class="panel-header" style="border-bottom:none;padding-bottom:0;margin-bottom:16px;">
      <div>
        <h2 class="panel-title">Trip Expense Analytics</h2>
        <p class="panel-subtitle">Visual breakdown across categories, dates, participant shares, and settlement progress</p>
      </div>
    </div>

    <div class="dashboard-grid-2">
      <div class="panel-card">
        <div class="panel-header">
          <h3 class="panel-title">Spending by Category</h3>
        </div>
        <div class="chart-wrapper-tall"><canvas id="chart-analytics-category"></canvas></div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <h3 class="panel-title">Total Spending Over Time</h3>
        </div>
        <div class="chart-wrapper-tall"><canvas id="chart-analytics-timeline"></canvas></div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <h3 class="panel-title">Paid Upfront vs Actual Share</h3>
        </div>
        <div class="chart-wrapper-tall"><canvas id="chart-analytics-participants"></canvas></div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <h3 class="panel-title">Settled vs Pending Payments</h3>
        </div>
        <div class="chart-wrapper-tall"><canvas id="chart-analytics-settlements"></canvas></div>
      </div>
    </div>
  `;

  renderDashboardCategoryChart('chart-analytics-category', balances?.categoryBreakdown || []);
  renderTimelineChart('chart-analytics-timeline', balances?.spendingOverTime || []);
  renderParticipantComparisonChart(
    'chart-analytics-participants',
    balances?.participantBalances || []
  );
  renderSettlementProgressChart('chart-analytics-settlements', balances);
}

function renderTimelineChart(canvasId, series) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  const theme = getChartTheme();

  chartInstances[canvasId] = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: series.map((pt) => pt.date),
      datasets: [
        {
          label: 'Daily Spend (₹)',
          data: series.map((pt) => pt.amountPaise / 100),
          backgroundColor: '#26745B',
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: theme.textColor } },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${formatINR(Math.round(ctx.raw * 100))}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: theme.mutedColor },
          grid: { color: theme.gridColor },
        },
        y: {
          beginAtZero: true,
          ticks: { color: theme.mutedColor },
          grid: { color: theme.gridColor },
        },
      },
    },
  });
}

function renderParticipantComparisonChart(canvasId, participantBalances) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  const theme = getChartTheme();

  chartInstances[canvasId] = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: participantBalances.map((p) => p.name),
      datasets: [
        {
          label: 'Total Paid (₹)',
          data: participantBalances.map((p) => p.totalPaidPaise / 100),
          backgroundColor: '#239B75',
          borderRadius: 6,
        },
        {
          label: 'Actual Share (₹)',
          data: participantBalances.map((p) => p.actualSharePaise / 100),
          backgroundColor: '#F58B45',
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: theme.textColor } },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatINR(Math.round(ctx.raw * 100))}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: theme.mutedColor },
          grid: { color: theme.gridColor },
        },
        y: {
          beginAtZero: true,
          ticks: { color: theme.mutedColor },
          grid: { color: theme.gridColor },
        },
      },
    },
  });
}

function renderSettlementProgressChart(canvasId, balances) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  const theme = getChartTheme();

  const settledPaise = balances?.totalSettledPaymentsPaise || 0;
  const pendingPaise = balances?.totalOutstandingDebtPaise || 0;
  const hasValues = settledPaise > 0 || pendingPaise > 0;

  chartInstances[canvasId] = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: hasValues ? ['Settled Payments', 'Pending Debt'] : ['Fully Settled'],
      datasets: [
        {
          data: hasValues ? [settledPaise / 100, pendingPaise / 100] : [1],
          backgroundColor: hasValues ? ['#239B75', '#D95757'] : ['#239B75'],
          borderColor: theme.borderColor,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { position: 'bottom', labels: { color: theme.textColor, padding: 14 } },
        tooltip: {
          callbacks: {
            label: (ctx) =>
              hasValues ? ` ${ctx.label}: ${formatINR(Math.round(ctx.raw * 100))}` : ' Balanced',
          },
        },
      },
    },
  });
}
