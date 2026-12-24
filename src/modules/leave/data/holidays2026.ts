import type { HolidayItem, HolidayListYear } from '../types.ts';

const MANDATORY_2026: Array<[string, string]> = [
  ['2026-01-01', 'New Year'],
  ['2026-01-26', 'Republic Day'],
  ['2026-03-03', 'Holi'],
  ['2026-05-01', 'Maharashtra Day'],
  ['2026-05-27', 'Eid Al-Adha / Bakri Id'],
  ['2026-08-15', 'Independence Day'],
  ['2026-09-14', 'Ganesh Chaturthi'],
  ['2026-10-02', 'Mahatma Gandhi Jayanti'],
  ['2026-11-09', 'Diwali - Laxmi Puja'],
  ['2026-11-10', 'Diwali - Laxmi Puja'],
  ['2026-12-25', 'Christmas'],
];

const OPTIONAL_2026: Array<[string, string]> = [
  ['2026-01-14', 'Pongal / Makar Sankranti'],
  ['2026-02-15', 'Mahashivratri'],
  ['2026-02-19', 'Chhatrapati Shivaji Maharaj Jayanti'],
  ['2026-03-26', 'Ram Navami'],
  ['2026-03-31', 'Idul Fitr / Ramzan Id'],
  ['2026-04-03', 'Good Friday'],
  ['2026-04-14', 'Ambedkar Jayanti'],
  ['2026-06-26', 'Muharram'],
  ['2026-09-04', 'Janmashtami'],
  ['2026-10-20', 'Dussehra'],
  ['2026-11-10', 'Diwali - Bali Pratipada'],
  ['2026-11-24', 'Guru Nanak Jayanti'],
];

export const HOLIDAYS_2026_ITEMS: HolidayItem[] = [
  ...MANDATORY_2026.map(([date, name], i) => ({
    id: `hol-2026-m-${i + 1}`,
    date,
    name,
    kind: 'mandatory' as const,
  })),
  ...OPTIONAL_2026.map(([date, name], i) => ({
    id: `hol-2026-o-${i + 1}`,
    date,
    name,
    kind: 'optional' as const,
  })),
];

export const INITIAL_HOLIDAY_LISTS: HolidayListYear[] = [
  {
    year: 2026,
    holidays: HOLIDAYS_2026_ITEMS,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];
