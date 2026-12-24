/**
 * Core platform types shared across all modules.
 * Leave is always active; Attendance, Tasks, Records, and Payroll Summary
 * are optional modules controlled by `modules.manage` feature switches.
 */

export type Permission =
  | 'leave.apply'
  | 'leave.view.own'
  | 'leave.withdraw.own'
  | 'leave.confirm.own'
  | 'leave.view.all'
  | 'leave.approve'
  | 'leave.edit.all'
  | 'leave.report'
  | 'leave.balance.adjust'
  | 'leave.balance.import'
  | 'leave.policy.manage'
  | 'team.view'
  | 'team.manage'
  | 'audit.view'
  | 'modules.manage'
  | 'attendance.clock'
  | 'attendance.view.all'
  | 'attendance.manage'
  | 'tasks.manage.own'
  | 'tasks.view.all'
  | 'records.view.own'
  | 'records.manage'
  | 'payroll.view'
  | 'payroll.manage';

export type OptionalModuleKey = 'attendance' | 'tasks' | 'records' | 'payroll';

export interface FeatureFlags {
  attendance: boolean;
  tasks: boolean;
  records: boolean;
  payroll: boolean;
}

export interface AttendancePolicyVersion {
  effectiveDate: string; // YYYY-MM-DD (changes never alter past days)
  startTime: string; // '10:00'
  endTime: string; // '19:00'
  lateGraceMinutes: number; // 15
  halfDayHours: number; // 4
  updatedAt: string;
  updatedById: string;
}

export interface PortalSettings {
  modules: FeatureFlags;
  attendanceEnabledDate: string | null; // YYYY-MM-DD when attendance was first turned on
  employeeWelcomeMessage: string; // editable by manager
  updatedAt: string;
  updatedById: string;
}

export type RoleId = 'employee' | 'manager';

export interface Role {
  id: RoleId;
  name: string;
  description: string;
  permissions: Permission[];
}

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  joiningDate: string; // YYYY-MM-DD (empty string until manager completes team setup)
  roleId: RoleId;
  active: boolean;
  setupComplete?: boolean; // False until joining date and balance are entered
  avatarUrl?: string; // 256px uploaded/cropped data URL (otherwise initials avatar)
  phone?: string;
  personalEmail?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  address?: string;
  location?: string;
  reportingManager?: string;
  emergencyContact?: EmergencyContact;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileChangeRequest {
  id: string;
  employeeId: string;
  field: string;
  requestedValue: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  decidedById?: string;
  decisionNote?: string;
}

export type AttendanceStatus =
  | 'present'
  | 'late'
  | 'half_day'
  | 'on_leave'
  | 'absent'
  | 'not_signed_in'
  | 'needs_correction'
  | 'worked_on_day_off'
  | 'holiday'
  | 'day_off'
  | 'not_tracked';

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  signInTime?: string; // HH:MM IST
  signOutTime?: string; // HH:MM IST
  note?: string;
  manualOverrideStatus?: 'present' | 'late' | 'half_day' | 'absent';
  manualReason?: string;
  updatedById?: string;
  updatedAt: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  requestedSignIn: string;
  requestedSignOut: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decisionComment?: string;
  decidedById?: string;
  decidedAt?: string;
  createdAt: string;
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export interface TaskComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface TaskHistoryEntry {
  id: string;
  actorName: string;
  summary: string;
  timestamp: string;
}

export interface TaskHourLog {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  hours: number;
  note: string;
  createdAt: string;
}

export interface WorkTask {
  id: string;
  title: string;
  description: string;
  assigneeId: string;
  project: string;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  estimatedHours: number;
  status: TaskStatus;
  comments: TaskComment[];
  history: TaskHistoryEntry[];
  hourLogs: TaskHourLog[];
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentCategory = 'offer_letter' | 'id_proof' | 'contract' | 'certificate' | 'other';

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  title: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  issueDate: string; // YYYY-MM-DD
  expiryDate?: string; // YYYY-MM-DD
  hasStoredBlob: boolean; // actual file bytes stored in IndexedDB
  uploadedAt: string;
  uploadedById: string;
}

export interface PayrollAdjustment {
  id: string;
  employeeId: string;
  monthKey: string; // YYYY-MM
  deltaDays: number; // +/- adjustment to payable/leave summary days
  reason: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
}

export interface PayrollMonthReview {
  monthKey: string; // YYYY-MM
  reviewedAt: string;
  reviewedById: string;
  reviewedByName: string;
}

export interface AuthSession {
  userId: string;
  area: 'employee' | 'manager';
  loginAt: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface ApprovalHistoryEvent {
  id: string;
  action: 'submitted' | 'approved' | 'rejected' | 'withdrawn' | 'undone' | 'edited';
  actorId: string;
  actorName: string;
  comment?: string;
  timestamp: string;
  previousStatus?: ApprovalStatus;
  nextStatus: ApprovalStatus;
}

export interface ApprovalRecord {
  id: string;
  module: string;
  entityType: string;
  entityId: string;
  requesterId: string;
  status: ApprovalStatus;
  decidedById?: string;
  decidedAt?: string;
  decisionComment?: string;
  history: ApprovalHistoryEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationEmailPreview {
  to: string;
  toName: string;
  from: string;
  subject: string;
  body: string;
}

export interface AppNotification {
  id: string;
  module: 'leave' | 'attendance' | 'tasks' | 'records' | 'payroll' | 'system';
  recipientId: string;
  title: string;
  message: string;
  category: 'request' | 'decision' | 'reminder' | 'system';
  linkTo: string;
  read: boolean;
  createdAt: string;
  emailPreview: NotificationEmailPreview;
}

export interface AuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  oldValue?: Record<string, unknown> | string | number | null;
  newValue?: Record<string, unknown> | string | number | null;
  timestamp: string;
}
