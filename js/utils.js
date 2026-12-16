// js/utils.js — Shared formatting, Vietnamese shorthand amount parser, date & export helpers

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHTML(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Parse Vietnamese currency shorthand into integer VND.
 * Examples:
 *  "50k" -> 50000
 *  "1.5tr" / "1,5tr" / "1.5m" -> 1500000
 *  "50.000" / "50000" -> 50000
 *  "250,5k" -> 250500
 *  "-10k" / "abc" / "" -> 0
 */
export function parseAmountInput(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }
  if (raw == null) return 0;
  const cleaned = String(raw).trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned || cleaned.startsWith('-')) return 0;

  // Match number + optional Vietnamese unit suffix
  const unitMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)(k|ng|nghin|nghìn|tr|trieu|triệu|m|ty|tỷ|b)$/);
  if (unitMatch) {
    const num = parseFloat(unitMatch[1].replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return 0;
    const unit = unitMatch[2];
    if (unit === 'k' || unit === 'ng' || unit === 'nghin' || unit === 'nghìn') {
      return Math.round(num * 1000);
    }
    if (unit === 'tr' || unit === 'trieu' || unit === 'triệu' || unit === 'm') {
      return Math.round(num * 1000000);
    }
    if (unit === 'ty' || unit === 'tỷ' || unit === 'b') {
      return Math.round(num * 1000000000);
    }
  }

  // Strip currency symbols and thousand separators
  const stripped = cleaned.replace(/(vnd|đ|d)$/g, '').replace(/[.,_]/g, '');
  if (!/^\d+$/.test(stripped)) return 0;
  const val = parseInt(stripped, 10);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function formatVND(amount, opts = {}) {
  const { signed = false, compact = false, showSymbol = true } = opts;
  const num = Math.round(Number(amount) || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : (signed && num > 0 ? '+' : '');

  if (compact) {
    if (abs >= 1_000_000_000) {
      const v = (abs / 1_000_000_000).toFixed(abs % 1_000_000_000 === 0 ? 0 : 1).replace('.', ',');
      return `${sign}${v}tỷ`;
    }
    if (abs >= 1_000_000) {
      const decimals = abs % 1_000_000 === 0 ? 0 : (abs % 100_000 === 0 ? 1 : 2);
      const v = (abs / 1_000_000).toFixed(decimals).replace(/\.?0+$/, '').replace('.', ',');
      return `${sign}${v}tr`;
    }
    if (abs >= 1_000) {
      const decimals = abs % 1_000 === 0 ? 0 : 1;
      const v = (abs / 1_000).toFixed(decimals).replace(/\.0$/, '').replace('.', ',');
      return `${sign}${v}k`;
    }
    return `${sign}${abs}${showSymbol ? '₫' : ''}`;
  }

  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${formatted}${showSymbol ? ' ₫' : ''}`;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toISODate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function todayISO() {
  const d = new Date();
  return toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function parseISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function addDaysISO(iso, days) {
  const { year, month, day } = parseISODate(iso);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function daysBetweenISO(fromISO, toISO) {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  const tA = Date.UTC(a.year, a.month - 1, a.day);
  const tB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((tB - tA) / 86400000);
}

export function getMonthKey(iso) {
  return String(iso).slice(0, 7);
}

export function shiftMonthKey(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
}

export function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

export function getWeekdayIndexMon0(iso) {
  // 0 = Monday .. 6 = Sunday
  const { year, month, day } = parseISODate(iso);
  const w = new Date(year, month - 1, day).getDay();
  return (w + 6) % 7;
}

const WEEKDAYS_VN = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function getWeekdayVN(iso, short = false) {
  const { year, month, day } = parseISODate(iso);
  const w = new Date(year, month - 1, day).getDay();
  return short ? WEEKDAYS_SHORT[w] : WEEKDAYS_VN[w];
}

export function formatDateVN(iso, withYear = true) {
  const { year, month, day } = parseISODate(iso);
  return withYear ? `${pad2(day)}/${pad2(month)}/${year}` : `${pad2(day)}/${pad2(month)}`;
}

export function formatMonthTitleVN(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `Tháng ${m}/${y}`;
}

export function getWeekBoundsISO(anchorISO) {
  const offset = getWeekdayIndexMon0(anchorISO);
  const start = addDaysISO(anchorISO, -offset);
  const end = addDaysISO(start, 6);
  return { start, end };
}

export function downloadBlob(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generate a standard .ics calendar file for an occurrence so the user can add it
 * to iOS Apple Calendar / Google Calendar for native background alerts.
 */
export function generateICS(title, isoDate, description = '', remindBeforeDays = 1) {
  const compactDate = isoDate.replace(/-/g, '');
  const nextDate = addDaysISO(isoDate, 1).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SoChiTieu//VN Lunar Calendar//VI',
    'BEGIN:VEVENT',
    `UID:${uid('ics')}@sochitieu.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate}`,
    `DTEND;VALUE=DATE:${nextDate}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(description)}`,
  ];
  if (remindBeforeDays >= 0) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(title)}`,
      `TRIGGER:-P${Math.max(0, remindBeforeDays)}DT0H0M0S`,
      'END:VALARM'
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}
