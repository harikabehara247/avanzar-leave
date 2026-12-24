import {
  getWeekdayOccurrenceInMonth,
  isSecondOrFourthSaturday,
  isSunday,
  listDatesInRange,
  toMonthKey,
} from '../../../core/dateUtils.ts';
import type { DayEvaluation, HolidayItem, HolidayListYear, LeaveDuration } from '../types.ts';

export function buildHolidayMaps(holidayLists: HolidayListYear[]): {
  mandatoryByDate: Map<string, HolidayItem>;
  optionalByDate: Map<string, HolidayItem>;
  availableYears: Set<number>;
} {
  const mandatoryByDate = new Map<string, HolidayItem>();
  const optionalByDate = new Map<string, HolidayItem>();
  const availableYears = new Set<number>();

  for (const list of holidayLists) {
    availableYears.add(list.year);
    for (const item of list.holidays) {
      if (item.kind === 'mandatory') {
        mandatoryByDate.set(item.date, item);
      } else {
        optionalByDate.set(item.date, item);
      }
    }
  }

  return { mandatoryByDate, optionalByDate, availableYears };
}

export function getDayOffReason(
  dateStr: string,
  mandatoryByDate: Map<string, HolidayItem>,
): { isOff: boolean; reason?: 'sunday' | 'second_saturday' | 'fourth_saturday' | 'mandatory_holiday'; label?: string } {
  if (isSunday(dateStr)) {
    return { isOff: true, reason: 'sunday', label: 'Sunday' };
  }
  if (isSecondOrFourthSaturday(dateStr)) {
    const occ = getWeekdayOccurrenceInMonth(dateStr);
    return {
      isOff: true,
      reason: occ === 2 ? 'second_saturday' : 'fourth_saturday',
      label: occ === 2 ? '2nd Saturday' : '4th Saturday',
    };
  }
  const mandatory = mandatoryByDate.get(dateStr);
  if (mandatory) {
    return { isOff: true, reason: 'mandatory_holiday', label: `Holiday: ${mandatory.name}` };
  }
  return { isOff: false };
}

export function isWorkingDay(dateStr: string, holidayLists: HolidayListYear[]): boolean {
  const { mandatoryByDate } = buildHolidayMaps(holidayLists);
  return !getDayOffReason(dateStr, mandatoryByDate).isOff;
}

export function describeSkippedReason(
  reason: DayEvaluation['skippedReason'],
  holidayName?: string,
): string {
  switch (reason) {
    case 'sunday':
      return 'Sunday';
    case 'second_saturday':
      return '2nd Saturday';
    case 'fourth_saturday':
      return '4th Saturday';
    case 'mandatory_holiday':
      return holidayName ? `Mandatory holiday (${holidayName})` : 'Mandatory holiday';
    case 'before_joining':
      return 'Before joining date';
    case 'not_optional_holiday':
      return 'Not an optional holiday';
    default:
      return 'Non-working day';
  }
}

export function evaluateDateRange(params: {
  startDate: string;
  endDate: string;
  duration: LeaveDuration;
  joiningDate: string;
  holidayLists: HolidayListYear[];
}): {
  evaluations: DayEvaluation[];
  countedDays: number;
  daysByMonth: Record<string, number>;
  skippedDays: Array<{ date: string; reason: string }>;
  missingHolidayYears: number[];
} {
  const { startDate, endDate, duration, joiningDate, holidayLists } = params;
  const { mandatoryByDate, availableYears } = buildHolidayMaps(holidayLists);
  const dates = listDatesInRange(startDate, endDate);
  const isHalf = duration === 'first_half' || duration === 'second_half';

  const evaluations: DayEvaluation[] = [];
  const daysByMonth: Record<string, number> = {};
  const skippedDays: Array<{ date: string; reason: string }> = [];
  const missingYearSet = new Set<number>();
  let countedDays = 0;

  for (const date of dates) {
    const year = Number(date.slice(0, 4));
    if (!availableYears.has(year)) {
      missingYearSet.add(year);
    }

    if (date < joiningDate) {
      evaluations.push({
        date,
        isWorkingDay: false,
        countedAs: 0,
        skippedReason: 'before_joining',
      });
      skippedDays.push({ date, reason: 'Before joining date' });
      continue;
    }

    const off = getDayOffReason(date, mandatoryByDate);
    if (off.isOff) {
      const mandatory = mandatoryByDate.get(date);
      evaluations.push({
        date,
        isWorkingDay: false,
        countedAs: 0,
        skippedReason: off.reason,
        holidayName: mandatory?.name,
      });
      skippedDays.push({
        date,
        reason: describeSkippedReason(off.reason, mandatory?.name),
      });
      continue;
    }

    const value = isHalf ? 0.5 : 1;
    evaluations.push({
      date,
      isWorkingDay: true,
      countedAs: value,
    });
    countedDays += value;
    const mk = toMonthKey(date);
    daysByMonth[mk] = (daysByMonth[mk] ?? 0) + value;
  }

  return {
    evaluations,
    countedDays: Math.round(countedDays * 100) / 100,
    daysByMonth,
    skippedDays,
    missingHolidayYears: Array.from(missingYearSet).sort((a, b) => a - b),
  };
}

/**
 * Checks whether an optional holiday date can be selected (must exist as optional
 * and must not already be a Sunday, 2nd/4th Saturday, or mandatory holiday).
 */
export function isSelectableOptionalHoliday(
  dateStr: string,
  holidayLists: HolidayListYear[],
): { selectable: boolean; reason?: string; holiday?: HolidayItem } {
  const { mandatoryByDate, optionalByDate } = buildHolidayMaps(holidayLists);
  const optional = optionalByDate.get(dateStr);
  if (!optional) {
    return { selectable: false, reason: 'Selected date is not on the optional holiday list.' };
  }
  const off = getDayOffReason(dateStr, mandatoryByDate);
  if (off.isOff) {
    return {
      selectable: false,
      reason: `Already a non-working day (${off.label}). Choose another optional holiday.`,
      holiday: optional,
    };
  }
  return { selectable: true, holiday: optional };
}

export function getUpcomingHolidays(
  holidayLists: HolidayListYear[],
  fromDate: string,
  limit = 5,
): HolidayItem[] {
  const items: HolidayItem[] = [];
  for (const list of holidayLists) {
    for (const h of list.holidays) {
      if (h.kind === 'mandatory' && h.date >= fromDate) {
        items.push(h);
      }
    }
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return items.slice(0, limit);
}
