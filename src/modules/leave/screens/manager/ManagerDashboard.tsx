import { useEffect, useMemo, useState } from 'react';
import { AlarmClockCheck, ArrowRight, CalendarClock, CalendarDays, Check, ClipboardCheck, ClipboardList, Inbox, PartyPopper, Plane, UserCheck, Users, Wallet } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  addDays,
  formatDateRange,
  formatDayMonthWeekday,
  formatDaysCount,
  formatDaysUnit,
  formatLongDate,
  formatMonthLabel,
  formatShortDate,
  getCurrentTimeIST,
  getGreetingIST,
  getTodayIST,
  shiftMonthKey,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { AttendancePolicyVersion, AttendanceRecord, AttendanceStatus, Employee } from '../../../../core/types.ts';
import { evaluateEmployeeDayAttendance, getEffectiveAttendancePolicy, isSignInLate, type DayAttendanceEvaluation } from '../../../attendance/attendanceRules.ts';
import { Donut, LeaveByMonthChart, leaveByMonth, SliceLegend, sumByType, type Slice } from '../../../../ui/charts.tsx';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  GreetingBanner,
  KpiCard,
  LeaveTypeText,
  LoadingSkeleton,
  SectionTitle,
  STATUS_COLORS,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { MonthCalendarGrid } from '../../components/MonthCalendarGrid.tsx';
import { decideLeaveRequest, getSummariesForTeam, undoLeaveDecision } from '../../data/leaveService.ts';
import { buildHolidayMaps, getDayOffReason, getUpcomingHolidays, isWorkingDay } from '../../rules/workingDays.ts';
import type { EmployeeLeaveSummary, HolidayListYear, LeaveRequest } from '../../types.ts';

type TeamGroup = 'in' | 'leave' | 'out';
const GROUP_OF: Partial<Record<AttendanceStatus, TeamGroup>> = {
  present: 'in',
  late: 'in',
  half_day: 'in',
  worked_on_day_off: 'in',
  on_leave: 'leave',
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export function ManagerDashboard() {
  const { user, portalSettings, leaveTypeConfigs, isModuleEnabled, navigate, bumpData, dataVersion } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const month = toMonthKey(today);
  const attendanceOn = isModuleEnabled('attendance');

  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summaries, setSummaries] = useState<Map<string, EmployeeLeaveSummary>>(new Map());
  const [projections, setProjections] = useState<Map<string, { balanceAfter: number; overBalanceDays: number }>>(new Map());
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [policies, setPolicies] = useState<AttendancePolicyVersion[]>([]);
  const [calMonth, setCalMonth] = useState(month);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [group, setGroup] = useState<TeamGroup>('in');

  useEffect(() => {
    let active = true;
    Promise.all([
      getSummariesForTeam(user.id),
      attendanceOn ? repos.attendance.getRecords(user.id) : Promise.resolve([]),
      attendanceOn ? repos.attendance.getPolicies() : Promise.resolve([]),
    ])
      .then(([team, recs, pols]) => {
        if (!active) return;
        setEmployees(team.employees);
        setSummaries(team.summariesById);
        setProjections(team.projections);
        setRequests(team.requests);
        setHolidayLists(team.holidayLists);
        setRecords(recs);
        setPolicies(pols);
        setLoading(false);
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Unable to load the dashboard.', 'error'));
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, attendanceOn, showToast]);

  const byId = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const team = useMemo(() => employees.filter((e) => e.active && e.roleId === 'employee'), [employees]);
  const setupLeft = employees.filter((e) => e.active && (e.setupComplete === false || !e.joiningDate)).length;

  const pending = useMemo(
    () => requests.filter((r) => r.status === 'pending').sort((a, b) => (a.startDate < b.startDate ? -1 : 1)),
    [requests],
  );
  const approvedOn = (date: string) =>
    requests.filter((r) => r.status === 'approved' && r.startDate <= date && r.endDate >= date);
  const todayIsWorking = isWorkingDay(today, holidayLists);
  const dayOff = getDayOffReason(today, buildHolidayMaps(holidayLists).mandatoryByDate);
  const awayToday = todayIsWorking ? approvedOn(today) : [];
  const upcoming = requests
    .filter((r) => r.status === 'approved' && r.startDate > today && r.startDate <= addDays(today, 7))
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const daysIn = (m: string) =>
    round1(requests.filter((r) => r.status === 'approved' && r.type !== 'optional').reduce((n, r) => n + (r.daysByMonth[m] ?? 0), 0));

  // Last 10 working days, oldest first
  const registerDays = useMemo(() => {
    const days: string[] = [];
    for (let d = today; days.length < 10; d = addDays(d, -1)) if (isWorkingDay(d, holidayLists)) days.unshift(d);
    return days;
  }, [today, holidayLists]);

  const { register, todayBoard, arrivals } = useMemo(() => {
    const recordBy = new Map(records.map((r) => [`${r.employeeId}|${r.date}`, r]));
    const now = getCurrentTimeIST();
    const evaluate = (employee: Employee, date: string) =>
      evaluateEmployeeDayAttendance({
        employee,
        date,
        today,
        currentTimeIST: now,
        attendanceEnabledDate: portalSettings.attendanceEnabledDate,
        record: recordBy.get(`${employee.id}|${date}`),
        requests,
        holidayLists,
        policyVersions: policies,
      });
    // Every sign-in this month, from the attendance records
    const arrived = { onTime: 0, total: 0 };
    if (attendanceOn) {
      for (let d = `${month}-01`; d <= today; d = addDays(d, 1)) {
        for (const e of team) {
          const ev = evaluate(e, d);
          if (!ev.signInTime || ev.hasHalfDayLeave || ev.status === 'worked_on_day_off') continue;
          arrived.total += 1;
          if (!isSignInLate(ev.signInTime, getEffectiveAttendancePolicy(policies, d))) arrived.onTime += 1;
        }
      }
    }
    return {
      arrivals: arrived,
      register: attendanceOn ? team.map((e) => ({ employee: e, days: registerDays.map((d) => evaluate(e, d)) })) : [],
      todayBoard: attendanceOn ? team.map((e) => ({ employee: e, day: evaluate(e, today) })) : [],
    };
  }, [attendanceOn, team, records, requests, holidayLists, policies, today, month, registerDays, portalSettings.attendanceEnabledDate]);

  const grouped = useMemo(() => {
    const g: Record<TeamGroup, Array<{ employee: Employee; day: DayAttendanceEvaluation }>> = { in: [], leave: [], out: [] };
    for (const row of todayBoard) g[GROUP_OF[row.day.status] ?? 'out'].push(row);
    return g;
  }, [todayBoard]);
  const countToday = (s: AttendanceStatus) => todayBoard.filter((r) => r.day.status === s).length;
  const dayEnded = todayBoard.some((r) => r.day.status === 'absent');
  const todaySlices: Slice[] = [
    { key: 'present', name: 'Present', value: countToday('present') + countToday('worked_on_day_off'), color: STATUS_COLORS.present.dot },
    { key: 'late', name: 'Late', value: countToday('late'), color: STATUS_COLORS.late.dot },
    { key: 'half_day', name: 'Half day', value: countToday('half_day'), color: STATUS_COLORS.half_day.dot },
    { key: 'on_leave', name: 'On leave', value: countToday('on_leave'), color: STATUS_COLORS.on_leave.dot },
    dayEnded
      ? { key: 'absent', name: 'Absent', value: countToday('absent'), color: STATUS_COLORS.absent.dot }
      : { key: 'not_signed_in', name: 'Not signed in yet', value: countToday('not_signed_in'), color: STATUS_COLORS.not_signed_in.dot },
  ];

  const monthly = useMemo(
    () => leaveByMonth(requests, Array.from({ length: 12 }, (_, i) => shiftMonthKey(month, i - 11))),
    [requests, month],
  );
  // Same figures as the monthly chart, so the two totals always agree
  const typeSlices = useMemo(() => sumByType(monthly), [monthly]);
  const awayByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of requests) {
      if (r.status !== 'approved') continue;
      for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) map.set(d, (map.get(d) ?? 0) + 1);
    }
    return map;
  }, [requests]);

  const approve = async (req: LeaveRequest) => {
    setApprovingId(req.id);
    try {
      await decideLeaveRequest({ actor: user, requestId: req.id, decision: 'approved' });
      bumpData();
      showToast(`${byId.get(req.employeeId)?.name}’s leave is approved.`, {
        tone: 'success',
        action: {
          label: 'Undo',
          onClick: async () => {
            await undoLeaveDecision({ actor: user, requestId: req.id });
            bumpData();
            showToast('Moved back to waiting.', 'info');
          },
        },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to approve this request.', 'error');
    } finally {
      setApprovingId(null);
    }
  };

  if (loading) return <LoadingSkeleton rows={7} />;

  const thisMonth = daysIn(month);
  const change = round1(thisMonth - daysIn(shiftMonthKey(month, -1)));
  const lastMonth = shiftMonthKey(month, -1);
  const teamSummaries = team.map((e) => summaries.get(e.id)).filter((x): x is EmployeeLeaveSummary => Boolean(x));
  const averageBalance = teamSummaries.length ? round1(teamSummaries.reduce((n, x) => n + x.currentBalance, 0) / teamSummaries.length) : 0;
  const optionalUsed = teamSummaries.reduce((n, x) => n + x.optionalUsedThisYear, 0);
  const lastRows = teamSummaries.map((x) => x.ledger.find((r) => r.monthKey === lastMonth)).filter((r) => r !== undefined);
  const confirmed = { done: lastRows.filter((r) => r.confirmed).length, total: lastRows.length };
  const openRequests = (f: { month?: string; type?: string }) =>
    navigate(`/manager/requests?status=approved${f.month ? `&month=${f.month}` : ''}${f.type ? `&type=${f.type}` : ''}`);
  const totalLeave = round1(typeSlices.reduce((n, s) => n + s.value, 0));
  const holidays = getUpcomingHolidays(holidayLists, today, 3);

  return (
    <div className="space-y-6">
      <GreetingBanner
        greeting={getGreetingIST()}
        name={user.name}
        avatarUrl={user.avatarUrl}
        dateLine={formatLongDate(today)}
        summaryLine={
          pending.length === 0
            ? 'No requests are waiting for you'
            : `${pending.length} ${pending.length === 1 ? 'request needs' : 'requests need'} your decision`
        }
        rightContent={
          <Button variant="secondary" onClick={() => navigate('/manager/requests')} className="bg-white text-[#3C1B8A] border-white hover:bg-[#F3EEFF]">
            <Inbox className="w-4 h-4" />
            Review requests
          </Button>
        }
      />

      <Card className="space-y-2">
        <SectionTitle>Administration</SectionTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={()=>navigate('/manager/team')}><Users className="w-4 h-4"/> Manage employees</Button>
          <Button variant="secondary" onClick={()=>navigate('/manager/policy')}><CalendarDays className="w-4 h-4"/> Holiday calendar</Button>
          <Button variant="secondary" onClick={()=>navigate('/manager/history')}><ClipboardList className="w-4 h-4"/> Historical data & imports</Button>
          <Button variant="secondary" onClick={()=>navigate('/manager/import')}><Wallet className="w-4 h-4"/> Import balances</Button>
          <Button variant="secondary" onClick={()=>navigate('/manager/report')}><ClipboardCheck className="w-4 h-4"/> Export reports</Button>
        </div>
      </Card>

      {setupLeft > 0 ? (
        <button
          type="button"
          onClick={() => navigate('/manager/team')}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-[12px] bg-[#FEF3C7] text-[#92400E] text-[13px] font-medium text-left cursor-pointer hover:bg-[#FDE9A8] portal-transition"
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span className="flex-1">
            {setupLeft} team {setupLeft === 1 ? 'member needs' : 'members need'} a joining date and balance
          </span>
          <span className="inline-flex items-center gap-1 font-semibold">
            Finish setup <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>
      ) : null}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5">
        <KpiCard
          label="Requests waiting"
          value={pending.length}
          subtext={pending.length ? 'need your decision' : 'all decided'}
          icon={<Inbox />}
          tone="pink"
          onClick={() => navigate('/manager/requests?status=pending')}
        />
        {attendanceOn ? (
          <KpiCard
            label="Working today"
            value={todayIsWorking || grouped.in.length ? `${grouped.in.length} of ${team.length}` : 'Day off'}
            subtext={todayIsWorking ? `${countToday('late')} arrived late` : dayOff.label}
            icon={<UserCheck />}
            tone="green"
            onClick={() => navigate('/manager/attendance')}
          />
        ) : (
          <KpiCard label="Team members" value={employees.filter((e) => e.active).length} subtext="active accounts" icon={<Users />} tone="green" onClick={() => navigate('/manager/team')} />
        )}
        <KpiCard label="On leave today" value={awayToday.length} subtext={awayToday.map((r) => byId.get(r.employeeId)?.name).join(', ') || 'no one is away'} icon={<Plane />} onClick={() => navigate('/manager/calendar')} />
        <KpiCard label="Upcoming leave" value={upcoming.length} subtext="in the next 7 days" icon={<CalendarClock />} tone="blue" onClick={() => navigate('/manager/calendar')} />
        <KpiCard
          label="Leave days this month"
          value={formatDaysCount(thisMonth)}
          subtext={change === 0 ? 'same as last month' : `${change > 0 ? '▲' : '▼'} ${formatDaysCount(Math.abs(change))} vs last month`}
          icon={<CalendarDays />}
          tone="amber"
          onClick={() => navigate(`/manager/requests?status=approved&month=${month}`)}
        />
        {attendanceOn ? (
          <KpiCard
            label="On-time arrivals"
            value={arrivals.total ? `${Math.round((arrivals.onTime / arrivals.total) * 100)}%` : '—'}
            subtext={`${arrivals.total - arrivals.onTime} late this month`}
            icon={<AlarmClockCheck />}
            tone="teal"
            onClick={() => navigate('/manager/attendance')}
          />
        ) : (
          <KpiCard label="Optional holidays" value={optionalUsed} subtext="taken this year" icon={<PartyPopper />} tone="teal" onClick={() => navigate('/manager/requests?status=approved&type=optional')} />
        )}
        <KpiCard label="Average balance" value={formatDaysUnit(averageBalance)} subtext="leave left per person" icon={<Wallet />} tone="blue" onClick={() => navigate('/manager/team')} />
        <KpiCard
          label="Logs confirmed"
          value={`${confirmed.done} of ${confirmed.total}`}
          subtext={formatMonthLabel(lastMonth)}
          icon={<ClipboardCheck />}
          tone="pink"
          onClick={() => navigate(`/manager/report?month=${lastMonth}`)}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card className={attendanceOn ? 'lg:col-span-7' : 'lg:col-span-8'}>
          <SectionTitle
            action={
              pending.length > 3 ? (
                <Button variant="ghost" size="sm" onClick={() => navigate('/manager/requests?status=pending')}>
                  View all {pending.length}
                </Button>
              ) : null
            }
          >
            Needs your decision
          </SectionTitle>
          {pending.length === 0 ? (
            <EmptyState title="Nothing is waiting" description="New leave requests from your team will appear here." />
          ) : (
            <ul className="space-y-3">
              {pending.slice(0, 3).map((req) => {
                const emp = byId.get(req.employeeId);
                const balance = summaries.get(req.employeeId)?.currentBalance ?? 0;
                const { balanceAfter: after, overBalanceDays } = projections.get(req.id) ?? { balanceAfter: balance, overBalanceDays: 0 };
                const over = overBalanceDays > 0;
                const nextMonth = toMonthKey(req.endDate) > month;
                const clashes = requests.filter(
                  (r) => r.status === 'approved' && r.employeeId !== req.employeeId && r.startDate <= req.endDate && r.endDate >= req.startDate,
                );
                const own = req.employeeId === user.id;
                const letter = (req.letterBody ?? req.reason).replace(/^Hi,?\s*/i, '').split('\n').find((l) => l.trim()) ?? req.reason;
                return (
                  <li key={req.id} className="p-4 rounded-[12px] border border-[#E8E5F0] hover:border-[#CFC4E8] portal-transition">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
                      <Avatar name={emp?.name ?? 'Employee'} avatarUrl={emp?.avatarUrl} size="md" />
                      <div className="flex-1 min-w-[150px]">
                        <p className="text-[14px] font-semibold text-[#1B1530]">{emp?.name}</p>
                        <p className="text-[13px] text-[#5F5875] tabular-nums">
                          {formatDateRange(req.startDate, req.endDate)}, {req.type === 'optional' ? '1 day' : formatDaysUnit(req.days)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={() => navigate(`/manager/requests?status=pending&id=${req.id}`)}>
                          Read letter
                        </Button>
                        {own || over ? null : (
                          <Button variant="success" size="sm" loading={approvingId === req.id} onClick={() => approve(req)}>
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mt-3 text-[13px] text-[#1B1530] line-clamp-2">{letter}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#5F5875]">
                      <LeaveTypeText type={req.type} configs={leaveTypeConfigs} />
                      {req.type === 'optional' ? (
                        <span>Does not use the leave balance</span>
                      ) : over ? (
                        <span className="font-semibold text-[#991B1B]">{formatDaysUnit(overBalanceDays)} over balance, please review</span>
                      ) : (
                        <span>
                          Balance {formatDaysCount(balance)}, then {formatDaysCount(after)}
                          {nextMonth ? ' with the next credit' : ''}
                        </span>
                      )}
                      <span className={clashes.length ? 'text-[#92400E] font-medium' : undefined}>
                        {clashes.length ? `Also away: ${[...new Set(clashes.map((c) => byId.get(c.employeeId)?.name))].join(', ')}` : 'No one else is away'}
                      </span>
                      {own ? <span className="font-medium text-[#92400E]">The other manager decides this one</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {attendanceOn ? (
          <Card className="lg:col-span-5 flex flex-col">
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/manager/attendance')}>
                  Attendance
                </Button>
              }
            >
              Today’s team
            </SectionTitle>
            {!todayIsWorking && grouped.in.length === 0 ? (
              <EmptyState title={dayOff.label ?? 'Day off'} description="No attendance is expected today." />
            ) : (
              <>
                <div className="flex items-center gap-6">
                  <Donut data={todaySlices} center={`${grouped.in.length}/${team.length}`} caption="working" size={148} onSelect={(k) => setGroup(k === 'on_leave' ? 'leave' : k === 'absent' || k === 'not_signed_in' ? 'out' : 'in')} />
                  <ul className="flex-1 space-y-2 text-[13px]">
                    {todaySlices.map((s) => (
                      <li key={s.key} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[#1B1530]">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                          {s.name}
                        </span>
                        <span className="font-semibold tabular-nums">{s.value}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5 flex gap-1 p-1 rounded-[10px] bg-[#F3F0F9]" role="tablist" aria-label="Team today">
                  {([['in', 'Working'], ['leave', 'On leave'], ['out', dayEnded ? 'Absent' : 'Not in yet']] as Array<[TeamGroup, string]>).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={group === id}
                      onClick={() => setGroup(id)}
                      className={`flex-1 h-8 rounded-[8px] text-[12px] font-semibold cursor-pointer portal-transition ${
                        group === id ? 'bg-white text-[#3C1B8A] shadow-sm' : 'text-[#5F5875] hover:text-[#1B1530]'
                      }`}
                    >
                      {label} {grouped[id].length}
                    </button>
                  ))}
                </div>
                <ul className="mt-3 flex-1 max-h-[262px] overflow-y-auto thin-scroll pr-1">
                  {grouped[group].length === 0 ? (
                    <li className="py-6 text-center text-[13px] text-[#5F5875]">No one right now</li>
                  ) : (
                    grouped[group].map(({ employee, day }) => (
                      <li key={employee.id}>
                        <button
                          type="button"
                          onClick={() => navigate(`/manager/team/${employee.id}`)}
                          className="w-full flex items-center gap-3 py-2 px-1.5 rounded-[8px] text-left hover:bg-[#F6F5FA] cursor-pointer"
                        >
                          <Avatar name={employee.name} avatarUrl={employee.avatarUrl} size="sm" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-[13px] font-semibold text-[#1B1530] truncate">{employee.name}</span>
                            <span className="block text-[12px] text-[#5F5875]">{employee.department}</span>
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-[6px] text-[12px] font-semibold tabular-nums whitespace-nowrap"
                            style={{ backgroundColor: STATUS_COLORS[day.status].bg, color: STATUS_COLORS[day.status].text }}
                          >
                            {day.signInTime ? `${day.label} ${day.signInTime}` : day.label}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </>
            )}
          </Card>
        ) : (
          <Card className="lg:col-span-4">
            <SectionTitle>Away today</SectionTitle>
            {awayToday.length === 0 ? (
              <EmptyState title="Everyone is available" description="No approved leave today." />
            ) : (
              <ul className="space-y-3">
                {awayToday.map((r) => (
                  <li key={r.id} className="flex items-center gap-3">
                    <Avatar name={byId.get(r.employeeId)?.name ?? ''} avatarUrl={byId.get(r.employeeId)?.avatarUrl} size="sm" />
                    <span className="flex-1 text-[13px] font-semibold text-[#1B1530]">{byId.get(r.employeeId)?.name}</span>
                    <LeaveTypeText type={r.type} configs={leaveTypeConfigs} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {totalLeave > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <Card className="lg:col-span-7">
            <SectionTitle subtitle="Approved days, last 12 months. Click a bar to see the requests.">Leave by month</SectionTitle>
            <LeaveByMonthChart data={monthly} onSelect={openRequests} />
          </Card>
          <Card className="lg:col-span-5">
            <SectionTitle subtitle="Approved days, last 12 months">Leave by type</SectionTitle>
            <div className="flex flex-col sm:flex-row items-center gap-7 sm:min-h-[250px]">
              <Donut
                data={typeSlices}
                center={formatDaysCount(totalLeave)}
                caption="days"
                size={172}
                onSelect={(type) => openRequests({ type })}
              />
              <SliceLegend data={typeSlices} onSelect={(type) => openRequests({ type })} />
            </div>
          </Card>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {attendanceOn ? (
          <Card className="lg:col-span-7">
            <SectionTitle
              subtitle="Last 10 working days"
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/manager/calendar')}>
                  Full month
                </Button>
              }
            >
              Attendance register
            </SectionTitle>
            <div className="overflow-x-auto thin-scroll">
              <table className="w-full border-separate border-spacing-x-1 border-spacing-y-1.5">
                <thead>
                  <tr>
                    <th className="text-left text-[12px] font-medium text-[#5F5875]">Name</th>
                    {registerDays.map((d, i) => (
                      <th key={d} className={`${i < 5 ? 'hidden sm:table-cell' : ''} w-9 text-center text-[11px] font-medium leading-tight ${d === today ? 'text-[#6D1ECC]' : 'text-[#5F5875]'}`}>
                        {formatDayMonthWeekday(d).slice(0, 3)}
                        <span className="block text-[12px] font-semibold tabular-nums">{Number(d.slice(8))}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {register.map(({ employee, days }) => (
                    <tr key={employee.id}>
                      <th scope="row" className="pr-3 text-left">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={employee.name} avatarUrl={employee.avatarUrl} size="xs" />
                          <span className="text-[13px] font-medium text-[#1B1530] whitespace-nowrap">{employee.name}</span>
                        </span>
                      </th>
                      {days.map((d, i) => {
                        const c = STATUS_COLORS[d.status];
                        const label = `${employee.name}, ${formatShortDate(d.date)}: ${d.label}${d.signInTime ? `, in ${d.signInTime}` : ''}${d.signOutTime ? `, out ${d.signOutTime}` : ''}`;
                        return (
                          <td key={d.date} className={i < 5 ? 'hidden sm:table-cell p-0' : 'p-0'}>
                            <button
                              type="button"
                              title={label}
                              aria-label={label}
                              onClick={() => navigate(`/manager/attendance?date=${d.date}`)}
                              className="w-full cursor-pointer hover:ring-2 hover:ring-[#6D1ECC]/40 flex items-center justify-center h-8 min-w-[30px] rounded-[7px] text-[11px] font-bold"
                              style={{ backgroundColor: c.bg, color: c.text }}
                            >
                              {c.letter}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-[#5F5875]">
              {(['present', 'late', 'half_day', 'on_leave', 'absent', 'needs_correction'] as const).map((s) => (
                <li key={s} className="flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-[5px] inline-flex items-center justify-center text-[10px] font-bold" style={{ backgroundColor: STATUS_COLORS[s].bg, color: STATUS_COLORS[s].text }}>
                    {STATUS_COLORS[s].letter}
                  </span>
                  {STATUS_COLORS[s].label}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card className={attendanceOn ? 'lg:col-span-5' : 'lg:col-span-6'}>
          <SectionTitle subtitle="Numbers show how many people are on leave">Leave calendar</SectionTitle>
          <MonthCalendarGrid
            monthKey={calMonth}
            onChangeMonth={setCalMonth}
            holidayLists={holidayLists}
            requests={[]}
            teamCountByDate={awayByDate}
            onSelectDate={() => navigate('/manager/calendar')}
            mini
          />
          <ul className="mt-4 pt-3 border-t border-[#E8E5F0] space-y-2">
            {holidays.map((h) => (
              <li key={h.id} className="flex items-center gap-2.5 text-[13px]">
                <PartyPopper className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate font-medium text-[#1B1530]">{h.name}</span>
                <span className="text-[#5F5875] tabular-nums whitespace-nowrap">{formatShortDate(h.date)}</span>
              </li>
            ))}
            {holidayLists.some((l) => l.year === Number(today.slice(0, 4)) + 1) || today.slice(5) < '11-01' ? null : (
              <li>
                <button type="button" onClick={() => navigate('/manager/policy')} className="text-[13px] font-medium text-[#6D1ECC] hover:underline cursor-pointer">
                  Add the {Number(today.slice(0, 4)) + 1} holiday list
                </button>
              </li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
