// js/views/modals.js — All Bottom Sheet Modals: Quick Add/Edit Tx, Calendar Event & Checklist,
// Budget, Recurring, Debt/Payment, Savings Goal/Adjust, and Settings (Categories, CSV, JSON, Sample, Reset).

import {
  formatVND,
  parseAmountInput,
  todayISO,
  addDaysISO,
  parseISODate,
  escapeHTML,
  pad2,
} from '../utils.js';
import { solarISOToLunar, formatLunarFull, getOccurrencesInRange } from '../lunar.js';
import { icon } from '../icons.js';
import {
  getSavedApiKey,
  getSavedModel,
  SUPPORTED_GEMINI_MODELS,
  buildTransactionsFromScan,
} from '../receipt.js';

export function renderModal(ctx) {
  const { modal } = ctx.ui;
  if (!modal) return '';

  let body = '';
  let title = '';

  switch (modal.type) {
    case 'tx':
      title = modal.txId ? 'Sửa giao dịch' : 'Ghi nhanh Thu / Chi';
      body = renderTxForm(ctx, modal);
      break;
    case 'event':
      title = modal.eventId ? 'Sửa Ngày giỗ / Nhắc hẹn' : 'Thêm Ngày giỗ / Lễ / Hẹn';
      body = renderEventForm(ctx, modal);
      break;
    case 'checklist-add':
      title = 'Thêm khoản dự chi cho dịp này';
      body = renderChecklistAddForm(ctx, modal);
      break;
    case 'month-budget':
      title = 'Đặt ngân sách tổng tháng';
      body = renderMonthBudgetForm(ctx);
      break;
    case 'cat-budget':
      title = 'Đặt hạn mức danh mục';
      body = renderCatBudgetForm(ctx, modal);
      break;
    case 'recurring':
      title = 'Thêm giao dịch định kỳ';
      body = renderRecurringForm(ctx);
      break;
    case 'debt':
      title = 'Ghi khoản Vay / Nợ';
      body = renderDebtForm(ctx);
      break;
    case 'debt-pay':
      title = 'Ghi nhận trả nợ';
      body = renderDebtPayForm(ctx, modal);
      break;
    case 'goal':
      title = 'Tạo Hũ Tiết Kiệm mới';
      body = renderGoalForm(ctx);
      break;
    case 'goal-adjust':
      title = modal.dir === 'out' ? 'Rút tiền từ hũ' : 'Nạp thêm vào hũ';
      body = renderGoalAdjustForm(ctx, modal);
      break;
    case 'settings':
      title = 'Cài đặt & Dữ liệu';
      body = renderSettingsModal(ctx);
      break;
    case 'category-add':
      title = 'Thêm danh mục mới';
      body = renderCategoryAddForm();
      break;
    case 'scan-receipt':
      title = '📷 Quét hóa đơn AI';
      body = renderScanReceiptModal(ctx, modal);
      break;
    default:
      return '';
  }

  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 class="sheet-title">${escapeHTML(title)}</h2>
          <button class="icon-btn ghost" data-action="close-modal" aria-label="Đóng">${icon('x', 20)}</button>
        </div>
        ${body}
      </div>
    </div>
  `;
}

function renderTxForm(ctx, modal) {
  const { store } = ctx;
  const existing = modal.txId ? store.state.transactions.find((t) => t.id === modal.txId) : null;
  const txType = modal.txType || existing?.type || 'expense';
  const cats = store.getSelectableCategories(txType);
  const selectedCatId =
    modal.categoryId ||
    existing?.categoryId ||
    (cats.some((c) => c.id === modal.defaultCategoryId) ? modal.defaultCategoryId : cats[0]?.id);
  const dateVal = modal.date || existing?.date || todayISO();
  const lunar = solarISOToLunar(dateVal);
  const amountVal = modal.rawAmount != null ? modal.rawAmount : existing ? String(existing.amount) : '';
  const parsedAmt = parseAmountInput(amountVal);
  const noteVal = modal.note != null ? modal.note : existing?.note || '';

  // Upcoming user events within -7..+30 days for optional 1-tap linking
  const today = todayISO();
  const nearOccs = getOccurrencesInRange(store.state.calendarEvents, addDaysISO(today, -7), addDaysISO(today, 30), {
    includeDefaultHolidays: false,
    referenceISO: today,
  });
  const linkedEventId = modal.eventId !== undefined ? modal.eventId : existing?.eventId || '';
  const linkedOccKey = modal.eventOccurrenceKey !== undefined ? modal.eventOccurrenceKey : existing?.eventOccurrenceKey || '';
  const linkedChecklistId = modal.checklistItemId !== undefined ? modal.checklistItemId : existing?.checklistItemId || '';

  return `
    ${
      !existing
        ? `<button type="button" class="scan-entry-btn" data-action="open-scan-receipt">${icon('camera', 18)} Chụp / Quét hóa đơn tự động (AI)</button>`
        : ''
    }
    <form id="form-tx" data-tx-id="${escapeHTML(existing?.id || '')}">
      <div class="segmented" style="margin-bottom:12px">
        <button type="button" class="${txType === 'expense' ? 'active' : ''}" data-action="tx-modal-type" data-val="expense">Chi tiêu</button>
        <button type="button" class="${txType === 'income' ? 'active' : ''}" data-action="tx-modal-type" data-val="income">Thu nhập</button>
      </div>

      <div class="form-group">
        <input id="tx-amount-input" name="amount" class="input amount-hero-input num" inputmode="text" autocomplete="off"
          placeholder="VD: 50k hoặc 1.5tr" value="${escapeHTML(amountVal)}" autofocus />
        <div id="tx-amount-preview" class="amount-preview num">
          ${parsedAmt > 0 ? formatVND(parsedAmt) : 'Hỗ trợ gõ tắt: 50k, 1.5tr, 250000'}
        </div>
        <div class="chip-row" style="justify-content:center;margin-top:4px">
          ${['20k', '50k', '100k', '200k', '500k']
            .map((v) => `<button type="button" class="chip" data-action="tx-quick-amt" data-val="${v}">${v}</button>`)
            .join('')}
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Danh mục (1 chạm)</label>
        <input type="hidden" id="tx-cat-input" name="categoryId" value="${escapeHTML(selectedCatId)}" />
        <div class="cat-grid">
          ${cats
            .map(
              (c) => `
                <button type="button" class="cat-pick ${c.id === selectedCatId ? 'selected' : ''}" data-action="tx-pick-cat" data-id="${escapeHTML(c.id)}">
                  <span class="cat-emoji">${c.icon}</span>
                  <span>${escapeHTML(c.name)}</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ngày (${formatLunarFull(lunar, false)})</label>
          <input type="date" name="date" id="tx-date-input" class="input" value="${escapeHTML(dateVal)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Ghi chú (tùy chọn)</label>
          <input type="text" name="note" class="input" placeholder="Ăn trưa, đổ xăng..." value="${escapeHTML(noteVal)}" />
        </div>
      </div>

      ${
        txType === 'expense' && (nearOccs.length > 0 || linkedEventId)
          ? `
            <div class="form-group">
              <label class="form-label">Gắn với Dịp Lễ / Giỗ (tùy chọn)</label>
              <select name="eventLink" class="input">
                <option value="">— Không gắn sự kiện —</option>
                ${nearOccs
                  .map((o) => {
                    const val = `${o.event.id}|${o.occurrenceKey}`;
                    const sel = o.event.id === linkedEventId && (!linkedOccKey || o.occurrenceKey === linkedOccKey);
                    return `<option value="${escapeHTML(val)}" ${sel ? 'selected' : ''}>🕯️ ${escapeHTML(o.event.title)} (${formatLunarFull(o.lunar, false)})</option>`;
                  })
                  .join('')}
              </select>
            </div>
          `
          : ''
      }

      <input type="hidden" name="checklistItemId" value="${escapeHTML(linkedChecklistId)}" />
      <input type="hidden" name="txType" value="${escapeHTML(txType)}" />

      <div class="row-gap mt-12">
        ${existing ? `<button type="button" class="btn danger" data-action="delete-tx" data-id="${escapeHTML(existing.id)}">${icon('trash', 16)} Xóa</button>` : ''}
        <button type="submit" class="btn primary full">${existing ? 'Cập nhật giao dịch' : 'Lưu giao dịch'}</button>
      </div>
    </form>
  `;
}

function renderEventForm(ctx, modal) {
  const { store } = ctx;
  const existing = modal.eventId ? store.state.calendarEvents.find((e) => e.id === modal.eventId) : null;
  const refDate = modal.date || todayISO();
  const refSolar = parseISODate(refDate);
  const refLunar = solarISOToLunar(refDate);

  const calType = modal.calendarType || existing?.calendarType || 'lunar';
  const kind = existing?.kind || 'anniversary';
  const day = existing ? existing.day : calType === 'lunar' ? refLunar.day : refSolar.day;
  const month = existing ? existing.month : calType === 'lunar' ? refLunar.month : refSolar.month;
  const year = existing?.year || (calType === 'lunar' ? refLunar.year : refSolar.year);
  const repeat = existing?.repeat || (calType === 'lunar' ? 'yearly_lunar' : 'yearly_solar');
  const remind = existing?.remindBeforeDays ?? 3;

  return `
    <form id="form-event" data-event-id="${escapeHTML(existing?.id || '')}">
      <div class="form-group">
        <label class="form-label">Tên sự kiện / Ngày giỗ / Nhắc hẹn *</label>
        <input name="title" class="input" required placeholder="VD: Giỗ ông nội, Sinh nhật mẹ, Cúng rằm..." value="${escapeHTML(existing?.title || '')}" />
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Phân loại</label>
          <select name="kind" class="input">
            <option value="anniversary" ${kind === 'anniversary' ? 'selected' : ''}>🕯️ Ngày giỗ</option>
            <option value="holiday" ${kind === 'holiday' ? 'selected' : ''}>🏮 Lễ / Tết</option>
            <option value="birthday" ${kind === 'birthday' ? 'selected' : ''}>🎂 Sinh nhật</option>
            <option value="reminder" ${kind === 'reminder' ? 'selected' : ''}>🔔 Nhắc hẹn</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Hệ lịch</label>
          <select name="calendarType" id="ev-cal-type" class="input">
            <option value="lunar" ${calType === 'lunar' ? 'selected' : ''}>Âm lịch</option>
            <option value="solar" ${calType === 'solar' ? 'selected' : ''}>Dương lịch</option>
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ngày (1–31)</label>
          <input type="number" name="day" min="1" max="31" class="input num" value="${day}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Tháng (1–12)</label>
          <input type="number" name="month" min="1" max="12" class="input num" value="${month}" required />
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Lặp lại</label>
          <select name="repeat" class="input">
            <option value="yearly_lunar" ${repeat === 'yearly_lunar' ? 'selected' : ''}>Hằng năm (Âm lịch)</option>
            <option value="yearly_solar" ${repeat === 'yearly_solar' ? 'selected' : ''}>Hằng năm (Dương lịch)</option>
            <option value="monthly_lunar" ${repeat === 'monthly_lunar' ? 'selected' : ''}>Hằng tháng (Âm lịch)</option>
            <option value="none" ${repeat === 'none' ? 'selected' : ''}>Một lần (năm ${year})</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Nhắc trước</label>
          <select name="remindBeforeDays" class="input">
            <option value="0" ${remind === 0 ? 'selected' : ''}>Đúng ngày</option>
            <option value="1" ${remind === 1 ? 'selected' : ''}>Trước 1 ngày</option>
            <option value="3" ${remind === 3 ? 'selected' : ''}>Trước 3 ngày</option>
            <option value="7" ${remind === 7 ? 'selected' : ''}>Trước 7 ngày</option>
          </select>
        </div>
      </div>

      <input type="hidden" name="year" value="${year}" />

      <div class="form-group">
        <label class="form-label">Chi phí dự trù nhanh (tùy chọn — có thể thêm danh sách chi tiết sau)</label>
        <input name="estimatedCost" class="input num" placeholder="VD: 1.5tr hoặc để trống" value="${existing?.estimatedCost ? existing.estimatedCost : ''}" />
      </div>

      <div class="form-group">
        <label class="form-label">Ghi chú (địa điểm, giờ giấc, món cần chuẩn bị...)</label>
        <textarea name="note" rows="2" class="input" placeholder="VD: Cúng tại nhà bác cả lúc 10h30">${escapeHTML(existing?.note || '')}</textarea>
      </div>

      <div class="row-gap mt-12">
        ${existing ? `<button type="button" class="btn danger" data-action="delete-event" data-id="${escapeHTML(existing.id)}">${icon('trash', 16)} Xóa</button>` : ''}
        <button type="submit" class="btn primary full">${existing ? 'Lưu thay đổi' : 'Lưu sự kiện'}</button>
      </div>
    </form>
  `;
}

function renderChecklistAddForm(ctx, modal) {
  const cats = ctx.store.getSelectableCategories('expense');
  return `
    <form id="form-checklist-add" data-event-id="${escapeHTML(modal.eventId)}">
      <div class="form-group">
        <label class="form-label">Tên khoản dự kiến sẽ chi *</label>
        <input name="label" class="input" required placeholder="VD: Hoa quả hương đèn, Thịt nấu cỗ, Lì xì..." autofocus />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Dự kiến chi (VND)</label>
          <input name="estimatedAmount" class="input num" placeholder="VD: 350k, 1.5tr" />
        </div>
        <div class="form-group">
          <label class="form-label">Danh mục khi ghi chi</label>
          <select name="categoryId" class="input">
            ${cats
              .map(
                (c) => `<option value="${escapeHTML(c.id)}" ${c.id === 'cat_ceremony' ? 'selected' : ''}>${c.icon} ${escapeHTML(c.name)}</option>`
              )
              .join('')}
          </select>
        </div>
      </div>
      <button type="submit" class="btn primary full mt-8">Thêm vào danh sách dự chi</button>
    </form>
  `;
}

function renderMonthBudgetForm(ctx) {
  const ym = ctx.ui.selectedMonth || todayISO().slice(0, 7);
  const summary = ctx.store.getMonthSummary(ym);
  return `
    <form id="form-month-budget">
      <div class="form-group">
        <label class="form-label">Hạn mức chi tiêu tháng (nhập 0 để tắt)</label>
        <input name="amount" class="input amount-hero-input num" placeholder="VD: 10tr" value="${summary.monthlyBudget || ''}" autofocus />
      </div>
      <label class="checkbox-row" style="margin-bottom:14px">
        <input type="checkbox" name="applyDefault" checked />
        <span>Áp dụng làm hạn mức mặc định cho các tháng tiếp theo</span>
      </label>
      <button type="submit" class="btn primary full">Lưu ngân sách tháng</button>
    </form>
  `;
}

function renderCatBudgetForm(ctx, modal) {
  const cat = ctx.store.getCategory(modal.categoryId);
  const cur = ctx.store.state.budgets.categoryLimits[cat.id] || '';
  return `
    <form id="form-cat-budget" data-cat-id="${escapeHTML(cat.id)}">
      <div class="form-group">
        <label class="form-label">${cat.icon} Hạn mức hằng tháng cho "${escapeHTML(cat.name)}" (0 = không giới hạn)</label>
        <input name="amount" class="input amount-hero-input num" placeholder="VD: 3tr" value="${cur}" autofocus />
      </div>
      <button type="submit" class="btn primary full">Lưu hạn mức</button>
    </form>
  `;
}

function renderRecurringForm(ctx) {
  const expCats = ctx.store.getSelectableCategories('expense');
  const incCats = ctx.store.getSelectableCategories('income');
  const all = [...expCats, ...incCats];
  return `
    <form id="form-recurring">
      <div class="form-group">
        <label class="form-label">Tên khoản định kỳ *</label>
        <input name="title" class="input" required placeholder="VD: Tiền thuê nhà, Internet, Lương..." />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Loại</label>
          <select name="type" class="input">
            <option value="expense">Chi tiêu</option>
            <option value="income">Thu nhập</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Số tiền *</label>
          <input name="amount" class="input num" required placeholder="VD: 3.5tr" />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Danh mục</label>
        <select name="categoryId" class="input">
          ${all.map((c) => `<option value="${escapeHTML(c.id)}">${c.icon} ${escapeHTML(c.name)} (${c.type === 'income' ? 'Thu' : 'Chi'})</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Tần suất</label>
          <select name="frequency" class="input">
            <option value="monthly">Hằng tháng</option>
            <option value="weekly">Hằng tuần</option>
            <option value="yearly">Hằng năm</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Ngày thực hiện (1–28)</label>
          <input type="number" name="dayOfMonth" min="1" max="31" value="1" class="input num" />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Chế độ xử lý</label>
        <select name="mode" class="input">
          <option value="confirm">Nhắc tôi xác nhận khi mở app</option>
          <option value="auto">Tự động ghi vào sổ khi đến kỳ</option>
        </select>
      </div>
      <button type="submit" class="btn primary full mt-8">Lưu khoản định kỳ</button>
    </form>
  `;
}

function renderDebtForm() {
  return `
    <form id="form-debt">
      <div class="form-group">
        <label class="form-label">Loại khoản vay/nợ</label>
        <select name="direction" class="input">
          <option value="lent">Cho vay (Người khác nợ tôi)</option>
          <option value="borrowed">Đi vay (Tôi đang nợ)</option>
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Tên người *</label>
          <input name="person" class="input" required placeholder="VD: Anh Minh" />
        </div>
        <div class="form-group">
          <label class="form-label">Số tiền *</label>
          <input name="amount" class="input num" required placeholder="VD: 2tr" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ngày phát sinh</label>
          <input type="date" name="date" class="input" value="${todayISO()}" />
        </div>
        <div class="form-group">
          <label class="form-label">Hạn trả (hiện lên Lịch)</label>
          <input type="date" name="dueDate" class="input" />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Ghi chú</label>
        <input name="note" class="input" placeholder="Lý do vay / tài khoản..." />
      </div>
      <label class="checkbox-row" style="margin-bottom:14px">
        <input type="checkbox" name="syncTransaction" checked />
        <span>Cập nhật Số dư khả dụng (không tính vào Ngân sách chi tiêu)</span>
      </label>
      <button type="submit" class="btn primary full">Lưu sổ Vay / Nợ</button>
    </form>
  `;
}

function renderDebtPayForm(ctx, modal) {
  const debt = ctx.store.state.debts.find((d) => d.id === modal.debtId);
  if (!debt) return '<p class="muted">Không tìm thấy khoản vay/nợ.</p>';
  const rem = Math.max(0, debt.amount - debt.paidAmount);
  return `
    <form id="form-debt-pay" data-debt-id="${escapeHTML(debt.id)}">
      <div class="muted" style="margin-bottom:10px">
        <strong>${escapeHTML(debt.person)}</strong> • Còn lại: <strong class="num">${formatVND(rem)}</strong>
      </div>
      <div class="form-group">
        <label class="form-label">Số tiền thanh toán (để nguyên để tất toán)</label>
        <input name="amount" class="input amount-hero-input num" value="${rem}" required />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ngày trả</label>
          <input type="date" name="date" class="input" value="${todayISO()}" />
        </div>
        <div class="form-group">
          <label class="form-label">Ghi chú</label>
          <input name="note" class="input" placeholder="Chuyển khoản / tiền mặt" />
        </div>
      </div>
      <label class="checkbox-row" style="margin-bottom:14px">
        <input type="checkbox" name="syncTransaction" checked />
        <span>Cập nhật Số dư khả dụng (ngoài ngân sách)</span>
      </label>
      <button type="submit" class="btn primary full">Xác nhận thanh toán</button>
    </form>
  `;
}

function renderGoalForm() {
  return `
    <form id="form-goal">
      <div class="form-group">
        <label class="form-label">Tên hũ tiết kiệm *</label>
        <input name="name" class="input" required placeholder="VD: Quỹ Tết, Mua xe, Quỹ dự phòng..." />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Mục tiêu (VND) *</label>
          <input name="targetAmount" class="input num" required placeholder="VD: 15tr" />
        </div>
        <div class="form-group">
          <label class="form-label">Số tiền ban đầu</label>
          <input name="currentAmount" class="input num" placeholder="0" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Ngày đích (tùy chọn)</label>
          <input type="date" name="deadline" class="input" />
        </div>
        <div class="form-group">
          <label class="form-label">Biểu tượng</label>
          <select name="icon" class="input">
            <option value="🎯">🎯 Mục tiêu</option>
            <option value="🧧">🧧 Quỹ Tết</option>
            <option value="🛡️">🛡️ Dự phòng</option>
            <option value="✈️">✈️ Du lịch</option>
            <option value="🏍️">🏍️ Mua xe</option>
            <option value="💻">💻 Công nghệ</option>
            <option value="🏡">🏡 Mua nhà</option>
          </select>
        </div>
      </div>
      <button type="submit" class="btn primary full mt-8">Tạo hũ tiết kiệm</button>
    </form>
  `;
}

function renderGoalAdjustForm(ctx, modal) {
  const goal = ctx.store.state.savingsGoals.find((g) => g.id === modal.goalId);
  if (!goal) return '<p class="muted">Không tìm thấy hũ.</p>';
  const isOut = modal.dir === 'out';
  return `
    <form id="form-goal-adjust" data-goal-id="${escapeHTML(goal.id)}" data-dir="${isOut ? 'out' : 'in'}">
      <div class="muted" style="margin-bottom:10px">
        ${goal.icon} <strong>${escapeHTML(goal.name)}</strong> • Hiện có: <strong class="num">${formatVND(goal.currentAmount)}</strong>
      </div>
      <div class="form-group">
        <label class="form-label">Số tiền ${isOut ? 'rút ra' : 'nạp vào'} *</label>
        <input name="amount" class="input amount-hero-input num" placeholder="VD: 1tr" required autofocus />
      </div>
      <div class="form-group">
        <label class="form-label">Ghi chú</label>
        <input name="note" class="input" placeholder="${isOut ? 'Dùng cho mục tiêu...' : 'Trích từ lương tháng...'}" />
      </div>
      <label class="checkbox-row" style="margin-bottom:14px">
        <input type="checkbox" name="syncTransaction" checked />
        <span>Cập nhật Số dư khả dụng (không tính vào Ngân sách chi tiêu)</span>
      </label>
      <button type="submit" class="btn primary full">${isOut ? 'Xác nhận rút bớt' : 'Xác nhận nạp vào hũ'}</button>
    </form>
  `;
}

function renderSettingsModal(ctx) {
  const { store, ui } = ctx;
  const s = store.state.settings;
  const userCats = store.state.categories.filter((c) => !c.isSystem);
  const ym = ui.selectedMonth || todayISO().slice(0, 7);

  return `
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="event-card">
        <div style="font-weight:700;font-size:14px">🎨 Giao diện & Lịch Việt Nam</div>
        <div class="segmented">
          <button type="button" class="${s.theme === 'light' ? 'active' : ''}" data-action="set-theme" data-val="light">☀️ Sáng</button>
          <button type="button" class="${s.theme === 'dark' ? 'active' : ''}" data-action="set-theme" data-val="dark">🌙 Tối</button>
          <button type="button" class="${s.theme === 'system' ? 'active' : ''}" data-action="set-theme" data-val="system">Tự động</button>
        </div>
        <label class="checkbox-row">
          <input type="checkbox" id="settings-holidays" ${s.showDefaultHolidays ? 'checked' : ''} />
          <span>Hiển thị các ngày lễ, Tết Việt Nam có sẵn trên Lịch</span>
        </label>
      </div>

      <div class="event-card">
        <div class="row-between">
          <div style="font-weight:700;font-size:14px">🏷️ Danh mục Thu / Chi (${userCats.length})</div>
          <button class="btn xs primary" data-action="open-add-category">+ Thêm</button>
        </div>
        <div style="max-height:170px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
          ${userCats
            .map(
              (c) => `
                <div class="row-between" style="background:var(--surface);padding:6px 10px;border-radius:9px;border:1px solid var(--border);font-size:13px">
                  <span>${c.icon} <strong>${escapeHTML(c.name)}</strong> <span class="muted">(${c.type === 'income' ? 'Thu' : 'Chi'})</span></span>
                  ${
                    c.id !== 'cat_exp_other' && c.id !== 'cat_inc_other'
                      ? `<button class="icon-btn ghost" data-action="delete-category" data-id="${escapeHTML(c.id)}">${icon('trash', 17)}</button>`
                      : ''
                  }
                </div>
              `
            )
            .join('')}
        </div>
      </div>

      <div class="event-card">
        <div style="font-weight:700;font-size:14px">📷 Quét hóa đơn AI (Gemini Vision)</div>
        <div class="muted">API Key lưu riêng trên thiết bị của bạn, không nằm trong file sao lưu JSON.</div>
        <form id="form-settings-apikey" style="display:flex;flex-direction:column;gap:8px">
          <input type="password" name="apiKey" class="input" placeholder="Dán Gemini API Key (AIza...)" value="${escapeHTML(getSavedApiKey())}" autocomplete="off" />
          <select name="model" class="input">
            ${SUPPORTED_GEMINI_MODELS.map(
              (m) => `<option value="${escapeHTML(m.id)}" ${getSavedModel() === m.id ? 'selected' : ''}>${escapeHTML(m.label)}</option>`
            ).join('')}
          </select>
          <div class="row-gap">
            <button type="submit" class="btn primary sm" style="flex:1">Lưu cấu hình AI</button>
            <a class="btn soft sm" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Lấy Key miễn phí ↗</a>
          </div>
        </form>
      </div>

      <div class="event-card">
        <div style="font-weight:700;font-size:14px">📊 Xuất Excel / CSV & Sao lưu dữ liệu</div>
        <div class="form-row">
          <button class="btn soft sm" data-action="export-csv" data-scope="month">${icon('download', 15)} CSV Tháng ${ym.slice(5)}</button>
          <button class="btn soft sm" data-action="export-csv" data-scope="all">${icon('download', 15)} CSV Toàn bộ</button>
        </div>
        <div class="form-row">
          <button class="btn soft sm" data-action="export-json">${icon('download', 15)} Sao lưu JSON</button>
          <label class="btn soft sm" style="cursor:pointer;margin:0">
            ${icon('upload', 15)} Khôi phục JSON
            <input type="file" id="import-json-input" accept="application/json,.json" style="display:none" />
          </label>
        </div>
      </div>

      <div class="event-card">
        <div style="font-weight:700;font-size:14px">🧪 Dữ liệu mẫu & Khởi tạo lại</div>
        <div class="form-row">
          <button class="btn soft sm" data-action="load-sample">✨ Nạp dữ liệu mẫu</button>
          <button class="btn danger sm" data-action="reset-all">${icon('trash', 15)} Xóa toàn bộ</button>
        </div>
      </div>

      <div class="event-card">
        <div class="row-between">
          <div>
            <div style="font-weight:700;font-size:14.5px">Phiên bản ứng dụng: v1.3.1</div>
            <div class="muted">Tự nhảy tháng khi lưu hóa đơn • Nút nhảy tháng có dữ liệu</div>
          </div>
          <button class="btn xs primary" data-action="check-app-update">🔄 Cập nhật</button>
        </div>
      </div>
    </div>
  `;
}

function renderCategoryAddForm() {
  return `
    <form id="form-category-add">
      <div class="form-group">
        <label class="form-label">Tên danh mục *</label>
        <input name="name" class="input" required placeholder="VD: Cà phê, Nuôi mèo, Thể thao..." autofocus />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Loại</label>
          <select name="type" class="input">
            <option value="expense">Chi tiêu</option>
            <option value="income">Thu nhập</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Icon (emoji)</label>
          <input name="icon" class="input" value="🏷️" maxlength="4" />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Màu sắc</label>
        <input type="color" name="color" class="input" style="height:44px;padding:4px" value="#0f766e" />
      </div>
      <button type="submit" class="btn primary full mt-8">Thêm danh mục</button>
    </form>
  `;
}

function renderScanReceiptModal(ctx, modal) {
  const { store } = ctx;
  const apiKey = getSavedApiKey();

  // Step 1: API Key Onboarding (shown if key not configured or user clicked "Đổi API Key")
  if (!apiKey || modal.step === 'setup-key') {
    return `
      <div class="event-card">
        <div style="font-weight:700;font-size:14.5px">🔑 Thiết lập Gemini API Key miễn phí (1 lần duy nhất)</div>
        <ol class="muted" style="margin:6px 0 10px;padding-left:18px;line-height:1.6">
          <li>Bấm nút mở <strong>Google AI Studio</strong> bên dưới và đăng nhập Gmail.</li>
          <li>Bấm <strong>Create API key</strong> rồi copy mã bắt đầu bằng <code>AIza...</code></li>
          <li>Dán vào ô dưới đây (chỉ lưu riêng tư trên điện thoại của bạn).</li>
        </ol>
        <a class="btn soft sm full" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="margin-bottom:10px">
          Mở Google AI Studio lấy API Key miễn phí ↗
        </a>
        <form id="form-scan-apikey">
          <div class="form-group">
            <label class="form-label">Gemini API Key *</label>
            <input type="password" name="apiKey" class="input" required placeholder="Dán mã AIza... vào đây" value="${escapeHTML(apiKey)}" autocomplete="off" />
          </div>
          <div class="form-group">
            <label class="form-label">Model nhận diện</label>
            <select name="model" class="input">
              ${SUPPORTED_GEMINI_MODELS.map(
                (m) => `<option value="${escapeHTML(m.id)}" ${getSavedModel() === m.id ? 'selected' : ''}>${escapeHTML(m.label)}</option>`
              ).join('')}
            </select>
          </div>
          <button type="submit" class="btn primary full">Lưu Key & Bắt đầu quét</button>
        </form>
      </div>
    `;
  }

  // Step 2: Loading / Analyzing receipt photo
  if (modal.step === 'scanning') {
    return `
      <div class="scan-loading">
        ${modal.previewUrl ? `<img src="${modal.previewUrl}" class="scan-thumb" style="width:96px;height:124px" alt="Ảnh hóa đơn" />` : ''}
        <div class="spinner"></div>
        <div style="font-weight:700;font-size:15px">Đang đọc hóa đơn bằng Gemini AI...</div>
        <div class="muted">${escapeHTML(modal.statusText || 'Tự động tách tên món, số tiền và phân loại danh mục (2–4 giây)')}</div>
      </div>
    `;
  }

  // Step 3: Interactive Preview & 3-Mode Save Editor
  if (modal.step === 'preview' && modal.scan) {
    const scan = modal.scan;
    const mode = modal.saveMode || 'group_category'; // 'split' | 'group_category' | 'single'
    const cats = store.getSelectableCategories(scan.transactionType);
    const lunar = solarISOToLunar(scan.date || todayISO());
    const checkedItems = scan.items.filter((i) => i.checked && i.amount > 0);
    const selectedTotal = checkedItems.reduce((s, i) => s + i.amount, 0);
    const plannedTxs = buildTransactionsFromScan(scan, mode);
    const diff = scan.printedTotal > 0 ? selectedTotal - scan.printedTotal : 0;

    // Upcoming user events for optional event linking
    const today = todayISO();
    const nearOccs = getOccurrencesInRange(store.state.calendarEvents, addDaysISO(today, -7), addDaysISO(today, 30), {
      includeDefaultHolidays: false,
      referenceISO: today,
    });

    const summaryPreview =
      mode === 'group_category'
        ? plannedTxs
            .map((t) => `${store.getCategory(t.categoryId).icon} ${store.getCategory(t.categoryId).name}: ${formatVND(t.amount, { compact: true })}`)
            .join(' • ')
        : mode === 'split'
        ? `Sẽ tạo ${plannedTxs.length} giao dịch riêng lẻ (mỗi món 1 dòng)`
        : `Sẽ lưu thành 1 giao dịch tổng ${formatVND(selectedTotal)}`;

    return `
      <div class="scan-thumb-bar">
        ${modal.previewUrl ? `<img src="${modal.previewUrl}" class="scan-thumb" alt="Ảnh hóa đơn" />` : ''}
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:14px">${escapeHTML(scan.merchant || 'Hóa đơn vừa quét')}</div>
          <div class="muted num">Tổng trên bill: <strong>${formatVND(scan.printedTotal)}</strong> • ${scan.items.length} mục</div>
          <div class="row-gap mt-8">
            <button type="button" class="btn xs soft" data-action="scan-retake">Chụp lại</button>
          </div>
        </div>
      </div>

      ${
        Math.abs(diff) >= 1000
          ? `<div class="scan-warn-pill num">⚠️ Tổng các mục đang chọn (${formatVND(selectedTotal)}) lệch ${formatVND(Math.abs(diff))} so với tổng in trên bill (${formatVND(scan.printedTotal)}). Bạn có thể sửa nhanh bên dưới.</div>`
          : ''
      }

      ${
        scan.date && scan.date.slice(0, 7) !== today.slice(0, 7)
          ? `
            <div class="scan-warn-pill row-between">
              <span>📅 Hóa đơn ghi ngày <strong>${escapeHTML(scan.date)}</strong> (khác tháng hiện tại)</span>
              <button type="button" class="btn xs soft" data-action="scan-use-today">Dùng hôm nay</button>
            </div>
          `
          : ''
      }

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Cửa hàng / Nơi mua</label>
          <input type="text" class="input scan-item-input" data-scan-field="merchant" value="${escapeHTML(scan.merchant)}" placeholder="WinMart, Quán phở..." />
        </div>
        <div class="form-group">
          <label class="form-label">Ngày (${formatLunarFull(lunar, false)})</label>
          <input type="date" class="input scan-item-input" data-scan-field="date" value="${escapeHTML(scan.date)}" />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Cách lưu vào sổ chi tiêu</label>
        <div class="segmented">
          <button type="button" class="${mode === 'split' ? 'active' : ''}" data-action="scan-mode" data-val="split">Từng mục</button>
          <button type="button" class="${mode === 'group_category' ? 'active' : ''}" data-action="scan-mode" data-val="group_category">Gom danh mục</button>
          <button type="button" class="${mode === 'single' ? 'active' : ''}" data-action="scan-mode" data-val="single">1 giao dịch</button>
        </div>
      </div>

      ${plannedTxs.length > 0 ? `<div class="scan-summary-pill">${escapeHTML(summaryPreview)}</div>` : ''}

      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px">
        ${scan.items
          .map(
            (item, idx) => `
              <div class="scan-item-card ${item.checked ? '' : 'unchecked'}">
                <div class="scan-item-top">
                  <input type="checkbox" data-scan-item-check="${idx}" ${item.checked ? 'checked' : ''} />
                  <input type="text" class="input scan-item-input" style="flex:1" data-scan-item-name="${idx}" value="${escapeHTML(item.name)}" placeholder="Tên món" />
                  <button type="button" class="icon-btn ghost" data-action="scan-del-item" data-idx="${idx}" title="Xóa dòng">${icon('x', 18)}</button>
                </div>
                <div class="form-row">
                  <input type="text" class="input scan-item-input num" data-scan-item-amount="${idx}" value="${item.amount}" placeholder="Số tiền (50k)" />
                  <select class="input scan-item-input" data-scan-item-cat="${idx}">
                    ${cats
                      .map(
                        (c) => `<option value="${escapeHTML(c.id)}" ${c.id === item.categoryId ? 'selected' : ''}>${c.icon} ${escapeHTML(c.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>
              </div>
            `
          )
          .join('')}
      </div>

      <button type="button" class="btn xs soft full" data-action="scan-add-item" style="margin-bottom:12px">+ Thêm mục thủ công</button>

      ${
        nearOccs.length > 0
          ? `
            <div class="form-group">
              <label class="form-label">Gắn tất cả với Dịp Lễ / Giỗ (tùy chọn)</label>
              <select id="scan-event-link" class="input">
                <option value="">— Không gắn sự kiện —</option>
                ${nearOccs
                  .map(
                    (o) => `<option value="${escapeHTML(`${o.event.id}|${o.occurrenceKey}`)}">🕯️ ${escapeHTML(o.event.title)} (${formatLunarFull(o.lunar, false)})</option>`
                  )
                  .join('')}
              </select>
            </div>
          `
          : ''
      }

      <button type="button" class="btn primary full" data-action="scan-commit" ${plannedTxs.length === 0 ? 'disabled' : ''}>
        Lưu ${plannedTxs.length} giao dịch (${formatVND(selectedTotal)})
      </button>
    `;
  }

  // Default Step: Capture or Pick Receipt Photo
  return `
    <div style="display:flex;flex-direction:column;gap:12px">
      ${
        modal.error
          ? `
            <div class="scan-warn-pill" style="background:var(--expense-soft);color:var(--expense)">
              <div>⚠️ ${escapeHTML(modal.error)}</div>
              ${
                modal.lastCompressed
                  ? `<button type="button" class="btn xs primary full mt-8" data-action="scan-retry-last">🔄 Thử quét lại ảnh vừa chụp</button>`
                  : ''
              }
            </div>
          `
          : ''
      }
      <div class="scan-capture-grid">
        <label class="scan-pick-card primary-pick">
          ${icon('camera', 30)}
          <span>Chụp ảnh hóa đơn</span>
          <span class="muted" style="font-weight:500">Mở camera sau</span>
          <input type="file" id="scan-file-camera" accept="image/*" capture="environment" />
        </label>
        <label class="scan-pick-card">
          ${icon('image', 30)}
          <span>Chọn ảnh có sẵn</span>
          <span class="muted" style="font-weight:500">Bill siêu thị / CK</span>
          <input type="file" id="scan-file-gallery" accept="image/*" />
        </label>
      </div>
      <div class="event-card" style="padding:10px 12px">
        <div class="row-between">
          <span class="muted">Đang dùng: <strong>${escapeHTML(getSavedModel())}</strong></span>
          <button type="button" class="btn xs soft" data-action="scan-change-key">Đổi API Key</button>
        </div>
        <div class="muted" style="font-size:12px">Hỗ trợ hóa đơn siêu thị, bill quán ăn, biên lai viết tay và ảnh chụp chuyển khoản ngân hàng / MoMo.</div>
      </div>
    </div>
  `;
}
