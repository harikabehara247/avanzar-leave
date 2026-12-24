import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INITIAL_HOLIDAY_LISTS } from '../leave/data/holidays2026.ts';
import { DEFAULT_POLICY_VERSION } from '../leave/rules/balanceEngine.ts';
import type { LeaveRequest } from '../leave/types.ts';
import {
  DEFAULT_ATTENDANCE_POLICY,
  evaluateEmployeeDayAttendance,
} from './attendanceRules.ts';
import { buildPayrollSummaryRows } from '../payroll/payrollRules.ts';

const emp = { id: 'e1', joiningDate: '2026-01-01' };

function makeLeave(overrides: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: 'l1',
    approvalId: 'a1',
    employeeId: 'e1',
    type: 'casual',
    duration: 'full',
    startDate: '2026-12-22',
    endDate: '2026-12-22',
    days: 1,
    daysByMonth: { '2026-12': 1 },
    skippedDays: [],
    missingHolidayYears: [],
    reason: 'Leave',
    status: 'approved',
    overBalanceDays: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('Attendance & Payroll Summary rules', () => {
  it('On-time sign-in (<= 10:15) is Present; after 10:15 is Late', () => {
    const onTime = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'r1', employeeId: 'e1', date: '2026-12-22', signInTime: '10:15', signOutTime: '19:00', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(onTime.status, 'present');

    const late = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'r2', employeeId: 'e1', date: '2026-12-22', signInTime: '10:16', signOutTime: '19:00', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(late.status, 'late');
  });

  it('Below 4 hours after sign-out is Half day', () => {
    const res = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'r3', employeeId: 'e1', date: '2026-12-22', signInTime: '10:00', signOutTime: '13:30', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(res.status, 'half_day');
    assert.equal(res.hoursWorked, 3.5);
  });

  it('Missing sign-out on past day = Needs correction and hoursWorked is null (never guessed)', () => {
    const res = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'r4', employeeId: 'e1', date: '2026-12-22', signInTime: '10:00', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(res.status, 'needs_correction');
    assert.equal(res.hoursWorked, null);
  });

  it('Today shows Not signed in yet before endTime (19:00), and Absent after', () => {
    const during = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-24',
      today: '2026-12-24',
      currentTimeIST: '15:00',
      attendanceEnabledDate: '2026-10-01',
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(during.status, 'not_signed_in');

    const after = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-24',
      today: '2026-12-24',
      currentTimeIST: '19:30',
      attendanceEnabledDate: '2026-10-01',
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(after.status, 'absent');
  });

  it('Holiday/day off is never Absent; working on one = Worked on day off', () => {
    const holidayIdle = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-25',
      today: '2026-12-26',
      currentTimeIST: '10:00',
      attendanceEnabledDate: '2026-10-01',
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(holidayIdle.status, 'holiday');

    const holidayWorked = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-25',
      today: '2026-12-26',
      currentTimeIST: '10:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'r5', employeeId: 'e1', date: '2026-12-25', signInTime: '11:00', signOutTime: '15:00', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(holidayWorked.status, 'worked_on_day_off');
  });

  it('Never marks Absent before joining date or before attendance enabled date', () => {
    const beforeEnable = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-09-10',
      today: '2026-12-24',
      currentTimeIST: '10:00',
      attendanceEnabledDate: '2026-10-01',
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(beforeEnable.status, 'not_tracked');

    const beforeJoin = evaluateEmployeeDayAttendance({
      employee: { id: 'e2', joiningDate: '2026-11-15' },
      date: '2026-11-11',
      today: '2026-12-24',
      currentTimeIST: '10:00',
      attendanceEnabledDate: '2026-10-01',
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(beforeJoin.status, 'not_tracked');
  });

  it('Approved full-day leave = On leave; approved half-day leave + attendance shows both halves', () => {
    const full = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      requests: [makeLeave({ duration: 'full' })],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(full.status, 'on_leave');

    const half = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'rh', employeeId: 'e1', date: '2026-12-22', signInTime: '14:00', signOutTime: '19:00', updatedAt: '' },
      requests: [makeLeave({ duration: 'first_half', days: 0.5, daysByMonth: { '2026-12': 0.5 } })],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_ATTENDANCE_POLICY],
    });
    assert.equal(half.status, 'half_day');
    assert.equal(half.hasHalfDayLeave, true);
    assert.equal(half.halfDayLeaveSlot, 'first_half');
  });

  it('Policy changes never alter past days', () => {
    const policies = [
      DEFAULT_ATTENDANCE_POLICY,
      { ...DEFAULT_ATTENDANCE_POLICY, effectiveDate: '2026-12-23', startTime: '09:00', lateGraceMinutes: 0 },
    ];
    const pastDay = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-22',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'p1', employeeId: 'e1', date: '2026-12-22', signInTime: '09:30', signOutTime: '18:30', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: policies,
    });
    assert.equal(pastDay.status, 'present');

    const newDay = evaluateEmployeeDayAttendance({
      employee: emp,
      date: '2026-12-23',
      today: '2026-12-24',
      currentTimeIST: '11:00',
      attendanceEnabledDate: '2026-10-01',
      record: { id: 'p2', employeeId: 'e1', date: '2026-12-23', signInTime: '09:30', signOutTime: '18:30', updatedAt: '' },
      requests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: policies,
    });
    assert.equal(newDay.status, 'late');
  });

  it('Payroll summary omits attendance columns when Attendance module is OFF', () => {
    const fullEmp = {
      id: 'e1',
      employeeCode: 'AVZ-1',
      name: 'Test',
      email: 't@example.com',
      department: 'Eng',
      designation: 'Dev',
      joiningDate: '2026-01-01',
      roleId: 'employee' as const,
      active: true,
      createdAt: '',
      updatedAt: '',
    };
    const offRows = buildPayrollSummaryRows({
      employees: [fullEmp],
      monthKey: '2026-12',
      today: '2026-12-24',
      currentTimeIST: '15:00',
      attendanceEnabled: false,
      attendanceEnabledDate: null,
      attendanceRecords: [],
      attendancePolicies: [DEFAULT_ATTENDANCE_POLICY],
      leaveRequests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      leavePolicies: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
      adjustments: [],
    });
    assert.equal(offRows[0].presentDays, undefined);
    assert.equal(offRows[0].absentDays, undefined);
    assert.ok(offRows[0].workingDays > 0);
  });
});
