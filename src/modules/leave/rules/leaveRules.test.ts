import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INITIAL_HOLIDAY_LISTS } from '../data/holidays2026.ts';
import type { LeavePolicyVersion, LeaveRequest } from '../types.ts';
import {
  DEFAULT_POLICY_VERSION,
  calculateMonthlyCredit,
  calculateMonthlyLedger,
  computeEmployeeLeaveSummary,
  getAffectedPastMonths,
  projectRequest,
  simulateNextCredit,
} from './balanceEngine.ts';
import { canApproveOptionalHoliday, validateLeaveRequest } from './validation.ts';
import { evaluateDateRange, isSelectableOptionalHoliday, isWorkingDay } from './workingDays.ts';

function makeRequest(overrides: Partial<LeaveRequest>): LeaveRequest {
  return {
    id: overrides.id ?? 'req-1',
    approvalId: overrides.approvalId ?? 'app-1',
    employeeId: overrides.employeeId ?? 'emp-1',
    type: overrides.type ?? 'casual',
    duration: overrides.duration ?? 'full',
    startDate: overrides.startDate ?? '2026-08-14',
    endDate: overrides.endDate ?? '2026-08-17',
    days: overrides.days ?? 2,
    daysByMonth: overrides.daysByMonth ?? { '2026-08': 2 },
    skippedDays: overrides.skippedDays ?? [],
    missingHolidayYears: overrides.missingHolidayYears ?? [],
    reason: overrides.reason ?? 'Test',
    status: overrides.status ?? 'approved',
    overBalanceDays: overrides.overBalanceDays ?? 0,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Avanzar Leave pure rules', () => {
  it('14 to 17 Aug 2026 = 2 days (15 Aug holiday, 16 Aug Sunday)', () => {
    const res = evaluateDateRange({
      startDate: '2026-08-14',
      endDate: '2026-08-17',
      duration: 'full',
      joiningDate: '2025-01-01',
      holidayLists: INITIAL_HOLIDAY_LISTS,
    });
    assert.equal(res.countedDays, 2);
    assert.equal(res.skippedDays.length, 2);
  });

  it('28 to 31 Dec 2026 = 4 days', () => {
    const res = evaluateDateRange({
      startDate: '2026-12-28',
      endDate: '2026-12-31',
      duration: 'full',
      joiningDate: '2025-01-01',
      holidayLists: INITIAL_HOLIDAY_LISTS,
    });
    assert.equal(res.countedDays, 4);
  });

  it('5 Dec 2026 is a working Saturday and 12 Dec 2026 is off', () => {
    assert.equal(isWorkingDay('2026-12-05', INITIAL_HOLIDAY_LISTS), true);
    assert.equal(isWorkingDay('2026-12-12', INITIAL_HOLIDAY_LISTS), false);
  });

  it('Joined 15 Mar 2026: March credit is 0.5', () => {
    const credit = calculateMonthlyCredit('2026-03-15', '2026-03', DEFAULT_POLICY_VERSION);
    assert.equal(credit, 0.5);
    assert.equal(calculateMonthlyCredit('2026-03-10', '2026-03', DEFAULT_POLICY_VERSION), 1);
    assert.equal(calculateMonthlyCredit('2026-03-21', '2026-03', DEFAULT_POLICY_VERSION), 0);
  });

  it('Balance 12, limit 12, next credit: 1 expires, balance stays 12', () => {
    const res = simulateNextCredit(12, 1, 12);
    assert.equal(res.expired, 1);
    assert.equal(res.nextBalance, 12);

    const ledger = calculateMonthlyLedger({
      employeeId: 'emp-cap',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      requests: [],
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [
        {
          id: 'ob-1',
          employeeId: 'emp-cap',
          effectiveMonth: '2026-11',
          balance: 12,
          reason: 'Opening',
          source: 'seed',
          updatedAt: '2026-11-01T00:00:00.000Z',
          updatedById: 'mgr',
        },
      ],
      confirmations: [],
    });
    const dec = ledger.find((r) => r.monthKey === '2026-12');
    assert.ok(dec);
    assert.equal(dec.credited, 1);
    assert.equal(dec.expired, 1);
    assert.equal(dec.remaining, 12);
  });

  it('Joined 7 Sep 2026 and took 5 days in December: 1 day over balance, balance 0', () => {
    const req = makeRequest({
      employeeId: 'emp-over',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      days: 5,
      daysByMonth: { '2026-12': 5 },
      status: 'approved',
    });
    const ledger = calculateMonthlyLedger({
      employeeId: 'emp-over',
      joiningDate: '2026-09-07',
      currentDate: '2026-12-24',
      requests: [req],
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
    });
    const dec = ledger.find((r) => r.monthKey === '2026-12');
    assert.ok(dec);
    assert.equal(dec.overBalance, 1);
    assert.equal(dec.remaining, 0);

    // Extra days are not deducted from later credits
    const janLedger = calculateMonthlyLedger({
      employeeId: 'emp-over',
      joiningDate: '2026-09-07',
      currentDate: '2027-01-10',
      requests: [req],
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
    });
    const jan = janLedger.find((r) => r.monthKey === '2027-01');
    assert.ok(jan);
    assert.equal(jan.remaining, 1);
  });

  it('Balance 9.5 with 2 days pending, applying for 2 more: 5.5 if all are approved', () => {
    const pendingReq = makeRequest({
      id: 'p-1',
      employeeId: 'emp-95',
      startDate: '2026-12-28',
      endDate: '2026-12-29',
      days: 2,
      daysByMonth: { '2026-12': 2 },
      status: 'pending',
    });
    const opening = [
      {
        id: 'ob-95',
        employeeId: 'emp-95',
        effectiveMonth: '2026-12',
        balance: 9.5,
        reason: 'Includes Dec credit',
        source: 'seed' as const,
        updatedAt: '2026-12-01T00:00:00.000Z',
        updatedById: 'mgr',
      },
    ];
    const summary = computeEmployeeLeaveSummary({
      employeeId: 'emp-95',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      requests: [pendingReq],
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: opening,
      confirmations: [],
    });
    assert.equal(summary.currentBalance, 9.5);
    assert.equal(summary.pendingDays, 2);

    const validation = validateLeaveRequest({
      employeeId: 'emp-95',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      type: 'casual',
      duration: 'full',
      startDate: '2026-12-30',
      endDate: '2026-12-31',
      existingRequests: [pendingReq],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: opening,
      confirmations: [],
    });
    assert.equal(validation.valid, true);
    assert.equal(validation.countedDays, 2);
    assert.equal(validation.balanceAfterIfApproved, 5.5);
    assert.equal(validation.overBalanceDays, 0);
  });

  it('Rejecting one optional holiday, approving two others, then trying to approve the first again: blocked', () => {
    const rejectedFirst = makeRequest({
      id: 'opt-1',
      employeeId: 'emp-opt',
      type: 'optional',
      startDate: '2026-01-14',
      endDate: '2026-01-14',
      days: 1,
      daysByMonth: { '2026-01': 1 },
      status: 'rejected',
    });
    const approvedSecond = makeRequest({
      id: 'opt-2',
      employeeId: 'emp-opt',
      type: 'optional',
      startDate: '2026-04-03',
      endDate: '2026-04-03',
      days: 1,
      daysByMonth: { '2026-04': 1 },
      status: 'approved',
    });
    const approvedThird = makeRequest({
      id: 'opt-3',
      employeeId: 'emp-opt',
      type: 'optional',
      startDate: '2026-10-20',
      endDate: '2026-10-20',
      days: 1,
      daysByMonth: { '2026-10': 1 },
      status: 'approved',
    });

    const check = canApproveOptionalHoliday({
      request: rejectedFirst,
      allRequests: [rejectedFirst, approvedSecond, approvedThird],
      policyVersions: [DEFAULT_POLICY_VERSION],
    });
    assert.equal(check.allowed, false);
  });

  it('Blocks optional holiday that falls on an already-off day (10 Nov Diwali / 15 Feb Sunday)', () => {
    assert.equal(isSelectableOptionalHoliday('2026-11-10', INITIAL_HOLIDAY_LISTS).selectable, false);
    assert.equal(isSelectableOptionalHoliday('2026-02-15', INITIAL_HOLIDAY_LISTS).selectable, false);
    assert.equal(isSelectableOptionalHoliday('2026-04-03', INITIAL_HOLIDAY_LISTS).selectable, true);
  });

  it('Allows first half and second half on same date, blocks duplicate first half', () => {
    const firstHalf = makeRequest({
      id: 'h-1',
      employeeId: 'emp-h',
      duration: 'first_half',
      startDate: '2026-12-29',
      endDate: '2026-12-29',
      days: 0.5,
      daysByMonth: { '2026-12': 0.5 },
      status: 'approved',
    });
    const secondCheck = validateLeaveRequest({
      employeeId: 'emp-h',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      type: 'casual',
      duration: 'second_half',
      startDate: '2026-12-29',
      endDate: '2026-12-29',
      existingRequests: [firstHalf],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
    });
    assert.equal(secondCheck.valid, true);
    assert.equal(secondCheck.countedDays, 0.5);

    const dupCheck = validateLeaveRequest({
      employeeId: 'emp-h',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      type: 'sick',
      duration: 'first_half',
      startDate: '2026-12-29',
      endDate: '2026-12-29',
      existingRequests: [firstHalf],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
    });
    assert.equal(dupCheck.valid, false);
  });

  it('Setting changes only affect current month onward and never rewrite past months', () => {
    const versions: LeavePolicyVersion[] = [
      DEFAULT_POLICY_VERSION,
      {
        effectiveMonth: '2026-12',
        monthlyCredit: 2,
        carryForwardLimit: 15,
        joiningCutoffFull: 15,
        joiningCutoffHalf: 25,
        optionalHolidayLimit: 2,
        updatedAt: '2026-12-01T00:00:00.000Z',
        updatedById: 'mgr',
      },
    ];
    const ledger = calculateMonthlyLedger({
      employeeId: 'emp-pol',
      joiningDate: '2026-06-12',
      currentDate: '2026-12-24',
      requests: [],
      policyVersions: versions,
      openingBalances: [],
      confirmations: [],
    });
    assert.equal(ledger.find((r) => r.monthKey === '2026-06')?.credited, 0.5);
    assert.equal(ledger.find((r) => r.monthKey === '2026-11')?.credited, 1);
    assert.equal(ledger.find((r) => r.monthKey === '2026-12')?.credited, 2);
  });

  it('Warns when a request falls in a year without a holiday list (2027)', () => {
    const check = validateLeaveRequest({
      employeeId: 'emp-w',
      joiningDate: '2025-01-01',
      currentDate: '2026-12-24',
      type: 'casual',
      duration: 'full',
      startDate: '2027-01-04',
      endDate: '2027-01-05',
      existingRequests: [],
      holidayLists: INITIAL_HOLIDAY_LISTS,
      policyVersions: [DEFAULT_POLICY_VERSION],
      openingBalances: [],
      confirmations: [],
    });
    assert.equal(check.valid, true);
    assert.deepEqual(check.missingHolidayYears, [2027]);
    assert.ok(check.warnings.some((w) => w.includes('2027')));
  });

  it('Clears confirmations for affected past months on late approval', () => {
    const pastReq = makeRequest({
      startDate: '2026-10-05',
      endDate: '2026-10-06',
      daysByMonth: { '2026-10': 2 },
    });
    const affected = getAffectedPastMonths(pastReq, '2026-12-24');
    assert.deepEqual(affected, ['2026-10', '2026-11']);
  });
});

describe('Balance after a request that crosses a month', () => {
  const base = {
    employeeId: 'p1',
    joiningDate: '2026-08-18',
    currentDate: '2026-12-24',
    requests: [] as LeaveRequest[],
    policyVersions: [DEFAULT_POLICY_VERSION],
    openingBalances: [{ id: 'o', employeeId: 'p1', effectiveMonth: '2026-12', balance: 2.5, reason: '', source: 'manual' as const, updatedAt: '', updatedById: '' }],
  };
  const request = (daysByMonth: Record<string, number>, endDate: string) => ({ type: 'casual' as const, startDate: '2026-12-31', endDate, daysByMonth });

  it('counts the credit that arrives on 1 January', () => {
    assert.deepEqual(projectRequest({ ...base, request: request({ '2026-12': 1, '2027-01': 2 }, '2027-01-02') }), { balanceAfter: 0.5, overBalanceDays: 0 });
  });
  it('still flags days that are really over balance', () => {
    assert.deepEqual(projectRequest({ ...base, request: request({ '2026-12': 1, '2027-01': 5 }, '2027-01-06') }), { balanceAfter: 0, overBalanceDays: 2.5 });
  });
});
