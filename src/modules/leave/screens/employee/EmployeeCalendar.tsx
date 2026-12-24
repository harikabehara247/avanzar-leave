import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatLongDate,
  getMonthDays,
  getTodayIST,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { AttendancePolicyVersion, AttendanceRecord } from '../../../../core/types.ts';
import {
  evaluateEmployeeDayAttendance,
  type DayAttendanceEvaluation,
} from '../../../attendance/attendanceRules.ts';
import {
  AttendanceStatusBadge,
  Button,
  Card,
  LeaveTypeText,
  LoadingSkeleton,
  PageHeader,
  SectionTitle,
  StatusLabel,
} from '../../../../ui/components.tsx';
import {
  MonthCalendarGrid,
  type CalendarDayInfo,
} from '../../components/MonthCalendarGrid.tsx';
import type { HolidayListYear, LeaveRequest } from '../../types.ts';

export function EmployeeCalendar() {
  const { user, portalSettings, leaveTypeConfigs, isModuleEnabled, dataVersion, openApplyLeave } = useApp();
  const today = getTodayIST();
  const attendanceOn = isModuleEnabled('attendance');

  const [monthKey, setMonthKey] = useState(() => toMonthKey(today));
  const [selectedDay, setSelectedDay] = useState<CalendarDayInfo | null>(null);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [attRecords, setAttRecords] = useState<AttendanceRecord[]>([]);
  const [attPolicies, setAttPolicies] = useState<AttendancePolicyVersion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
    ]).then(async ([reqs, hols]) => {
      if (!active) return;
      setRequests(reqs);
      setHolidayLists(hols);
      if (attendanceOn) {
        const [aRecs, aPols] = await Promise.all([
          repos.attendance.getRecords(user.id).catch(() => []),
          repos.attendance.getPolicies().catch(() => []),
        ]);
        if (active) {
          setAttRecords(aRecs.filter((r) => r.employeeId === user.id));
          setAttPolicies(aPols);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, attendanceOn]);

  const attendanceByDate = useMemo(() => {
    if (!attendanceOn) return undefined;
    const map = new Map<string, DayAttendanceEvaluation>();
    const recMap = new Map(attRecords.map((r) => [r.date, r]));
    for (const d of getMonthDays(monthKey)) {
      map.set(
        d,
        evaluateEmployeeDayAttendance({
          employee: user,
          date: d,
          today,
          currentTimeIST: '12:00',
          attendanceEnabledDate: portalSettings.attendanceEnabledDate,
          record: recMap.get(d),
          requests,
          holidayLists,
          policyVersions: attPolicies,
        }),
      );
    }
    return map;
  }, [attendanceOn, attRecords, attPolicies, monthKey, user, today, portalSettings.attendanceEnabledDate, requests, holidayLists]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        subtitle="Select any day to view details or start a leave request."
        action={
          <Button onClick={() => openApplyLeave()}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Apply for leave
          </Button>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-7">
            <MonthCalendarGrid
              monthKey={monthKey}
              onChangeMonth={setMonthKey}
              requests={requests}
              holidayLists={holidayLists}
              attendanceByDate={attendanceByDate}
              showAttendance={attendanceOn}
              selectedDate={selectedDay?.date}
              onSelectDate={setSelectedDay}
              compact={false}
            />
          </Card>

          <Card className="lg:col-span-5">
            <SectionTitle>Day details</SectionTitle>
            {!selectedDay ? (
              <p className="text-[13px] text-[#5F5875]">
                Click any date on the calendar to inspect leave, holidays{attendanceOn ? ', and attendance' : ''}.
              </p>
            ) : (
              <div className="space-y-4 text-[13px]">
                <div>
                  <p className="text-[16px] font-semibold text-[#1B1530]">{formatLongDate(selectedDay.date)}</p>
                  <p className="text-[#5F5875] mt-0.5">
                    {selectedDay.mandatoryHolidayName
                      ? `Mandatory holiday: ${selectedDay.mandatoryHolidayName}`
                      : selectedDay.isOff
                        ? selectedDay.offLabel
                        : selectedDay.optionalHolidayName
                          ? `Optional holiday available: ${selectedDay.optionalHolidayName}`
                          : 'Regular working day'}
                  </p>
                </div>

                {attendanceOn && selectedDay.attendance ? (
                  <div className="p-3.5 rounded-[10px] bg-[#F6F5FA] border border-[#E8E5F0] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[#5F5875] font-medium">Attendance</span>
                      <AttendanceStatusBadge status={selectedDay.attendance.status} label={selectedDay.attendance.label} />
                    </div>
                    {selectedDay.attendance.signInTime ? (
                      <p className="text-[12px] text-[#5F5875] tabular-nums">
                        In: {selectedDay.attendance.signInTime}
                        {selectedDay.attendance.signOutTime ? ` · Out: ${selectedDay.attendance.signOutTime}` : ''}
                        {selectedDay.attendance.hoursWorked !== null
                          ? ` · ${selectedDay.attendance.hoursWorked.toFixed(1)} hrs`
                          : ''}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {selectedDay.requests.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-[12px] font-semibold text-[#5F5875] uppercase tracking-wider">Leave on this date</p>
                    {selectedDay.requests.map((r) => (
                      <div key={r.id} className="p-3 rounded-[10px] border border-[#E8E5F0] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <LeaveTypeText type={r.type} configs={leaveTypeConfigs} />
                          <StatusLabel status={r.status} />
                        </div>
                        <p className="text-[12px] text-[#5F5875]">{r.letterSubject || r.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : null}

                {!selectedDay.isOff ? (
                  <Button variant="secondary" size="sm" onClick={() => openApplyLeave(selectedDay.date)}>
                    <CalendarPlus className="w-4 h-4" />
                    Apply for leave on this date
                  </Button>
                ) : null}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
