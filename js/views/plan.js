// js/views/plan.js — Tab 4: Budgets, Recurring Transactions & Daily Reminder, Debt Ledger & Savings Goals

import {
  formatVND,
  formatDateVN,
  formatMonthTitleVN,
  todayISO,
  daysBetweenISO,
  escapeHTML,
} from '../utils.js';
import { icon } from '../icons.js';

export function renderPlanView(ctx) {
  const { store, ui } = ctx;
  const sub = ui.planSub || 'budgets'; // 'budgets' | 'recurring' | 'debts'

  return `
    <div class="segmented">
      <button class="${sub === 'budgets' ? 'active' : ''}" data-action="plan-sub" data-val="budgets">Ngân sách</button>
      <button class="${sub === 'recurring' ? 'active' : ''}" data-action="plan-sub" data-val="recurring">Định kỳ</button>
      <button class="${sub === 'debts' ? 'active' : ''}" data-action="plan-sub" data-val="debts">Vay & Hũ</button>
    </div>
    ${sub === 'budgets' ? renderBudgetsTab(store, ui) : sub === 'recurring' ? renderRecurringTab(store, ui) : renderDebtsSavingsTab(store, ui)}
  `;
}

function renderBudgetsTab(store, ui) {
  const state = store.state;
  const ym = ui.selectedMonth || todayISO().slice(0, 7);
  const summary = store.getMonthSummary(ym);
  const expenseCats = store.getSelectableCategories('expense');

  const monthlyPct = summary.budgetPercent;
  const monthlyStatus = monthlyPct >= 100 ? 'over' : monthlyPct >= 80 ? 'warn' : 'ok';
  const monthlyRem = summary.monthlyBudget - summary.expense;

  const catCards = expenseCats
    .map((cat) => {
      const limit = state.budgets.categoryLimits[cat.id] || 0;
      const spent = summary.byCategory[cat.id] || 0;
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
      const badge =
        limit > 0
          ? pct >= 100
            ? `<span class="tx-badge" style="background:var(--expense-soft);color:var(--expense)">Vượt ${formatVND(spent - limit, { compact: true })}</span>`
            : pct >= 80
            ? `<span class="tx-badge">Sắp chạm (${pct}%)</span>`
            : `<span class="muted num">${pct}%</span>`
          : `<span class="muted">Chưa đặt</span>`;

      return `
        <div class="tx-row" data-action="open-set-cat-budget" data-cat-id="${escapeHTML(cat.id)}">
          <div class="tx-icon" style="width:36px;height:36px;font-size:17px;background:${escapeHTML(cat.color)}1a">${cat.icon}</div>
          <div style="flex:1;min-width:0">
            <div class="row-between">
              <span style="font-weight:600;font-size:13.5px">${escapeHTML(cat.name)}</span>
              ${badge}
            </div>
            <div class="row-between muted num" style="margin-top:2px">
              <span>Đã chi ${formatVND(spent, { compact: true })}</span>
              <span>${limit > 0 ? `Hạn mức ${formatVND(limit, { compact: true })}` : 'Chạm để đặt'}</span>
            </div>
            ${
              limit > 0
                ? `<div class="progress-track" style="margin-top:6px;height:6px"><div class="progress-fill ${cls}" style="width:${Math.min(100, pct)}%"></div></div>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">Ngân sách tổng • ${formatMonthTitleVN(ym)}</h3>
        <button class="btn xs primary" data-action="open-set-month-budget">${summary.monthlyBudget > 0 ? 'Sửa' : '+ Đặt'}</button>
      </div>
      ${
        summary.monthlyBudget > 0
          ? `
            <div class="row-between num" style="margin-bottom:6px">
              <strong style="font-size:18px" class="${monthlyStatus === 'over' ? 'text-expense' : ''}">${formatVND(summary.expense)}</strong>
              <span class="muted">/ ${formatVND(summary.monthlyBudget)}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${monthlyStatus}" style="width:${Math.min(100, monthlyPct)}%"></div>
            </div>
            <div class="row-between mt-8" style="font-size:12.5px">
              <span class="${monthlyStatus === 'over' ? 'text-expense' : monthlyStatus === 'warn' ? 'text-warn' : 'text-income'}" style="font-weight:700">
                ${monthlyStatus === 'over' ? `⚠️ Đã vượt ${formatVND(Math.abs(monthlyRem))}` : monthlyStatus === 'warn' ? `⚡ Sắp chạm hạn mức (${monthlyPct}%)` : `✓ Còn lại ${formatVND(monthlyRem)}`}
              </span>
              <span class="muted num">${monthlyPct}%</span>
            </div>
          `
          : `<p class="muted" style="margin:0">Đặt ngân sách tổng tháng để nhận thanh tiến độ và cảnh báo tự động khi chi tiêu chạm 80% và 100%.</p>`
      }
    </section>

    <section class="card" style="padding:12px">
      <div class="card-header" style="padding:2px 4px">
        <h3 class="card-title">Hạn mức theo từng danh mục</h3>
      </div>
      <div class="tx-list" style="border:none">${catCards}</div>
    </section>
  `;
}

function renderRecurringTab(store, ui) {
  const state = store.state;
  const pending = ui.pendingRecurring || [];
  const freqLabel = (r) => {
    if (r.frequency === 'monthly') return `Hằng tháng ngày ${r.dayOfMonth}`;
    if (r.frequency === 'weekly') {
      const w = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][r.dayOfWeek] || 'T2';
      return `Hằng tuần (${w})`;
    }
    return `Hằng năm ${r.dayOfMonth}/${r.monthOfYear}`;
  };

  const pendingHTML =
    pending.length > 0
      ? `
        <section class="card" style="background:var(--info-soft);border-color:rgba(37,99,235,0.22)">
          <div class="card-header"><h3 class="card-title">🔔 Đang chờ xác nhận (${pending.length})</h3></div>
          ${pending
            .map(
              (p) => `
                <div class="row-between" style="padding:7px 0;border-top:1px solid var(--border)">
                  <div>
                    <div style="font-weight:700;font-size:13.5px">${escapeHTML(p.recurring.title)}</div>
                    <div class="muted num">${p.recurring.type === 'income' ? '+' : '-'}${formatVND(p.recurring.amount)} • ${formatDateVN(p.dueDate)}</div>
                  </div>
                  <div class="row-gap">
                    <button class="btn xs primary" data-action="confirm-rec" data-id="${escapeHTML(p.recurring.id)}" data-key="${escapeHTML(p.periodKey)}" data-date="${p.dueDate}">Ghi</button>
                    <button class="btn xs soft" data-action="skip-rec" data-id="${escapeHTML(p.recurring.id)}" data-key="${escapeHTML(p.periodKey)}">Bỏ qua</button>
                  </div>
                </div>
              `
            )
            .join('')}
        </section>
      `
      : '';

  const listHTML =
    state.recurring.length > 0
      ? `<div class="tx-list">${state.recurring
          .map((r) => {
            const cat = store.getCategory(r.categoryId);
            return `
              <div class="tx-row" style="cursor:default">
                <div class="tx-icon" style="background:${escapeHTML(cat.color)}1a">${cat.icon}</div>
                <div class="tx-info">
                  <div class="tx-cat">
                    <span>${escapeHTML(r.title)}</span>
                    <span class="tx-badge sys">${r.mode === 'auto' ? 'Tự động' : 'Nhắc xác nhận'}</span>
                  </div>
                  <div class="tx-note">${freqLabel(r)} • ${r.active ? 'Đang bật' : 'Tạm dừng'}</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                  <span class="tx-amount num ${r.type}">${r.type === 'income' ? '+' : '-'}${formatVND(r.amount, { compact: true })}</span>
                  <div class="row-gap" style="gap:4px">
                    <button class="btn xs soft" data-action="toggle-rec" data-id="${escapeHTML(r.id)}">${r.active ? 'Tắt' : 'Bật'}</button>
                    <button class="icon-btn ghost" style="width:26px;height:26px" data-action="delete-rec" data-id="${escapeHTML(r.id)}">${icon('trash', 14)}</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}</div>`
      : `<div class="card empty-state"><div class="empty-icon">🔁</div><p class="empty-desc">Chưa có giao dịch định kỳ nào (tiền nhà, điện nước, internet, lương...).</p></div>`;

  return `
    ${pendingHTML}

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">🔔 Nhắc ghi chép hằng ngày</h3>
      </div>
      <div class="row-between">
        <label class="checkbox-row">
          <input type="checkbox" id="toggle-daily-rem" ${state.settings.dailyReminderEnabled ? 'checked' : ''} />
          <span>Hiện nhắc khi chưa ghi khoản nào</span>
        </label>
        <input type="time" id="input-daily-time" class="input" style="width:104px;padding:6px 8px;font-size:13px" value="${escapeHTML(state.settings.dailyReminderTime || '20:00')}" />
      </div>
    </section>

    <div class="row-between">
      <h3 class="card-title">Khoản lặp định kỳ (${state.recurring.length})</h3>
      <button class="btn xs primary" data-action="open-add-rec">+ Thêm định kỳ</button>
    </div>

    ${listHTML}
  `;
}

function renderDebtsSavingsTab(store) {
  const state = store.state;
  const today = todayISO();

  const lentTotal = state.debts
    .filter((d) => d.status === 'open' && d.direction === 'lent')
    .reduce((s, d) => s + (d.amount - d.paidAmount), 0);
  const borrowedTotal = state.debts
    .filter((d) => d.status === 'open' && d.direction === 'borrowed')
    .reduce((s, d) => s + (d.amount - d.paidAmount), 0);

  const debtsHTML =
    state.debts.length > 0
      ? state.debts
          .map((d) => {
            const rem = Math.max(0, d.amount - d.paidAmount);
            const pct = d.amount > 0 ? Math.round((d.paidAmount / d.amount) * 100) : 100;
            const isLent = d.direction === 'lent';
            return `
              <div class="event-card">
                <div class="event-card-top">
                  <div>
                    <span class="event-kind-pill ${d.status === 'settled' ? 'birthday' : isLent ? 'reminder' : 'holiday'}">
                      ${d.status === 'settled' ? '✓ Đã tất toán' : isLent ? 'Người khác nợ tôi' : 'Tôi đang nợ'}
                    </span>
                    <div style="font-weight:700;font-size:15px;margin-top:4px">${escapeHTML(d.person)}</div>
                    <div class="muted">
                      Ngày ${formatDateVN(d.date)}${d.dueDate ? ` • Hạn trả ${formatDateVN(d.dueDate)}` : ''}
                    </div>
                    ${d.note ? `<div class="muted" style="margin-top:2px">${escapeHTML(d.note)}</div>` : ''}
                  </div>
                  <div style="text-align:right">
                    <div class="num ${isLent ? 'text-income' : 'text-expense'}" style="font-weight:800;font-size:15px">${formatVND(rem)}</div>
                    <div class="muted num">Gốc ${formatVND(d.amount, { compact: true })}</div>
                  </div>
                </div>
                <div class="progress-track" style="height:6px">
                  <div class="progress-fill ok" style="width:${pct}%"></div>
                </div>
                <div class="row-between">
                  <span class="muted num">Đã trả ${formatVND(d.paidAmount, { compact: true })} (${pct}%)</span>
                  <div class="row-gap">
                    ${
                      d.status === 'open'
                        ? `<button class="btn xs primary" data-action="open-debt-pay" data-id="${escapeHTML(d.id)}">Trả / Tất toán</button>`
                        : ''
                    }
                    <button class="icon-btn ghost" style="width:28px;height:28px" data-action="delete-debt" data-id="${escapeHTML(d.id)}">${icon('trash', 14)}</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="muted" style="text-align:center;padding:12px">Chưa có khoản vay/nợ nào.</div>`;

  const goalsHTML =
    state.savingsGoals.length > 0
      ? state.savingsGoals
          .map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
            const rem = Math.max(0, g.targetAmount - g.currentAmount);
            let monthlyHint = '';
            if (g.deadline && rem > 0) {
              const daysLeft = daysBetweenISO(today, g.deadline);
              if (daysLeft > 0) {
                const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30));
                monthlyHint = `Gợi ý ~${formatVND(Math.ceil(rem / monthsLeft), { compact: true })}/tháng (hạn ${formatDateVN(g.deadline, false)})`;
              } else {
                monthlyHint = `Đã qua ngày đích ${formatDateVN(g.deadline, false)}`;
              }
            }
            return `
              <div class="event-card">
                <div class="event-card-top">
                  <div class="row-gap">
                    <div class="tx-icon" style="width:38px;height:38px;background:${escapeHTML(g.color)}1a">${g.icon}</div>
                    <div>
                      <div style="font-weight:700;font-size:14.5px">${escapeHTML(g.name)}</div>
                      <div class="muted num">${formatVND(g.currentAmount)} / ${formatVND(g.targetAmount)} (${pct}%)</div>
                    </div>
                  </div>
                  <button class="icon-btn ghost" style="width:28px;height:28px" data-action="delete-goal" data-id="${escapeHTML(g.id)}">${icon('trash', 14)}</button>
                </div>
                <div class="progress-track" style="height:8px">
                  <div class="progress-fill" style="width:${pct}%;background:${escapeHTML(g.color)}"></div>
                </div>
                ${monthlyHint ? `<div class="muted">${monthlyHint}</div>` : ''}
                <div class="row-gap">
                  <button class="btn xs primary" style="flex:1" data-action="open-goal-adjust" data-id="${escapeHTML(g.id)}" data-dir="in">+ Nạp vào hũ</button>
                  <button class="btn xs soft" style="flex:1" data-action="open-goal-adjust" data-id="${escapeHTML(g.id)}" data-dir="out">- Rút bớt</button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="muted" style="text-align:center;padding:12px">Chưa có hũ tiết kiệm nào. Hãy tạo mục tiêu đầu tiên!</div>`;

  return `
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">🐷 Hũ Tiết Kiệm (${state.savingsGoals.length})</h3>
        <button class="btn xs primary" data-action="open-add-goal">+ Tạo hũ</button>
      </div>
      ${goalsHTML}
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">🤝 Sổ Vay / Nợ (${state.debts.length})</h3>
        <button class="btn xs primary" data-action="open-add-debt">+ Ghi vay/nợ</button>
      </div>
      <div class="form-row" style="margin-bottom:10px">
        <div style="background:var(--income-soft);padding:9px 11px;border-radius:12px">
          <div class="muted">Người khác nợ tôi</div>
          <div class="num text-income" style="font-weight:800;font-size:15px">${formatVND(lentTotal)}</div>
        </div>
        <div style="background:var(--expense-soft);padding:9px 11px;border-radius:12px">
          <div class="muted">Tôi đang nợ</div>
          <div class="num text-expense" style="font-weight:800;font-size:15px">${formatVND(borrowedTotal)}</div>
        </div>
      </div>
      ${debtsHTML}
    </section>
  `;
}
