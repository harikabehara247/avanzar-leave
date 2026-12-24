import { formatShortDate, isValidDateStr, listDatesInRange, roundLeave, toMonthKey } from '../../../core/dateUtils.ts';
import type {
  HolidayListYear,
  LeaveDuration,
  LeavePolicyVersion,
  LeaveRequest,
  LeaveRequestValidationResult,
  LeaveType,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../types.ts';
import {
  computeEmployeeLeaveSummary,
  countOptionalHolidaysForYear,
  getEffectivePolicy,
  projectRequest,
} from './balanceEngine.ts';
import { evaluateDateRange, isSelectableOptionalHoliday } from './workingDays.ts';

function doRequestsOverlapOnDate(
  existingDuration: LeaveDuration,
  candidateDuration: LeaveDuration,
): boolean {
  if (existingDuration === 'full' || candidateDuration === 'full') return true;
  return existingDuration === candidateDuration;
}

export function findOverlappingRequests(params: {
  employeeId: string;
  startDate: string;
  endDate: string;
  duration: LeaveDuration;
  existingRequests: LeaveRequest[];
  excludeRequestId?: string;
}): LeaveRequest[] {
  const { employeeId, startDate, endDate, duration, existingRequests, excludeRequestId } = params;
  const candidateDates = new Set(listDatesInRange(startDate, endDate));

  return existingRequests.filter((req) => {
    if (req.employeeId !== employeeId) return false;
    if (excludeRequestId && req.id === excludeRequestId) return false;
    if (req.status !== 'pending' && req.status !== 'approved') return false;

    // Quick bounding-box check
    if (req.endDate < startDate || req.startDate > endDate) return false;

    const reqDates = listDatesInRange(req.startDate, req.endDate);
    for (const date of reqDates) {
      if (!candidateDates.has(date)) continue;
      if (doRequestsOverlapOnDate(req.duration, duration)) {
        return true;
      }
    }
    return false;
  });
}

export function validateLeaveRequest(params: {
  employeeId: string;
  joiningDate: string;
  currentDate: string;
  type: LeaveType;
  duration: LeaveDuration;
  startDate: string;
  endDate: string;
  existingRequests: LeaveRequest[];
  holidayLists: HolidayListYear[];
  policyVersions: LeavePolicyVersion[];
  openingBalances: OpeningBalanceEntry[];
  confirmations: MonthConfirmation[];
  excludeRequestId?: string;
}): LeaveRequestValidationResult {
  const {
    employeeId,
    joiningDate,
    currentDate,
    type,
    duration,
    startDate,
    endDate,
    existingRequests,
    holidayLists,
    policyVersions,
    openingBalances,
    confirmations,
    excludeRequestId,
  } = params;

  const errors: string[] = [];
  const warnings: string[] = [];

  const summary = computeEmployeeLeaveSummary({
    employeeId,
    joiningDate,
    currentDate,
    requests: excludeRequestId
      ? existingRequests.filter((r) => r.id !== excludeRequestId)
      : existingRequests,
    policyVersions,
    openingBalances,
    confirmations,
  });

  const balanceBefore = summary.currentBalance;
  const pendingBefore = summary.pendingDays;

  const reqYear = isValidDateStr(startDate) ? Number(startDate.slice(0, 4)) : Number(currentDate.slice(0, 4));
  const reqPolicy = getEffectivePolicy(policyVersions, isValidDateStr(startDate) ? toMonthKey(startDate) : toMonthKey(currentDate));
  const optCounts = countOptionalHolidaysForYear(existingRequests, employeeId, reqYear, excludeRequestId);

  if (!isValidDateStr(startDate) || !isValidDateStr(endDate)) {
    errors.push('Select valid start and end dates.');
    return {
      valid: false,
      errors,
      warnings,
      countedDays: 0,
      daysByMonth: {},
      skippedDays: [],
      evaluations: [],
      missingHolidayYears: [],
      balanceBefore,
      pendingBefore,
      balanceAfterIfApproved: summary.balanceIfAllApproved,
      overBalanceDays: 0,
      optionalUsedThisYear: optCounts.approved,
      optionalLimit: reqPolicy.optionalHolidayLimit,
    };
  }

  if (endDate < startDate) {
    errors.push('End date cannot be before start date.');
  }

  if (startDate < joiningDate) {
    errors.push(`Leave cannot start before the joining date (${formatShortDate(joiningDate)}).`);
  }

  if (duration !== 'full' && startDate !== endDate) {
    errors.push('Half-day leave must be for a single date only.');
  }

  if (type === 'optional') {
    if (startDate !== endDate) {
      errors.push('Optional holiday requests must be for a single date.');
    }
    if (duration !== 'full') {
      errors.push('Optional holidays must be taken as a full day.');
    }
    const optCheck = isSelectableOptionalHoliday(startDate, holidayLists);
    if (!optCheck.selectable && optCheck.reason) {
      errors.push(optCheck.reason);
    }
    if (optCounts.approved >= reqPolicy.optionalHolidayLimit) {
      errors.push(`All ${reqPolicy.optionalHolidayLimit} optional holidays for ${reqYear} have already been used.`);
    } else if (optCounts.approved + optCounts.pending >= reqPolicy.optionalHolidayLimit) {
      errors.push(
        `Optional holiday limit (${reqPolicy.optionalHolidayLimit} for ${reqYear}) would be exceeded with pending requests.`,
      );
    }
  }

  const evalResult = endDate >= startDate
    ? evaluateDateRange({
        startDate,
        endDate,
        duration: type === 'optional' ? 'full' : duration,
        joiningDate,
        holidayLists,
      })
    : {
        evaluations: [],
        countedDays: 0,
        daysByMonth: {},
        skippedDays: [],
        missingHolidayYears: [],
      };

  if (endDate >= startDate && evalResult.countedDays === 0 && type !== 'optional') {
    errors.push('The selected dates contain no working days.');
  }

  if (endDate >= startDate && startDate >= joiningDate) {
    const overlaps = findOverlappingRequests({
      employeeId,
      startDate,
      endDate,
      duration: type === 'optional' ? 'full' : duration,
      existingRequests,
      excludeRequestId,
    });
    if (overlaps.length > 0) {
      const first = overlaps[0];
      errors.push(
        `Overlaps with an existing ${first.status} request (${formatShortDate(first.startDate)}${first.endDate !== first.startDate ? ` to ${formatShortDate(first.endDate)}` : ''}).`,
      );
    }
  }

  if (evalResult.missingHolidayYears.length > 0) {
    const yearsLabel = evalResult.missingHolidayYears.join(', ');
    warnings.push(
      `No holiday list has been published for ${yearsLabel}. The working-day count may change once holidays are added.`,
    );
  }

  const isOptional = type === 'optional';
  const { balanceAfter: balanceAfterIfApproved, overBalanceDays } =
    isOptional || endDate < startDate
      ? { balanceAfter: summary.balanceIfAllApproved, overBalanceDays: 0 }
      : projectRequest({
          employeeId,
          joiningDate,
          currentDate,
          request: { id: excludeRequestId, type, startDate, endDate, daysByMonth: evalResult.daysByMonth },
          requests: existingRequests,
          policyVersions,
          openingBalances,
          includePending: true,
        });

  if (overBalanceDays > 0 && errors.length === 0) {
    warnings.push(
      `This request goes ${overBalanceDays} ${overBalanceDays === 1 ? 'day' : 'days'} over the available balance. Balance will stop at 0 and extra days will not be deducted from future credits.`,
    );
  }

  if (startDate < `${toMonthKey(currentDate)}-01` && errors.length === 0) {
    warnings.push(
      'This request includes a past month. Approving it will update that month and following months, and clear their confirmations.',
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    countedDays: evalResult.countedDays,
    daysByMonth: evalResult.daysByMonth,
    skippedDays: evalResult.skippedDays,
    evaluations: evalResult.evaluations,
    missingHolidayYears: evalResult.missingHolidayYears,
    balanceBefore,
    pendingBefore,
    balanceAfterIfApproved,
    overBalanceDays,
    optionalUsedThisYear: optCounts.approved,
    optionalLimit: reqPolicy.optionalHolidayLimit,
  };
}

/**
 * Checks whether approving (or undoing a rejection back to approved) an optional holiday
 * is allowed under the yearly limit.
 */
export function canApproveOptionalHoliday(params: {
  request: LeaveRequest;
  allRequests: LeaveRequest[];
  policyVersions: LeavePolicyVersion[];
}): { allowed: boolean; reason?: string } {
  const { request, allRequests, policyVersions } = params;
  if (request.type !== 'optional') return { allowed: true };

  const reqYear = Number(request.startDate.slice(0, 4));
  const policy = getEffectivePolicy(policyVersions, toMonthKey(request.startDate));
  const counts = countOptionalHolidaysForYear(allRequests, request.employeeId, reqYear, request.id);

  if (counts.approved >= policy.optionalHolidayLimit) {
    return {
      allowed: false,
      reason: `Cannot approve: employee has already used ${counts.approved} of ${policy.optionalHolidayLimit} optional holidays in ${reqYear}.`,
    };
  }

  return { allowed: true };
}
