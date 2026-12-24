import type { ApprovalStatus } from '../../core/types.ts';

export type LeaveType = 'casual' | 'sick' | 'paid' | 'optional';
export type LeaveDuration = 'full' | 'first_half' | 'second_half';

export interface LeaveTypeConfig {
  id: LeaveType;
  label: string;
  bgColor: string;
  textColor: string;
  usesBalance: boolean; // casual, sick, paid = true; optional = false
  letterSubjectTemplate: string;
  letterBodyTemplate: string;
}

export const DEFAULT_LEAVE_TYPE_CONFIGS: LeaveTypeConfig[] = [
  {
    id: 'casual',
    label: 'Casual',
    bgColor: '#EDE9FE',
    textColor: '#5B21B6',
    usesBalance: true,
    letterSubjectTemplate: 'Casual leave request for {{dates}}',
    letterBodyTemplate: 'Hi,\n\nI would like to request casual leave for {{dates}} to attend to personal commitments. I will ensure my current tasks are handed over smoothly before I leave.\n\nThank you.',
  },
  {
    id: 'sick',
    label: 'Sick',
    bgColor: '#FEE2E2',
    textColor: '#991B1B',
    usesBalance: true,
    letterSubjectTemplate: 'Sick leave request for {{dates}}',
    letterBodyTemplate: 'Hi,\n\nI am unwell and would like to take sick leave for {{dates}} to rest and recover. I will share updates on any urgent work if needed.\n\nThank you.',
  },
  {
    id: 'paid',
    label: 'Paid',
    bgColor: '#CCFBF1',
    textColor: '#115E59',
    usesBalance: true,
    letterSubjectTemplate: 'Paid leave request for {{dates}}',
    letterBodyTemplate: 'Hi,\n\nI am writing to request planned paid leave for {{dates}}. I have aligned my schedule so deliverables stay on track.\n\nThank you.',
  },
  {
    id: 'optional',
    label: 'Optional holiday',
    bgColor: '#DBEAFE',
    textColor: '#1E40AF',
    usesBalance: false,
    letterSubjectTemplate: 'Optional holiday request for {{dates}}',
    letterBodyTemplate: 'Hi,\n\nI would like to opt for the company optional holiday on {{dates}}.\n\nThank you.',
  },
];

export interface HolidayItem {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  kind: 'mandatory' | 'optional';
}

export interface HolidayListYear {
  year: number;
  holidays: HolidayItem[];
  updatedAt: string;
}

export interface LeavePolicyVersion {
  effectiveMonth: string; // YYYY-MM
  monthlyCredit: number;
  carryForwardLimit: number;
  joiningCutoffFull: number;
  joiningCutoffHalf: number;
  optionalHolidayLimit: number;
  updatedAt: string;
  updatedById: string;
}

export interface OpeningBalanceEntry {
  id: string;
  employeeId: string;
  effectiveMonth: string;
  balance: number;
  reason: string;
  source: 'manual' | 'import' | 'seed';
  /** First month with real records: the ledger starts here instead of the joining month. */
  startsLedger?: boolean;
  updatedAt: string;
  updatedById: string;
}

export interface MonthConfirmation {
  id: string;
  employeeId: string;
  monthKey: string;
  confirmedAt: string;
}

export interface DayEvaluation {
  date: string;
  isWorkingDay: boolean;
  countedAs: number;
  skippedReason?: 'sunday' | 'second_saturday' | 'fourth_saturday' | 'mandatory_holiday' | 'before_joining' | 'not_optional_holiday';
  holidayName?: string;
}

export interface LeaveAttachmentMeta {
  id: string; // IndexedDB key
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface LeaveRequest {
  id: string;
  approvalId: string;
  employeeId: string;
  type: LeaveType;
  duration: LeaveDuration;
  startDate: string;
  endDate: string;
  days: number;
  daysByMonth: Record<string, number>;
  skippedDays: Array<{ date: string; reason: string }>;
  missingHolidayYears: number[];
  reason: string; // kept for short display & backwards compat
  letterSubject?: string;
  letterBody?: string;
  attachment?: LeaveAttachmentMeta;
  status: ApprovalStatus;
  overBalanceDays: number;
  decisionComment?: string;
  decidedById?: string;
  decidedByName?: string;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyLedgerRow {
  monthKey: string;
  year: number;
  month: number;
  openingBalance: number;
  credited: number;
  hasOpeningOverride: boolean;
  openingOverrideReason?: string;
  taken: number;
  pendingDays: number;
  optionalUsed: number;
  overBalance: number;
  expired: number;
  remaining: number;
  carryForwardLimitUsed: number;
  isEnded: boolean;
  confirmed: boolean;
  confirmedAt?: string;
}

export interface EmployeeLeaveSummary {
  employeeId: string;
  currentMonth: string;
  currentBalance: number;
  pendingDays: number;
  balanceIfAllApproved: number;
  pendingOverBalanceDays: number;
  optionalUsedThisYear: number;
  optionalPendingThisYear: number;
  optionalLimit: number;
  totalOverBalanceThisYear: number;
  nextCreditDate: string;
  ledger: MonthlyLedgerRow[];
}

export interface LeaveRequestValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  countedDays: number;
  daysByMonth: Record<string, number>;
  skippedDays: Array<{ date: string; reason: string }>;
  evaluations: DayEvaluation[];
  missingHolidayYears: number[];
  balanceBefore: number;
  pendingBefore: number;
  balanceAfterIfApproved: number;
  overBalanceDays: number;
  optionalUsedThisYear: number;
  optionalLimit: number;
}
