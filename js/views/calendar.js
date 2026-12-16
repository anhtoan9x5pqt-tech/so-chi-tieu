// js/views/calendar.js — Tab 2: Vietnamese Lunar-Solar Calendar, Holidays/Anniversaries,
// Event Expense Checklist, "Năm ngoái đã chi gì?", Savings Goal link & .ics export.

import {
  formatVND,
  formatDateVN,
  formatMonthTitleVN,
  getWeekdayVN,
  getDaysInMonth,
  getWeekdayIndexMon0,
  toISODate,
  todayISO,
  addDaysISO,
  escapeHTML,
  pad2,
} from '../utils.js';
import {
  solarToLunar,
  solarISOToLunar,
  formatLunarShort,
  formatLunarFull,
  getOccurrencesInRange,
} from '../lunar.js';
import { icon } from '../icons.js';

const KIND_LABELS = {
  anniversary: { label: 'Ngày giỗ', emoji: '🕯️' },
  holiday: { label: 'Lễ / Tết', emoji: '🏮' },
  birthday: { label: 'Sinh nhật', emoji: '🎂' },
  reminder: { label: 'Nhắc hẹn', emoji: '🔔' },
};

const REPEAT_LABELS = {
  yearly_lunar: 'Hằng năm (Âm lịch)',
  yearly_solar: 'Hằng năm (Dương lịch)',
  monthly_lunar: 'Hằng tháng (Âm lịch)',
  none: 'Một lần',
};

export function renderCalendarView(ctx) {
  const { store, ui } = ctx;
  const sub = ui.calendarSub || 'month'; // 'month' | 'upcoming'

  return `
    <div class="segmented">
      <button class="${sub === 'month' ? 'active' : ''}" data-action="cal-sub" data-val="month">Lịch Âm - Dương</button>
      <button class="${sub === 'upcoming' ? 'active' : ''}" data-action="cal-sub" data-val="upcoming">Sắp tới & Ghi chú</button>
    </div>
    ${sub === 'month' ? renderMonthTab(store, ui) : renderUpcomingTab(store, ui)}
  `;
}

function renderMonthTab(store, ui) {
  const state = store.state;
  const today = todayISO();
  const ym = ui.calendarMonth || today.slice(0, 7);
  const [year, month] = ym.split('-').map(Number);
  const selectedISO = ui.selectedDate || today;

  const daysInMonth = getDaysInMonth(year, month);
  const firstISO = toISODate(year, month, 1);
  const lastISO = toISODate(year, month, daysInMonth);
  const leadBlanks = getWeekdayIndexMon0(firstISO);

  // Pre-compute events across this month
  const monthOccs = getOccurrencesInRange(state.calendarEvents, firstISO, lastISO, {
    includeDefaultHolidays: state.settings.showDefaultHolidays,
    referenceISO: today,
  });
  const occsByDate = new Map();
  for (const occ of monthOccs) {
    if (!occsByDate.has(occ.iso)) occsByDate.set(occ.iso, []);
    occsByDate.get(occ.iso).push(occ);
  }

  // Pre-compute open debt due dates in this month
  const debtDueByDate = new Map();
  for (const d of state.debts) {
    if (d.status === 'open' && d.dueDate && d.dueDate >= firstISO && d.dueDate <= lastISO) {
      if (!debtDueByDate.has(d.dueDate)) debtDueByDate.set(d.dueDate, []);
      debtDueByDate.get(d.dueDate).push(d);
    }
  }

  // Pre-compute daily expense/income totals
  const dailySpend = new Map();
  for (const tx of state.transactions) {
    if (tx.date < firstISO || tx.date > lastISO) continue;
    const cur = dailySpend.get(tx.date) || { inc: 0, exp: 0 };
    if (tx.type === 'income') cur.inc += tx.amount;
    else cur.exp += tx.amount;
    dailySpend.set(tx.date, cur);
  }

  const cells = [];
  for (let i = 0; i < leadBlanks; i++) {
    cells.push('<div class="cal-cell empty"></div>');
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = toISODate(year, month, d);
    const lunar = solarToLunar(d, month, year);
    const dayOccs = occsByDate.get(iso) || [];
    const dayDebts = debtDueByDate.get(iso) || [];
    const spend = dailySpend.get(iso);

    const isToday = iso === today;
    const isSelected = iso === selectedISO;
    const isSpecialLunar = lunar.day === 1 || lunar.day === 15;

    const dots = [];
    if (dayOccs.some((o) => o.event.kind === 'holiday')) dots.push('<span class="cal-dot holiday"></span>');
    if (dayOccs.some((o) => o.event.kind === 'anniversary')) dots.push('<span class="cal-dot anniversary"></span>');
    if (dayOccs.some((o) => o.event.kind === 'reminder' || o.event.kind === 'birthday') || dayDebts.length > 0) {
      dots.push('<span class="cal-dot reminder"></span>');
    }

    let amtHTML = '';
    if (spend) {
      if (spend.exp > 0) {
        amtHTML = `<span class="cal-amt exp num">-${formatVND(spend.exp, { compact: true, showSymbol: false })}</span>`;
      } else if (spend.inc > 0) {
        amtHTML = `<span class="cal-amt inc num">+${formatVND(spend.inc, { compact: true, showSymbol: false })}</span>`;
      }
    }

    cells.push(`
      <button type="button" class="cal-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-action="select-cal-date" data-date="${iso}">
        <span class="cal-solar num">${d}</span>
        <span class="cal-lunar num ${isSpecialLunar ? 'special' : ''}">${formatLunarShort(lunar)}</span>
        <span class="cal-dots">${dots.join('')}</span>
        ${amtHTML}
      </button>
    `);
  }

  return `
    <section class="card">
      <div class="card-header">
        <div class="month-switcher">
          <button data-action="cal-shift-month" data-delta="-1" aria-label="Tháng trước">${icon('chevronLeft', 16)}</button>
          <span class="month-label">${formatMonthTitleVN(ym)}</span>
          <button data-action="cal-shift-month" data-delta="1" aria-label="Tháng sau">${icon('chevronRight', 16)}</button>
        </div>
        <button class="btn xs soft" data-action="cal-jump-today">Hôm nay</button>
      </div>

      <div class="cal-weekdays">
        <span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span>
      </div>
      <div class="cal-grid">${cells.join('')}</div>
    </section>

    ${renderSelectedDayDetail(store, selectedISO, today)}
  `;
}

function renderSelectedDayDetail(store, iso, today) {
  const state = store.state;
  const lunar = solarISOToLunar(iso);
  const occs = getOccurrencesInRange(state.calendarEvents, iso, iso, {
    includeDefaultHolidays: state.settings.showDefaultHolidays,
    referenceISO: today,
  });
  const dayDebts = state.debts.filter((d) => d.status === 'open' && d.dueDate === iso);
  const dayTxs = state.transactions
    .filter((t) => t.date === iso)
    .sort((a, b) => b.createdAt - a.createdAt);

  const eventsHTML =
    occs.length > 0 || dayDebts.length > 0
      ? [
          ...occs.map((occ) => renderEventCard(store, occ)),
          ...dayDebts.map(
            (d) => `
              <div class="event-card">
                <div class="event-card-top">
                  <div>
                    <span class="event-kind-pill reminder">🤝 Hạn trả nợ</span>
                    <div style="font-weight:700;margin-top:4px">${escapeHTML(d.person)} — ${formatVND(d.amount - d.paidAmount)}</div>
                    <div class="muted">${d.direction === 'lent' ? 'Người khác cần trả bạn' : 'Bạn cần trả'}</div>
                  </div>
                  <button class="btn xs soft" data-action="go-plan-debts">Mở sổ</button>
                </div>
              </div>
            `
          ),
        ].join('')
      : `<div class="muted" style="padding:4px 0">Chưa có ngày lễ, giỗ hay nhắc hẹn trong ngày này.</div>`;

  const txsHTML =
    dayTxs.length > 0
      ? `<div class="tx-list mt-8">${dayTxs
          .map((tx) => {
            const cat = store.getCategory(tx.categoryId);
            return `
              <div class="tx-row" data-action="edit-tx" data-id="${escapeHTML(tx.id)}">
                <div class="tx-icon" style="background:${escapeHTML(cat.color)}1a">${cat.icon}</div>
                <div class="tx-info">
                  <div class="tx-cat">${escapeHTML(cat.name)}</div>
                  ${tx.note ? `<div class="tx-note">${escapeHTML(tx.note)}</div>` : ''}
                </div>
                <div class="tx-amount num ${tx.type}">${tx.type === 'income' ? '+' : '-'}${formatVND(tx.amount)}</div>
              </div>
            `;
          })
          .join('')}</div>`
      : `<div class="muted mt-8">Chưa có giao dịch nào trong ngày này.</div>`;

  return `
    <section class="card">
      <div class="card-header" style="align-items:flex-start">
        <div>
          <h3 class="card-title">${getWeekdayVN(iso)}, ${formatDateVN(iso)}</h3>
          <div class="muted" style="color:var(--lunar);font-weight:600;margin-top:2px">
            Âm lịch: ${formatLunarFull(lunar, true)} • Ngày ${lunar.dayCanChi}
          </div>
        </div>
        <button class="btn xs primary" data-action="open-add-event" data-date="${iso}">+ Giỗ / Hẹn</button>
      </div>

      ${eventsHTML}

      <div class="row-between mt-12" style="padding-top:12px;border-top:1px solid var(--border)">
        <span class="card-title">Chi tiêu trong ngày (${dayTxs.length})</span>
        <button class="btn xs soft" data-action="open-add-tx" data-date="${iso}">+ Ghi thu/chi</button>
      </div>
      ${txsHTML}
    </section>
  `;
}

function renderEventCard(store, occ) {
  const ev = occ.event;
  const kindMeta = KIND_LABELS[ev.kind] || KIND_LABELS.reminder;
  const stats = !occ.isDefaultHoliday ? store.getEventOccurrenceStats(ev, occ.occurrenceKey) : null;
  const linkedGoal = ev.linkedGoalId
    ? store.state.savingsGoals.find((g) => g.id === ev.linkedGoalId)
    : null;

  if (occ.isDefaultHoliday) {
    return `
      <div class="event-card">
        <div class="event-card-top">
          <div>
            <span class="event-kind-pill holiday">${kindMeta.emoji} Lễ Việt Nam</span>
            <div style="font-weight:700;margin-top:4px">${escapeHTML(ev.title)}${occ.clampedFrom30 ? ' <span class="muted">(tháng thiếu)</span>' : ''}</div>
            <div class="muted">${ev.calendarType === 'lunar' ? `Âm lịch ${pad2(ev.day)}/${pad2(ev.month)}` : `Dương lịch ${pad2(ev.day)}/${pad2(ev.month)}`}</div>
          </div>
          <button class="btn xs soft" data-action="open-add-tx" data-date="${occ.iso}" data-event-id="${escapeHTML(ev.id)}" data-occ-key="${escapeHTML(occ.occurrenceKey)}" data-note="${escapeHTML(ev.title)}">+ Ghi chi</button>
        </div>
      </div>
    `;
  }

  const checklistHTML =
    stats.itemStatus.length > 0
      ? `
        <div class="checklist-list">
          ${stats.itemStatus
            .map((item) => {
              if (item.checked) {
                return `
                  <div class="checklist-row done">
                    <div class="checklist-left">
                      <span class="checklist-status">${icon('check', 13)}</span>
                      <div style="min-width:0">
                        <div style="font-weight:600;text-decoration:line-through">${escapeHTML(item.label)}</div>
                        <div class="muted num">Đã chi ${formatVND(item.actualAmount)}${item.estimatedAmount ? ` (dự kiến ${formatVND(item.estimatedAmount, { compact: true })})` : ''}</div>
                      </div>
                    </div>
                    <button class="btn xs soft" data-action="edit-tx" data-id="${escapeHTML(item.txId)}">Sửa</button>
                  </div>
                `;
              }
              return `
                <div class="checklist-row">
                  <div class="checklist-left">
                    <span class="checklist-status"></span>
                    <div style="min-width:0">
                      <div style="font-weight:600">${escapeHTML(item.label)}</div>
                      ${item.estimatedAmount > 0 ? `<div class="muted num">Dự kiến ~${formatVND(item.estimatedAmount)}</div>` : ''}
                    </div>
                  </div>
                  <div class="row-gap">
                    <button class="btn xs primary"
                      data-action="log-checklist-item"
                      data-event-id="${escapeHTML(ev.id)}"
                      data-occ-key="${escapeHTML(occ.occurrenceKey)}"
                      data-item-id="${escapeHTML(item.id)}"
                      data-date="${occ.iso}">Ghi</button>
                    <button class="icon-btn ghost" style="width:26px;height:26px" data-action="del-checklist-item" data-event-id="${escapeHTML(ev.id)}" data-item-id="${escapeHTML(item.id)}" title="Xóa dòng">${icon('x', 14)}</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const prevYearHTML = stats.previousYear
    ? `
      <div class="prev-year-box">
        <div class="prev-year-header">
          <span>📜 Năm ngoái (${escapeHTML(stats.previousYear.key)})</span>
          <span class="num text-expense">${formatVND(stats.previousYear.total)}</span>
        </div>
        ${stats.previousYear.transactions
          .map(
            (t) => `
              <div class="prev-year-item">
                <span>• ${escapeHTML(t.note || store.getCategory(t.categoryId).name)}</span>
                <span class="num">${formatVND(t.amount, { compact: true })}</span>
              </div>
            `
          )
          .join('')}
      </div>
    `
    : '';

  const diff = stats.actualTotal - stats.estimatedTotal;
  const diffTxt =
    stats.estimatedTotal > 0 && stats.actualTotal > 0
      ? diff > 0
        ? ` <span class="text-expense">(+${formatVND(diff, { compact: true })})</span>`
        : ''
      : '';

  const goalLinkHTML = linkedGoal
    ? `
      <div class="row-between" style="font-size:12px;background:var(--surface);padding:6px 10px;border-radius:9px;border:1px solid var(--border);cursor:pointer" data-action="go-plan-debts">
        <span>${linkedGoal.icon} Quỹ: <strong>${escapeHTML(linkedGoal.name)}</strong></span>
        <span class="num">${Math.min(100, Math.round((linkedGoal.currentAmount / linkedGoal.targetAmount) * 100))}%</span>
      </div>
    `
    : stats.estimatedTotal > 0
    ? `
      <button class="btn xs soft full" data-action="create-goal-for-event" data-event-id="${escapeHTML(ev.id)}" data-date="${occ.iso}" data-target="${stats.estimatedTotal}">
        🐷 Tạo hũ tiết kiệm cho dịp này (${formatVND(stats.estimatedTotal, { compact: true })})
      </button>
    `
    : '';

  return `
    <div class="event-card">
      <div class="event-card-top">
        <div>
          <span class="event-kind-pill ${ev.kind}">${kindMeta.emoji} ${kindMeta.label}</span>
          <div style="font-weight:700;font-size:15px;margin-top:4px">${escapeHTML(ev.title)}${occ.clampedFrom30 ? ' <span class="muted">(tháng thiếu)</span>' : ''}</div>
          <div class="muted">
            ${ev.calendarType === 'lunar' ? `${pad2(ev.day)}/${pad2(ev.month)} ÂL` : `${pad2(ev.day)}/${pad2(ev.month)} DL`} • ${REPEAT_LABELS[ev.repeat] || ''}
          </div>
          ${ev.note ? `<div style="font-size:12.5px;margin-top:4px;color:var(--text-secondary)">${escapeHTML(ev.note)}</div>` : ''}
        </div>
        <div class="row-gap" style="gap:4px">
          <button class="icon-btn ghost" data-action="export-event-ics" data-event-id="${escapeHTML(ev.id)}" data-date="${occ.iso}" title="Tải file .ics sang lịch điện thoại">${icon('download', 15)}</button>
          <button class="icon-btn ghost" data-action="edit-event" data-id="${escapeHTML(ev.id)}" title="Sửa sự kiện">${icon('edit', 15)}</button>
          <button class="icon-btn ghost" data-action="delete-event" data-id="${escapeHTML(ev.id)}" title="Xóa sự kiện">${icon('trash', 15)}</button>
        </div>
      </div>

      ${
        stats.estimatedTotal > 0 || stats.actualTotal > 0
          ? `
            <div class="event-budget-bar num">
              <span>Dự kiến: <strong>${formatVND(stats.estimatedTotal, { compact: true })}</strong></span>
              <span>Thực chi: <strong class="text-expense">${formatVND(stats.actualTotal, { compact: true })}</strong>${diffTxt}</span>
            </div>
          `
          : ''
      }

      ${checklistHTML}

      <div class="row-gap">
        <button class="btn xs soft" style="flex:1" data-action="open-add-checklist" data-event-id="${escapeHTML(ev.id)}">+ Thêm khoản dự chi</button>
        ${
          stats.itemStatus.length === 0
            ? `<button class="btn xs primary" data-action="open-add-tx" data-date="${occ.iso}" data-event-id="${escapeHTML(ev.id)}" data-occ-key="${escapeHTML(occ.occurrenceKey)}" data-amount="${ev.estimatedCost || ''}" data-note="${escapeHTML(ev.title)}">Ghi chi tiêu</button>`
            : ''
        }
      </div>

      ${goalLinkHTML}
      ${prevYearHTML}
    </div>
  `;
}

function renderUpcomingTab(store, ui) {
  const state = store.state;
  const today = todayISO();
  const occs = getOccurrencesInRange(state.calendarEvents, today, addDaysISO(today, 60), {
    includeDefaultHolidays: state.settings.showDefaultHolidays,
    referenceISO: today,
  }).sort((a, b) => a.daysUntil - b.daysUntil);

  const upcomingRows =
    occs.length > 0
      ? occs
          .map((occ) => {
            const kindMeta = KIND_LABELS[occ.event.kind] || KIND_LABELS.reminder;
            const stats = !occ.isDefaultHoliday ? store.getEventOccurrenceStats(occ.event, occ.occurrenceKey) : null;
            const whenTxt = occ.daysUntil === 0 ? 'Hôm nay' : occ.daysUntil === 1 ? 'Ngày mai' : `Còn ${occ.daysUntil} ngày`;
            const planTxt =
              stats && stats.estimatedTotal > 0
                ? `<div class="muted num">Dự kiến ${formatVND(stats.estimatedTotal, { compact: true })} • Đã chi ${formatVND(stats.actualTotal, { compact: true })}</div>`
                : '';
            return `
              <div class="tx-row" data-action="jump-calendar-date" data-date="${occ.iso}">
                <div class="tx-icon" style="background:var(--surface-alt)">${kindMeta.emoji}</div>
                <div class="tx-info">
                  <div class="tx-cat">${escapeHTML(occ.event.title)}</div>
                  <div class="tx-note">${formatDateVN(occ.iso)} • ${formatLunarFull(occ.lunar, false)}</div>
                  ${planTxt}
                </div>
                <span class="event-kind-pill ${occ.daysUntil <= 3 ? 'holiday' : occ.event.kind}">${whenTxt}</span>
              </div>
            `;
          })
          .join('')
      : `<div class="empty-state"><div class="empty-icon">📅</div><p class="empty-desc">Không có sự kiện nào trong 60 ngày tới.</p></div>`;

  const filterKind = ui.eventKindFilter || 'all';
  const userEvents = state.calendarEvents.filter((e) => filterKind === 'all' || e.kind === filterKind);

  const userListHTML =
    userEvents.length > 0
      ? `<div class="tx-list mt-8">${userEvents
          .map((ev) => {
            const km = KIND_LABELS[ev.kind] || KIND_LABELS.reminder;
            const chkCount = (ev.checklist || []).length;
            return `
              <div class="tx-row" data-action="edit-event" data-id="${escapeHTML(ev.id)}">
                <div class="tx-icon" style="background:var(--surface-alt)">${km.emoji}</div>
                <div class="tx-info">
                  <div class="tx-cat">${escapeHTML(ev.title)}</div>
                  <div class="tx-note">
                    ${pad2(ev.day)}/${pad2(ev.month)} ${ev.calendarType === 'lunar' ? 'ÂL' : 'DL'} • ${REPEAT_LABELS[ev.repeat] || ''}
                    ${chkCount > 0 ? ` • ${chkCount} khoản dự chi` : ''}
                  </div>
                </div>
                <span style="color:var(--text-muted)">${icon('chevronRight', 16)}</span>
              </div>
            `;
          })
          .join('')}</div>`
      : `<div class="empty-state" style="padding:18px"><p class="empty-desc">Bạn chưa tạo ngày giỗ hay nhắc hẹn cá nhân nào.</p></div>`;

  return `
    <section class="card" style="padding:12px">
      <div class="card-header" style="padding:2px 4px">
        <h3 class="card-title">Sắp tới trong 60 ngày (${occs.length})</h3>
        <button class="btn xs primary" data-action="open-add-event" data-date="${today}">+ Tạo mới</button>
      </div>
      <div class="tx-list" style="border:none">${upcomingRows}</div>
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">Ghi chú & Ngày giỗ của tôi (${state.calendarEvents.length})</h3>
      </div>
      <div class="chip-row">
        <button class="chip ${filterKind === 'all' ? 'active' : ''}" data-action="cal-kind-filter" data-val="all">Tất cả</button>
        <button class="chip ${filterKind === 'anniversary' ? 'active' : ''}" data-action="cal-kind-filter" data-val="anniversary">🕯️ Ngày giỗ</button>
        <button class="chip ${filterKind === 'holiday' ? 'active' : ''}" data-action="cal-kind-filter" data-val="holiday">🏮 Lễ / Tết</button>
        <button class="chip ${filterKind === 'birthday' ? 'active' : ''}" data-action="cal-kind-filter" data-val="birthday">🎂 Sinh nhật</button>
        <button class="chip ${filterKind === 'reminder' ? 'active' : ''}" data-action="cal-kind-filter" data-val="reminder">🔔 Hẹn</button>
      </div>
      ${userListHTML}
    </section>
  `;
}
