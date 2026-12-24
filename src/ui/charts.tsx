import type React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDaysCount, formatMonthShort } from '../core/dateUtils.ts';
import type { LeaveRequest, LeaveType } from '../modules/leave/types.ts';

/** One colour per leave type, the same in every chart. */
export const LEAVE_TYPE_COLORS: Record<LeaveType, string> = {
  casual: '#6D1ECC',
  sick: '#E11D48',
  paid: '#0D9488',
  optional: '#2563EB',
};
const LEAVE_TYPES: LeaveType[] = ['casual', 'sick', 'paid', 'optional'];
const LEAVE_TYPE_NAMES: Record<LeaveType, string> = { casual: 'Casual', sick: 'Sick', paid: 'Paid', optional: 'Optional holiday' };

const tooltipStyle = {
  borderRadius: 10,
  border: '1px solid #E8E5F0',
  boxShadow: '0 8px 24px rgba(27,21,48,.12)',
  fontSize: 12,
  padding: '8px 12px',
};

export interface Slice {
  key: string;
  name: string;
  value: number;
  color: string;
}

export function Donut({
  data,
  center,
  caption,
  size = 164,
  onSelect,
}: {
  data: Slice[];
  center: string;
  caption: string;
  size?: number;
  onSelect?: (key: string) => void;
}) {
  const shown = data.filter((d) => d.value > 0);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={shown}
            dataKey="value"
            nameKey="name"
            innerRadius="68%"
            outerRadius="98%"
            paddingAngle={shown.length > 1 ? 3 : 0}
            cornerRadius={5}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            onClick={(d) => {
              const key = (d as { payload?: { key?: string }; key?: string }).payload?.key;
              if (key) onSelect?.(key);
            }}
            className={onSelect ? 'cursor-pointer' : undefined}
          >
            {shown.map((d) => (
              <Cell key={d.key} fill={d.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} wrapperStyle={{ zIndex: 10 }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-[28px] leading-none font-bold text-[#1B1530] tabular-nums">{center}</span>
        <span className="mt-1 text-[12px] text-[#5F5875]">{caption}</span>
      </div>
    </div>
  );
}

function Row({ onClick, children }: { onClick?: () => void; children: React.ReactNode }) {
  return onClick ? (
    <button type="button" onClick={onClick} className="block w-full px-2 py-1.5 rounded-[8px] text-left hover:bg-[#F6F3FC] portal-transition cursor-pointer">
      {children}
    </button>
  ) : (
    <div className="px-2 py-1.5">{children}</div>
  );
}

/** Legend with the numbers next to it, so the chart can be read without hovering. */
export function SliceLegend({ data, unit, onSelect }: { data: Slice[]; unit?: string; onSelect?: (key: string) => void }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  return (
    <ul className="w-full space-y-1">
      {data.map((d) => (
        <li key={d.key}>
          <Row onClick={onSelect && d.value > 0 ? () => onSelect(d.key) : undefined}>
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="flex items-center gap-2 text-[#1B1530] min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
              <span className="truncate">{d.name}</span>
            </span>
            <span className="font-semibold text-[#1B1530] tabular-nums whitespace-nowrap">
              {formatDaysCount(d.value)}
              {unit ? <span className="font-normal text-[#5F5875]"> {unit}</span> : null}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-[#F0EDF7] overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{ width: `${total ? (d.value / total) * 100 : 0}%`, backgroundColor: d.color }}
            />
          </div>
          </Row>
        </li>
      ))}
    </ul>
  );
}

/** Approved leave by type. Optional holidays count as one day each. */
export function leaveByType(requests: LeaveRequest[]): Slice[] {
  return LEAVE_TYPES.map((type) => ({
    key: type,
    name: LEAVE_TYPE_NAMES[type],
    color: LEAVE_TYPE_COLORS[type],
    value:
      Math.round(
        requests
          .filter((r) => r.status === 'approved' && r.type === type)
          .reduce((sum, r) => sum + (type === 'optional' ? 1 : r.days), 0) * 10,
      ) / 10,
  }));
}

export function leaveByMonth(requests: LeaveRequest[], months: string[]) {
  return months.map((m) => {
    const row = { key: m, month: formatMonthShort(m).slice(0, 3), casual: 0, sick: 0, paid: 0, optional: 0 };
    for (const r of requests) {
      if (r.status !== 'approved') continue;
      if (r.type === 'optional') row.optional += r.startDate.startsWith(m) ? 1 : 0;
      else row[r.type] += r.daysByMonth[m] ?? 0;
    }
    return row;
  });
}

export function sumByType(rows: ReturnType<typeof leaveByMonth>): Slice[] {
  return LEAVE_TYPES.map((type) => ({
    key: type,
    name: LEAVE_TYPE_NAMES[type],
    color: LEAVE_TYPE_COLORS[type],
    value: Math.round(rows.reduce((n, r) => n + r[type], 0) * 10) / 10,
  }));
}

/** True when an approved request has leave in the given month. */
export function isInMonth(r: LeaveRequest, month: string): boolean {
  return r.type === 'optional' ? r.startDate.startsWith(month) : (r.daysByMonth[month] ?? 0) > 0;
}

export function LeaveByMonthChart({
  data,
  height = 250,
  onSelect,
}: {
  data: ReturnType<typeof leaveByMonth>;
  height?: number;
  onSelect?: (filter: { month?: string; type?: LeaveType }) => void;
}) {
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="32%">
            <CartesianGrid vertical={false} stroke="#EFECF5" />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#5F5875' }} />
            <YAxis axisLine={false} tickLine={false} allowDecimals={false} tick={{ fontSize: 12, fill: '#5F5875' }} />
            <Tooltip cursor={{ fill: '#F6F5FA' }} contentStyle={tooltipStyle} />
            {LEAVE_TYPES.map((type) => (
              <Bar key={type} dataKey={type} name={LEAVE_TYPE_NAMES[type]} stackId="leave" fill={LEAVE_TYPE_COLORS[type]} stroke="#FFFFFF" strokeWidth={1.5} radius={4} maxBarSize={44} activeBar={{ fillOpacity: 0.8 }} className={onSelect ? 'cursor-pointer' : undefined} onClick={(d) => onSelect?.({ month: (d as { payload?: { key?: string } }).payload?.key, type })} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-[#5F5875]">
        {LEAVE_TYPES.map((type) => (
          <li key={type}>
            <button type="button" disabled={!onSelect} onClick={() => onSelect?.({ type })} className="flex items-center gap-1.5 enabled:hover:text-[#6D1ECC] enabled:cursor-pointer">
              <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: LEAVE_TYPE_COLORS[type] }} />
              {LEAVE_TYPE_NAMES[type]}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked bars, one per person. */
export function PeopleBars({ rows, onSelect }: { rows: Array<{ id: string; name: string; value: number }>; onSelect: (id: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-0.5">
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" onClick={() => onSelect(r.id)} className="w-full grid grid-cols-[92px_minmax(0,1fr)_40px] items-center gap-3 px-2 py-1.5 rounded-[8px] text-left text-[13px] hover:bg-[#F6F3FC] portal-transition cursor-pointer">
            <span className="truncate font-medium text-[#1B1530]">{r.name}</span>
            <span className="h-3 rounded-full bg-[#F0EDF7] overflow-hidden">
              <span className="block h-full rounded-full bg-[#6D1ECC]" style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums text-[#1B1530]">{formatDaysCount(r.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
