import {
  compareMonths,
  getNextMonthFirst,
  listMonthsInRange,
  parseDate,
  parseMonthKey,
  roundLeave,
  toMonthKey,
} from '../../../core/dateUtils.ts';
import type {
  EmployeeLeaveSummary,
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  MonthlyLedgerRow,
  OpeningBalanceEntry,
} from '../types.ts';

export const DEFAULT_POLICY_VERSION: LeavePolicyVersion = {
  effectiveMonth: '2026-01',
  monthlyCredit: 1,
  carryForwardLimit: 12,
  joiningCutoffFull: 10,
  joiningCutoffHalf: 20,
  optionalHolidayLimit: 2,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedById: 'system',
};

/**
 * Picks the policy version effective for a given YYYY-MM month.
 * Changes made in a later month never alter past months.
 */
export function getEffectivePolicy(
  policyVersions: LeavePolicyVersion[],
  monthKey: string,
): LeavePolicyVersion {
  if (policyVersions.length === 0) return DEFAULT_POLICY_VERSION;
  const sorted = [...policyVersions].sort((a, b) => compareMonths(a.effectiveMonth, b.effectiveMonth));
  let chosen = sorted[0];
  for (const version of sorted) {
    if (version.effectiveMonth <= monthKey) {
      chosen = version;
    } else {
      break;
    }
  }
  return chosen;
}

/**
 * Computes monthly credit for a given employee in a given month.
 * Joining month: day 1..cutoffFull -> full credit; next..cutoffHalf -> half credit; later -> 0.
 */
export function calculateMonthlyCredit(
  joiningDate: string,
  monthKey: string,
  policy: LeavePolicyVersion,
): number {
  const joinMonth = toMonthKey(joiningDate);
  if (monthKey < joinMonth) return 0;
  if (monthKey > joinMonth) return roundLeave(policy.monthlyCredit);

  const { day } = parseDate(joiningDate);
  if (day <= policy.joiningCutoffFull) {
    return roundLeave(policy.monthlyCredit);
  }
  if (day <= policy.joiningCutoffHalf) {
    return roundLeave(policy.monthlyCredit / 2);
  }
  return 0;
}

/**
 * Calculates balance state across months, applying carry-forward cap before
 * deducting approved leave, clamping closing balance at 0, and tracking expired
 * and over-balance days accurately.
 */
export function calculateMonthlyLedger(params: {
  employeeId: string;
  joiningDate: string;
  currentDate: string; // YYYY-MM-DD in Asia/Kolkata
  throughMonth?: string; // defaults to current month
  requests: LeaveRequest[];
  policyVersions: LeavePolicyVersion[];
  openingBalances: OpeningBalanceEntry[];
  confirmations: MonthConfirmation[];
}): MonthlyLedgerRow[] {
  const {
    employeeId,
    joiningDate,
    currentDate,
    requests,
    policyVersions,
    openingBalances,
    confirmations,
  } = params;

  const currentMonth = toMonthKey(currentDate);
  const joinMonth = toMonthKey(joiningDate);
  const empOpenings = openingBalances
    .filter((o) => o.employeeId === employeeId)
    .sort((a, b) => compareMonths(a.effectiveMonth, b.effectiveMonth));

  const openingByMonth = new Map<string, OpeningBalanceEntry>();
  for (const entry of empOpenings) {
    openingByMonth.set(entry.effectiveMonth, entry);
  }

  const endMonth = params.throughMonth && params.throughMonth > currentMonth
    ? params.throughMonth
    : currentMonth;

  // Start at the joining month (or earliest opening balance if before joining)
  let startMonth = joinMonth;
  if (empOpenings.length > 0 && empOpenings[0].effectiveMonth < startMonth) {
    startMonth = empOpenings[0].effectiveMonth;
  }
  // Months before the first recorded balance are unknown, so do not invent credits for them
  const ledgerStart = empOpenings.find((o) => o.startsLedger);
  if (ledgerStart && ledgerStart.effectiveMonth > startMonth) {
    startMonth = ledgerStart.effectiveMonth;
  }
  if (startMonth > endMonth) {
    return [];
  }

  const empRequests = requests.filter((r) => r.employeeId === employeeId);
  const takenByMonth = new Map<string, number>();
  const pendingByMonth = new Map<string, number>();
  const optionalByMonth = new Map<string, number>();

  for (const req of empRequests) {
    if (req.type === 'optional') {
      if (req.status === 'approved') {
        const mk = toMonthKey(req.startDate);
        optionalByMonth.set(mk, roundLeave((optionalByMonth.get(mk) ?? 0) + 1));
      }
      continue;
    }

    for (const [mk, days] of Object.entries(req.daysByMonth)) {
      if (req.status === 'approved') {
        takenByMonth.set(mk, roundLeave((takenByMonth.get(mk) ?? 0) + days));
      } else if (req.status === 'pending') {
        pendingByMonth.set(mk, roundLeave((pendingByMonth.get(mk) ?? 0) + days));
      }
    }
  }

  const confirmationMap = new Map<string, MonthConfirmation>();
  for (const conf of confirmations) {
    if (conf.employeeId === employeeId) {
      confirmationMap.set(conf.monthKey, conf);
    }
  }

  const months = listMonthsInRange(startMonth, endMonth);
  const rows: MonthlyLedgerRow[] = [];
  let prevRemaining = 0;

  for (const monthKey of months) {
    const policy = getEffectivePolicy(policyVersions, monthKey);
    const { year, month } = parseMonthKey(monthKey);
    const override = openingByMonth.get(monthKey);

    let openingBalance = prevRemaining;
    let credited = 0;
    let expired = 0;
    let available = 0;
    let hasOpeningOverride = false;
    let openingOverrideReason: string | undefined;

    if (override) {
      // An opening balance entered for a month already includes that month's credit.
      hasOpeningOverride = true;
      openingOverrideReason = override.reason;
      openingBalance = roundLeave(override.balance);
      credited = 0;
      available = roundLeave(override.balance);
      expired = 0;
    } else {
      credited = calculateMonthlyCredit(joiningDate, monthKey, policy);
      const totalBeforeCap = roundLeave(openingBalance + credited);
      if (totalBeforeCap > policy.carryForwardLimit) {
        expired = roundLeave(totalBeforeCap - policy.carryForwardLimit);
        available = roundLeave(policy.carryForwardLimit);
      } else {
        expired = 0;
        available = totalBeforeCap;
      }
    }

    const taken = roundLeave(takenByMonth.get(monthKey) ?? 0);
    const pendingDays = roundLeave(pendingByMonth.get(monthKey) ?? 0);
    const optionalUsed = roundLeave(optionalByMonth.get(monthKey) ?? 0);

    let overBalance = 0;
    let remaining = 0;

    if (taken > available) {
      overBalance = roundLeave(taken - available);
      remaining = 0;
    } else {
      overBalance = 0;
      remaining = roundLeave(available - taken);
    }

    const conf = confirmationMap.get(monthKey);
    const isEnded = monthKey < currentMonth;

    rows.push({
      monthKey,
      year,
      month,
      openingBalance,
      credited,
      hasOpeningOverride,
      openingOverrideReason,
      taken,
      pendingDays,
      optionalUsed,
      overBalance,
      expired,
      remaining,
      carryForwardLimitUsed: policy.carryForwardLimit,
      isEnded,
      confirmed: Boolean(conf),
      confirmedAt: conf?.confirmedAt,
    });

    prevRemaining = remaining;
  }

  return rows;
}

/**
 * Computes optional holiday counts for a calendar year.
 */
export function countOptionalHolidaysForYear(
  requests: LeaveRequest[],
  employeeId: string,
  year: number,
  excludeRequestId?: string,
): { approved: number; pending: number } {
  const yearPrefix = `${year}-`;
  let approved = 0;
  let pending = 0;

  for (const req of requests) {
    if (req.employeeId !== employeeId) continue;
    if (excludeRequestId && req.id === excludeRequestId) continue;
    if (req.type !== 'optional') continue;
    if (!req.startDate.startsWith(yearPrefix)) continue;

    if (req.status === 'approved') approved += 1;
    if (req.status === 'pending') pending += 1;
  }

  return { approved, pending };
}

/**
 * Computes a complete employee leave summary as of currentDate (Asia/Kolkata).
 */
export function computeEmployeeLeaveSummary(params: {
  employeeId: string;
  joiningDate: string;
  currentDate: string;
  requests: LeaveRequest[];
  policyVersions: LeavePolicyVersion[];
  openingBalances: OpeningBalanceEntry[];
  confirmations: MonthConfirmation[];
}): EmployeeLeaveSummary {
  const {
    employeeId,
    joiningDate,
    currentDate,
    requests,
    policyVersions,
    openingBalances,
    confirmations,
  } = params;

  const currentMonth = toMonthKey(currentDate);
  const currentYear = Number(currentDate.slice(0, 4));
  const currentPolicy = getEffectivePolicy(policyVersions, currentMonth);

  const ledger = calculateMonthlyLedger({
    employeeId,
    joiningDate,
    currentDate,
    requests,
    policyVersions,
    openingBalances,
    confirmations,
  });

  const currentRow = ledger.find((row) => row.monthKey === currentMonth);
  const currentBalance = currentRow ? currentRow.remaining : 0;

  // All pending casual/sick leave days across any active request (not just current month)
  const pendingDays = roundLeave(
    requests
      .filter((r) => r.employeeId === employeeId && r.status === 'pending' && r.type !== 'optional')
      .reduce((sum, r) => sum + r.days, 0),
  );

  const rawAfterPending = roundLeave(currentBalance - pendingDays);
  const balanceIfAllApproved = rawAfterPending < 0 ? 0 : rawAfterPending;
  const pendingOverBalanceDays = rawAfterPending < 0 ? roundLeave(Math.abs(rawAfterPending)) : 0;

  const optionalCounts = countOptionalHolidaysForYear(requests, employeeId, currentYear);

  const totalOverBalanceThisYear = roundLeave(
    ledger
      .filter((row) => row.year === currentYear)
      .reduce((sum, row) => sum + row.overBalance, 0),
  );

  return {
    employeeId,
    currentMonth,
    currentBalance,
    pendingDays,
    balanceIfAllApproved,
    pendingOverBalanceDays,
    optionalUsedThisYear: optionalCounts.approved,
    optionalPendingThisYear: optionalCounts.pending,
    optionalLimit: currentPolicy.optionalHolidayLimit,
    totalOverBalanceThisYear,
    nextCreditDate: getNextMonthFirst(currentDate),
    ledger,
  };
}

/**
 * What one request would do to the balance if it were approved. Uses the full monthly
 * ledger, so credits that arrive before or during the leave are counted.
 * Pending requests in `requests` count only when `includePending` is set.
 */
export function projectRequest(params: {
  employeeId: string;
  joiningDate: string;
  currentDate: string;
  request: Pick<LeaveRequest, 'type' | 'startDate' | 'endDate' | 'daysByMonth'> & { id?: string };
  requests: LeaveRequest[];
  policyVersions: LeavePolicyVersion[];
  openingBalances: OpeningBalanceEntry[];
  includePending?: boolean;
}): { balanceAfter: number; overBalanceDays: number } {
  const { employeeId, request, currentDate } = params;
  const others = params.requests
    .filter((r) => r.employeeId === employeeId && r.id !== request.id)
    .filter((r) => r.status === 'approved' || (params.includePending && r.status === 'pending'))
    .map((r) => ({ ...r, status: 'approved' as const }));
  const currentMonth = toMonthKey(currentDate);
  const throughMonth = [currentMonth, toMonthKey(request.endDate), ...others.map((r) => toMonthKey(r.endDate))].sort().at(-1)!;
  const run = (list: LeaveRequest[]) =>
    calculateMonthlyLedger({ ...params, requests: list, throughMonth, confirmations: [] });

  const without = run(others);
  const withIt = run([...others, { ...(request as LeaveRequest), employeeId, status: 'approved' }]);
  const over = (rows: MonthlyLedgerRow[]) => rows.reduce((sum, r) => sum + r.overBalance, 0);
  const shownMonth = toMonthKey(request.endDate) > currentMonth ? toMonthKey(request.endDate) : currentMonth;
  return {
    balanceAfter: withIt.find((r) => r.monthKey === shownMonth)?.remaining ?? 0,
    overBalanceDays: Math.max(0, roundLeave(over(withIt) - over(without))),
  };
}

/**
 * Helper to simulate a single carry-forward credit step for UI previews and tests.
 */
export function simulateNextCredit(
  currentBalance: number,
  monthlyCredit: number,
  carryForwardLimit: number,
): { expired: number; nextBalance: number } {
  const total = roundLeave(currentBalance + monthlyCredit);
  if (total > carryForwardLimit) {
    return {
      expired: roundLeave(total - carryForwardLimit),
      nextBalance: roundLeave(carryForwardLimit),
    };
  }
  return { expired: 0, nextBalance: total };
}

/**
 * Returns months whose confirmation should be cleared when a leave request
 * is approved/changed in a past month.
 */
export function getAffectedPastMonths(
  request: Pick<LeaveRequest, 'daysByMonth' | 'startDate' | 'type'>,
  currentDate: string,
): string[] {
  const currentMonth = toMonthKey(currentDate);
  const requestMonths = request.type === 'optional'
    ? [toMonthKey(request.startDate)]
    : Object.keys(request.daysByMonth);

  if (requestMonths.length === 0) return [];
  const earliest = [...requestMonths].sort()[0];
  if (earliest >= currentMonth) return [];

  // Return every month from earliest up to the month before currentMonth
  return listMonthsInRange(earliest, currentMonth).filter((m) => m < currentMonth);
}
