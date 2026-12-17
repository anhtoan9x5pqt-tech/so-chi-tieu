// js/views/home.js — Tab 1: Overview dashboard, smart reminders, grouped transactions

import {
  formatVND,
  formatDateVN,
  getWeekdayVN,
  escapeHTML,
  todayISO,
  addDaysISO,
  getMonthKey,
} from '../utils.js';
import { solarISOToLunar, formatLunarFull, getOccurrencesInRange, DEFAULT_VN_HOLIDAYS } from '../lunar.js';
import { icon } from '../icons.js';

export function renderHomeView(ctx) {
  const { store, ui } = ctx;
  const state = store.state;
  const ym = ui.selectedMonth;
  const today = todayISO();
  const balances = store.getBalances();
  const summary = store.getMonthSummary(ym);
  const hide = state.settings.hideBalance;

  const mask = (v, opts) => (hide ? '•••••• ₫' : formatVND(v, opts));

  // Build Smart Alerts Strip
  const alertsHTML = buildAlertsHTML(store, ui, today);

  // Filter & group transactions for selected month
  const q = (ui.homeSearch || '').trim().toLowerCase();
  const filterType = ui.homeFilter || 'all';
  const allEventsMap = new Map([...state.calendarEvents, ...DEFAULT_VN_HOLIDAYS].map((e) => [e.id, e]));

  const filtered = summary.transactions
    .filter((tx) => {
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (q) {
        const cat = store.getCategory(tx.categoryId);
        const hay = `${tx.note} ${cat.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  // Group by date
  const groups = new Map();
  for (const tx of filtered) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  const budgetPct = Math.min(100, summary.budgetPercent);
  const budgetClass = summary.budgetPercent >= 100 ? 'over' : summary.budgetPercent >= 80 ? 'warn' : '';

  const txGroupsHTML =
    groups.size > 0
      ? Array.from(groups.entries())
          .map(([dateISO, txs]) => {
            const lunar = solarISOToLunar(dateISO);
            const dayNet = txs.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
            const dayLabel =
              dateISO === today
                ? `Hôm nay, ${formatDateVN(dateISO, false)}`
                : `${getWeekdayVN(dateISO, true)}, ${formatDateVN(dateISO, false)}`;

            const rows = txs
              .map((tx) => {
                const cat = store.getCategory(tx.categoryId);
                const ev = tx.eventId ? allEventsMap.get(tx.eventId) : null;
                return `
                  <div class="tx-row" data-action="edit-tx" data-id="${escapeHTML(tx.id)}">
                    <div class="tx-icon" style="background:${escapeHTML(cat.color)}1a">${cat.icon}</div>
                    <div class="tx-info">
                      <div class="tx-cat">
                        <span>${escapeHTML(cat.name)}</span>
                        ${ev ? `<span class="tx-badge">🕯️ ${escapeHTML(ev.title)}</span>` : ''}
                        ${tx.excludeFromBudget ? `<span class="tx-badge sys">Ngoài ngân sách</span>` : ''}
                      </div>
                      ${tx.note ? `<div class="tx-note">${escapeHTML(tx.note)}</div>` : ''}
                    </div>
                    <div class="tx-amount num ${tx.type}">
                      ${tx.type === 'income' ? '+' : '-'}${formatVND(tx.amount)}
                    </div>
                  </div>
                `;
              })
              .join('');

            return `
              <div class="tx-group">
                <div class="tx-day-header">
                  <div>
                    <span>${escapeHTML(dayLabel)}</span>
                    <span class="tx-day-lunar">• ${formatLunarFull(lunar, false)}</span>
                  </div>
                  <span class="num">${formatVND(dayNet, { signed: true, compact: true })}</span>
                </div>
                <div class="tx-list">${rows}</div>
              </div>
            `;
          })
          .join('')
      : renderEmptyTransactions(state.transactions, q || filterType !== 'all');

  return `
    <section class="hero-card">
      <div class="hero-top">
        <span>Số dư khả dụng</span>
        <button class="hero-eye-btn" data-action="toggle-hide-balance" title="Ẩn / hiện số dư">
          ${icon(hide ? 'eyeOff' : 'eye', 16)}
        </button>
      </div>
      <div class="hero-balance num">${mask(balances.availableBalance)}</div>
      ${
        balances.savingsTotal > 0
          ? `<div class="hero-sub-networth num">Tổng tài sản (+ Hũ tiết kiệm ${mask(balances.savingsTotal, { compact: true })}): <strong>${mask(balances.totalNetWorth)}</strong></div>`
          : `<div class="hero-sub-networth">Thu − Chi tích lũy toàn thời gian</div>`
      }

      <div class="hero-stats">
        <div class="hero-stat-box">
          <div class="hero-stat-label">${icon('arrowDownLeft', 13)} Thu tháng này</div>
          <div class="hero-stat-val num">${mask(summary.income)}</div>
        </div>
        <div class="hero-stat-box">
          <div class="hero-stat-label">${icon('arrowUpRight', 13)} Chi tháng này</div>
          <div class="hero-stat-val num">${mask(summary.expense)}</div>
        </div>
      </div>

      ${
        summary.monthlyBudget > 0
          ? `
            <div class="hero-budget" data-action="go-plan-budget" style="cursor:pointer">
              <div class="hero-budget-row">
                <span>Ngân sách tháng (${summary.budgetPercent}%)</span>
                <span class="num">${mask(summary.expense, { compact: true })} / ${mask(summary.monthlyBudget, { compact: true })}</span>
              </div>
              <div class="hero-progress-track">
                <div class="hero-progress-fill ${budgetClass}" style="width:${budgetPct}%"></div>
              </div>
            </div>
          `
          : `
            <div class="hero-budget" data-action="go-plan-budget" style="cursor:pointer">
              <div class="hero-budget-row" style="margin-bottom:0">
                <span>Chưa đặt ngân sách tháng này</span>
                <span style="text-decoration:underline">Thiết lập →</span>
              </div>
            </div>
          `
      }
    </section>

    ${alertsHTML}

    <section class="row-gap" style="flex-direction:column;align-items:stretch">
      <div class="search-box">
        <span style="color:var(--text-muted);display:flex">${icon('search', 16)}</span>
        <input id="home-search-input" type="search" placeholder="Tìm ghi chú, danh mục..." value="${escapeHTML(ui.homeSearch || '')}" />
      </div>
      <div class="chip-row">
        <button class="chip ${filterType === 'all' ? 'active' : ''}" data-action="home-filter" data-val="all">Tất cả (${summary.transactions.length})</button>
        <button class="chip ${filterType === 'expense' ? 'active' : ''}" data-action="home-filter" data-val="expense">Chi tiêu</button>
        <button class="chip ${filterType === 'income' ? 'active' : ''}" data-action="home-filter" data-val="income">Thu nhập</button>
      </div>
    </section>

    ${txGroupsHTML}
  `;
}

function buildAlertsHTML(store, ui, today) {
  const state = store.state;
  const alerts = [];

  // 1. Upcoming Lunar/Solar Holidays & Anniversaries within their remindBeforeDays
  const occs = getOccurrencesInRange(state.calendarEvents, today, addDaysISO(today, 14), {
    includeDefaultHolidays: state.settings.showDefaultHolidays,
    referenceISO: today,
  });

  const dueEvents = occs
    .filter((o) => o.daysUntil <= (o.event.remindBeforeDays ?? 3))
    .sort((a, b) => a.daysUntil - b.daysUntil);

  for (const occ of dueEvents.slice(0, 2)) {
    const stats = !occ.isDefaultHoliday ? store.getEventOccurrenceStats(occ.event, occ.occurrenceKey) : null;
    const whenTxt = occ.daysUntil === 0 ? 'Hôm nay' : occ.daysUntil === 1 ? 'Ngày mai' : `Còn ${occ.daysUntil} ngày`;
    const budgetHint =
      stats && stats.remainingEstimate > 0
        ? ` • Dự trù còn ~${formatVND(stats.remainingEstimate, { compact: true })}`
        : '';
    const emoji = occ.event.kind === 'anniversary' ? '🕯️' : occ.event.kind === 'holiday' ? '🏮' : '📅';

    alerts.push(`
      <div class="alert-banner lunar" data-action="jump-calendar-date" data-date="${occ.iso}" style="cursor:pointer">
        <div class="alert-body">
          <div class="alert-title">${emoji} ${escapeHTML(occ.event.title)} (${whenTxt})</div>
          <div class="alert-sub">${formatDateVN(occ.iso, false)} • ${formatLunarFull(occ.lunar, false)}${budgetHint}</div>
        </div>
        <div class="alert-actions">
          <span class="btn xs soft">Xem lịch</span>
        </div>
      </div>
    `);
  }

  // 2. Upcoming planned expense forecast across next 30 days (if not already shown above)
  const forecast = store.getUpcomingEventForecast(today, 30);
  if (forecast.totalRemaining > 0 && dueEvents.length === 0) {
    alerts.push(`
      <div class="alert-banner lunar" data-action="go-calendar-upcoming" style="cursor:pointer">
        <div class="alert-body">
          <div class="alert-title">🗓️ Sắp có ${forecast.items.length} dịp lễ/giỗ có dự trù chi</div>
          <div class="alert-sub">Cần chuẩn bị thêm khoảng <strong>${formatVND(forecast.totalRemaining)}</strong> trong 30 ngày tới</div>
        </div>
        <div class="alert-actions"><span class="btn xs soft">Chi tiết</span></div>
      </div>
    `);
  }

  // 3. Pending recurring confirmations
  for (const item of (ui.pendingRecurring || []).slice(0, 2)) {
    alerts.push(`
      <div class="alert-banner recurring">
        <div class="alert-body">
          <div class="alert-title">🔁 Định kỳ đến hạn: ${escapeHTML(item.recurring.title)}</div>
          <div class="alert-sub num">${item.recurring.type === 'income' ? '+' : '-'}${formatVND(item.recurring.amount)} • Ngày ${formatDateVN(item.dueDate, false)}</div>
        </div>
        <div class="alert-actions">
          <button class="btn xs primary" data-action="confirm-rec" data-id="${escapeHTML(item.recurring.id)}" data-key="${escapeHTML(item.periodKey)}" data-date="${item.dueDate}">Ghi</button>
          <button class="btn xs soft" data-action="skip-rec" data-id="${escapeHTML(item.recurring.id)}" data-key="${escapeHTML(item.periodKey)}">Bỏ qua</button>
        </div>
      </div>
    `);
  }

  // 4. Open debt due within 5 days
  const dueDebts = state.debts.filter((d) => {
    if (d.status !== 'open' || !d.dueDate) return false;
    const diff = Math.round((new Date(d.dueDate) - new Date(today)) / 86400000);
    return diff >= -3 && diff <= 5;
  });
  if (dueDebts.length > 0) {
    const d = dueDebts[0];
    const rem = d.amount - d.paidAmount;
    alerts.push(`
      <div class="alert-banner" data-action="go-plan-debts" style="cursor:pointer">
        <div class="alert-body">
          <div class="alert-title">🤝 Hạn trả nợ: ${escapeHTML(d.person)}</div>
          <div class="alert-sub">${d.direction === 'lent' ? 'Cần thu' : 'Cần trả'} ${formatVND(rem)} • Hạn ${formatDateVN(d.dueDate, false)}</div>
        </div>
        <span class="btn xs soft">Mở sổ</span>
      </div>
    `);
  }

  // 5. Daily logging reminder
  if (state.settings.dailyReminderEnabled) {
    const now = new Date();
    const [hh, mm] = (state.settings.dailyReminderTime || '20:00').split(':').map(Number);
    const passed = now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm);
    const hasTodayTx = state.transactions.some((t) => t.date === today);
    if (passed && !hasTodayTx && !ui.dismissedDailyReminder) {
      alerts.push(`
        <div class="alert-banner daily">
          <div class="alert-body">
            <div class="alert-title">🔔 Nhắc ghi chép hằng ngày</div>
            <div class="alert-sub">Hôm nay bạn chưa ghi khoản thu/chi nào</div>
          </div>
          <div class="alert-actions">
            <button class="btn xs primary" data-action="open-add-tx">Ghi ngay</button>
            <button class="btn xs soft" data-action="dismiss-daily">✕</button>
          </div>
        </div>
      `);
    }
  }

  if (alerts.length === 0) return '';
  return `<section class="alerts-stack">${alerts.join('')}</section>`;
}

function renderEmptyTransactions(allTransactions, hasFilter) {
  if (hasFilter) {
    return `
      <div class="card empty-state">
        <div class="empty-icon">🔍</div>
        <h3 class="empty-title">Không tìm thấy giao dịch phù hợp</h3>
        <p class="empty-desc">Thử đổi từ khóa tìm kiếm hoặc chọn lại bộ lọc.</p>
      </div>
    `;
  }
  const isBrandNew = allTransactions.length === 0;
  if (!isBrandNew) {
    // Group existing transactions in OTHER months so user can jump there in 1 tap
    const monthCounts = new Map();
    for (const tx of allTransactions) {
      const m = getMonthKey(tx.date);
      monthCounts.set(m, (monthCounts.get(m) || 0) + 1);
    }
    const otherMonths = Array.from(monthCounts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 6);

    return `
      <div class="card empty-state">
        <div class="empty-icon">📅</div>
        <h3 class="empty-title">Tháng này chưa có giao dịch</h3>
        <p class="empty-desc">Bạn đang có <strong>${allTransactions.length} giao dịch</strong> ở tháng khác — bấm để xem ngay:</p>
        <div class="chip-row" style="justify-content:center;margin-top:6px">
          ${otherMonths
            .map(([ym, cnt]) => {
              const [y, m] = ym.split('-');
              return `<button class="chip active" data-action="home-jump-month" data-ym="${escapeHTML(ym)}">Tháng ${Number(m)}/${y} (${cnt})</button>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }
  return `
    <div class="card empty-state">
      <div class="empty-icon">✨</div>
      <h3 class="empty-title">Sẵn sàng ghi chép chi tiêu!</h3>
      <p class="empty-desc">Bấm nút <strong>+</strong> ở giữa thanh dưới để ghi nhanh một khoản thu/chi trong 3 giây.</p>
      <div class="row-gap mt-8">
        <button class="btn primary sm" data-action="open-add-tx">+ Ghi khoản đầu tiên</button>
        <button class="btn soft sm" data-action="load-sample">Nạp dữ liệu mẫu</button>
      </div>
    </div>
  `;
}
