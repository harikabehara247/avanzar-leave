import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatMonthLabel,
  getMonthDays,
  getTodayIST,
  shiftMonthKey,
  toMonthKey,
} from '../../../core/dateUtils.ts';
import type { DayAttendanceEvaluation } from '../../attendance/attendanceRules.ts';
import { buildHolidayMaps, getDayOffReason } from '../rules/workingDays.ts';
import type { HolidayListYear, LeaveRequest } from '../types.ts';
import { STATUS_COLORS } from '../../../ui/components.tsx';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface CalendarDayInfo {
  date: string;
  isOff: boolean;
  offLabel?: string;
  mandatoryHolidayName?: string;
  optionalHolidayName?: string;
  requests: LeaveRequest[];
  attendance?: DayAttendanceEvaluation;
}

export function MonthCalendarGrid({
  monthKey,
  onChangeMonth,
  holidayLists,
  requests,
  attendanceByDate,
  showAttendance = false,
  selectedDate,
  onSelectDate,
  compact = true,
  mini = false,
  teamCountByDate,
}: {
  monthKey: string;
  onChangeMonth: (next: string) => void;
  holidayLists: HolidayListYear[];
  requests: LeaveRequest[];
  attendanceByDate?: Map<string, DayAttendanceEvaluation>;
  showAttendance?: boolean;
  selectedDate?: string;
  onSelectDate?: (info: CalendarDayInfo) => void;
  compact?: boolean;
  /** Small dashboard version */
  mini?: boolean;
  teamCountByDate?: Map<string, number>;
}) {
  const today = getTodayIST();
  const days = getMonthDays(monthKey);
  const { mandatoryByDate, optionalByDate } = buildHolidayMaps(holidayLists);

  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6 offset
  const firstDow = new Date(`${days[0]}T00:00:00Z`).getUTCDay();
  const leadingBlanks = (firstDow + 6) % 7;

  const cells: (string | null)[] = [
    ...Array.from({ length: leadingBlanks }).map(() => null),
    ...days,
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const cellHeight = mini ? 'h-9' : compact ? 'h-11 md:h-[48px]' : 'h-12 md:h-[52px]';

  return (
    <div className="space-y-3">
      {/* Header with month switcher + Today */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
            aria-label="Previous month"
            className="w-8 h-8 flex items-center justify-center rounded-[8px] border border-[#E8E5F0] bg-white text-[#5F5875] hover:bg-[#F6F5FA] hover:text-[#1B1530] cursor-pointer portal-transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2.5 text-[14px] font-semibold text-[#1B1530] min-w-[132px] text-center tabular-nums">
            {formatMonthLabel(monthKey)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
            aria-label="Next month"
            className="w-8 h-8 flex items-center justify-center rounded-[8px] border border-[#E8E5F0] bg-white text-[#5F5875] hover:bg-[#F6F5FA] hover:text-[#1B1530] cursor-pointer portal-transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChangeMonth(toMonthKey(today))}
          className="h-8 px-2.5 text-[12px] font-medium rounded-[8px] border border-[#E8E5F0] bg-white text-[#5F5875] hover:text-[#6D1ECC] hover:border-[#CFC4E8] cursor-pointer portal-transition"
        >
          Today
        </button>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className={`text-[11px] font-medium py-0.5 ${wd === 'Sun' ? 'text-[#B42318]' : 'text-[#5F5875]'}`}>
            {wd}
          </div>
        ))}
      </div>

      {/* Compact Rounded Day Cells */}
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((dateStr, idx) => {
          if (!dateStr) {
            return <div key={`blank-${idx}`} className={cellHeight} aria-hidden="true" />;
          }
          const dayNum = Number(dateStr.slice(8, 10));
          const mandatory = mandatoryByDate.get(dateStr);
          const optional = optionalByDate.get(dateStr);
          const off = getDayOffReason(dateStr, mandatoryByDate);
          const dayReqs = requests.filter(
            (r) =>
              (r.status === 'approved' || r.status === 'pending') &&
              r.startDate <= dateStr &&
              r.endDate >= dateStr,
          );
          const approvedReq = dayReqs.find((r) => r.status === 'approved');
          const pendingReq = dayReqs.find((r) => r.status === 'pending');
          const att = showAttendance ? attendanceByDate?.get(dateStr) : undefined;
          const teamCount = teamCountByDate?.get(dateStr) ?? 0;

          const isToday = dateStr === today;
          const isSelected = dateStr === selectedDate;

          // Determine visual fill (single exact palette; half-day fills ONLY half the cell)
          let bg = '#FFFFFF';
          let fg = '#1B1530';
          let badge = '';
          let dashed = false;
          let halfFillStyle: React.CSSProperties | undefined;

          if (mandatory) {
            bg = STATUS_COLORS.holiday.bg;
            fg = STATUS_COLORS.holiday.text;
            badge = 'F';
          } else if (off.isOff) {
            if (showAttendance && att?.status === 'worked_on_day_off') {
              bg = STATUS_COLORS.worked_on_day_off.bg;
              fg = STATUS_COLORS.worked_on_day_off.text;
              badge = 'W';
            } else {
              bg = STATUS_COLORS.day_off.bg;
              fg = STATUS_COLORS.day_off.text;
              badge = mini ? '' : 'O';
            }
          } else if (approvedReq && approvedReq.duration !== 'full') {
            const leaveBg = STATUS_COLORS.on_leave.bg;
            const otherBg =
              showAttendance && att?.attendanceHalfStatus
                ? STATUS_COLORS[att.attendanceHalfStatus].bg
                : '#FFFFFF';
            const isFirst = approvedReq.duration === 'first_half';
            halfFillStyle = {
              background: isFirst
                ? `linear-gradient(135deg, ${leaveBg} 0%, ${leaveBg} 50%, ${otherBg} 50%, ${otherBg} 100%)`
                : `linear-gradient(135deg, ${otherBg} 0%, ${otherBg} 50%, ${leaveBg} 50%, ${leaveBg} 100%)`,
            };
            fg = STATUS_COLORS.on_leave.text;
            badge = 'H';
          } else if (approvedReq) {
            bg = STATUS_COLORS.on_leave.bg;
            fg = STATUS_COLORS.on_leave.text;
            badge = 'V';
          } else if (pendingReq) {
            bg = STATUS_COLORS.pending.bg;
            fg = STATUS_COLORS.pending.text;
            badge = '?';
            dashed = true;
          } else if (showAttendance && att) {
            if (att.status === 'present') {
              bg = STATUS_COLORS.present.bg;
              fg = STATUS_COLORS.present.text;
              badge = 'P';
            } else if (att.status === 'late') {
              bg = STATUS_COLORS.late.bg;
              fg = STATUS_COLORS.late.text;
              badge = 'L';
            } else if (att.status === 'half_day') {
              halfFillStyle = {
                background: `linear-gradient(135deg, ${STATUS_COLORS.half_day.bg} 0%, ${STATUS_COLORS.half_day.bg} 50%, #FFFFFF 50%, #FFFFFF 100%)`,
              };
              fg = STATUS_COLORS.half_day.text;
              badge = 'H';
            } else if (att.status === 'absent') {
              bg = STATUS_COLORS.absent.bg;
              fg = STATUS_COLORS.absent.text;
              badge = 'A';
            } else if (att.status === 'needs_correction') {
              bg = STATUS_COLORS.needs_correction.bg;
              fg = STATUS_COLORS.needs_correction.text;
              badge = '!';
            }
          } else if (teamCount > 0) {
            bg = STATUS_COLORS.on_leave.bg;
            fg = STATUS_COLORS.on_leave.text;
            badge = `${teamCount}`;
          }

          const info: CalendarDayInfo = {
            date: dateStr,
            isOff: off.isOff,
            offLabel: off.label,
            mandatoryHolidayName: mandatory?.name,
            optionalHolidayName: optional?.name,
            requests: dayReqs,
            attendance: att,
          };

          const titleParts = [dateStr];
          if (mandatory) titleParts.push(`Holiday: ${mandatory.name}`);
          else if (off.isOff && off.label) titleParts.push(off.label);
          if (optional) titleParts.push(`Optional: ${optional.name}`);
          if (att) titleParts.push(att.label);
          if (teamCount > 0) titleParts.push(`${teamCount} away`);

          return (
            <button
              key={dateStr}
              type="button"
              title={titleParts.join(' · ')}
              aria-label={titleParts.join(', ')}
              onClick={() => onSelectDate?.(info)}
              style={{
                ...(halfFillStyle ?? { backgroundColor: bg }),
                color: fg,
              }}
              className={`${cellHeight} ${mini ? 'rounded-[8px]' : 'rounded-[10px]'} flex flex-col items-center justify-center relative portal-transition cursor-pointer border ${
                dashed
                  ? 'border-dashed border-[#6D1ECC]'
                  : isSelected
                    ? 'border-[#6D1ECC] ring-2 ring-[#6D1ECC]/25'
                    : isToday
                      ? 'border-[#6D1ECC] ring-1 ring-[#6D1ECC]'
                      : 'border-[#E8E5F0]/80 hover:border-[#C7BFE0]'
              }`}
            >
              <span className="text-[12px] font-semibold leading-none tabular-nums">{dayNum}</span>
              {badge ? (
                <span className="text-[10px] font-semibold leading-none mt-0.5 opacity-90">
                  {badge}
                </span>
              ) : optional ? (
                <span
                  className="w-1.5 h-1.5 rounded-full mt-1 bg-[#2563EB]"
                  aria-label="Optional holiday"
                />
              ) : (
                <span className="h-[10px] mt-1" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {/* Concise Legend (paired with letter/colour) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 border-t border-[#E8E5F0] text-[11px] text-[#5F5875]">
        {showAttendance ? (
          <>
            <LegendItem color={STATUS_COLORS.present.bg} text={STATUS_COLORS.present.text} letter="P" label="Present" />
            <LegendItem color={STATUS_COLORS.absent.bg} text={STATUS_COLORS.absent.text} letter="A" label="Absent" />
            <LegendItem color={STATUS_COLORS.late.bg} text={STATUS_COLORS.late.text} letter="L" label="Late" />
            <LegendItem color={STATUS_COLORS.half_day.bg} text={STATUS_COLORS.half_day.text} letter="H" label="Half day" />
          </>
        ) : null}
        <LegendItem color={STATUS_COLORS.on_leave.bg} text={STATUS_COLORS.on_leave.text} letter="V" label="On leave" />
        {mini ? null : <LegendItem color="#FFFFFF" text="#5B21B6" letter="?" label="Pending" dashed />}
        <LegendItem color={STATUS_COLORS.holiday.bg} text={STATUS_COLORS.holiday.text} letter="F" label="Holiday" />
        <LegendItem color={STATUS_COLORS.day_off.bg} text={STATUS_COLORS.day_off.text} letter="O" label="Weekly off" />
      </div>
    </div>
  );
}

function LegendItem({
  color,
  text,
  letter,
  label,
  dashed,
}: {
  color: string;
  text: string;
  letter: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span
        className={`w-4 h-4 rounded-[4px] inline-flex items-center justify-center text-[9px] font-bold border ${
          dashed ? 'border-dashed border-[#6D1ECC]' : 'border-[#E8E5F0]'
        }`}
        style={{ backgroundColor: color, color: text }}
        aria-hidden="true"
      >
        {letter}
      </span>
      <span>{label}</span>
    </span>
  );
}
