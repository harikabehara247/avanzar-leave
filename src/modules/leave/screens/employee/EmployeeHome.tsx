import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarPlus,
  Clock,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDaysUnit,
  formatLongDate,
  formatShortDate,
  getGreetingIST,
  getMonthDays,
  getTodayIST,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { AttendancePolicyVersion, AttendanceRecord } from '../../../../core/types.ts';
import { AttendanceClockCard } from '../../../attendance/AttendanceClockCard.tsx';
import {
  evaluateEmployeeDayAttendance,
  type DayAttendanceEvaluation,
} from '../../../attendance/attendanceRules.ts';
import { Donut, leaveByType, SliceLegend } from '../../../../ui/charts.tsx';
import {
  Button,
  Card,
  GreetingBanner,
  KpiCard,
  LeaveTypeText,
  LoadingSkeleton,
  SectionTitle,
  StatusLabel,
} from '../../../../ui/components.tsx';
import {
  MonthCalendarGrid,
  type CalendarDayInfo,
} from '../../components/MonthCalendarGrid.tsx';
import { computeEmployeeLeaveSummary } from '../../rules/balanceEngine.ts';
import { getUpcomingHolidays } from '../../rules/workingDays.ts';
import type {
  EmployeeLeaveSummary,
  HolidayListYear,
  LeaveRequest,
} from '../../types.ts';

export function EmployeeHome() {
  const {
    user,
    portalSettings,
    leaveTypeConfigs,
    isModuleEnabled,
    openApplyLeave,
    navigate,
    dataVersion,
  } = useApp();

  const today = getTodayIST();
  const attendanceOn = isModuleEnabled('attendance');

  const [loading, setLoading] = useState(true);
  const [monthKey, setMonthKey] = useState(toMonthKey(today));
  const [selectedDay, setSelectedDay] = useState<CalendarDayInfo | null>(null);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [summary, setSummary] = useState<EmployeeLeaveSummary | null>(null);
  const [attRecords, setAttRecords] = useState<AttendanceRecord[]>([]);
  const [attPolicies, setAttPolicies] = useState<AttendancePolicyVersion[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(async ([reqs, hols, pols, ops, confs]) => {
      if (!active) return;
      setRequests(reqs);
      setHolidayLists(hols);
      setSummary(
        computeEmployeeLeaveSummary({
          employeeId: user.id,
          joiningDate: user.joiningDate,
          currentDate: today,
          requests: reqs,
          policyVersions: pols,
          openingBalances: ops,
          confirmations: confs,
        }),
      );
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
  }, [user.id, user.joiningDate, today, dataVersion, attendanceOn]);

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

  const donutData = useMemo(() => leaveByType(requests), [requests]);
  const totalTaken = Math.round(donutData.reduce((n, d) => n + d.value, 0) * 10) / 10;

  const nextHoliday = useMemo(
    () => getUpcomingHolidays(holidayLists, today, 1)[0],
    [holidayLists, today],
  );
  const latestRequest = useMemo(
    () => [...requests].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0],
    [requests],
  );

  if (loading || !summary) {
    return <LoadingSkeleton rows={6} />;
  }

  const needsSetup = user.setupComplete === false || !user.joiningDate;
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const bannerLine =
    portalSettings.employeeWelcomeMessage ||
    (pendingCount > 0
      ? `${pendingCount} ${pendingCount === 1 ? 'request is' : 'requests are'} waiting for approval`
      : nextHoliday
        ? `Next holiday: ${nextHoliday.name}, ${formatShortDate(nextHoliday.date)}`
        : 'Plan your next break');

  return (
    <div className="space-y-6">
      <GreetingBanner
        greeting={getGreetingIST()}
        name={user.name}
        avatarUrl={user.avatarUrl}
        dateLine={formatLongDate(today)}
        summaryLine={bannerLine}
        rightContent={
          <Button
            variant="secondary"
            onClick={() => openApplyLeave()}
            className="bg-white text-[#3C1B8A] border-white hover:bg-[#F3EEFF]"
          >
            <CalendarPlus className="w-4 h-4" />
            Apply for leave
          </Button>
        }
      />

      {attendanceOn ? <AttendanceClockCard /> : null}

      {/* 4 Equal-height KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5">
        <KpiCard
          label="Leave balance"
          value={needsSetup ? '—' : formatDaysUnit(summary.currentBalance)}
          subtext={
            needsSetup
              ? 'Your manager will add your balance'
              : `Next credit: ${formatShortDate(summary.nextCreditDate)}`
          }
          icon={<Wallet className="w-[18px] h-[18px]" />}
          tone={needsSetup ? 'amber' : 'brand'}
          onClick={() => navigate('/employee/monthly-log')}
        />
        <KpiCard
          label="Waiting for approval"
          value={formatDaysUnit(summary.pendingDays)}
          subtext={`If approved: ${formatDaysUnit(Math.max(0, summary.balanceIfAllApproved))}`}
          icon={<Clock className="w-[18px] h-[18px]" />}
          tone="amber"
          onClick={() => navigate('/employee/my-leave')}
        />
        <KpiCard
          label="Optional holidays left"
          value={`${Math.max(0, summary.optionalLimit - summary.optionalUsedThisYear)} of ${summary.optionalLimit}`}
          subtext={`${summary.optionalUsedThisYear} used this year`}
          icon={<Sparkles className="w-[18px] h-[18px]" />}
          tone="blue"
          onClick={() => navigate('/employee/policy')}
        />
        <KpiCard
          label="Next holiday"
          value={nextHoliday ? formatShortDate(nextHoliday.date) : '—'}
          subtext={nextHoliday ? nextHoliday.name : 'No upcoming holiday listed'}
          icon={<CalendarCheck2 className="w-[18px] h-[18px]" />}
          tone="teal"
          onClick={() => navigate('/employee/policy')}
        />
      </div>

      {/* 12-column row: Compact Calendar (7) + Donut & Latest request (5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card className="lg:col-span-7 flex flex-col">
          <SectionTitle
            subtitle={selectedDay ? `Selected: ${formatShortDate(selectedDay.date)}` : 'Click any day to inspect details'}
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/employee/calendar')}>
                Full calendar
              </Button>
            }
          >
            Your calendar
          </SectionTitle>
          <MonthCalendarGrid
            monthKey={monthKey}
            onChangeMonth={setMonthKey}
            holidayLists={holidayLists}
            requests={requests}
            attendanceByDate={attendanceByDate}
            showAttendance={attendanceOn}
            selectedDate={selectedDay?.date}
            onSelectDate={setSelectedDay}
            compact
          />
          {selectedDay ? (
            <div className="mt-4 p-3 rounded-[10px] bg-[#F6F5FA] border border-[#E8E5F0] text-[13px] flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-[#1B1530]">{formatLongDate(selectedDay.date)}</p>
                <p className="text-[#5F5875]">
                  {selectedDay.mandatoryHolidayName
                    ? `Holiday: ${selectedDay.mandatoryHolidayName}`
                    : selectedDay.isOff
                      ? selectedDay.offLabel
                      : selectedDay.requests.length > 0
                        ? selectedDay.requests
                            .map((r) => `${r.type} (${r.status})`)
                            .join(', ')
                        : selectedDay.attendance
                          ? `${selectedDay.attendance.label}${selectedDay.attendance.signInTime ? ` · In ${selectedDay.attendance.signInTime}` : ''}`
                          : 'Working day'}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openApplyLeave(selectedDay.date)}
              >
                Apply on this day
              </Button>
            </div>
          ) : null}
        </Card>

        <div className="lg:col-span-5 flex flex-col gap-6">
          {totalTaken > 0 ? (
            <Card className="flex-1">
              <SectionTitle subtitle="Approved days by type">Leave taken</SectionTitle>
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <Donut data={donutData} center={`${totalTaken}`} caption="days" size={148} onSelect={() => navigate('/employee/my-leave')} />
                <SliceLegend data={donutData} onSelect={() => navigate('/employee/my-leave')} />
              </div>
            </Card>
          ) : null}

          <Card>
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/employee/my-leave')}>
                  View all
                </Button>
              }
            >
              Latest request
            </SectionTitle>
            {latestRequest ? (
              <div className="flex flex-col gap-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <LeaveTypeText type={latestRequest.type} configs={leaveTypeConfigs} />
                  <StatusLabel status={latestRequest.status} />
                </div>
                <p className="font-medium text-[#1B1530] tabular-nums">
                  {formatDateRange(latestRequest.startDate, latestRequest.endDate)} ·{' '}
                  {latestRequest.type === 'optional'
                    ? 'Optional'
                    : formatDaysUnit(latestRequest.days)}
                </p>
                <p className="text-[#5F5875] line-clamp-2">
                  {latestRequest.letterSubject || latestRequest.reason}
                </p>
              </div>
            ) : (
              <p className="text-[13px] text-[#5F5875]">You have not submitted any leave requests yet.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
