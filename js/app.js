// js/app.js — Main application controller, event delegation, routing, theme & SW registration

import { Store } from './store.js';
import {
  todayISO,
  shiftMonthKey,
  formatMonthTitleVN,
  formatDateVN,
  formatVND,
  parseAmountInput,
  addDaysISO,
  downloadBlob,
  generateICS,
} from './utils.js';
import { solarISOToLunar, formatLunarFull } from './lunar.js';
import { icon } from './icons.js';
import { renderHomeView } from './views/home.js';
import { renderCalendarView } from './views/calendar.js';
import { renderReportsView } from './views/reports.js';
import { renderPlanView } from './views/plan.js';
import { renderModal } from './views/modals.js';
import {
  getSavedApiKey,
  saveApiKey,
  getSavedModel,
  saveModel,
  compressReceiptImage,
  scanReceiptWithGemini,
  buildTransactionsFromScan,
} from './receipt.js';

export const APP_VERSION = '1.3.1';

const store = new Store();
const today = todayISO();

const ui = {
  tab: 'home', // 'home' | 'calendar' | 'reports' | 'plan'
  selectedMonth: today.slice(0, 7),
  homeSearch: '',
  homeFilter: 'all',
  calendarSub: 'month',
  calendarMonth: today.slice(0, 7),
  selectedDate: today,
  eventKindFilter: 'all',
  reportPeriod: 'month',
  reportType: 'expense',
  reportYear: Number(today.slice(0, 4)),
  reportWeekAnchor: today,
  reportDrillCat: null,
  planSub: 'budgets',
  modal: null,
  pendingRecurring: [],
  dismissedDailyReminder: false,
};

function applyTheme() {
  const pref = store.state.settings.theme || 'system';
  const isDark =
    pref === 'dark' || (pref === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#0b0f17' : '#0f766e');
}

function showToast(msg) {
  const host = document.getElementById('toast-host');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function refreshRecurring() {
  const res = store.processRecurringDue(todayISO());
  ui.pendingRecurring = res.pendingConfirm;
  if (res.autoCreated > 0) {
    showToast(`Đã tự động ghi ${res.autoCreated} khoản định kỳ đến hạn`);
  }
}

function renderHeader() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const curToday = todayISO();
  const lunar = solarISOToLunar(curToday);
  const subtitle = `Hôm nay ${formatDateVN(curToday, false)} • ${formatLunarFull(lunar, false)}`;

  let leftHTML = '';
  if (ui.tab === 'home') {
    leftHTML = `
      <div class="header-left">
        <div class="month-switcher">
          <button data-action="home-shift-month" data-delta="-1" aria-label="Tháng trước">${icon('chevronLeft', 16)}</button>
          <span class="month-label">${formatMonthTitleVN(ui.selectedMonth)}</span>
          <button data-action="home-shift-month" data-delta="1" aria-label="Tháng sau">${icon('chevronRight', 16)}</button>
        </div>
        <span class="header-subtitle">${subtitle}</span>
      </div>
    `;
  } else {
    const titles = {
      calendar: 'Lịch Âm - Dương',
      reports: 'Báo cáo & Biểu đồ',
      plan: 'Kế hoạch tài chính',
    };
    leftHTML = `
      <div class="header-left">
        <h1 class="header-title">${titles[ui.tab] || 'Sổ Chi Tiêu'}</h1>
        <span class="header-subtitle">${subtitle}</span>
      </div>
    `;
  }

  return `
    <header class="app-header">
      ${leftHTML}
      <div class="header-actions">
        <button class="icon-btn" data-action="open-scan-receipt" title="Chụp / Quét hóa đơn AI">
          ${icon('camera', 21)}
        </button>
        <button class="icon-btn" data-action="toggle-theme" title="Chuyển chế độ Sáng / Tối">
          ${icon(isDark ? 'sun' : 'moon', 21)}
        </button>
        <button class="icon-btn" data-action="open-settings" title="Cài đặt & Dữ liệu">
          ${icon('settings', 21)}
        </button>
      </div>
    </header>
  `;
}

function renderBottomNav() {
  return `
    <nav class="bottom-nav" aria-label="Điều hướng chính">
      <button class="nav-item ${ui.tab === 'home' ? 'active' : ''}" data-action="nav" data-tab="home">
        ${icon('home', 24)}<span>Tổng quan</span>
      </button>
      <button class="nav-item ${ui.tab === 'calendar' ? 'active' : ''}" data-action="nav" data-tab="calendar">
        ${icon('calendar', 24)}<span>Lịch</span>
      </button>
      <div class="nav-fab-slot">
        <button class="fab-btn" data-action="open-add-tx" aria-label="Ghi nhanh Thu / Chi">
          ${icon('plus', 29)}
        </button>
      </div>
      <button class="nav-item ${ui.tab === 'reports' ? 'active' : ''}" data-action="nav" data-tab="reports">
        ${icon('chart', 24)}<span>Báo cáo</span>
      </button>
      <button class="nav-item ${ui.tab === 'plan' ? 'active' : ''}" data-action="nav" data-tab="plan">
        ${icon('plan', 24)}<span>Kế hoạch</span>
      </button>
    </nav>
  `;
}

function render() {
  applyTheme();
  const root = document.getElementById('app');
  if (!root) return;

  // Preserve search focus & caret if typing in home search
  const activeEl = document.activeElement;
  const preserveSearch = activeEl && activeEl.id === 'home-search-input';
  const selStart = preserveSearch ? activeEl.selectionStart : null;

  const ctx = { store, ui };
  let mainHTML = '';
  if (ui.tab === 'home') mainHTML = renderHomeView(ctx);
  else if (ui.tab === 'calendar') mainHTML = renderCalendarView(ctx);
  else if (ui.tab === 'reports') mainHTML = renderReportsView(ctx);
  else if (ui.tab === 'plan') mainHTML = renderPlanView(ctx);

  root.innerHTML = `
    <div class="app-shell">
      ${renderHeader()}
      <main class="app-main">${mainHTML}</main>
      ${renderBottomNav()}
    </div>
    ${renderModal(ctx)}
    <div id="toast-host" class="toast-host"></div>
  `;

  if (preserveSearch) {
    const input = document.getElementById('home-search-input');
    if (input) {
      input.focus();
      if (selStart != null) input.setSelectionRange(selStart, selStart);
    }
  }
}

// --- Global Delegated Event Handlers ---
document.addEventListener('click', (e) => {
  // Close modal when clicking directly on backdrop
  if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
    ui.modal = null;
    render();
    return;
  }

  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  switch (action) {
    case 'nav':
      ui.tab = target.dataset.tab;
      ui.reportDrillCat = null;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      break;

    case 'toggle-theme': {
      const curDark = document.documentElement.getAttribute('data-theme') === 'dark';
      store.updateSettings({ theme: curDark ? 'light' : 'dark' });
      break;
    }

    case 'set-theme':
      store.updateSettings({ theme: target.dataset.val });
      break;

    case 'toggle-hide-balance':
      store.updateSettings({ hideBalance: !store.state.settings.hideBalance });
      break;

    case 'home-shift-month':
      ui.selectedMonth = shiftMonthKey(ui.selectedMonth, Number(target.dataset.delta));
      render();
      break;

    case 'home-jump-month':
      if (target.dataset.ym) {
        ui.selectedMonth = target.dataset.ym;
        ui.tab = 'home';
        render();
      }
      break;

    case 'home-filter':
      ui.homeFilter = target.dataset.val;
      render();
      break;

    case 'dismiss-daily':
      ui.dismissedDailyReminder = true;
      render();
      break;

    case 'go-plan-budget':
      ui.tab = 'plan';
      ui.planSub = 'budgets';
      render();
      break;

    case 'go-plan-debts':
      ui.tab = 'plan';
      ui.planSub = 'debts';
      render();
      break;

    case 'go-calendar-upcoming':
      ui.tab = 'calendar';
      ui.calendarSub = 'upcoming';
      render();
      break;

    case 'jump-calendar-date': {
      const date = target.dataset.date;
      ui.tab = 'calendar';
      ui.calendarSub = 'month';
      ui.selectedDate = date;
      ui.calendarMonth = date.slice(0, 7);
      render();
      break;
    }

    // Calendar navigation
    case 'cal-sub':
      ui.calendarSub = target.dataset.val;
      render();
      break;

    case 'cal-shift-month':
      ui.calendarMonth = shiftMonthKey(ui.calendarMonth, Number(target.dataset.delta));
      ui.selectedDate = `${ui.calendarMonth}-01`;
      render();
      break;

    case 'cal-jump-today': {
      const t = todayISO();
      ui.calendarMonth = t.slice(0, 7);
      ui.selectedDate = t;
      render();
      break;
    }

    case 'select-cal-date':
      ui.selectedDate = target.dataset.date;
      render();
      break;

    case 'cal-kind-filter':
      ui.eventKindFilter = target.dataset.val;
      render();
      break;

    // Event & Checklist Actions
    case 'open-add-event':
      ui.modal = { type: 'event', date: target.dataset.date || ui.selectedDate || todayISO() };
      render();
      break;

    case 'edit-event':
      ui.modal = { type: 'event', eventId: target.dataset.id };
      render();
      break;

    case 'delete-event':
      if (confirm('Xóa sự kiện / ngày giỗ này? (Các giao dịch đã ghi trước đó vẫn được giữ nguyên)')) {
        store.deleteCalendarEvent(target.dataset.id);
        ui.modal = null;
        showToast('Đã xóa sự kiện');
      }
      break;

    case 'open-add-checklist':
      ui.modal = { type: 'checklist-add', eventId: target.dataset.eventId };
      render();
      break;

    case 'del-checklist-item':
      store.deleteEventChecklistItem(target.dataset.eventId, target.dataset.itemId);
      showToast('Đã xóa khoản dự chi');
      break;

    case 'log-checklist-item': {
      const ev = store.state.calendarEvents.find((x) => x.id === target.dataset.eventId);
      const item = ev?.checklist?.find((i) => i.id === target.dataset.itemId);
      if (!ev || !item) break;
      ui.modal = {
        type: 'tx',
        txType: 'expense',
        rawAmount: item.estimatedAmount ? String(item.estimatedAmount) : '',
        defaultCategoryId: item.categoryId || 'cat_ceremony',
        categoryId: item.categoryId || 'cat_ceremony',
        date: todayISO(),
        note: `${ev.title} — ${item.label}`,
        eventId: ev.id,
        eventOccurrenceKey: target.dataset.occKey,
        checklistItemId: item.id,
      };
      render();
      break;
    }

    case 'create-goal-for-event': {
      const ev = store.state.calendarEvents.find((x) => x.id === target.dataset.eventId);
      if (!ev) break;
      const targetAmt = Number(target.dataset.target) || ev.estimatedCost || 1000000;
      store.addSavingsGoal({
        name: `Quỹ ${ev.title}`,
        targetAmount: targetAmt,
        currentAmount: 0,
        deadline: target.dataset.date || '',
        icon: ev.kind === 'holiday' ? '🧧' : '🕯️',
        color: '#ef4444',
        linkedEventId: ev.id,
      });
      showToast(`Đã tạo Hũ tiết kiệm "Quỹ ${ev.title}"`);
      break;
    }

    case 'export-event-ics': {
      const ev = store.state.calendarEvents.find((x) => x.id === target.dataset.eventId);
      if (!ev) break;
      const iso = target.dataset.date;
      const ics = generateICS(ev.title, iso, ev.note || '', ev.remindBeforeDays ?? 1);
      downloadBlob(ics, `nhac-hen-${iso}.ics`, 'text/calendar;charset=utf-8');
      showToast('Đã tải file lịch .ics');
      break;
    }

    // Transactions Modal
    case 'open-add-tx':
      ui.modal = {
        type: 'tx',
        txType: 'expense',
        date: target.dataset.date || (ui.tab === 'calendar' ? ui.selectedDate : todayISO()),
        rawAmount: target.dataset.amount || '',
        note: target.dataset.note || '',
        defaultCategoryId: target.dataset.eventId ? 'cat_ceremony' : undefined,
        eventId: target.dataset.eventId || '',
        eventOccurrenceKey: target.dataset.occKey || '',
      };
      render();
      break;

    case 'edit-tx':
      ui.modal = { type: 'tx', txId: target.dataset.id };
      render();
      break;

    case 'tx-modal-type': {
      if (!ui.modal) break;
      const form = document.getElementById('form-tx');
      if (form) {
        ui.modal.rawAmount = form.elements.amount?.value || '';
        ui.modal.note = form.elements.note?.value || '';
        ui.modal.date = form.elements.date?.value || ui.modal.date;
      }
      ui.modal.txType = target.dataset.val;
      ui.modal.categoryId = null;
      render();
      break;
    }

    case 'tx-quick-amt': {
      const inp = document.getElementById('tx-amount-input');
      if (inp) {
        inp.value = target.dataset.val;
        updateAmountPreview(inp.value);
      }
      break;
    }

    case 'tx-pick-cat': {
      const hidden = document.getElementById('tx-cat-input');
      if (hidden) hidden.value = target.dataset.id;
      document.querySelectorAll('.cat-pick').forEach((b) => b.classList.remove('selected'));
      target.classList.add('selected');
      break;
    }

    case 'delete-tx':
      if (confirm('Xóa giao dịch này?')) {
        store.deleteTransaction(target.dataset.id);
        ui.modal = null;
        showToast('Đã xóa giao dịch');
      }
      break;

    // Reports
    case 'report-period':
      ui.reportPeriod = target.dataset.val;
      ui.reportDrillCat = null;
      render();
      break;

    case 'report-type':
      ui.reportType = target.dataset.val;
      ui.reportDrillCat = null;
      render();
      break;

    case 'report-shift': {
      const delta = Number(target.dataset.delta);
      if (ui.reportPeriod === 'month') {
        ui.selectedMonth = shiftMonthKey(ui.selectedMonth, delta);
      } else if (ui.reportPeriod === 'week') {
        ui.reportWeekAnchor = addDaysISO(ui.reportWeekAnchor, delta * 7);
      } else {
        ui.reportYear += delta;
      }
      ui.reportDrillCat = null;
      render();
      break;
    }

    case 'report-drill-cat':
      ui.reportDrillCat = ui.reportDrillCat === target.dataset.catId ? null : target.dataset.catId;
      render();
      break;

    case 'report-clear-drill':
      ui.reportDrillCat = null;
      render();
      break;

    // Plan (Budgets, Recurring, Debts, Savings)
    case 'plan-sub':
      ui.planSub = target.dataset.val;
      render();
      break;

    case 'open-set-month-budget':
      ui.modal = { type: 'month-budget' };
      render();
      break;

    case 'open-set-cat-budget':
      ui.modal = { type: 'cat-budget', categoryId: target.dataset.catId };
      render();
      break;

    case 'open-add-rec':
      ui.modal = { type: 'recurring' };
      render();
      break;

    case 'toggle-rec':
      store.toggleRecurring(target.dataset.id);
      refreshRecurring();
      break;

    case 'delete-rec':
      if (confirm('Xóa khoản định kỳ này?')) {
        store.deleteRecurring(target.dataset.id);
        refreshRecurring();
        showToast('Đã xóa khoản định kỳ');
      }
      break;

    case 'confirm-rec':
      store.confirmRecurring(target.dataset.id, target.dataset.key, target.dataset.date);
      refreshRecurring();
      showToast('Đã ghi khoản định kỳ vào sổ');
      break;

    case 'skip-rec':
      store.skipRecurring(target.dataset.id, target.dataset.key);
      refreshRecurring();
      showToast('Đã bỏ qua kỳ này');
      break;

    case 'open-add-debt':
      ui.modal = { type: 'debt' };
      render();
      break;

    case 'open-debt-pay':
      ui.modal = { type: 'debt-pay', debtId: target.dataset.id };
      render();
      break;

    case 'delete-debt':
      if (confirm('Xóa khoản vay/nợ này cùng các giao dịch liên kết?')) {
        store.deleteDebt(target.dataset.id);
        showToast('Đã xóa khoản vay/nợ');
      }
      break;

    case 'open-add-goal':
      ui.modal = { type: 'goal' };
      render();
      break;

    case 'open-goal-adjust':
      ui.modal = { type: 'goal-adjust', goalId: target.dataset.id, dir: target.dataset.dir };
      render();
      break;

    case 'delete-goal':
      if (confirm('Xóa hũ tiết kiệm này cùng lịch sử giao dịch liên kết?')) {
        store.deleteSavingsGoal(target.dataset.id);
        showToast('Đã xóa hũ tiết kiệm');
      }
      break;

    // Settings, Categories, Export, Backup, Sample, Reset
    case 'open-settings':
      ui.modal = { type: 'settings' };
      render();
      break;

    case 'open-add-category':
      ui.modal = { type: 'category-add' };
      render();
      break;

    case 'delete-category':
      if (confirm('Xóa danh mục này? Giao dịch cũ sẽ tự chuyển sang mục Khác.')) {
        store.deleteCategory(target.dataset.id);
        showToast('Đã xóa danh mục');
      }
      break;

    case 'export-csv': {
      const scope = target.dataset.scope;
      const ym = scope === 'month' ? ui.selectedMonth : null;
      const csv = store.exportCSV(ym);
      const fname = ym ? `so-chi-tieu-${ym}.csv` : `so-chi-tieu-toan-bo-${todayISO()}.csv`;
      downloadBlob(csv, fname, 'text/csv;charset=utf-8');
      showToast('Đã xuất file Excel / CSV');
      break;
    }

    case 'export-json': {
      const json = store.exportJSON();
      downloadBlob(json, `so-chi-tieu-backup-${todayISO()}.json`, 'application/json;charset=utf-8');
      showToast('Đã tải tệp sao lưu JSON');
      break;
    }

    case 'load-sample':
      if (
        store.state.transactions.length === 0 ||
        confirm('Nạp dữ liệu mẫu sẽ thay thế dữ liệu hiện tại. Bạn có chắc không?')
      ) {
        store.loadSampleData(todayISO());
        refreshRecurring();
        ui.modal = null;
        render();
        showToast('Đã nạp dữ liệu mẫu (kèm Giỗ ông nội & lịch sử năm ngoái)');
      }
      break;

    case 'reset-all':
      if (confirm('Xóa TOÀN BỘ dữ liệu về trạng thái trống ban đầu?')) {
        if (confirm('Xác nhận lần cuối: Hành động này không thể hoàn tác nếu bạn chưa sao lưu JSON. Tiếp tục?')) {
          store.resetAll();
          refreshRecurring();
          ui.modal = null;
          render();
          showToast('Đã xóa toàn bộ dữ liệu');
        }
      }
      break;

    case 'check-app-update':
      forceCheckAppUpdate();
      break;

    case 'close-modal':
      ui.modal = null;
      render();
      break;

    // Receipt Scanner Actions
    case 'open-scan-receipt':
      ui.modal = { type: 'scan-receipt', step: getSavedApiKey() ? 'pick' : 'setup-key' };
      render();
      break;

    case 'scan-change-key':
      if (ui.modal?.type === 'scan-receipt') {
        ui.modal.step = 'setup-key';
        render();
      }
      break;

    case 'scan-retake':
      ui.modal = { type: 'scan-receipt', step: 'pick' };
      render();
      break;

    case 'scan-retry-last':
      if (ui.modal?.type === 'scan-receipt' && ui.modal.lastCompressed) {
        runReceiptScan(ui.modal.lastCompressed);
      }
      break;

    case 'scan-mode':
      if (ui.modal?.type === 'scan-receipt') {
        ui.modal.saveMode = target.dataset.val;
        render();
      }
      break;

    case 'scan-del-item':
      if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
        const idx = Number(target.dataset.idx);
        ui.modal.scan.items.splice(idx, 1);
        render();
      }
      break;

    case 'scan-add-item':
      if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
        const fallbackCat = ui.modal.scan.transactionType === 'income' ? 'cat_inc_other' : 'cat_exp_other';
        ui.modal.scan.items.push({
          id: `ritem_${Date.now()}`,
          checked: true,
          name: '',
          quantity: 1,
          amount: 0,
          categoryId: fallbackCat,
        });
        render();
      }
      break;

    case 'scan-use-today':
      if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
        ui.modal.scan.date = todayISO();
        render();
      }
      break;

    case 'scan-commit':
      if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
        const mode = ui.modal.saveMode || 'group_category';
        const evLink = document.getElementById('scan-event-link')?.value || '';
        const [eventId, eventOccurrenceKey] = evLink ? evLink.split('|') : ['', ''];
        const payloads = buildTransactionsFromScan(ui.modal.scan, mode, {
          eventId: eventId || null,
          eventOccurrenceKey: eventOccurrenceKey || null,
        });
        if (payloads.length === 0) {
          showToast('Vui lòng chọn ít nhất 1 mục có số tiền hợp lệ');
          break;
        }
        for (const p of payloads) {
          store.addTransaction(p);
        }
        // Automatically switch to the receipt's month so saved items are immediately visible
        if (payloads[0]?.date) {
          ui.selectedMonth = payloads[0].date.slice(0, 7);
        }
        const totalSaved = payloads.reduce((s, p) => s + p.amount, 0);
        ui.modal = null;
        render();
        showToast(`Đã thêm ${payloads.length} giao dịch (${formatVND(totalSaved)}) vào Tháng ${Number(ui.selectedMonth.slice(5))}/${ui.selectedMonth.slice(0, 4)}`);
      }
      break;
  }

  // Click on donut chart segment to drill down
  if (e.target.classList && e.target.classList.contains('donut-seg')) {
    const cid = e.target.dataset.catId;
    ui.reportDrillCat = ui.reportDrillCat === cid ? null : cid;
    render();
  }
});

// Live input handlers
document.addEventListener('input', (e) => {
  if (e.target.id === 'home-search-input') {
    ui.homeSearch = e.target.value;
    render();
  } else if (e.target.id === 'tx-amount-input') {
    updateAmountPreview(e.target.value);
  } else if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
    const field = e.target.dataset.scanField;
    if (field === 'merchant') ui.modal.scan.merchant = e.target.value;
    else if (field === 'date') ui.modal.scan.date = e.target.value;
    else if (e.target.dataset.scanItemName != null) {
      const i = Number(e.target.dataset.scanItemName);
      if (ui.modal.scan.items[i]) ui.modal.scan.items[i].name = e.target.value;
    } else if (e.target.dataset.scanItemAmount != null) {
      const i = Number(e.target.dataset.scanItemAmount);
      if (ui.modal.scan.items[i]) {
        ui.modal.scan.items[i].amount = parseAmountInput(e.target.value);
      }
    }
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'scan-file-camera' || e.target.id === 'scan-file-gallery') {
    const file = e.target.files?.[0];
    if (file) handleReceiptFileSelected(file);
  } else if (ui.modal?.type === 'scan-receipt' && ui.modal.scan) {
    if (e.target.dataset.scanItemCheck != null) {
      const i = Number(e.target.dataset.scanItemCheck);
      if (ui.modal.scan.items[i]) ui.modal.scan.items[i].checked = e.target.checked;
      render();
    } else if (e.target.dataset.scanItemCat != null) {
      const i = Number(e.target.dataset.scanItemCat);
      if (ui.modal.scan.items[i]) ui.modal.scan.items[i].categoryId = e.target.value;
      render();
    } else if (e.target.dataset.scanItemAmount != null || e.target.dataset.scanField === 'date') {
      render();
    }
  } else if (e.target.id === 'settings-holidays') {
    store.updateSettings({ showDefaultHolidays: e.target.checked });
  } else if (e.target.id === 'toggle-daily-rem') {
    store.updateSettings({ dailyReminderEnabled: e.target.checked });
  } else if (e.target.id === 'input-daily-time') {
    store.updateSettings({ dailyReminderTime: e.target.value || '20:00' });
  } else if (e.target.id === 'import-json-input') {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const preview = JSON.parse(String(reader.result));
        const txN = Array.isArray(preview.transactions) ? preview.transactions.length : '?';
        const evN = Array.isArray(preview.calendarEvents) ? preview.calendarEvents.length : '?';
        if (!confirm(`Khôi phục bản sao lưu (${txN} giao dịch, ${evN} sự kiện)? Dữ liệu hiện tại sẽ bị ghi đè.`)) {
          return;
        }
        const res = store.restoreJSON(String(reader.result));
        if (!res.ok) {
          alert(res.error);
        } else {
          refreshRecurring();
          ui.modal = null;
          render();
          showToast(`Đã khôi phục ${res.summary.transactions} giao dịch`);
        }
      } catch {
        alert('Tệp JSON không hợp lệ.');
      }
    };
    reader.readAsText(file);
  }
});

// Form submissions
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;

  if (form.id === 'form-tx') {
    const amount = parseAmountInput(form.elements.amount.value);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền hợp lệ (VD: 50k, 1.5tr)');
      return;
    }
    const type = form.elements.txType.value;
    const categoryId = form.elements.categoryId.value;
    const date = form.elements.date.value || todayISO();
    const note = form.elements.note.value;
    const eventLink = form.elements.eventLink?.value || '';
    const [eventId, eventOccurrenceKey] = eventLink ? eventLink.split('|') : ['', ''];
    const checklistItemId = form.elements.checklistItemId?.value || null;
    const txId = form.dataset.txId;

    if (txId) {
      store.updateTransaction(txId, {
        type,
        amount,
        categoryId,
        date,
        note,
        eventId: eventId || null,
        eventOccurrenceKey: eventOccurrenceKey || null,
      });
      showToast('Đã cập nhật giao dịch');
    } else {
      store.addTransaction({
        type,
        amount,
        categoryId,
        date,
        note,
        eventId: eventId || null,
        eventOccurrenceKey: eventOccurrenceKey || null,
        checklistItemId: eventId ? checklistItemId : null,
      });
      showToast(`Đã lưu ${type === 'income' ? '+' : '-'}${formatVND(amount)}`);
    }
    if (date && ui.tab === 'home') {
      ui.selectedMonth = date.slice(0, 7);
    }
    ui.modal = null;
    render();
  } else if (form.id === 'form-event') {
    const payload = {
      title: form.elements.title.value,
      kind: form.elements.kind.value,
      calendarType: form.elements.calendarType.value,
      day: Number(form.elements.day.value),
      month: Number(form.elements.month.value),
      year: Number(form.elements.year.value),
      repeat: form.elements.repeat.value,
      remindBeforeDays: Number(form.elements.remindBeforeDays.value),
      estimatedCost: parseAmountInput(form.elements.estimatedCost.value),
      note: form.elements.note.value,
    };
    const evId = form.dataset.eventId;
    if (evId) {
      store.updateCalendarEvent(evId, payload);
      showToast('Đã cập nhật sự kiện');
    } else {
      store.addCalendarEvent(payload);
      showToast('Đã lưu Ngày giỗ / Nhắc hẹn');
    }
    ui.modal = null;
    render();
  } else if (form.id === 'form-checklist-add') {
    const label = form.elements.label.value;
    const estimatedAmount = parseAmountInput(form.elements.estimatedAmount.value);
    const categoryId = form.elements.categoryId.value;
    store.addEventChecklistItem(form.dataset.eventId, { label, estimatedAmount, categoryId });
    ui.modal = null;
    render();
    showToast('Đã thêm khoản dự chi');
  } else if (form.id === 'form-month-budget') {
    const val = form.elements.amount.value.trim() === '0' ? 0 : parseAmountInput(form.elements.amount.value);
    store.setMonthlyBudget(ui.selectedMonth, val, form.elements.applyDefault.checked);
    ui.modal = null;
    render();
    showToast('Đã lưu ngân sách tháng');
  } else if (form.id === 'form-cat-budget') {
    const raw = form.elements.amount.value.trim();
    const val = raw === '0' || raw === '' ? 0 : parseAmountInput(raw);
    store.setCategoryBudget(form.dataset.catId, val);
    ui.modal = null;
    render();
    showToast('Đã lưu hạn mức danh mục');
  } else if (form.id === 'form-recurring') {
    const amount = parseAmountInput(form.elements.amount.value);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền hợp lệ');
      return;
    }
    store.addRecurring({
      title: form.elements.title.value,
      type: form.elements.type.value,
      amount,
      categoryId: form.elements.categoryId.value,
      frequency: form.elements.frequency.value,
      dayOfMonth: Number(form.elements.dayOfMonth.value) || 1,
      mode: form.elements.mode.value,
    });
    refreshRecurring();
    ui.modal = null;
    render();
    showToast('Đã thêm giao dịch định kỳ');
  } else if (form.id === 'form-debt') {
    const amount = parseAmountInput(form.elements.amount.value);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền hợp lệ');
      return;
    }
    store.addDebt({
      direction: form.elements.direction.value,
      person: form.elements.person.value,
      amount,
      date: form.elements.date.value || todayISO(),
      dueDate: form.elements.dueDate.value || '',
      note: form.elements.note.value,
      syncTransaction: form.elements.syncTransaction.checked,
    });
    ui.modal = null;
    render();
    showToast('Đã ghi khoản Vay / Nợ');
  } else if (form.id === 'form-debt-pay') {
    const amount = parseAmountInput(form.elements.amount.value);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền thanh toán hợp lệ');
      return;
    }
    store.recordDebtPayment(form.dataset.debtId, {
      amount,
      date: form.elements.date.value || todayISO(),
      note: form.elements.note.value,
      syncTransaction: form.elements.syncTransaction.checked,
    });
    ui.modal = null;
    render();
    showToast('Đã ghi nhận thanh toán nợ');
  } else if (form.id === 'form-goal') {
    const targetAmount = parseAmountInput(form.elements.targetAmount.value);
    const currentAmount = parseAmountInput(form.elements.currentAmount.value);
    if (targetAmount <= 0) {
      showToast('Vui lòng nhập số tiền mục tiêu hợp lệ');
      return;
    }
    store.addSavingsGoal({
      name: form.elements.name.value,
      targetAmount,
      currentAmount,
      deadline: form.elements.deadline.value || '',
      icon: form.elements.icon.value,
    });
    ui.modal = null;
    render();
    showToast('Đã tạo Hũ Tiết Kiệm mới');
  } else if (form.id === 'form-goal-adjust') {
    const amount = parseAmountInput(form.elements.amount.value);
    if (amount <= 0) {
      showToast('Vui lòng nhập số tiền hợp lệ');
      return;
    }
    const delta = form.dataset.dir === 'out' ? -amount : amount;
    const res = store.adjustSavingsGoal(form.dataset.goalId, {
      delta,
      note: form.elements.note.value,
      syncTransaction: form.elements.syncTransaction.checked,
    });
    if (!res) {
      showToast('Số tiền rút vượt quá số dư hiện có trong hũ');
      return;
    }
    ui.modal = null;
    render();
    showToast(delta > 0 ? 'Đã nạp tiền vào hũ tiết kiệm' : 'Đã rút tiền từ hũ');
  } else if (form.id === 'form-category-add') {
    const name = form.elements.name.value.trim();
    if (!name) return;
    store.addCategory({
      name,
      type: form.elements.type.value,
      icon: form.elements.icon.value.trim() || '🏷️',
      color: form.elements.color.value || '#0f766e',
    });
    ui.modal = { type: 'settings' };
    render();
    showToast(`Đã thêm danh mục "${name}"`);
  } else if (form.id === 'form-scan-apikey') {
    const key = form.elements.apiKey.value.trim();
    if (!key) {
      showToast('Vui lòng dán Gemini API Key hợp lệ');
      return;
    }
    saveApiKey(key);
    saveModel(form.elements.model.value);
    ui.modal = { type: 'scan-receipt', step: 'pick' };
    render();
    showToast('Đã lưu API Key — sẵn sàng chụp hóa đơn!');
  } else if (form.id === 'form-settings-apikey') {
    saveApiKey(form.elements.apiKey.value.trim());
    saveModel(form.elements.model.value);
    showToast(form.elements.apiKey.value.trim() ? 'Đã lưu cấu hình Gemini AI' : 'Đã xóa API Key khỏi thiết bị');
    render();
  }
});

async function handleReceiptFileSelected(file) {
  try {
    const compressed = await compressReceiptImage(file);
    await runReceiptScan(compressed);
  } catch (err) {
    ui.modal = {
      type: 'scan-receipt',
      step: 'pick',
      error: err?.message || 'Không thể đọc tệp ảnh hóa đơn. Vui lòng thử lại.',
    };
    render();
  }
}

async function runReceiptScan(compressed) {
  ui.modal = {
    type: 'scan-receipt',
    step: 'scanning',
    previewUrl: compressed.previewUrl,
    statusText: `Đang phân tích bằng ${getSavedModel()}...`,
    lastCompressed: compressed,
  };
  render();

  try {
    const scan = await scanReceiptWithGemini({
      apiKey: getSavedApiKey(),
      model: getSavedModel(),
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      categories: store.state.categories,
      fallbackDate: todayISO(),
      onStatus: (msg) => {
        if (ui.modal?.type === 'scan-receipt' && ui.modal.step === 'scanning') {
          ui.modal.statusText = msg;
          render();
        }
      },
    });

    const distinctCats = new Set(scan.items.map((i) => i.categoryId)).size;
    const defaultMode = scan.items.length <= 1 ? 'single' : distinctCats > 1 ? 'group_category' : 'split';

    ui.modal = {
      type: 'scan-receipt',
      step: 'preview',
      previewUrl: compressed.previewUrl,
      lastCompressed: compressed,
      scan,
      saveMode: defaultMode,
    };
    render();
  } catch (err) {
    ui.modal = {
      type: 'scan-receipt',
      step: 'pick',
      lastCompressed: compressed,
      error: err?.message || 'Không thể đọc hóa đơn. Vui lòng thử lại.',
    };
    render();
  }
}

function updateAmountPreview(raw) {
  const el = document.getElementById('tx-amount-preview');
  if (!el) return;
  const val = parseAmountInput(raw);
  el.textContent = val > 0 ? formatVND(val) : 'Hỗ trợ gõ tắt: 50k, 1.5tr, 250000';
}

// Re-render whenever store emits
store.subscribe((_, saveRes) => {
  if (saveRes && !saveRes.ok) showToast(saveRes.error);
  render();
});

// Listen to OS dark mode changes when theme === 'system'
if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (store.state.settings.theme === 'system') applyTheme();
  });
}

// Register Service Worker for offline PWA capability & auto-reload when a new version activates
let swReloading = false;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloading) return;
    swReloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch(() => {});
  });
}

async function forceCheckAppUpdate() {
  showToast('Đang tải phiên bản mới nhất...');
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {}
  // Bust iOS Safari's 10-minute GitHub Pages HTTP disk cache immediately
  window.location.replace(`${window.location.pathname}?v=${Date.now()}`);
}

// Boot
refreshRecurring();
render();
