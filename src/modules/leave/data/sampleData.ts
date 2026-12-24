/**
 * SAMPLE RECORDS. The names and emails are the Avanzar team. Everything else
 * (joining dates, balances, leave, attendance, tasks) is made up so that the
 * prototype can be reviewed. Delete this file before real use.
 */
import { addDays, addMonths, getDayOfWeek, listDatesInRange, toMonthKey } from '../../../core/dateUtils.ts';
import type {
  AppNotification,
  ApprovalRecord,
  AttendanceCorrectionRequest,
  AttendanceRecord,
  AuditEntry,
  Employee,
  PortalSettings,
  WorkTask,
} from '../../../core/types.ts';
import { DEFAULT_ATTENDANCE_POLICY } from '../../attendance/attendanceRules.ts';
import { DEFAULT_POLICY_VERSION } from '../rules/balanceEngine.ts';
import { evaluateDateRange, isSelectableOptionalHoliday, isWorkingDay } from '../rules/workingDays.ts';
import {
  DEFAULT_LEAVE_TYPE_CONFIGS,
  type HolidayListYear,
  type LeaveDuration,
  type LeaveRequest,
  type LeaveType,
  type MonthConfirmation,
  type OpeningBalanceEntry,
} from '../types.ts';
import { INITIAL_HOLIDAY_LISTS } from './holidays2026.ts';

const NAVEEN = 'avz-naveen';
const CHIRAG = 'avz-chirag';

/** joinedDaysAgo and opening are samples, not real employment details. */
const TEAM = [
  { id: NAVEEN, name: 'Naveen Sharma', email: 'naveen@avanzarhealth.com', department: 'Management', designation: 'Manager', manager: true, joinedDaysAgo: 1090, opening: 5 },
  { id: CHIRAG, name: 'Chirag', email: 'chirag@avanzarhealth.com', department: 'Management', designation: 'Manager', manager: true, joinedDaysAgo: 940, opening: 4 },
  { id: 'avz-nimisha', name: 'Nimisha', email: 'nimisha@avanzarhealth.com', department: 'Ads', designation: 'Ads Specialist', joinedDaysAgo: 655, opening: 3 },
  { id: 'avz-malati', name: 'Malati', email: 'avanzar.malati@gmail.com', department: 'Tech', designation: 'Tech', joinedDaysAgo: 430, opening: 2 },
  { id: 'avz-harika', name: 'Harika', email: 'harika.avanzar@gmail.com', department: 'Tech', designation: 'Tech', joinedDaysAgo: 512, opening: 2.5 },
  { id: 'avz-sunny', name: 'Sunny', email: 'sunny.avanzar@gmail.com', department: 'Tech', designation: 'Tech', joinedDaysAgo: 820, opening: 4 },
  { id: 'avz-suman', name: 'Suman Paul', email: 'suman.paul@avanzarhealth.com', department: 'SEO', designation: 'SEO', joinedDaysAgo: 1015, opening: 3.5 },
  { id: 'avz-afzal', name: 'Afzal', email: 'afzal.avanzar@gmail.com', department: 'SEO', designation: 'SEO', joinedDaysAgo: 268, opening: 0 },
  { id: 'avz-mansi', name: 'Mansi', email: 'mansi.avanzar@gmail.com', department: 'SEO', designation: 'SEO', joinedDaysAgo: 575, opening: 3 },
  { id: 'avz-foram', name: 'Foram', email: 'foramgbhuta@gmail.com', department: 'Content', designation: 'Content Writer', joinedDaysAgo: 128, opening: 0 },
  { id: 'avz-ashana', name: 'Ashana', email: 'ashana.avanzarteam@gmail.com', department: 'Design', designation: 'Designer', joinedDaysAgo: 700, opening: 3 },
] satisfies Array<{
  id: string; name: string; email: string; department: string; designation: string;
  manager?: boolean; joinedDaysAgo: number; opening: number;
}>;

export const SAMPLE_PORTAL_SETTINGS: PortalSettings = {
  modules: { attendance: true, tasks: false, records: false, payroll: false },
  attendanceEnabledDate: null,
  employeeWelcomeMessage: '',
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedById: 'system',
};

type Letter = [subject: string, body: string];
const LETTERS: Record<string, Letter> = {
  family: ['Leave for a family function', 'We have a family function at home and I need to be there to help. I will finish my current work before I leave and share a short handover.'],
  travel: ['Leave for travel', 'I am travelling to my hometown and would like to take leave for these dates. My pending work will be completed before I go.'],
  personal: ['Leave for personal work', 'I have some personal work to complete and would like to take leave. I will be reachable on phone if anything is urgent.'],
  festival: ['Leave for a festival', 'I would like to spend the festival with my family. I will complete my tasks for the week in advance.'],
  half: ['Half-day leave', 'I need to finish some personal work and would like to take a half day. I will be available for the rest of the day.'],
  sick: ['Sick leave', 'Not feeling well today, so I would like to take leave and rest.'],
  optional: ['Optional holiday', 'I would like to take this as one of my optional holidays.'],
};

/** at = working days from today (negative = past). */
interface Spec {
  who: string;
  at: number;
  len?: number;
  type: LeaveType;
  duration?: LeaveDuration;
  letter: keyof typeof LETTERS;
  status?: LeaveRequest['status'];
  note?: string;
}
const SPECS: Spec[] = [
  { who: 'avz-suman', at: -262, type: 'sick', letter: 'sick' },
  { who: 'avz-sunny', at: -252, len: 2, type: 'casual', letter: 'family' },
  { who: 'avz-mansi', at: -240, len: 1, type: 'casual', letter: 'personal' },
  { who: 'avz-malati', at: -228, type: 'sick', letter: 'sick' },
  { who: 'avz-nimisha', at: -212, len: 2, type: 'casual', letter: 'travel' },
  { who: 'avz-nimisha', at: -96, type: 'sick', letter: 'sick' },
  { who: 'avz-nimisha', at: -31, len: 2, type: 'paid', letter: 'family' },
  { who: 'avz-malati', at: -188, len: 2, type: 'casual', letter: 'family' },
  { who: 'avz-malati', at: -74, type: 'casual', duration: 'second_half', letter: 'half' },
  { who: 'avz-malati', at: -40, len: 3, type: 'paid', letter: 'festival' },
  { who: 'avz-harika', at: -160, len: 3, type: 'paid', letter: 'travel' },
  { who: 'avz-harika', at: -58, type: 'sick', letter: 'sick' },
  { who: 'avz-harika', at: -9, type: 'casual', duration: 'first_half', letter: 'half' },
  { who: 'avz-sunny', at: -201, type: 'sick', letter: 'sick' },
  { who: 'avz-sunny', at: -118, len: 4, type: 'casual', letter: 'travel' },
  { who: 'avz-sunny', at: 0, len: 1, type: 'casual', letter: 'personal' },
  { who: 'avz-suman', at: -176, len: 2, type: 'paid', letter: 'family' },
  { who: 'avz-suman', at: -83, len: 2, type: 'casual', letter: 'personal' },
  { who: 'avz-suman', at: -17, type: 'sick', letter: 'sick' },
  { who: 'avz-afzal', at: -132, type: 'casual', letter: 'personal' },
  { who: 'avz-afzal', at: -51, len: 2, type: 'casual', letter: 'family' },
  { who: 'avz-mansi', at: -194, type: 'casual', duration: 'first_half', letter: 'half' },
  { who: 'avz-mansi', at: -109, len: 3, type: 'paid', letter: 'travel' },
  { who: 'avz-mansi', at: -24, type: 'sick', letter: 'sick' },
  { who: 'avz-foram', at: -47, type: 'casual', letter: 'personal' },
  { who: 'avz-foram', at: -13, type: 'sick', letter: 'sick' },
  { who: 'avz-ashana', at: -145, len: 2, type: 'casual', letter: 'family' },
  { who: 'avz-ashana', at: -66, type: 'paid', letter: 'personal' },
  { who: 'avz-ashana', at: 1, len: 2, type: 'paid', letter: 'travel' },
  { who: NAVEEN, at: -90, len: 3, type: 'paid', letter: 'travel' },
  { who: CHIRAG, at: -122, len: 2, type: 'casual', letter: 'family' },
  { who: 'avz-suman', at: -62, len: 2, type: 'casual', letter: 'travel', status: 'rejected', note: 'Two people from SEO are already away on these dates. Please pick another date.' },
  { who: 'avz-malati', at: 2, len: 2, type: 'casual', letter: 'travel', status: 'pending' },
  { who: 'avz-foram', at: 4, len: 3, type: 'paid', letter: 'family', status: 'pending' },
  { who: 'avz-afzal', at: 3, type: 'casual', duration: 'second_half', letter: 'half', status: 'pending' },
];
/** Which of the most recent optional holidays each person took (0 = latest). */
const OPTIONAL_PICKS: Array<[who: string, latest: number]> = [
  ['avz-nimisha', 1], ['avz-harika', 1], ['avz-malati', 2], ['avz-sunny', 0], ['avz-mansi', 2], ['avz-ashana', 1], ['avz-suman', 3],
];

const iso = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`).toISOString();
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const clock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

/** Working day `offset` places from today. 0 = today, or the next working day when today is off. */
export function workingDayFrom(today: string, offset: number, lists: HolidayListYear[] = INITIAL_HOLIDAY_LISTS): string {
  let date = today;
  while (!isWorkingDay(date, lists)) date = addDays(date, 1);
  const step = offset < 0 ? -1 : 1;
  for (let left = Math.abs(offset); left > 0; ) {
    date = addDays(date, step);
    if (isWorkingDay(date, lists)) left -= 1;
  }
  return date;
}

function plannedDay(employeeId: string, date: string): { signIn: string; signOut: string } {
  // Late arrivals and short days rotate evenly, so nobody stands out
  const person = TEAM.findIndex((m) => m.id === employeeId);
  const day = Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const slot = day * 5 + person * 7;
  const jitter = (day * 37 + person * 53 + day * person * 11) % 28;
  if (slot % 43 === 0) return { signIn: clock(588 + (jitter % 12)), signOut: clock(808 + (jitter % 10)) };
  if (slot % 17 === 0) return { signIn: clock(618 + jitter), signOut: clock(1150 + jitter) };
  return { signIn: clock(580 + jitter), signOut: clock(1141 + ((jitter * 5) % 34)) };
}

/** Adds sample sign-ins for each working day in the range. Existing records are never changed, except to close an open sample day. */
export function fillSampleAttendance(params: {
  records: AttendanceRecord[];
  employees: Employee[];
  requests: LeaveRequest[];
  holidayLists: HolidayListYear[];
  from: string;
  today: string;
  nowTime: string;
}): AttendanceRecord[] {
  const { employees, requests, holidayLists, from, today, nowTime } = params;
  const byKey = new Map(params.records.map((r) => [`${r.employeeId}|${r.date}`, r]));
  const team = employees.filter((e) => e.active && e.roleId === 'employee' && TEAM.some((m) => m.id === e.id));

  for (const date of listDatesInRange(from, today)) {
    if (!isWorkingDay(date, holidayLists)) continue;
    const passed = (time: string) => date < today || minutes(time) <= minutes(nowTime);
    for (const emp of team) {
      if (!emp.joiningDate || date < emp.joiningDate) continue;
      const leave = requests.find(
        (r) => r.employeeId === emp.id && r.status === 'approved' && r.startDate <= date && r.endDate >= date,
      );
      if (leave?.duration === 'full') continue;

      const plan = plannedDay(emp.id, date);
      if (leave?.duration === 'first_half') plan.signIn = '14:00';
      if (leave?.duration === 'second_half') plan.signOut = '14:00';

      const key = `${emp.id}|${date}`;
      const existing = byKey.get(key);
      if (existing) {
        if (existing.id.startsWith('att-') && !existing.signOutTime && !existing.note && passed(plan.signOut)) {
          byKey.set(key, { ...existing, signOutTime: plan.signOut, updatedAt: iso(date, plan.signOut) });
        }
        continue;
      }
      // Harika stays signed out during the day so a viewer can try the Sign in button
      if (date === today && emp.id === 'avz-harika' && minutes(nowTime) < minutes(DEFAULT_ATTENDANCE_POLICY.endTime)) continue;
      if (!passed(plan.signIn)) continue;
      const done = passed(plan.signOut);
      byKey.set(key, {
        id: `att-${emp.id}-${date}`,
        employeeId: emp.id,
        date,
        signInTime: plan.signIn,
        signOutTime: done ? plan.signOut : undefined,
        updatedAt: iso(date, done ? plan.signOut : plan.signIn),
      });
    }
  }
  return [...byKey.values()];
}

export function buildSampleData(today: string, nowTime: string) {
  const holidayLists = INITIAL_HOLIDAY_LISTS;
  const month = toMonthKey(today);
  const recordsStart = addMonths(month, -11);

  const employees: Employee[] = TEAM.map((m, i) => {
    let joiningDate = addDays(today, -m.joinedDaysAgo);
    while (getDayOfWeek(joiningDate) === 0 || getDayOfWeek(joiningDate) === 6) joiningDate = addDays(joiningDate, 1);
    return {
      id: m.id,
      employeeCode: `AVZ-${String(i + 1).padStart(3, '0')}`,
      name: m.name,
      email: m.email,
      department: m.department,
      designation: m.designation,
      joiningDate,
      roleId: 'manager' in m && m.manager ? 'manager' : 'employee',
      active: true,
      setupComplete: true,
      createdAt: iso(joiningDate, '10:00'),
      updatedAt: iso(joiningDate, '10:00'),
    };
  });
  const byId = new Map(employees.map((e) => [e.id, e]));

  const openingBalances: OpeningBalanceEntry[] = [];
  for (const m of TEAM) {
    if (toMonthKey(byId.get(m.id)!.joiningDate) >= recordsStart) continue;
    openingBalances.push({
      id: `ob-${m.id}`,
      employeeId: m.id,
      effectiveMonth: recordsStart,
      balance: m.opening,
      reason: 'Balance carried in when records moved to Avanzar Leave',
      source: 'seed',
      startsLedger: true,
      updatedAt: iso(`${recordsStart}-01`, '10:30'),
      updatedById: NAVEEN,
    });
  }

  const requests: LeaveRequest[] = [];
  const approvals: ApprovalRecord[] = [];
  const audit: AuditEntry[] = [];
  const notifications: AppNotification[] = [];

  const add = (spec: Spec, startDate: string, endDate: string) => {
    const emp = byId.get(spec.who)!;
    if (startDate <= emp.joiningDate || startDate < `${recordsStart}-01`) return;
    const status = spec.status ?? 'approved';
    const duration = spec.duration ?? 'full';
    const clash = requests.some(
      (r) => r.employeeId === emp.id && r.status !== 'rejected' && status !== 'rejected' && r.startDate <= endDate && r.endDate >= startDate,
    );
    if (clash) return;

    const evaluation = evaluateDateRange({ startDate, endDate, duration, joiningDate: emp.joiningDate, holidayLists });
    const n = requests.length + 1;
    const id = `req-${n}`;
    const [subject, text] = LETTERS[spec.letter];
    const decider = byId.get(emp.id === NAVEEN ? CHIRAG : emp.id === CHIRAG ? NAVEEN : n % 3 === 0 ? CHIRAG : NAVEEN)!;
    const created =
      status === 'pending'
        ? iso(addDays(today, -1 - (n % 2)), `1${n % 6}:20`)
        : iso(spec.type === 'sick' ? startDate : addDays(startDate, -5 - (n % 5)), spec.type === 'sick' ? '08:40' : `1${n % 7}:15`);
    const decidedAt =
      status === 'pending' ? undefined : iso(spec.type === 'sick' ? startDate : addDays(startDate, -4 - (n % 5)), '09:45');
    const decided = decidedAt
      ? { decidedById: decider.id, decidedAt, decisionComment: spec.note }
      : {};

    requests.push({
      id,
      approvalId: `apr-${id}`,
      employeeId: emp.id,
      type: spec.type,
      duration,
      startDate,
      endDate,
      days: evaluation.countedDays,
      daysByMonth: evaluation.daysByMonth,
      skippedDays: evaluation.skippedDays,
      missingHolidayYears: evaluation.missingHolidayYears,
      reason: subject,
      letterSubject: subject,
      letterBody: `Hi,\n\n${text}\n\nThank you,\n${emp.name}`,
      status,
      overBalanceDays: 0,
      ...decided,
      decidedByName: decidedAt ? decider.name : undefined,
      createdAt: created,
      updatedAt: decidedAt ?? created,
    });
    approvals.push({
      id: `apr-${id}`,
      module: 'leave',
      entityType: 'leave_request',
      entityId: id,
      requesterId: emp.id,
      status,
      ...decided,
      history: [
        { id: `ev-${n}-1`, action: 'submitted', actorId: emp.id, actorName: emp.name, comment: subject, timestamp: created, nextStatus: 'pending' },
        ...(decidedAt && (status === 'approved' || status === 'rejected')
          ? [{ id: `ev-${n}-2`, action: status, actorId: decider.id, actorName: decider.name, comment: spec.note, timestamp: decidedAt, previousStatus: 'pending' as const, nextStatus: status }]
          : []),
      ],
      createdAt: created,
      updatedAt: decidedAt ?? created,
    });

    const typeLabel = DEFAULT_LEAVE_TYPE_CONFIGS.find((c) => c.id === spec.type)!.label;
    if (decidedAt) {
      audit.push({
        id: `aud-${n}`,
        actorId: decider.id,
        actorName: decider.name,
        action: `leave.${status}`,
        entityType: 'leave_request',
        entityId: id,
        summary: `${decider.name} ${status} ${emp.name}’s ${typeLabel.toLowerCase()} request.`,
        oldValue: { status: 'pending' },
        newValue: { status },
        timestamp: decidedAt,
      });
    }
    const note = (to: Employee, title: string, message: string, category: 'request' | 'decision', linkTo: string, at: string, read: boolean) =>
      notifications.push({
        id: `ntf-${notifications.length + 1}`,
        module: 'leave',
        recipientId: to.id,
        title,
        message,
        category,
        linkTo,
        read,
        createdAt: at,
        emailPreview: {
          to: to.email,
          toName: to.name,
          from: 'leave-notifications@avanzarhealth.example.com',
          subject: title,
          body: `Hi ${to.name.split(' ')[0]},\n\n${message}\n\nView details in Avanzar Leave.`,
        },
      });
    if (status === 'pending') {
      for (const id2 of [NAVEEN, CHIRAG]) {
        note(byId.get(id2)!, `New leave request from ${emp.name}`, `${subject}: ${typeLabel}, starting ${startDate}.`, 'request', '/manager/requests', created, false);
      }
    } else if (decidedAt && decidedAt > iso(addDays(today, -45), '00:00')) {
      const verb = status === 'approved' ? 'approved' : 'rejected';
      note(emp, `${subject}: ${verb}`, `${decider.name} ${verb} your request.${spec.note ? ` ${spec.note}` : ''}`, 'decision', emp.roleId === 'manager' ? '/manager/my-leave' : '/employee/my-leave', decidedAt, decidedAt < iso(addDays(today, -14), '00:00'));
    }
  };

  for (const spec of SPECS) {
    const start = workingDayFrom(today, spec.at);
    add(spec, start, workingDayFrom(start, (spec.len ?? 1) - 1));
  }
  const pastOptional = holidayLists
    .flatMap((l) => l.holidays)
    .filter((h) => h.kind === 'optional' && h.date < today && isSelectableOptionalHoliday(h.date, holidayLists))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const [who, latest] of OPTIONAL_PICKS) {
    const holiday = pastOptional[latest];
    if (holiday) add({ who, at: 0, type: 'optional', letter: 'optional' }, holiday.date, holiday.date);
  }

  const lastMonth = addMonths(month, -1);
  const confirmations: MonthConfirmation[] = [];
  employees.forEach((e, i) => {
    let m = toMonthKey(e.joiningDate) > recordsStart ? toMonthKey(e.joiningDate) : recordsStart;
    for (; m < month; m = addMonths(m, 1)) {
      if (m === lastMonth && i % 4 === 0) continue;
      confirmations.push({ id: `${e.id}:${m}`, employeeId: e.id, monthKey: m, confirmedAt: iso(`${addMonths(m, 1)}-02`, '11:00') });
    }
  });

  const attendanceStart = addDays(today, -60);
  const attendanceRecords = fillSampleAttendance({ records: [], employees, requests, holidayLists, from: attendanceStart, today, nowTime });
  const missed = attendanceRecords.find((r) => r.employeeId === 'avz-mansi' && r.date === workingDayFrom(today, -3));
  const attendanceCorrections: AttendanceCorrectionRequest[] = [];
  if (missed?.signInTime && missed.signOutTime) {
    attendanceCorrections.push({
      id: 'cor-1',
      employeeId: missed.employeeId,
      date: missed.date,
      requestedSignIn: missed.signInTime,
      requestedSignOut: missed.signOutTime,
      reason: 'I forgot to sign out before leaving.',
      status: 'pending',
      createdAt: iso(addDays(missed.date, 1), '10:10'),
    });
    missed.signOutTime = undefined;
    missed.note = 'Sign-out missing';
  }

  audit.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

  return {
    portalSettings: { ...SAMPLE_PORTAL_SETTINGS, modules: { ...SAMPLE_PORTAL_SETTINGS.modules }, attendanceEnabledDate: attendanceStart },
    employees,
    policyVersions: [{ ...DEFAULT_POLICY_VERSION, effectiveMonth: recordsStart < DEFAULT_POLICY_VERSION.effectiveMonth ? recordsStart : DEFAULT_POLICY_VERSION.effectiveMonth }],
    leaveTypeConfigs: DEFAULT_LEAVE_TYPE_CONFIGS,
    holidayLists,
    openingBalances,
    requests,
    approvals,
    confirmations,
    notifications,
    audit,
    attendanceRecords,
    attendancePolicies: [{ ...DEFAULT_ATTENDANCE_POLICY, effectiveDate: attendanceStart < DEFAULT_ATTENDANCE_POLICY.effectiveDate ? attendanceStart : DEFAULT_ATTENDANCE_POLICY.effectiveDate }],
    attendanceCorrections,
    tasks: buildSampleTasks(today),
  };
}

function buildSampleTasks(today: string): WorkTask[] {
  const rows: Array<[string, string, string, WorkTask['priority'], WorkTask['status'], number, number, number]> = [
    ['avz-harika', 'Update the clinic landing page', 'Website', 'high', 'in_progress', 2, 8, 4.5],
    ['avz-malati', 'Fix the contact form on mobile', 'Website', 'medium', 'todo', 4, 3, 0],
    ['avz-sunny', 'Set up weekly site backups', 'Website', 'medium', 'done', -1, 4, 3.5],
    ['avz-suman', 'Keyword list for the January blogs', 'SEO', 'high', 'in_progress', 1, 6, 3],
    ['avz-afzal', 'Check broken links', 'SEO', 'low', 'todo', 5, 2, 0],
    ['avz-foram', 'Write two blog drafts', 'Content', 'high', 'in_progress', 3, 10, 6],
    ['avz-ashana', 'Social media banners', 'Design', 'medium', 'blocked', 0, 5, 2],
    ['avz-nimisha', 'Monthly ads report', 'Ads', 'medium', 'todo', 4, 4, 0],
  ];
  const created = iso(addDays(today, -6), '10:30');
  return rows.map(([assigneeId, title, project, priority, status, due, estimatedHours, hours], i) => ({
    id: `task-${i + 1}`,
    title,
    description: '',
    assigneeId,
    project,
    priority,
    dueDate: workingDayFrom(today, due),
    estimatedHours,
    status,
    comments: [],
    history: [],
    hourLogs: hours ? [{ id: `log-${i + 1}`, employeeId: assigneeId, date: workingDayFrom(today, -1), hours, note: 'Work in progress', createdAt: created }] : [],
    createdById: NAVEEN,
    createdAt: created,
    updatedAt: created,
  }));
}
