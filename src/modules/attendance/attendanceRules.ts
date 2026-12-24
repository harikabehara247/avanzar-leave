import { calcHoursBetween, listDatesInRange } from '../../core/dateUtils.ts';
import type {
  AttendancePolicyVersion,
  AttendanceRecord,
  AttendanceStatus,
  Employee,
} from '../../core/types.ts';
import { buildHolidayMaps, getDayOffReason } from '../leave/rules/workingDays.ts';
import type { HolidayListYear, LeaveRequest } from '../leave/types.ts';

export const DEFAULT_ATTENDANCE_POLICY: AttendancePolicyVersion = {
  effectiveDate: '2026-01-01',
  startTime: '10:00',
  endTime: '19:00',
  lateGraceMinutes: 15,
  halfDayHours: 4,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedById: 'system',
};

/** Picks the policy version effective on `dateStr` (changes never alter past days). */
export function getEffectiveAttendancePolicy(
  versions: AttendancePolicyVersion[],
  dateStr: string,
): AttendancePolicyVersion {
  if (versions.length === 0) return DEFAULT_ATTENDANCE_POLICY;
  const sorted = [...versions].sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1));
  let chosen = sorted[0];
  for (const v of sorted) {
    if (v.effectiveDate <= dateStr) {
      chosen = v;
    } else {
      break;
    }
  }
  return chosen;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isSignInLate(signInTime: string, policy: AttendancePolicyVersion): boolean {
  const cutoff = timeToMinutes(policy.startTime) + policy.lateGraceMinutes;
  return timeToMinutes(signInTime) > cutoff;
}

export interface DayAttendanceEvaluation {
  date: string;
  employeeId: string;
  status: AttendanceStatus;
  label: string;
  signInTime?: string;
  signOutTime?: string;
  hoursWorked: number | null; // null when sign-out is missing — never guessed
  hasHalfDayLeave: boolean;
  halfDayLeaveSlot?: 'first_half' | 'second_half';
  attendanceHalfStatus?: 'present' | 'late' | 'half_day' | 'needs_correction';
  holidayName?: string;
  dayOffReason?: string;
  isManualOverride: boolean;
  record?: AttendanceRecord;
}

/**
 * Pure single-day attendance status evaluator.
 * Guarantees exactly ONE main status per employee per day so dashboard counts
 * always add up to the active team size.
 */
export function evaluateEmployeeDayAttendance(params: {
  employee: Pick<Employee, 'id' | 'joiningDate'>;
  date: string;
  today: string; // YYYY-MM-DD in Asia/Kolkata
  currentTimeIST: string; // HH:MM in Asia/Kolkata
  attendanceEnabledDate: string | null;
  record?: AttendanceRecord;
  requests: LeaveRequest[];
  holidayLists: HolidayListYear[];
  policyVersions: AttendancePolicyVersion[];
}): DayAttendanceEvaluation {
  const {
    employee,
    date,
    today,
    currentTimeIST,
    attendanceEnabledDate,
    record,
    requests,
    holidayLists,
    policyVersions,
  } = params;

  const policy = getEffectiveAttendancePolicy(policyVersions, date);
  const { mandatoryByDate } = buildHolidayMaps(holidayLists);
  const mandatory = mandatoryByDate.get(date);
  const off = getDayOffReason(date, mandatoryByDate);

  const approvedReqsOnDate = requests.filter(
    (r) =>
      r.employeeId === employee.id &&
      r.status === 'approved' &&
      r.startDate <= date &&
      r.endDate >= date,
  );
  const fullLeave = approvedReqsOnDate.find((r) => r.duration === 'full');
  const halfLeave = approvedReqsOnDate.find((r) => r.duration !== 'full');

  // If manager manually overrode status with a reason, honour it
  if (record?.manualOverrideStatus) {
    const hoursWorked =
      record.signInTime && record.signOutTime
        ? calcHoursBetween(record.signInTime, record.signOutTime)
        : null;
    const labelMap: Record<NonNullable<AttendanceRecord['manualOverrideStatus']>, string> = {
      present: 'Present',
      late: 'Late',
      half_day: 'Half day',
      absent: 'Absent',
    };
    return {
      date,
      employeeId: employee.id,
      status: record.manualOverrideStatus,
      label: labelMap[record.manualOverrideStatus],
      signInTime: record.signInTime,
      signOutTime: record.signOutTime,
      hoursWorked,
      hasHalfDayLeave: Boolean(halfLeave),
      halfDayLeaveSlot: halfLeave && halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
      isManualOverride: true,
      record,
    };
  }

  // Holiday / Day off: NEVER marked Absent. Working on one = Worked on day off.
  if (off.isOff) {
    if (record?.signInTime) {
      const hoursWorked = record.signOutTime
        ? calcHoursBetween(record.signInTime, record.signOutTime)
        : null;
      return {
        date,
        employeeId: employee.id,
        status: 'worked_on_day_off',
        label: 'Worked on day off',
        signInTime: record.signInTime,
        signOutTime: record.signOutTime,
        hoursWorked,
        hasHalfDayLeave: false,
        holidayName: mandatory?.name,
        dayOffReason: off.label,
        isManualOverride: false,
        record,
      };
    }
    return {
      date,
      employeeId: employee.id,
      status: mandatory ? 'holiday' : 'day_off',
      label: mandatory ? mandatory.name : off.label ?? 'Day off',
      hoursWorked: null,
      hasHalfDayLeave: false,
      holidayName: mandatory?.name,
      dayOffReason: off.label,
      isManualOverride: false,
      record,
    };
  }

  // Approved full-day leave takes priority on working days
  if (fullLeave) {
    return {
      date,
      employeeId: employee.id,
      status: 'on_leave',
      label: 'On leave',
      signInTime: record?.signInTime,
      signOutTime: record?.signOutTime,
      hoursWorked: null,
      hasHalfDayLeave: false,
      isManualOverride: false,
      record,
    };
  }

  // Do not mark anyone absent before joining or before attendance was turned on
  const beforeTracking =
    date < employee.joiningDate ||
    (attendanceEnabledDate !== null && date < attendanceEnabledDate);

  if (beforeTracking && !record?.signInTime) {
    return {
      date,
      employeeId: employee.id,
      status: 'not_tracked',
      label: 'Not tracked',
      hoursWorked: null,
      hasHalfDayLeave: Boolean(halfLeave),
      halfDayLeaveSlot: halfLeave && halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
      isManualOverride: false,
      record,
    };
  }

  // No sign-in recorded
  if (!record?.signInTime) {
    if (halfLeave) {
      // Half day approved leave with no clock-in yet
      return {
        date,
        employeeId: employee.id,
        status: 'half_day',
        label: 'Half day',
        hoursWorked: null,
        hasHalfDayLeave: true,
        halfDayLeaveSlot: halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
        isManualOverride: false,
        record,
      };
    }
    if (date > today) {
      return {
        date,
        employeeId: employee.id,
        status: 'not_tracked',
        label: 'Upcoming',
        hoursWorked: null,
        hasHalfDayLeave: false,
        isManualOverride: false,
      };
    }
    if (date === today && timeToMinutes(currentTimeIST) < timeToMinutes(policy.endTime)) {
      return {
        date,
        employeeId: employee.id,
        status: 'not_signed_in',
        label: 'Not signed in yet',
        hoursWorked: null,
        hasHalfDayLeave: false,
        isManualOverride: false,
      };
    }
    return {
      date,
      employeeId: employee.id,
      status: 'absent',
      label: 'Absent',
      hoursWorked: null,
      hasHalfDayLeave: false,
      isManualOverride: false,
    };
  }

  // Has sign-in
  const late = isSignInLate(record.signInTime, policy);

  // Missing sign-out on a past day -> Needs correction (do NOT guess hours)
  if (!record.signOutTime) {
    if (date < today) {
      return {
        date,
        employeeId: employee.id,
        status: 'needs_correction',
        label: 'Needs correction',
        signInTime: record.signInTime,
        hoursWorked: null,
        hasHalfDayLeave: Boolean(halfLeave),
        halfDayLeaveSlot: halfLeave && halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
        attendanceHalfStatus: 'needs_correction',
        isManualOverride: false,
        record,
      };
    }
    // Today, currently signed in
    const attStatus: 'present' | 'late' = late ? 'late' : 'present';
    return {
      date,
      employeeId: employee.id,
      status: halfLeave ? 'half_day' : attStatus,
      label: halfLeave ? 'Half day' : late ? 'Late' : 'Present',
      signInTime: record.signInTime,
      hoursWorked: null,
      hasHalfDayLeave: Boolean(halfLeave),
      halfDayLeaveSlot: halfLeave && halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
      attendanceHalfStatus: attStatus,
      isManualOverride: false,
      record,
    };
  }

  // Both sign-in and sign-out present
  const hoursWorked = calcHoursBetween(record.signInTime, record.signOutTime);

  if (halfLeave) {
    return {
      date,
      employeeId: employee.id,
      status: 'half_day',
      label: 'Half day',
      signInTime: record.signInTime,
      signOutTime: record.signOutTime,
      hoursWorked,
      hasHalfDayLeave: true,
      halfDayLeaveSlot: halfLeave.duration !== 'full' ? halfLeave.duration : undefined,
      attendanceHalfStatus: late ? 'late' : hoursWorked < policy.halfDayHours ? 'half_day' : 'present',
      isManualOverride: false,
      record,
    };
  }

  if (hoursWorked < policy.halfDayHours) {
    return {
      date,
      employeeId: employee.id,
      status: 'half_day',
      label: 'Half day',
      signInTime: record.signInTime,
      signOutTime: record.signOutTime,
      hoursWorked,
      hasHalfDayLeave: false,
      attendanceHalfStatus: 'half_day',
      isManualOverride: false,
      record,
    };
  }

  return {
    date,
    employeeId: employee.id,
    status: late ? 'late' : 'present',
    label: late ? 'Late' : 'Present',
    signInTime: record.signInTime,
    signOutTime: record.signOutTime,
    hoursWorked,
    hasHalfDayLeave: false,
    attendanceHalfStatus: late ? 'late' : 'present',
    isManualOverride: false,
    record,
  };
}

/** Counts working days in a YYYY-MM-DD range using the same holiday rules. */
export function countWorkingDaysInRange(
  startDate: string,
  endDate: string,
  holidayLists: HolidayListYear[],
): number {
  const { mandatoryByDate } = buildHolidayMaps(holidayLists);
  return listDatesInRange(startDate, endDate).filter((d) => !getDayOffReason(d, mandatoryByDate).isOff).length;
}
