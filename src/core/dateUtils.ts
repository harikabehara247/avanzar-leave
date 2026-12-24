/**
 * Pure calendar utilities using YYYY-MM-DD strings to avoid timezone bugs.
 * "Today" is always resolved in Asia/Kolkata (IST).
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const MONTH_NAMES_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getTodayIST(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getNowISTIso(): string {
  return new Date().toISOString();
}

export function getCurrentTimeIST(): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(new Date());
}

export function getGreetingIST(): string {
  const hour = Number(getCurrentTimeIST().slice(0, 2));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function calcHoursBetween(startHHMM: string, endHHMM: string): number {
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
    return 0;
  }
  const diffMin = eh * 60 + em - (sh * 60 + sm);
  return diffMin > 0 ? Math.round((diffMin / 60) * 10) / 10 : 0;
}

export function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const { year, month, day } = parseDate(dateStr);
  if (month < 1 || month > 12) return false;
  const maxDay = getDaysInMonth(year, month);
  return day >= 1 && day <= maxDay;
}

export function isValidMonthKey(monthKey: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return false;
  const [y, m] = monthKey.split('-').map(Number);
  return y >= 2000 && y <= 2100 && m >= 1 && m <= 12;
}

export function parseDate(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function toMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y, month: m };
}

export function formatMonthKey(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
export function getDayOfWeek(dateStr: string): number {
  const { year, month, day } = parseDate(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Returns 1..5 for the occurrence of that weekday within the month. */
export function getWeekdayOccurrenceInMonth(dateStr: string): number {
  const { day } = parseDate(dateStr);
  return Math.floor((day - 1) / 7) + 1;
}

export function isSunday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 0;
}

export function isSaturday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 6;
}

export function isSecondOrFourthSaturday(dateStr: string): boolean {
  if (!isSaturday(dateStr)) return false;
  const occ = getWeekdayOccurrenceInMonth(dateStr);
  return occ === 2 || occ === 4;
}

export function addDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDate(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return formatDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonths(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return formatMonthKey(nextYear, nextMonth);
}

export function compareDates(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function compareMonths(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function listDatesInRange(startDate: string, endDate: string): string[] {
  if (startDate > endDate) return [];
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
    if (dates.length > 750) break; // safety guard
  }
  return dates;
}

export function listMonthsInRange(startMonth: string, endMonth: string): string[] {
  if (startMonth > endMonth) return [];
  const months: string[] = [];
  let cursor = startMonth;
  while (cursor <= endMonth) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
    if (months.length > 240) break;
  }
  return months;
}

export function getMonthDates(monthKey: string): string[] {
  const { year, month } = parseMonthKey(monthKey);
  const days = getDaysInMonth(year, month);
  const list: string[] = [];
  for (let d = 1; d <= days; d++) {
    list.push(formatDateParts(year, month, d));
  }
  return list;
}

export const getMonthDays = getMonthDates;
export const shiftMonthKey = addMonths;

export function daysBetween(startDate: string, endDate: string): number {
  const s = parseDate(startDate);
  const e = parseDate(endDate);
  const sMs = Date.UTC(s.year, s.month - 1, s.day);
  const eMs = Date.UTC(e.year, e.month - 1, e.day);
  return Math.round((eMs - sMs) / (24 * 60 * 60 * 1000));
}

export function formatLongDate(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const { year, month, day } = parseDate(dateStr);
  const dow = getDayOfWeek(dateStr);
  return `${DAY_NAMES_SHORT[dow]}, ${day} ${MONTH_NAMES_LONG[month - 1]} ${year}`;
}

export function formatShortDate(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const { year, month, day } = parseDate(dateStr);
  return `${day} ${MONTH_NAMES_SHORT[month - 1]} ${year}`;
}

export function formatDayMonth(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const { month, day } = parseDate(dateStr);
  return `${day} ${MONTH_NAMES_SHORT[month - 1]}`;
}

export function formatDayMonthWeekday(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const { month, day } = parseDate(dateStr);
  const dow = getDayOfWeek(dateStr);
  return `${DAY_NAMES_SHORT[dow]}, ${day} ${MONTH_NAMES_SHORT[month - 1]}`;
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatShortDate(startDate);
  const s = parseDate(startDate);
  const e = parseDate(endDate);
  if (s.year === e.year && s.month === e.month) {
    return `${s.day}–${e.day} ${MONTH_NAMES_SHORT[s.month - 1]} ${s.year}`;
  }
  if (s.year === e.year) {
    return `${s.day} ${MONTH_NAMES_SHORT[s.month - 1]} – ${e.day} ${MONTH_NAMES_SHORT[e.month - 1]} ${s.year}`;
  }
  return `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES_LONG[month - 1]} ${year}`;
}

export function formatMonthShort(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES_SHORT[month - 1]} ${year}`;
}

export function formatDateTimeIST(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

export function getOrdinalLabel(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function roundLeave(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatDaysCount(value: number): string {
  const rounded = roundLeave(value);
  return rounded % 1 === 0 ? `${rounded}` : `${rounded.toFixed(1)}`;
}

export function formatDaysUnit(value: number): string {
  const rounded = roundLeave(value);
  return `${formatDaysCount(rounded)} ${rounded === 1 ? 'day' : 'days'}`;
}

export function getNextMonthFirst(today: string): string {
  const nextMonth = addMonths(toMonthKey(today), 1);
  return `${nextMonth}-01`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
