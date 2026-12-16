// js/lunar.js — Vietnamese Lunar Calendar (UTC+7, Ho Ngoc Duc astronomical algorithm)
// Includes Can Chi, leap month support, default VN holidays, and recurring lunar/solar event matcher.

import { toISODate, parseISODate, addDaysISO, daysBetweenISO, pad2 } from './utils.js';

const PI = Math.PI;
const VN_TZ = 7;

export const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
export const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];

function INT(d) {
  return Math.floor(d);
}

export function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  }
  return jd;
}

export function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) {
    a = jd + 32044;
    b = INT((4 * a + 3) / 146097);
    c = a - INT((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  const day = e - INT((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * INT(m / 10);
  const year = b * 100 + d - 4800 + INT(m / 10);
  return { day, month, year };
}

function newMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  let deltat;
  if (T < -11) {
    deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
  } else {
    deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
  }
  return Jd1 + C1 - deltat;
}

function getNewMoonDay(k, timeZone = VN_TZ) {
  return INT(newMoon(k) + 0.5 + timeZone / 24);
}

function sunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - PI * 2 * INT(L / (PI * 2));
  return L;
}

function getSunLongitude(dayNumber, timeZone = VN_TZ) {
  return INT((sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
}

function getLunarMonth11(yy, timeZone = VN_TZ) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  if (getSunLongitude(nm, timeZone) >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11, timeZone = VN_TZ) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export function getCanChiYear(lunarYear) {
  const can = CAN[(lunarYear + 6) % 10];
  const chi = CHI[(lunarYear + 8) % 12];
  return `${can} ${chi}`;
}

export function getCanChiDay(jdn) {
  const can = CAN[(jdn + 9) % 10];
  const chi = CHI[(jdn + 1) % 12];
  return `${can} ${chi}`;
}

const solarToLunarCache = new Map();

export function solarToLunar(dd, mm, yy, timeZone = VN_TZ) {
  const key = `${yy}-${mm}-${dd}`;
  if (timeZone === VN_TZ && solarToLunarCache.has(key)) {
    return solarToLunarCache.get(key);
  }
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let isLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        isLeap = true;
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth -= 12;
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1;
  }
  const res = {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeap,
    yearCanChi: getCanChiYear(lunarYear),
    dayCanChi: getCanChiDay(dayNumber),
    jdn: dayNumber,
  };
  if (timeZone === VN_TZ) {
    solarToLunarCache.set(key, res);
  }
  return res;
}

export function solarISOToLunar(iso) {
  const { year, month, day } = parseISODate(iso);
  return solarToLunar(day, month, year);
}

/**
 * Convert a Vietnamese Lunar date to Solar date.
 * Automatically handles 29-day short lunar months when day=30 is requested (clampedFrom30=true).
 */
export function lunarToSolar(lunarDay, lunarMonth, lunarYear, isLeap = false, timeZone = VN_TZ) {
  let a11, b11;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  let actualLeap = false;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (isLeap && lunarMonth === leapMonth) {
      off = leapOff;
      actualLeap = true;
    } else if (isLeap && lunarMonth !== leapMonth) {
      return null;
    } else if (off >= leapOff) {
      off += 1;
    }
  } else if (isLeap) {
    return null;
  }

  const monthStart = getNewMoonDay(k + off, timeZone);
  const nextMonthStart = getNewMoonDay(k + off + 1, timeZone);
  const monthLength = nextMonthStart - monthStart; // 29 or 30
  let clampedFrom30 = false;
  let effectiveDay = lunarDay;
  if (lunarDay > monthLength) {
    effectiveDay = monthLength;
    clampedFrom30 = true;
  }
  const jd = monthStart + effectiveDay - 1;
  const solar = jdToDate(jd);
  return {
    ...solar,
    iso: toISODate(solar.year, solar.month, solar.day),
    monthLength,
    isLeap: actualLeap,
    clampedFrom30,
  };
}

export function formatLunarShort(lunar) {
  if (lunar.day === 1) {
    return `${lunar.day}/${lunar.month}${lunar.isLeap ? 'N' : ''}`;
  }
  return String(lunar.day);
}

export function formatLunarFull(lunar, withCanChi = true) {
  const leapTxt = lunar.isLeap ? ' (nhuận)' : '';
  const base = `${pad2(lunar.day)}/${pad2(lunar.month)}${leapTxt}`;
  return withCanChi ? `${base} năm ${lunar.yearCanChi}` : `${base} ÂL`;
}

// Built-in Vietnamese Solar & Lunar Holidays
export const DEFAULT_VN_HOLIDAYS = [
  // Lunar holidays
  { id: 'hol_tet_1', title: 'Mùng 1 Tết Nguyên Đán', kind: 'holiday', calendarType: 'lunar', day: 1, month: 1, repeat: 'yearly_lunar', remindBeforeDays: 7, isDefaultHoliday: true },
  { id: 'hol_tet_2', title: 'Mùng 2 Tết Nguyên Đán', kind: 'holiday', calendarType: 'lunar', day: 2, month: 1, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_tet_3', title: 'Mùng 3 Tết Nguyên Đán', kind: 'holiday', calendarType: 'lunar', day: 3, month: 1, repeat: 'yearly_lunar', remindBeforeDays: 1, isDefaultHoliday: true },
  { id: 'hol_ram_thang_gieng', title: 'Rằm tháng Giêng (Tết Nguyên Tiêu)', kind: 'holiday', calendarType: 'lunar', day: 15, month: 1, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_gio_to', title: 'Giỗ Tổ Hùng Vương', kind: 'holiday', calendarType: 'lunar', day: 10, month: 3, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_phat_dan', title: 'Lễ Phật Đản', kind: 'holiday', calendarType: 'lunar', day: 15, month: 4, repeat: 'yearly_lunar', remindBeforeDays: 1, isDefaultHoliday: true },
  { id: 'hol_doan_ngo', title: 'Tết Đoan Ngọ', kind: 'holiday', calendarType: 'lunar', day: 5, month: 5, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_vu_lan', title: 'Lễ Vu Lan (Rằm tháng 7)', kind: 'holiday', calendarType: 'lunar', day: 15, month: 7, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_trung_thu', title: 'Tết Trung Thu', kind: 'holiday', calendarType: 'lunar', day: 15, month: 8, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_ong_tao', title: 'Ông Công Ông Táo', kind: 'holiday', calendarType: 'lunar', day: 23, month: 12, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_giao_thua', title: 'Tất niên / Giao thừa', kind: 'holiday', calendarType: 'lunar', day: 30, month: 12, repeat: 'yearly_lunar', remindBeforeDays: 3, isDefaultHoliday: true },
  // Solar holidays
  { id: 'hol_ny', title: 'Tết Dương lịch', kind: 'holiday', calendarType: 'solar', day: 1, month: 1, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_valentine', title: 'Lễ Tình nhân (14/2)', kind: 'holiday', calendarType: 'solar', day: 14, month: 2, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_8_3', title: 'Quốc tế Phụ nữ (8/3)', kind: 'holiday', calendarType: 'solar', day: 8, month: 3, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_30_4', title: 'Giải phóng miền Nam (30/4)', kind: 'holiday', calendarType: 'solar', day: 30, month: 4, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_1_5', title: 'Quốc tế Lao động (1/5)', kind: 'holiday', calendarType: 'solar', day: 1, month: 5, repeat: 'yearly_solar', remindBeforeDays: 1, isDefaultHoliday: true },
  { id: 'hol_1_6', title: 'Quốc tế Thiếu nhi (1/6)', kind: 'holiday', calendarType: 'solar', day: 1, month: 6, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_2_9', title: 'Quốc khánh (2/9)', kind: 'holiday', calendarType: 'solar', day: 2, month: 9, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_20_10', title: 'Phụ nữ Việt Nam (20/10)', kind: 'holiday', calendarType: 'solar', day: 20, month: 10, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_20_11', title: 'Nhà giáo Việt Nam (20/11)', kind: 'holiday', calendarType: 'solar', day: 20, month: 11, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
  { id: 'hol_xmas', title: 'Lễ Giáng sinh (Noel)', kind: 'holiday', calendarType: 'solar', day: 25, month: 12, repeat: 'yearly_solar', remindBeforeDays: 3, isDefaultHoliday: true },
];

/**
 * Check if a single event occurs on a specific solar ISO date.
 * Returns { occurrenceKey, clampedFrom30 } or null.
 */
export function matchEventOnDate(event, iso, lunar) {
  const s = parseISODate(iso);
  const l = lunar || solarToLunar(s.day, s.month, s.year);

  if (event.repeat === 'none') {
    if (event.calendarType === 'solar') {
      if (s.year === event.year && s.month === event.month && s.day === event.day) {
        return { occurrenceKey: `${s.year}`, clampedFrom30: false };
      }
      return null;
    } else {
      const target = lunarToSolar(event.day, event.month, event.year, !!event.isLeapMonth);
      if (target && target.iso === iso) {
        return { occurrenceKey: `${event.year}${event.isLeapMonth ? 'L' : ''}`, clampedFrom30: target.clampedFrom30 };
      }
      return null;
    }
  }

  if (event.repeat === 'yearly_solar') {
    // Handle Feb 29 on non-leap years -> Feb 28
    const maxDay = new Date(s.year, event.month, 0).getDate();
    const effDay = Math.min(event.day, maxDay);
    if (s.month === event.month && s.day === effDay) {
      return { occurrenceKey: `${s.year}`, clampedFrom30: false };
    }
    return null;
  }

  if (event.repeat === 'yearly_lunar') {
    // Default to regular (non-leap) month so annual anniversaries don't fire twice in leap years
    if (l.isLeap || l.month !== event.month) return null;
    if (l.day === event.day) {
      return { occurrenceKey: `${l.year}`, clampedFrom30: false };
    }
    // Day 30 clamped to 29 in 29-day short lunar months
    if (event.day === 30 && l.day === 29) {
      const nextSolar = addDaysISO(iso, 1);
      const nextLunar = solarISOToLunar(nextSolar);
      if (nextLunar.day === 1) {
        return { occurrenceKey: `${l.year}`, clampedFrom30: true };
      }
    }
    return null;
  }

  if (event.repeat === 'monthly_lunar') {
    if (l.day === event.day) {
      return { occurrenceKey: `${l.year}-${pad2(l.month)}${l.isLeap ? 'L' : ''}`, clampedFrom30: false };
    }
    if (event.day === 30 && l.day === 29) {
      const nextSolar = addDaysISO(iso, 1);
      const nextLunar = solarISOToLunar(nextSolar);
      if (nextLunar.day === 1) {
        return { occurrenceKey: `${l.year}-${pad2(l.month)}${l.isLeap ? 'L' : ''}`, clampedFrom30: true };
      }
    }
    return null;
  }

  return null;
}

/**
 * Get all event occurrences across a solar date range [startISO, endISO] inclusive.
 */
export function getOccurrencesInRange(userEvents, startISO, endISO, { includeDefaultHolidays = true, referenceISO = startISO } = {}) {
  const pool = includeDefaultHolidays ? [...userEvents, ...DEFAULT_VN_HOLIDAYS] : [...userEvents];
  const totalDays = daysBetweenISO(startISO, endISO);
  if (totalDays < 0 || totalDays > 400) return [];

  const results = [];
  for (let i = 0; i <= totalDays; i++) {
    const iso = addDaysISO(startISO, i);
    const lunar = solarISOToLunar(iso);
    for (const ev of pool) {
      const match = matchEventOnDate(ev, iso, lunar);
      if (match) {
        results.push({
          event: ev,
          iso,
          lunar,
          daysUntil: daysBetweenISO(referenceISO, iso),
          occurrenceKey: match.occurrenceKey,
          clampedFrom30: match.clampedFrom30,
          isDefaultHoliday: !!ev.isDefaultHoliday,
        });
      }
    }
  }
  return results;
}
