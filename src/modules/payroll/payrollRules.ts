import { getMonthDates, roundLeave } from '../../core/dateUtils.ts';
import type {
  AttendancePolicyVersion,
  AttendanceRecord,
  Employee,
  PayrollAdjustment,
} from '../../core/types.ts';
import { evaluateEmployeeDayAttendance } from '../attendance/attendanceRules.ts';
import { calculateMonthlyLedger } from '../leave/rules/balanceEngine.ts';
import { buildHolidayMaps, getDayOffReason } from '../leave/rules/workingDays.ts';
import type {
  HolidayListYear,
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../leave/types.ts';

export interface PayrollSummaryRow {
  employee: Employee;
  monthKey: string;
  workingDays: number;
  approvedLeave: number;
  overBalanceDays: number;
  // Included ONLY when Attendance module is enabled
  presentDays?: number;
  lateDays?: number;
  absentDays?: number;
  halfDays?: number;
  needsCorrectionDays?: number;
  adjustmentDays: number;
  adjustments: PayrollAdjustment[];
  summaryNote: string;
}

/**
 * Pure Attendance and Leave Summary for Payroll.
 * Intentionally does NOT calculate salary, tax, PF, or deductions.
 */
export function buildPayrollSummaryRows(params: {
  employees: Employee[];
  monthKey: string;
  today: string;
  currentTimeIST: string;
  attendanceEnabled: boolean;
  attendanceEnabledDate: string | null;
  attendanceRecords: AttendanceRecord[];
  attendancePolicies: AttendancePolicyVersion[];
  leaveRequests: LeaveRequest[];
  holidayLists: HolidayListYear[];
  leavePolicies: LeavePolicyVersion[];
  openingBalances: OpeningBalanceEntry[];
  confirmations: MonthConfirmation[];
  adjustments: PayrollAdjustment[];
}): PayrollSummaryRow[] {
  const {
    employees,
    monthKey,
    today,
    currentTimeIST,
    attendanceEnabled,
    attendanceEnabledDate,
    attendanceRecords,
    attendancePolicies,
    leaveRequests,
    holidayLists,
    leavePolicies,
    openingBalances,
    confirmations,
    adjustments,
  } = params;

  const dates = getMonthDates(monthKey);
  const { mandatoryByDate } = buildHolidayMaps(holidayLists);
  const workingDaysInMonth = dates.filter((d) => !getDayOffReason(d, mandatoryByDate).isOff).length;

  const recordMap = new Map<string, AttendanceRecord>();
  for (const r of attendanceRecords) {
    recordMap.set(`${r.employeeId}:${r.date}`, r);
  }

  return employees.map((emp) => {
    const ledger = calculateMonthlyLedger({
      employeeId: emp.id,
      joiningDate: emp.joiningDate,
      currentDate: today,
      throughMonth: monthKey,
      requests: leaveRequests,
      policyVersions: leavePolicies,
      openingBalances,
      confirmations,
    });
    const monthEntry = ledger.find((l) => l.monthKey === monthKey);
    const empAdjs = adjustments.filter((a) => a.employeeId === emp.id && a.monthKey === monthKey);
    const adjustmentDays = roundLeave(empAdjs.reduce((sum, a) => sum + a.deltaDays, 0));

    // Managers do not sign in, so they have no attendance to count
    if (!attendanceEnabled || emp.roleId !== 'employee') {
      return {
        employee: emp,
        monthKey,
        workingDays: workingDaysInMonth,
        approvedLeave: monthEntry?.taken ?? 0,
        overBalanceDays: monthEntry?.overBalance ?? 0,
        adjustmentDays,
        adjustments: empAdjs,
        summaryNote: monthEntry?.overBalance ? 'Has over-balance leave' : 'Ready for review',
      };
    }

    let presentDays = 0;
    let lateDays = 0;
    let absentDays = 0;
    let halfDays = 0;
    let needsCorrectionDays = 0;

    for (const date of dates) {
      const evalDay = evaluateEmployeeDayAttendance({
        employee: emp,
        date,
        today,
        currentTimeIST,
        attendanceEnabledDate,
        record: recordMap.get(`${emp.id}:${date}`),
        requests: leaveRequests,
        holidayLists,
        policyVersions: attendancePolicies,
      });
      if (evalDay.status === 'present') presentDays += 1;
      else if (evalDay.status === 'late') lateDays += 1;
      else if (evalDay.status === 'absent') absentDays += 1;
      else if (evalDay.status === 'half_day') halfDays += 1;
      else if (evalDay.status === 'needs_correction') needsCorrectionDays += 1;
    }

    const flags: string[] = [];
    if (needsCorrectionDays > 0) flags.push(`${needsCorrectionDays} missing sign-out`);
    if (absentDays > 0) flags.push(`${absentDays} absent`);
    if ((monthEntry?.overBalance ?? 0) > 0) flags.push(`${monthEntry!.overBalance} over balance`);

    return {
      employee: emp,
      monthKey,
      workingDays: workingDaysInMonth,
      approvedLeave: monthEntry?.taken ?? 0,
      overBalanceDays: monthEntry?.overBalance ?? 0,
      presentDays,
      lateDays,
      absentDays,
      halfDays,
      needsCorrectionDays,
      adjustmentDays,
      adjustments: empAdjs,
      summaryNote: flags.length > 0 ? flags.join(', ') : 'Ready for review',
    };
  });
}
