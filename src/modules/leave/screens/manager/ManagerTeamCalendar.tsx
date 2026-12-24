import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatMonthLabel,
  getMonthDays,
  getCurrentTimeIST,
  getTodayIST,
  shiftMonthKey,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type {
  AttendancePolicyVersion,
  AttendanceRecord,
  Employee,
} from '../../../../core/types.ts';
import { evaluateEmployeeDayAttendance } from '../../../attendance/attendanceRules.ts';
import {
  Avatar,
  Card,
  LoadingSkeleton,
  PageHeader,
  STATUS_COLORS,
  Select,
} from '../../../../ui/components.tsx';
import { buildHolidayMaps, getDayOffReason } from '../../rules/workingDays.ts';
import type { HolidayListYear, LeaveRequest } from '../../types.ts';

export function ManagerTeamCalendar() {
  const { user, portalSettings, isModuleEnabled, dataVersion } = useApp();
  const today = getTodayIST();
  const attendanceOn = isModuleEnabled('attendance');

  const [monthKey, setMonthKey] = useState(toMonthKey(today));
  const [department, setDepartment] = useState('all');
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [attRecords, setAttRecords] = useState<AttendanceRecord[]>([]);
  const [attPolicies, setAttPolicies] = useState<AttendancePolicyVersion[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.employees.getAll(user.id),
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
    ]).then(async ([emps, reqs, hols]) => {
      if (!active) return;
      setEmployees(emps.filter((e) => e.active && e.roleId !== 'manager'));
      setRequests(reqs);
      setHolidayLists(hols);
      if (attendanceOn) {
        const [aRecs, aPols] = await Promise.all([
          repos.attendance.getRecords(user.id).catch(() => []),
          repos.attendance.getPolicies().catch(() => []),
        ]);
        if (active) {
          setAttRecords(aRecs);
          setAttPolicies(aPols);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, attendanceOn]);

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department))).sort(),
    [employees],
  );
  const visibleTeam = useMemo(
    () => (department === 'all' ? employees : employees.filter((e) => e.department === department)),
    [employees, department],
  );

  const days = useMemo(() => getMonthDays(monthKey), [monthKey]);
  const { mandatoryByDate } = useMemo(() => buildHolidayMaps(holidayLists), [holidayLists]);

  const getCell = (emp: Employee, dateStr: string) => {
    const off = getDayOffReason(dateStr, mandatoryByDate);
    if (mandatoryByDate.has(dateStr)) {
      return { ...STATUS_COLORS.holiday, tip: mandatoryByDate.get(dateStr)?.name ?? 'Holiday', dashed: false };
    }
    if (off.isOff) {
      return { ...STATUS_COLORS.day_off, tip: off.label ?? 'Day off', dashed: false };
    }
    const req = requests.find(
      (r) =>
        r.employeeId === emp.id &&
        (r.status === 'approved' || r.status === 'pending') &&
        r.startDate <= dateStr &&
        r.endDate >= dateStr,
    );
    if (req?.status === 'approved') {
      if (req.duration !== 'full') {
        return { ...STATUS_COLORS.half_day, tip: `${emp.name}: Half day leave`, dashed: false };
      }
      return { ...STATUS_COLORS.on_leave, tip: `${emp.name}: On leave (${req.type})`, dashed: false };
    }
    if (req?.status === 'pending') {
      return { ...STATUS_COLORS.pending, tip: `${emp.name}: Pending (${req.type})`, dashed: true };
    }
    if (attendanceOn && emp.roleId === 'employee') {
      const rec = attRecords.find((r) => r.employeeId === emp.id && r.date === dateStr);
      const ev = evaluateEmployeeDayAttendance({
        employee: emp,
        date: dateStr,
        today,
        currentTimeIST: getCurrentTimeIST(),
        attendanceEnabledDate: portalSettings.attendanceEnabledDate,
        record: rec,
        requests,
        holidayLists,
        policyVersions: attPolicies,
      });
      if (ev.status === 'present' || ev.status === 'late' || ev.status === 'absent' || ev.status === 'half_day') {
        return { ...STATUS_COLORS[ev.status], tip: `${emp.name}: ${ev.label}`, dashed: false };
      }
    }
    return { bg: '#FFFFFF', text: '#CBD5E1', letter: '', tip: `${emp.name}: Working day`, dashed: false };
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team calendar"
        subtitle="Attendance, leave and holidays for the month."
        action={
          <div className="flex items-center gap-2">
            <Select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-40"
              aria-label="Filter by department"
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </Select>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                aria-label="Previous month"
                className="w-9 h-9 flex items-center justify-center rounded-[10px] border border-[#E8E5F0] bg-white hover:bg-[#F6F5FA] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-[13px] font-semibold text-[#1B1530] min-w-[120px] text-center">
                {formatMonthLabel(monthKey)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                aria-label="Next month"
                className="w-9 h-9 flex items-center justify-center rounded-[10px] border border-[#E8E5F0] bg-white hover:bg-[#F6F5FA] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <Card padding={false} className="overflow-hidden">
          {/* Desktop Compact 32px Grid */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#FAF9FD] border-b border-[#E8E5F0]">
                  <th className="sticky left-0 z-10 bg-[#FAF9FD] text-left px-4 py-2.5 text-[12px] font-semibold text-[#1B1530] min-w-[170px] border-r border-[#E8E5F0]">
                    Team member ({visibleTeam.length})
                  </th>
                  {days.map((d) => (
                    <th
                      key={d}
                      className={`p-0 min-w-[30px] h-9 text-center font-medium tabular-nums ${
                        d === today
                          ? 'text-[#6D1ECC] font-bold bg-[#EDE9FE]/50'
                          : getDayOffReason(d, mandatoryByDate).isOff && !mandatoryByDate.has(d)
                            ? 'text-[#B42318] font-semibold'
                            : 'text-[#5F5875]'
                      }`}
                    >
                      {Number(d.slice(8, 10))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDF7]">
                {visibleTeam.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#FAF9FD]/60">
                    <td className="sticky left-0 z-10 bg-white px-4 py-1.5 border-r border-[#E8E5F0]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="xs" />
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#1B1530] truncate">{emp.name}</p>
                          <p className="text-[11px] text-[#5F5875] truncate">{emp.department}</p>
                        </div>
                      </div>
                    </td>
                    {days.map((d) => {
                      const c = getCell(emp, d);
                      return (
                        <td key={d} className="px-px py-0.5 text-center">
                          <div
                            title={c.tip}
                            style={{ backgroundColor: c.bg, color: c.text }}
                            className={`w-[27px] h-7 mx-auto rounded-[6px] flex items-center justify-center text-[10px] font-bold ${
                              c.dashed ? 'border border-dashed border-[#6D1ECC]' : ''
                            }`}
                          >
                            {c.letter}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="px-4 py-3 border-t border-[#E8E5F0] bg-[#FAF9FD] flex flex-wrap gap-x-4 gap-y-2 text-[12px] text-[#5F5875]">
            {([...(attendanceOn ? (['present', 'late', 'absent'] as const) : []), 'on_leave', 'half_day', 'pending', 'holiday', 'day_off'] as const).map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-[5px] inline-flex items-center justify-center text-[10px] font-bold ${s === 'pending' ? 'border border-dashed border-[#6D1ECC]' : ''}`}
                  style={{ backgroundColor: STATUS_COLORS[s].bg, color: STATUS_COLORS[s].text }}
                >
                  {STATUS_COLORS[s].letter}
                </span>
                {STATUS_COLORS[s].label}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
