// js/views/reports.js — Tab 3: Visual Reports, SVG Donut & Bar Charts, Period Comparisons & Event Expense Breakdown

import {
  formatVND,
  formatDateVN,
  formatMonthTitleVN,
  shiftMonthKey,
  getMonthKey,
  getWeekBoundsISO,
  addDaysISO,
  todayISO,
  parseISODate,
  getDaysInMonth,
  escapeHTML,
  pad2,
} from '../utils.js';
import { renderDonutChartSVG, renderBarChartSVG } from '../charts.js';
import { icon } from '../icons.js';

export function renderReportsView(ctx) {
  const { store, ui } = ctx;
  const state = store.state;
  const period = ui.reportPeriod || 'month'; // 'month' | 'week' | 'year'
  const chartType = ui.reportType || 'expense'; // 'expense' | 'income'
  const today = todayISO();

  const ym = ui.selectedMonth || today.slice(0, 7);
  const [curYear, curMonth] = ym.split('-').map(Number);
  const reportYear = ui.reportYear || curYear;
  const weekAnchor = ui.reportWeekAnchor || today;

  // Determine current & previous period date windows
  let label = '';
  let startISO = '';
  let endISO = '';
  let prevStartISO = '';
  let prevEndISO = '';
  let barBuckets = [];

  if (period === 'month') {
    label = formatMonthTitleVN(ym);
    const dim = getDaysInMonth(curYear, curMonth);
    startISO = `${ym}-01`;
    endISO = `${ym}-${pad2(dim)}`;
    const prevYM = shiftMonthKey(ym, -1);
    const [py, pm] = prevYM.split('-').map(Number);
    prevStartISO = `${prevYM}-01`;
    prevEndISO = `${prevYM}-${pad2(getDaysInMonth(py, pm))}`;

    // Group days into 4-5 clean weekly buckets for crisp mobile bar chart
    const ranges = [
      { label: '1-7', s: 1, e: 7 },
      { label: '8-14', s: 8, e: 14 },
      { label: '15-21', s: 15, e: 21 },
      { label: '22-28', s: 22, e: 28 },
    ];
    if (dim > 28) ranges.push({ label: `29-${dim}`, s: 29, e: dim });
    barBuckets = ranges.map((r) => ({
      label: r.label,
      start: `${ym}-${pad2(r.s)}`,
      end: `${ym}-${pad2(Math.min(dim, r.e))}`,
      income: 0,
      expense: 0,
    }));
  } else if (period === 'week') {
    const wb = getWeekBoundsISO(weekAnchor);
    startISO = wb.start;
    endISO = wb.end;
    prevStartISO = addDaysISO(startISO, -7);
    prevEndISO = addDaysISO(endISO, -7);
    label = `${formatDateVN(startISO, false)} – ${formatDateVN(endISO, false)}`;
    const wdLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    barBuckets = wdLabels.map((lbl, i) => {
      const iso = addDaysISO(startISO, i);
      return { label: lbl, start: iso, end: iso, income: 0, expense: 0 };
    });
  } else {
    label = `Năm ${reportYear}`;
    startISO = `${reportYear}-01-01`;
    endISO = `${reportYear}-12-31`;
    prevStartISO = `${reportYear - 1}-01-01`;
    prevEndISO = `${reportYear - 1}-12-31`;
    barBuckets = Array.from({ length: 12 }, (_, i) => {
      const m = pad2(i + 1);
      const dim = getDaysInMonth(reportYear, i + 1);
      return {
        label: `T${i + 1}`,
        start: `${reportYear}-${m}-01`,
        end: `${reportYear}-${m}-${pad2(dim)}`,
        income: 0,
        expense: 0,
      };
    });
  }

  // Aggregate transactions (exclude Debt/Savings transfers from consumption charts)
  let income = 0;
  let expense = 0;
  let prevExpense = 0;
  let nonBudgetOut = 0;
  let nonBudgetIn = 0;
  const byCat = new Map();
  const periodTxs = [];

  for (const tx of state.transactions) {
    if (tx.date >= prevStartISO && tx.date <= prevEndISO && !tx.excludeFromBudget && tx.type === 'expense') {
      prevExpense += tx.amount;
    }
    if (tx.date < startISO || tx.date > endISO) continue;
    if (tx.excludeFromBudget) {
      if (tx.type === 'expense') nonBudgetOut += tx.amount;
      else nonBudgetIn += tx.amount;
      continue;
    }
    periodTxs.push(tx);
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;

    if (tx.type === chartType) {
      byCat.set(tx.categoryId, (byCat.get(tx.categoryId) || 0) + tx.amount);
    }

    for (const b of barBuckets) {
      if (tx.date >= b.start && tx.date <= b.end) {
        if (tx.type === 'income') b.income += tx.amount;
        else b.expense += tx.amount;
        break;
      }
    }
  }

  const activeTotal = chartType === 'income' ? income : expense;
  const segments = Array.from(byCat.entries())
    .map(([catId, value]) => {
      const cat = store.getCategory(catId);
      return { id: catId, label: cat.name, icon: cat.icon, color: cat.color, value };
    })
    .sort((a, b) => b.value - a.value);

  // Comparison % vs previous period
  let compareHTML = `<span class="muted">Chưa có dữ liệu kỳ trước</span>`;
  if (prevExpense > 0) {
    const diffPct = Math.round(((expense - prevExpense) / prevExpense) * 100);
    if (diffPct > 0) {
      compareHTML = `<span class="text-expense" style="font-weight:700">↑ ${diffPct}% so với kỳ trước</span>`;
    } else if (diffPct < 0) {
      compareHTML = `<span class="text-income" style="font-weight:700">↓ ${Math.abs(diffPct)}% so với kỳ trước</span>`;
    } else {
      compareHTML = `<span class="muted">Tương đương kỳ trước</span>`;
    }
  }

  // Average daily expense
  const daySpan = Math.max(1, Math.round((new Date(Math.min(new Date(endISO), new Date(today))) - new Date(startISO)) / 86400000) + 1);
  const avgDaily = expense > 0 ? Math.round(expense / daySpan) : 0;

  // Drilldown list if user tapped a category
  const drillCatId = ui.reportDrillCat || null;
  let drillHTML = '';
  if (drillCatId && byCat.has(drillCatId)) {
    const cat = store.getCategory(drillCatId);
    const catTxs = periodTxs
      .filter((t) => t.categoryId === drillCatId && t.type === chartType)
      .sort((a, b) => b.date.localeCompare(a.date));
    drillHTML = `
      <div class="card" style="background:var(--surface-alt)">
        <div class="card-header">
          <h3 class="card-title">${cat.icon} Chi tiết: ${escapeHTML(cat.name)} (${catTxs.length})</h3>
          <button class="btn xs soft" data-action="report-clear-drill">Đóng</button>
        </div>
        <div class="tx-list">
          ${catTxs
            .map(
              (t) => `
                <div class="tx-row" data-action="edit-tx" data-id="${escapeHTML(t.id)}">
                  <div class="tx-info">
                    <div class="tx-cat">${escapeHTML(t.note || cat.name)}</div>
                    <div class="tx-note">${formatDateVN(t.date)}</div>
                  </div>
                  <div class="tx-amount num ${t.type}">${formatVND(t.amount)}</div>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  // Yearly Event Expense Summary (Chi theo Dịp Lễ / Giỗ trong năm)
  const eventYear = period === 'year' ? reportYear : curYear;
  const yearlyEvents = store.getYearlyEventExpenseSummary(eventYear);
  const eventSummaryHTML =
    yearlyEvents.length > 0
      ? `
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🏮 Chi theo Dịp Lễ / Giỗ năm ${eventYear}</h3>
          </div>
          ${yearlyEvents
            .map(
              (ev) => `
                <div class="row-between" style="padding:7px 0;border-top:1px solid var(--border)">
                  <div>
                    <div style="font-weight:600;font-size:13.5px">${escapeHTML(ev.title)}</div>
                    <div class="muted">${ev.count} khoản chi</div>
                  </div>
                  <strong class="num text-expense">${formatVND(ev.total)}</strong>
                </div>
              `
            )
            .join('')}
        </section>
      `
      : '';

  return `
    <div class="segmented">
      <button class="${period === 'week' ? 'active' : ''}" data-action="report-period" data-val="week">Tuần</button>
      <button class="${period === 'month' ? 'active' : ''}" data-action="report-period" data-val="month">Tháng</button>
      <button class="${period === 'year' ? 'active' : ''}" data-action="report-period" data-val="year">Năm</button>
    </div>

    <div class="row-between">
      <div class="month-switcher">
        <button data-action="report-shift" data-delta="-1">${icon('chevronLeft', 16)}</button>
        <span class="month-label">${escapeHTML(label)}</span>
        <button data-action="report-shift" data-delta="1">${icon('chevronRight', 16)}</button>
      </div>
      <div style="font-size:12px">${compareHTML}</div>
    </div>

    <section class="card">
      <div class="form-row">
        <div>
          <div class="muted">Tổng Chi tiêu</div>
          <div class="num text-expense" style="font-size:18px;font-weight:800">${formatVND(expense)}</div>
          <div class="muted num">TB ${formatVND(avgDaily, { compact: true })}/ngày</div>
        </div>
        <div>
          <div class="muted">Tổng Thu nhập</div>
          <div class="num text-income" style="font-size:18px;font-weight:800">${formatVND(income)}</div>
          <div class="muted num">Chênh lệch: ${formatVND(income - expense, { signed: true, compact: true })}</div>
        </div>
      </div>
      ${
        nonBudgetOut > 0 || nonBudgetIn > 0
          ? `<div class="muted mt-8" style="padding-top:8px;border-top:1px solid var(--border)">Dòng tiền Tiết kiệm / Vay nợ (không tính vào tiêu dùng): Chi ra ${formatVND(nonBudgetOut, { compact: true })} • Thu về ${formatVND(nonBudgetIn, { compact: true })}</div>`
          : ''
      }
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">Cơ cấu theo danh mục</h3>
        <div class="chip-row">
          <button class="chip ${chartType === 'expense' ? 'active' : ''}" data-action="report-type" data-val="expense">Chi</button>
          <button class="chip ${chartType === 'income' ? 'active' : ''}" data-action="report-type" data-val="income">Thu</button>
        </div>
      </div>

      ${renderDonutChartSVG(segments, activeTotal, chartType === 'income' ? 'Tổng thu' : 'Tổng chi')}

      ${
        segments.length > 0
          ? `
            <div class="mt-8">
              ${segments
                .map((seg) => {
                  const pct = activeTotal > 0 ? Math.round((seg.value / activeTotal) * 100) : 0;
                  return `
                    <div class="cat-rank-row" data-action="report-drill-cat" data-cat-id="${escapeHTML(seg.id)}">
                      <div class="tx-icon" style="width:34px;height:34px;font-size:16px;background:${escapeHTML(seg.color)}1a">${seg.icon}</div>
                      <div style="flex:1;min-width:0">
                        <div class="row-between">
                          <span style="font-weight:600;font-size:13.5px">${escapeHTML(seg.label)}</span>
                          <span class="num" style="font-weight:700;font-size:13.5px">${formatVND(seg.value)}</span>
                        </div>
                        <div class="row-between" style="margin-top:4px">
                          <div class="progress-track" style="flex:1;height:5px">
                            <div class="progress-fill" style="width:${pct}%;background:${escapeHTML(seg.color)}"></div>
                          </div>
                          <span class="muted num" style="width:36px;text-align:right">${pct}%</span>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
          : `<div class="muted" style="text-align:center;padding:8px">Chưa có dữ liệu ${chartType === 'income' ? 'thu nhập' : 'chi tiêu'} trong kỳ này.</div>`
      }
    </section>

    ${drillHTML}

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">Xu hướng Thu & Chi</h3>
      </div>
      ${renderBarChartSVG(barBuckets)}
    </section>

    ${eventSummaryHTML}
  `;
}
