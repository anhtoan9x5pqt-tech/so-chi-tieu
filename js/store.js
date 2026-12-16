// js/store.js — LocalStorage persistence, business logic, recurring engine,
// Debt/Savings accounting, Event-Expense checklist linking, CSV/JSON export & sample data.

import {
  uid,
  todayISO,
  parseISODate,
  addDaysISO,
  daysBetweenISO,
  getMonthKey,
  formatDateVN,
  pad2,
} from './utils.js';
import {
  solarISOToLunar,
  formatLunarFull,
  getOccurrencesInRange,
  DEFAULT_VN_HOLIDAYS,
} from './lunar.js';

export const STORAGE_KEY = 'so_chi_tieu_data_v1';
export const SCHEMA_VERSION = 1;

export const DEFAULT_CATEGORIES = [
  // Expense categories
  { id: 'cat_food', name: 'Ăn uống', type: 'expense', icon: '🍜', color: '#f97316', isDefault: true },
  { id: 'cat_transport', name: 'Đi lại', type: 'expense', icon: '⛽', color: '#3b82f6', isDefault: true },
  { id: 'cat_shopping', name: 'Mua sắm', type: 'expense', icon: '🛍️', color: '#ec4899', isDefault: true },
  { id: 'cat_bills', name: 'Hóa đơn & Nhà', type: 'expense', icon: '🏠', color: '#8b5cf6', isDefault: true },
  { id: 'cat_health', name: 'Sức khỏe', type: 'expense', icon: '💊', color: '#10b981', isDefault: true },
  { id: 'cat_fun', name: 'Giải trí', type: 'expense', icon: '🎬', color: '#06b6d4', isDefault: true },
  { id: 'cat_ceremony', name: 'Hiếu hỉ / Lễ Tết', type: 'expense', icon: '🏮', color: '#ef4444', isDefault: true },
  { id: 'cat_edu', name: 'Giáo dục', type: 'expense', icon: '📚', color: '#6366f1', isDefault: true },
  { id: 'cat_exp_other', name: 'Khác', type: 'expense', icon: '📦', color: '#64748b', isDefault: true },
  // Income categories
  { id: 'cat_salary', name: 'Lương', type: 'income', icon: '💼', color: '#16a34a', isDefault: true },
  { id: 'cat_bonus', name: 'Thưởng', type: 'income', icon: '🎁', color: '#0d9488', isDefault: true },
  { id: 'cat_side', name: 'Làm thêm', type: 'income', icon: '💻', color: '#2563eb', isDefault: true },
  { id: 'cat_gift', name: 'Quà / Lì xì', type: 'income', icon: '🧧', color: '#dc2626', isDefault: true },
  { id: 'cat_inc_other', name: 'Thu khác', type: 'income', icon: '💰', color: '#64748b', isDefault: true },
  // System categories for linked Debt / Savings cashflow (excluded from consumption budgets)
  { id: 'sys_debt', name: 'Vay / Nợ', type: 'both', icon: '🤝', color: '#d97706', isDefault: true, isSystem: true },
  { id: 'sys_savings', name: 'Tiết kiệm', type: 'both', icon: '🐷', color: '#0ea5e9', isDefault: true, isSystem: true },
];

export function createEmptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      theme: 'system', // 'system' | 'light' | 'dark'
      hideBalance: false,
      showDefaultHolidays: true,
      dailyReminderEnabled: true,
      dailyReminderTime: '20:00',
      defaultMonthlyBudget: 0,
    },
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    transactions: [],
    budgets: {
      monthlyOverrides: {}, // { 'YYYY-MM': number }
      categoryLimits: {}, // { [categoryId]: number }
    },
    recurring: [],
    debts: [],
    savingsGoals: [],
    calendarEvents: [],
  };
}

export function validateBackupPayload(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'Tệp không phải JSON hợp lệ.' };
  if (obj.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, error: `Phiên bản dữ liệu không tương thích (cần v${SCHEMA_VERSION}).` };
  }
  const requiredArrays = ['categories', 'transactions', 'recurring', 'debts', 'savingsGoals', 'calendarEvents'];
  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { ok: false, error: `Thiếu hoặc sai cấu trúc trường "${key}".` };
    }
  }
  if (!obj.settings || typeof obj.settings !== 'object' || !obj.budgets || typeof obj.budgets !== 'object') {
    return { ok: false, error: 'Thiếu cấu hình settings hoặc budgets.' };
  }
  return { ok: true };
}

function ensureSystemCategories(state) {
  for (const sys of DEFAULT_CATEGORIES.filter((c) => c.isSystem)) {
    if (!state.categories.some((c) => c.id === sys.id)) {
      state.categories.push({ ...sys });
    }
  }
  return state;
}

export class Store {
  constructor(storage = window.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    this.state = this.load();
  }

  load() {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      const check = validateBackupPayload(parsed);
      if (!check.ok) return createEmptyState();
      return ensureSystemCategories(parsed);
    } catch {
      return createEmptyState();
    }
  }

  save() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: 'Bộ nhớ trình duyệt đã đầy. Hãy sao lưu JSON và dọn bớt dữ liệu cũ.' };
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const res = this.save();
    for (const fn of this.listeners) fn(this.state, res);
    return res;
  }

  // --- Settings ---
  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    return this.emit();
  }

  // --- Categories ---
  getCategory(id) {
    return this.state.categories.find((c) => c.id === id) || {
      id: 'cat_exp_other',
      name: 'Khác',
      type: 'expense',
      icon: '📦',
      color: '#64748b',
    };
  }

  getSelectableCategories(type) {
    return this.state.categories.filter((c) => !c.isSystem && c.type === type);
  }

  addCategory({ name, type, icon = '🏷️', color = '#6366f1' }) {
    const cat = { id: uid('cat'), name: name.trim(), type, icon, color, isDefault: false };
    this.state.categories.push(cat);
    this.emit();
    return cat;
  }

  updateCategory(id, patch) {
    const idx = this.state.categories.findIndex((c) => c.id === id);
    if (idx === -1 || this.state.categories[idx].isSystem) return null;
    this.state.categories[idx] = { ...this.state.categories[idx], ...patch };
    this.emit();
    return this.state.categories[idx];
  }

  deleteCategory(id) {
    const cat = this.state.categories.find((c) => c.id === id);
    if (!cat || cat.isSystem || id === 'cat_exp_other' || id === 'cat_inc_other') return false;
    const fallbackId = cat.type === 'income' ? 'cat_inc_other' : 'cat_exp_other';
    this.state.transactions = this.state.transactions.map((t) =>
      t.categoryId === id ? { ...t, categoryId: fallbackId } : t
    );
    delete this.state.budgets.categoryLimits[id];
    this.state.categories = this.state.categories.filter((c) => c.id !== id);
    this.emit();
    return true;
  }

  // --- Transactions ---
  addTransaction(txInput) {
    const tx = {
      id: uid('tx'),
      type: txInput.type === 'income' ? 'income' : 'expense',
      amount: Math.round(Number(txInput.amount) || 0),
      categoryId: txInput.categoryId || (txInput.type === 'income' ? 'cat_inc_other' : 'cat_exp_other'),
      date: txInput.date || todayISO(),
      note: (txInput.note || '').trim(),
      createdAt: Date.now(),
      excludeFromBudget: !!txInput.excludeFromBudget,
      sourceRef: txInput.sourceRef || null,
      eventId: txInput.eventId || null,
      eventOccurrenceKey: txInput.eventOccurrenceKey || null,
      checklistItemId: txInput.checklistItemId || null,
    };
    if (tx.amount <= 0) return null;
    this.state.transactions.unshift(tx);
    this.emit();
    return tx;
  }

  updateTransaction(id, patch) {
    const idx = this.state.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const updated = { ...this.state.transactions[idx], ...patch };
    if (updated.amount != null) updated.amount = Math.round(Number(updated.amount) || 0);
    if (updated.amount <= 0) return null;
    this.state.transactions[idx] = updated;
    this.emit();
    return updated;
  }

  deleteTransaction(id) {
    const before = this.state.transactions.length;
    this.state.transactions = this.state.transactions.filter((t) => t.id !== id);
    if (this.state.transactions.length === before) return false;
    this.emit();
    return true;
  }

  _deleteBySourceRef(refPrefix) {
    this.state.transactions = this.state.transactions.filter(
      (t) => !t.sourceRef || !t.sourceRef.startsWith(refPrefix)
    );
  }

  // --- Balances & Summaries ---
  getBalances() {
    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of this.state.transactions) {
      if (tx.type === 'income') totalIncome += tx.amount;
      else totalExpense += tx.amount;
    }
    const availableBalance = totalIncome - totalExpense;
    const savingsTotal = this.state.savingsGoals.reduce((s, g) => s + (g.currentAmount || 0), 0);
    return {
      availableBalance,
      savingsTotal,
      totalNetWorth: availableBalance + savingsTotal,
      totalIncome,
      totalExpense,
    };
  }

  getMonthSummary(ym) {
    let income = 0;
    let consumptionExpense = 0;
    let nonBudgetOutflow = 0;
    let nonBudgetInflow = 0;
    const byCategory = {};
    const list = [];

    for (const tx of this.state.transactions) {
      if (getMonthKey(tx.date) !== ym) continue;
      list.push(tx);
      if (tx.excludeFromBudget) {
        if (tx.type === 'expense') nonBudgetOutflow += tx.amount;
        else nonBudgetInflow += tx.amount;
        continue;
      }
      if (tx.type === 'income') {
        income += tx.amount;
      } else {
        consumptionExpense += tx.amount;
        byCategory[tx.categoryId] = (byCategory[tx.categoryId] || 0) + tx.amount;
      }
    }

    const monthlyBudget =
      this.state.budgets.monthlyOverrides[ym] != null
        ? this.state.budgets.monthlyOverrides[ym]
        : this.state.settings.defaultMonthlyBudget || 0;

    return {
      ym,
      income,
      expense: consumptionExpense,
      net: income - consumptionExpense,
      nonBudgetOutflow,
      nonBudgetInflow,
      monthlyBudget,
      budgetPercent: monthlyBudget > 0 ? Math.round((consumptionExpense / monthlyBudget) * 100) : 0,
      byCategory,
      transactions: list,
    };
  }

  // --- Budgets ---
  setMonthlyBudget(ym, amount, applyDefault = false) {
    const val = Math.max(0, Math.round(Number(amount) || 0));
    if (applyDefault) {
      this.state.settings.defaultMonthlyBudget = val;
      delete this.state.budgets.monthlyOverrides[ym];
    } else {
      this.state.budgets.monthlyOverrides[ym] = val;
    }
    this.emit();
  }

  setCategoryBudget(categoryId, amount) {
    const val = Math.max(0, Math.round(Number(amount) || 0));
    if (val === 0) {
      delete this.state.budgets.categoryLimits[categoryId];
    } else {
      this.state.budgets.categoryLimits[categoryId] = val;
    }
    this.emit();
  }

  // --- Recurring Transactions ---
  addRecurring(input) {
    const rec = {
      id: uid('rec'),
      title: input.title.trim(),
      type: input.type === 'income' ? 'income' : 'expense',
      amount: Math.round(Number(input.amount) || 0),
      categoryId: input.categoryId,
      frequency: input.frequency || 'monthly', // 'monthly' | 'weekly' | 'yearly'
      dayOfMonth: Number(input.dayOfMonth) || 1,
      dayOfWeek: Number(input.dayOfWeek) || 1, // 1=Mon..7=Sun
      monthOfYear: Number(input.monthOfYear) || 1,
      mode: input.mode === 'auto' ? 'auto' : 'confirm',
      active: true,
      processedKeys: [],
      skippedKeys: [],
    };
    if (!rec.title || rec.amount <= 0) return null;
    this.state.recurring.push(rec);
    this.emit();
    return rec;
  }

  toggleRecurring(id) {
    const rec = this.state.recurring.find((r) => r.id === id);
    if (!rec) return;
    rec.active = !rec.active;
    this.emit();
  }

  deleteRecurring(id) {
    this.state.recurring = this.state.recurring.filter((r) => r.id !== id);
    this.emit();
  }

  _getCurrentPeriodForRecurring(rec, refISO) {
    const { year, month, day } = parseISODate(refISO);
    if (rec.frequency === 'monthly') {
      const maxDay = new Date(year, month, 0).getDate();
      const targetDay = Math.min(rec.dayOfMonth || 1, maxDay);
      if (day >= targetDay) {
        return { key: `${year}-${pad2(month)}`, dueDate: `${year}-${pad2(month)}-${pad2(targetDay)}` };
      }
      return null;
    }
    if (rec.frequency === 'yearly') {
      const m = rec.monthOfYear || 1;
      const maxDay = new Date(year, m, 0).getDate();
      const d = Math.min(rec.dayOfMonth || 1, maxDay);
      const dueDate = `${year}-${pad2(m)}-${pad2(d)}`;
      if (refISO >= dueDate) return { key: `${year}`, dueDate };
      return null;
    }
    if (rec.frequency === 'weekly') {
      const dt = new Date(year, month - 1, day);
      const jsDay = dt.getDay(); // 0=Sun..6=Sat
      const mon1 = jsDay === 0 ? 7 : jsDay;
      const targetDow = rec.dayOfWeek || 1;
      if (mon1 >= targetDow) {
        const diff = mon1 - targetDow;
        const dueDate = addDaysISO(refISO, -diff);
        // ISO week key anchored to Monday of that week
        const monDate = addDaysISO(refISO, -(mon1 - 1));
        return { key: `W_${monDate}`, dueDate };
      }
      return null;
    }
    return null;
  }

  /**
   * Process active recurring rules for todayISO.
   * Auto rules create transactions once per period; confirm rules return pending items.
   */
  processRecurringDue(refISO = todayISO()) {
    const pendingConfirm = [];
    let autoCreated = 0;

    for (const rec of this.state.recurring) {
      if (!rec.active) continue;
      rec.processedKeys = rec.processedKeys || [];
      rec.skippedKeys = rec.skippedKeys || [];
      const period = this._getCurrentPeriodForRecurring(rec, refISO);
      if (!period) continue;
      if (rec.processedKeys.includes(period.key) || rec.skippedKeys.includes(period.key)) {
        continue;
      }
      if (rec.mode === 'auto') {
        this.state.transactions.unshift({
          id: uid('tx'),
          type: rec.type,
          amount: rec.amount,
          categoryId: rec.categoryId,
          date: period.dueDate,
          note: `${rec.title} (Định kỳ)`,
          createdAt: Date.now(),
          excludeFromBudget: false,
          sourceRef: `rec:${rec.id}:${period.key}`,
          eventId: null,
          eventOccurrenceKey: null,
          checklistItemId: null,
        });
        rec.processedKeys.push(period.key);
        autoCreated++;
      } else {
        pendingConfirm.push({ recurring: rec, periodKey: period.key, dueDate: period.dueDate });
      }
    }

    if (autoCreated > 0) this.emit();
    return { autoCreated, pendingConfirm };
  }

  confirmRecurring(recId, periodKey, dueDate) {
    const rec = this.state.recurring.find((r) => r.id === recId);
    if (!rec) return null;
    rec.processedKeys = rec.processedKeys || [];
    if (rec.processedKeys.includes(periodKey)) return null;
    rec.processedKeys.push(periodKey);
    return this.addTransaction({
      type: rec.type,
      amount: rec.amount,
      categoryId: rec.categoryId,
      date: dueDate || todayISO(),
      note: `${rec.title} (Định kỳ)`,
      sourceRef: `rec:${rec.id}:${periodKey}`,
    });
  }

  skipRecurring(recId, periodKey) {
    const rec = this.state.recurring.find((r) => r.id === recId);
    if (!rec) return;
    rec.skippedKeys = rec.skippedKeys || [];
    if (!rec.skippedKeys.includes(periodKey)) {
      rec.skippedKeys.push(periodKey);
      this.emit();
    }
  }

  // --- Debts (Vay / Nợ) ---
  addDebt({ direction, person, amount, date, dueDate = '', note = '', syncTransaction = true }) {
    const amt = Math.round(Number(amount) || 0);
    if (!person.trim() || amt <= 0) return null;
    const debt = {
      id: uid('debt'),
      direction: direction === 'borrowed' ? 'borrowed' : 'lent', // 'lent' = người khác nợ tôi, 'borrowed' = tôi đang nợ
      person: person.trim(),
      amount: amt,
      paidAmount: 0,
      date: date || todayISO(),
      dueDate: dueDate || '',
      note: note.trim(),
      status: 'open',
      payments: [],
    };
    this.state.debts.unshift(debt);
    if (syncTransaction) {
      // Lending money reduces available balance (expense); borrowing increases it (income)
      this.state.transactions.unshift({
        id: uid('tx'),
        type: debt.direction === 'lent' ? 'expense' : 'income',
        amount: amt,
        categoryId: 'sys_debt',
        date: debt.date,
        note: debt.direction === 'lent' ? `Cho ${debt.person} vay` : `Vay từ ${debt.person}`,
        createdAt: Date.now(),
        excludeFromBudget: true,
        sourceRef: `debt:${debt.id}:init`,
        eventId: null,
        eventOccurrenceKey: null,
        checklistItemId: null,
      });
    }
    this.emit();
    return debt;
  }

  recordDebtPayment(debtId, { amount, date, note = '', syncTransaction = true }) {
    const debt = this.state.debts.find((d) => d.id === debtId);
    if (!debt || debt.status === 'settled') return null;
    const remaining = Math.max(0, debt.amount - debt.paidAmount);
    const payAmt = Math.min(remaining, Math.round(Number(amount) || 0));
    if (payAmt <= 0) return null;

    const payment = {
      id: uid('dpay'),
      amount: payAmt,
      date: date || todayISO(),
      note: note.trim(),
    };
    debt.payments.push(payment);
    debt.paidAmount += payAmt;
    if (debt.paidAmount >= debt.amount) {
      debt.status = 'settled';
    }
    if (syncTransaction) {
      // Receiving repayment of a lent debt is income; paying back borrowed debt is expense
      this.state.transactions.unshift({
        id: uid('tx'),
        type: debt.direction === 'lent' ? 'income' : 'expense',
        amount: payAmt,
        categoryId: 'sys_debt',
        date: payment.date,
        note: debt.direction === 'lent' ? `${debt.person} trả nợ` : `Trả nợ cho ${debt.person}`,
        createdAt: Date.now(),
        excludeFromBudget: true,
        sourceRef: `debt:${debt.id}:pay:${payment.id}`,
        eventId: null,
        eventOccurrenceKey: null,
        checklistItemId: null,
      });
    }
    this.emit();
    return payment;
  }

  deleteDebtPayment(debtId, paymentId) {
    const debt = this.state.debts.find((d) => d.id === debtId);
    if (!debt) return false;
    const pay = debt.payments.find((p) => p.id === paymentId);
    if (!pay) return false;
    debt.payments = debt.payments.filter((p) => p.id !== paymentId);
    debt.paidAmount = Math.max(0, debt.paidAmount - pay.amount);
    debt.status = debt.paidAmount >= debt.amount ? 'settled' : 'open';
    this._deleteBySourceRef(`debt:${debt.id}:pay:${paymentId}`);
    this.emit();
    return true;
  }

  deleteDebt(debtId) {
    this.state.debts = this.state.debts.filter((d) => d.id !== debtId);
    this._deleteBySourceRef(`debt:${debtId}:`);
    this.emit();
  }

  // --- Savings Goals (Hũ Tiết Kiệm) ---
  addSavingsGoal({ name, targetAmount, currentAmount = 0, deadline = '', icon = '🎯', color = '#0ea5e9', linkedEventId = null }) {
    const target = Math.round(Number(targetAmount) || 0);
    const current = Math.max(0, Math.round(Number(currentAmount) || 0));
    if (!name.trim() || target <= 0) return null;
    const goal = {
      id: uid('goal'),
      name: name.trim(),
      targetAmount: target,
      currentAmount: current,
      deadline: deadline || '',
      icon,
      color,
      linkedEventId,
      history: [],
    };
    this.state.savingsGoals.unshift(goal);
    if (linkedEventId) {
      const ev = this.state.calendarEvents.find((e) => e.id === linkedEventId);
      if (ev) ev.linkedGoalId = goal.id;
    }
    this.emit();
    return goal;
  }

  adjustSavingsGoal(goalId, { delta, date, note = '', syncTransaction = true }) {
    const goal = this.state.savingsGoals.find((g) => g.id === goalId);
    if (!goal) return null;
    const rawDelta = Math.round(Number(delta) || 0);
    if (rawDelta === 0) return null;
    if (rawDelta < 0 && goal.currentAmount + rawDelta < 0) return null;

    const entry = {
      id: uid('ghist'),
      delta: rawDelta,
      date: date || todayISO(),
      note: note.trim(),
    };
    goal.currentAmount += rawDelta;
    goal.history.unshift(entry);

    if (syncTransaction) {
      // Depositing into jar moves money out of available balance; withdrawing moves back in
      this.state.transactions.unshift({
        id: uid('tx'),
        type: rawDelta > 0 ? 'expense' : 'income',
        amount: Math.abs(rawDelta),
        categoryId: 'sys_savings',
        date: entry.date,
        note: rawDelta > 0 ? `Nạp hũ: ${goal.name}` : `Rút hũ: ${goal.name}`,
        createdAt: Date.now(),
        excludeFromBudget: true,
        sourceRef: `goal:${goal.id}:hist:${entry.id}`,
        eventId: null,
        eventOccurrenceKey: null,
        checklistItemId: null,
      });
    }
    this.emit();
    return entry;
  }

  deleteSavingsHistory(goalId, entryId) {
    const goal = this.state.savingsGoals.find((g) => g.id === goalId);
    if (!goal) return false;
    const entry = goal.history.find((h) => h.id === entryId);
    if (!entry) return false;
    goal.currentAmount = Math.max(0, goal.currentAmount - entry.delta);
    goal.history = goal.history.filter((h) => h.id !== entryId);
    this._deleteBySourceRef(`goal:${goal.id}:hist:${entryId}`);
    this.emit();
    return true;
  }

  deleteSavingsGoal(goalId) {
    this.state.savingsGoals = this.state.savingsGoals.filter((g) => g.id !== goalId);
    this._deleteBySourceRef(`goal:${goalId}:`);
    for (const ev of this.state.calendarEvents) {
      if (ev.linkedGoalId === goalId) ev.linkedGoalId = null;
    }
    this.emit();
  }

  // --- Calendar Events & Checklist Linking ---
  addCalendarEvent(input) {
    const ev = {
      id: uid('ev'),
      title: input.title.trim(),
      kind: input.kind || 'anniversary', // 'anniversary' | 'holiday' | 'birthday' | 'reminder'
      calendarType: input.calendarType === 'solar' ? 'solar' : 'lunar',
      day: Number(input.day) || 1,
      month: Number(input.month) || 1,
      year: input.year ? Number(input.year) : null,
      isLeapMonth: !!input.isLeapMonth,
      repeat: input.repeat || (input.calendarType === 'solar' ? 'yearly_solar' : 'yearly_lunar'),
      remindBeforeDays: Number(input.remindBeforeDays ?? 3),
      estimatedCost: Math.max(0, Math.round(Number(input.estimatedCost) || 0)),
      note: (input.note || '').trim(),
      checklist: Array.isArray(input.checklist)
        ? input.checklist.map((item) => ({
            id: item.id || uid('chk'),
            label: String(item.label || '').trim(),
            estimatedAmount: Math.max(0, Math.round(Number(item.estimatedAmount) || 0)),
            categoryId: item.categoryId || 'cat_ceremony',
          })).filter((item) => item.label)
        : [],
      linkedGoalId: input.linkedGoalId || null,
    };
    if (!ev.title) return null;
    this.state.calendarEvents.push(ev);
    this.emit();
    return ev;
  }

  updateCalendarEvent(id, patch) {
    const idx = this.state.calendarEvents.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    this.state.calendarEvents[idx] = { ...this.state.calendarEvents[idx], ...patch };
    this.emit();
    return this.state.calendarEvents[idx];
  }

  deleteCalendarEvent(id) {
    this.state.calendarEvents = this.state.calendarEvents.filter((e) => e.id !== id);
    this.emit();
  }

  addEventChecklistItem(eventId, { label, estimatedAmount = 0, categoryId = 'cat_ceremony' }) {
    const ev = this.state.calendarEvents.find((e) => e.id === eventId);
    if (!ev || !label.trim()) return null;
    ev.checklist = ev.checklist || [];
    const item = {
      id: uid('chk'),
      label: label.trim(),
      estimatedAmount: Math.max(0, Math.round(Number(estimatedAmount) || 0)),
      categoryId,
    };
    ev.checklist.push(item);
    this.emit();
    return item;
  }

  deleteEventChecklistItem(eventId, itemId) {
    const ev = this.state.calendarEvents.find((e) => e.id === eventId);
    if (!ev || !ev.checklist) return;
    ev.checklist = ev.checklist.filter((i) => i.id !== itemId);
    this.emit();
  }

  /**
   * Compute full expense statistics for an event occurrence (e.g., Giỗ ông nội 2026)
   * AND look up the previous year's actual expenses ("Năm ngoái đã chi gì?").
   */
  getEventOccurrenceStats(event, occurrenceKey) {
    const checklist = event.checklist || [];
    const occTxs = this.state.transactions.filter(
      (t) => t.eventId === event.id && t.eventOccurrenceKey === occurrenceKey && t.type === 'expense'
    );

    const itemStatus = checklist.map((item) => {
      const matchedTxs = occTxs.filter((t) => t.checklistItemId === item.id);
      const actualAmount = matchedTxs.reduce((s, t) => s + t.amount, 0);
      return {
        ...item,
        checked: matchedTxs.length > 0,
        actualAmount,
        txId: matchedTxs[0]?.id || null,
      };
    });

    const checklistEstimated = checklist.reduce((s, i) => s + (i.estimatedAmount || 0), 0);
    const estimatedTotal = checklistEstimated > 0 ? checklistEstimated : (event.estimatedCost || 0);
    const actualTotal = occTxs.reduce((s, t) => s + t.amount, 0);

    // Remaining estimate = sum of unchecked items (or max(0, estimatedTotal - actualTotal))
    let remainingEstimate = 0;
    if (checklist.length > 0) {
      remainingEstimate = itemStatus
        .filter((i) => !i.checked)
        .reduce((s, i) => s + (i.estimatedAmount || 0), 0);
    } else {
      remainingEstimate = Math.max(0, estimatedTotal - actualTotal);
    }

    // Look up previous year's occurrence for annual events (e.g. "2026" -> "2025")
    let previousYear = null;
    if (/^\d{4}$/.test(String(occurrenceKey))) {
      const prevKey = String(Number(occurrenceKey) - 1);
      const prevTxs = this.state.transactions.filter(
        (t) => t.eventId === event.id && t.eventOccurrenceKey === prevKey && t.type === 'expense'
      );
      if (prevTxs.length > 0) {
        previousYear = {
          key: prevKey,
          total: prevTxs.reduce((s, t) => s + t.amount, 0),
          transactions: prevTxs,
        };
      }
    }

    return {
      estimatedTotal,
      actualTotal,
      remainingEstimate,
      itemStatus,
      transactions: occTxs,
      previousYear,
    };
  }

  /**
   * Forecast upcoming planned expenses across user events within `horizonDays` (for Home alert).
   */
  getUpcomingEventForecast(refISO = todayISO(), horizonDays = 30) {
    const endISO = addDaysISO(refISO, horizonDays);
    const occs = getOccurrencesInRange(this.state.calendarEvents, refISO, endISO, {
      includeDefaultHolidays: false,
      referenceISO: refISO,
    });
    const items = [];
    let totalRemaining = 0;
    for (const occ of occs) {
      const stats = this.getEventOccurrenceStats(occ.event, occ.occurrenceKey);
      if (stats.remainingEstimate > 0) {
        totalRemaining += stats.remainingEstimate;
        items.push({ ...occ, stats });
      }
    }
    return { totalRemaining, items };
  }

  /**
   * Yearly breakdown of expenses tagged to Holidays / Anniversaries for Reports view.
   */
  getYearlyEventExpenseSummary(solarYear) {
    const yearStr = String(solarYear);
    const allEvents = [...this.state.calendarEvents, ...DEFAULT_VN_HOLIDAYS];
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));
    const totals = new Map();

    for (const tx of this.state.transactions) {
      if (tx.type !== 'expense' || !tx.eventId || !tx.date.startsWith(yearStr)) continue;
      const ev = eventMap.get(tx.eventId);
      const entry = totals.get(tx.eventId) || {
        eventId: tx.eventId,
        title: ev ? ev.title : 'Sự kiện đã xóa',
        kind: ev ? ev.kind : 'anniversary',
        total: 0,
        count: 0,
      };
      entry.total += tx.amount;
      entry.count += 1;
      totals.set(tx.eventId, entry);
    }

    return Array.from(totals.values()).sort((a, b) => b.total - a.total);
  }

  // --- CSV Export (UTF-8 BOM) & JSON Backup/Restore ---
  exportCSV(ym = null) {
    const rows = this.state.transactions
      .filter((t) => (!ym ? true : getMonthKey(t.date) === ym))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));

    const esc = (v) => {
      const s = String(v ?? '');
      if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const header = ['Ngày Dương', 'Ngày Âm', 'Loại', 'Danh mục', 'Số tiền (VND)', 'Ghi chú'];
    const lines = [header.map(esc).join(',')];

    for (const tx of rows) {
      const lunar = solarISOToLunar(tx.date);
      const cat = this.getCategory(tx.categoryId);
      lines.push(
        [
          formatDateVN(tx.date),
          formatLunarFull(lunar, false),
          tx.type === 'income' ? 'Thu nhập' : 'Chi tiêu',
          cat.name,
          tx.amount,
          tx.note,
        ]
          .map(esc)
          .join(',')
      );
    }

    // Prepend UTF-8 BOM so Microsoft Excel opens Vietnamese characters cleanly
    return '\uFEFF' + lines.join('\r\n');
  }

  exportJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  restoreJSON(rawText) {
    try {
      const parsed = JSON.parse(rawText);
      const check = validateBackupPayload(parsed);
      if (!check.ok) return check;
      this.state = ensureSystemCategories(parsed);
      this.emit();
      return {
        ok: true,
        summary: {
          transactions: this.state.transactions.length,
          events: this.state.calendarEvents.length,
          debts: this.state.debts.length,
          savingsGoals: this.state.savingsGoals.length,
        },
      };
    } catch {
      return { ok: false, error: 'Không thể đọc file JSON. Vui lòng kiểm tra lại tệp sao lưu.' };
    }
  }

  resetAll() {
    this.state = createEmptyState();
    this.emit();
  }

  /**
   * Optional date-relative sample data loader (only invoked when user clicks in Settings).
   * Anchored to `refISO` so reports, budgets, upcoming lunar anniversary with checklist +
   * last-year history, recurring confirmation, debts & savings jars all display meaningfully.
   */
  loadSampleData(refISO = todayISO()) {
    const empty = createEmptyState();
    const { year, month } = parseISODate(refISO);
    const ym = `${year}-${pad2(month)}`;
    const prevMonthDt = new Date(Date.UTC(year, month - 2, 1));
    const prevYM = `${prevMonthDt.getUTCFullYear()}-${pad2(prevMonthDt.getUTCMonth() + 1)}`;

    // Pick a lunar anniversary 3 days from today so it shows in Upcoming + Alerts!
    const soonISO = addDaysISO(refISO, 3);
    const soonLunar = solarISOToLunar(soonISO);
    const evGioId = 'ev_sample_gio';
    const chk1 = 'chk_sample_hoa';
    const chk2 = 'chk_sample_co';
    const chk3 = 'chk_sample_nuoc';

    const evTetId = 'ev_sample_tet';
    const goalTetId = 'goal_sample_tet';

    empty.settings.defaultMonthlyBudget = 12000000;
    empty.budgets.categoryLimits = {
      cat_food: 4000000,
      cat_transport: 1200000,
      cat_shopping: 2000000,
      cat_ceremony: 2500000,
    };

    empty.calendarEvents = [
      {
        id: evGioId,
        title: 'Giỗ ông nội',
        kind: 'anniversary',
        calendarType: 'lunar',
        day: soonLunar.day,
        month: soonLunar.month,
        year: null,
        isLeapMonth: false,
        repeat: 'yearly_lunar',
        remindBeforeDays: 7,
        estimatedCost: 0,
        note: 'Cúng tại nhà bác cả lúc 10h30 sáng',
        checklist: [
          { id: chk1, label: 'Hoa quả, hương đèn', estimatedAmount: 350000, categoryId: 'cat_ceremony' },
          { id: chk2, label: 'Thịt, đồ nấu cỗ', estimatedAmount: 1500000, categoryId: 'cat_ceremony' },
          { id: chk3, label: 'Bia, nước ngọt', estimatedAmount: 400000, categoryId: 'cat_ceremony' },
        ],
        linkedGoalId: null,
      },
      {
        id: evTetId,
        title: 'Chuẩn bị Tết Nguyên Đán',
        kind: 'holiday',
        calendarType: 'lunar',
        day: 1,
        month: 1,
        year: null,
        isLeapMonth: false,
        repeat: 'yearly_lunar',
        remindBeforeDays: 7,
        estimatedCost: 0,
        note: 'Kế hoạch quà biếu & lì xì gia đình',
        checklist: [
          { id: 'chk_tet_1', label: 'Lì xì bố mẹ & các cháu', estimatedAmount: 5000000, categoryId: 'cat_ceremony' },
          { id: 'chk_tet_2', label: 'Quà biếu nội ngoại', estimatedAmount: 3000000, categoryId: 'cat_ceremony' },
          { id: 'chk_tet_3', label: 'Bánh mứt, hoa đào', estimatedAmount: 2000000, categoryId: 'cat_ceremony' },
        ],
        linkedGoalId: goalTetId,
      },
      {
        id: 'ev_sample_ram',
        title: 'Cúng Rằm hằng tháng',
        kind: 'reminder',
        calendarType: 'lunar',
        day: 15,
        month: 1,
        year: null,
        isLeapMonth: false,
        repeat: 'monthly_lunar',
        remindBeforeDays: 1,
        estimatedCost: 150000,
        note: 'Mua hoa tươi & trái cây từ chiều 14',
        checklist: [],
        linkedGoalId: null,
      },
    ];

    const d = (offset) => addDaysISO(refISO, offset);
    const prevOccKey = String(soonLunar.year - 1);
    const curOccKey = String(soonLunar.year);
    const lastYearISO = `${year - 1}-${pad2(month)}-${pad2(Math.min(28, parseISODate(refISO).day))}`;

    empty.transactions = [
      // Current month income & expenses
      { id: uid('tx'), type: 'income', amount: 18500000, categoryId: 'cat_salary', date: `${ym}-01`, note: 'Lương tháng', createdAt: Date.now() - 900000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 3500000, categoryId: 'cat_bills', date: `${ym}-02`, note: 'Tiền thuê nhà & điện nước', createdAt: Date.now() - 800000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 55000, categoryId: 'cat_food', date: refISO, note: 'Phở bò & cà phê sáng', createdAt: Date.now() - 100000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 320000, categoryId: 'cat_ceremony', date: refISO, note: 'Giỗ ông nội — Hoa quả, hương đèn', createdAt: Date.now() - 200000, excludeFromBudget: false, sourceRef: null, eventId: evGioId, eventOccurrenceKey: curOccKey, checklistItemId: chk1 },
      { id: uid('tx'), type: 'expense', amount: 85000, categoryId: 'cat_transport', date: d(-1), note: 'Đổ xăng đầy bình', createdAt: Date.now() - 300000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 640000, categoryId: 'cat_food', date: d(-2), note: 'Đi siêu thị thực phẩm tuần', createdAt: Date.now() - 400000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 1250000, categoryId: 'cat_shopping', date: d(-4), note: 'Áo khoác mùa đông', createdAt: Date.now() - 500000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 420000, categoryId: 'cat_fun', date: d(-5), note: 'Xem phim & ăn tối cuối tuần', createdAt: Date.now() - 600000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 280000, categoryId: 'cat_health', date: d(-6), note: 'Vitamin & thuốc cảm', createdAt: Date.now() - 700000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      // Previous month data for month-over-month comparison
      { id: uid('tx'), type: 'income', amount: 18000000, categoryId: 'cat_salary', date: `${prevYM}-01`, note: 'Lương tháng trước', createdAt: Date.now() - 2000000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 3500000, categoryId: 'cat_bills', date: `${prevYM}-03`, note: 'Tiền nhà tháng trước', createdAt: Date.now() - 1900000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 3200000, categoryId: 'cat_food', date: `${prevYM}-12`, note: 'Ăn uống tháng trước', createdAt: Date.now() - 1800000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      { id: uid('tx'), type: 'expense', amount: 1100000, categoryId: 'cat_shopping', date: `${prevYM}-18`, note: 'Đồ gia dụng', createdAt: Date.now() - 1700000, excludeFromBudget: false, sourceRef: null, eventId: null, eventOccurrenceKey: null, checklistItemId: null },
      // Last year's Giỗ ông nội actual expenses so "Năm ngoái đã chi gì?" works immediately!
      { id: uid('tx'), type: 'expense', amount: 350000, categoryId: 'cat_ceremony', date: lastYearISO, note: 'Giỗ ông nội — Hoa quả, hương đèn', createdAt: Date.now() - 9000000, excludeFromBudget: false, sourceRef: null, eventId: evGioId, eventOccurrenceKey: prevOccKey, checklistItemId: chk1 },
      { id: uid('tx'), type: 'expense', amount: 1600000, categoryId: 'cat_ceremony', date: lastYearISO, note: 'Giỗ ông nội — Thịt & đồ nấu cỗ', createdAt: Date.now() - 8900000, excludeFromBudget: false, sourceRef: null, eventId: evGioId, eventOccurrenceKey: prevOccKey, checklistItemId: chk2 },
      { id: uid('tx'), type: 'expense', amount: 400000, categoryId: 'cat_ceremony', date: lastYearISO, note: 'Giỗ ông nội — Nước ngọt, bia', createdAt: Date.now() - 8800000, excludeFromBudget: false, sourceRef: null, eventId: evGioId, eventOccurrenceKey: prevOccKey, checklistItemId: chk3 },
    ];

    empty.recurring = [
      {
        id: 'rec_sample_net',
        title: 'Internet & Điện thoại',
        type: 'expense',
        amount: 250000,
        categoryId: 'cat_bills',
        frequency: 'monthly',
        dayOfMonth: Math.max(1, parseISODate(refISO).day),
        dayOfWeek: 1,
        monthOfYear: 1,
        mode: 'confirm',
        active: true,
        processedKeys: [],
        skippedKeys: [],
      },
    ];

    empty.debts = [
      {
        id: 'debt_sample_1',
        direction: 'lent',
        person: 'Minh Tuấn',
        amount: 2000000,
        paidAmount: 500000,
        date: d(-10),
        dueDate: addDaysISO(refISO, 5),
        note: 'Ứng tiền đặt vé máy bay',
        status: 'open',
        payments: [{ id: 'dpay_sample_1', amount: 500000, date: d(-3), note: 'Chuyển trước 500k' }],
      },
    ];

    empty.savingsGoals = [
      {
        id: goalTetId,
        name: 'Quỹ Tết Nguyên Đán',
        targetAmount: 10000000,
        currentAmount: 6500000,
        deadline: addDaysISO(refISO, 60),
        icon: '🧧',
        color: '#ef4444',
        linkedEventId: evTetId,
        history: [{ id: 'gh_1', delta: 6500000, date: d(-15), note: 'Trích thưởng cuối năm' }],
      },
      {
        id: 'goal_sample_emg',
        name: 'Quỹ dự phòng khẩn cấp',
        targetAmount: 30000000,
        currentAmount: 12000000,
        deadline: '',
        icon: '🛡️',
        color: '#0ea5e9',
        linkedEventId: null,
        history: [],
      },
    ];

    this.state = empty;
    this.emit();
  }
}
