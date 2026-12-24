import type {
  AppNotification,
  ApprovalRecord,
  AttendanceCorrectionRequest,
  AttendancePolicyVersion,
  AttendanceRecord,
  AuditEntry,
  AuthSession,
  Employee,
  EmployeeDocument,
  OptionalModuleKey,
  PayrollAdjustment,
  PayrollMonthReview,
  PortalSettings,
  ProfileChangeRequest,
  Role,
  WorkTask,
} from './types.ts';
import type {
  HolidayListYear,
  LeavePolicyVersion,
  LeaveRequest,
  LeaveTypeConfig,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../modules/leave/types.ts';

export interface TeamSetupRowInput {
  employeeId: string;
  joiningDate: string;
  balance: number;
}

export interface IAuthRepository {
  getSession(area: 'employee' | 'manager'): Promise<AuthSession | null>;
  /** Checks the email and password and opens the portal that matches the person's role. */
  signIn(email: string, password: string): Promise<{ user: Employee; session: AuthSession }>;
  logout(): Promise<void>;
}

export interface IRoleRepository {
  getAll(): Promise<Role[]>;
}

export interface ISettingsRepository {
  getPortalSettings(): Promise<PortalSettings>;
  setModuleEnabled(actorId: string, moduleKey: OptionalModuleKey, enabled: boolean): Promise<PortalSettings>;
  setWelcomeMessage(actorId: string, message: string): Promise<PortalSettings>;
}

export interface IEmployeeRepository {
  getAll(actorId: string): Promise<Employee[]>;
  getById(actorId: string, id: string): Promise<Employee | null>;
  getSelf(actorId: string): Promise<Employee | null>;
  create(actorId: string, input: Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>): Promise<Employee>;
  createBatch(actorId: string, inputs: Array<Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Employee[]>;
  update(actorId: string, id: string, patch: Partial<Omit<Employee, 'id' | 'createdAt'>>): Promise<Employee>;
  updateOwnContact(actorId: string, patch: Pick<Employee, 'phone' | 'personalEmail' | 'address' | 'bloodGroup' | 'emergencyContact' | 'avatarUrl'>): Promise<Employee>;
  setActive(actorId: string, id: string, active: boolean): Promise<Employee>;
  completeTeamSetupBatch(actorId: string, rows: TeamSetupRowInput[]): Promise<Employee[]>;
  /** Public-safe notification directory returning only active managers (id, name, email). */
  getManagerDirectory(): Promise<Array<Pick<Employee, 'id' | 'name' | 'email'>>>;
}

export interface IApprovalRepository {
  getAll(): Promise<ApprovalRecord[]>;
  getById(id: string): Promise<ApprovalRecord | null>;
  save(record: ApprovalRecord): Promise<ApprovalRecord>;
}

export interface INotificationRepository {
  getForRecipient(recipientId: string): Promise<AppNotification[]>;
  create(notification: AppNotification): Promise<AppNotification>;
  markRead(recipientId: string, notificationId: string): Promise<void>;
  markAllRead(recipientId: string): Promise<void>;
}

export interface IAuditRepository {
  getAll(actorId: string): Promise<AuditEntry[]>;
  append(entry: AuditEntry): Promise<AuditEntry>;
}

export interface ILeaveRepository {
  getRequests(actorId: string): Promise<LeaveRequest[]>;
  getRequestById(actorId: string, id: string): Promise<LeaveRequest | null>;
  saveRequest(request: LeaveRequest): Promise<LeaveRequest>;
  getLeaveTypeConfigs(): Promise<LeaveTypeConfig[]>;
  saveLeaveTypeConfigs(actorId: string, configs: LeaveTypeConfig[]): Promise<LeaveTypeConfig[]>;
  getHolidayLists(): Promise<HolidayListYear[]>;
  saveHolidayList(actorId: string, list: HolidayListYear): Promise<HolidayListYear>;
  getPolicyVersions(): Promise<LeavePolicyVersion[]>;
  savePolicyVersion(actorId: string, version: LeavePolicyVersion): Promise<LeavePolicyVersion>;
  getOpeningBalances(actorId: string): Promise<OpeningBalanceEntry[]>;
  saveOpeningBalance(actorId: string, entry: OpeningBalanceEntry): Promise<OpeningBalanceEntry>;
  saveOpeningBalancesBatch(actorId: string, entries: OpeningBalanceEntry[]): Promise<OpeningBalanceEntry[]>;
  getConfirmations(actorId: string): Promise<MonthConfirmation[]>;
  saveConfirmation(actorId: string, confirmation: MonthConfirmation): Promise<MonthConfirmation>;
  deleteConfirmationsForMonths(employeeId: string, monthKeys: string[]): Promise<void>;
}

export interface IAttendanceRepository {
  getRecords(actorId: string): Promise<AttendanceRecord[]>;
  saveRecord(record: AttendanceRecord): Promise<AttendanceRecord>;
  getPolicies(): Promise<AttendancePolicyVersion[]>;
  savePolicy(actorId: string, policy: AttendancePolicyVersion): Promise<AttendancePolicyVersion>;
  getCorrections(actorId: string): Promise<AttendanceCorrectionRequest[]>;
  saveCorrection(req: AttendanceCorrectionRequest): Promise<AttendanceCorrectionRequest>;
}

export interface ITasksRepository {
  getAll(actorId: string): Promise<WorkTask[]>;
  save(actorId: string, task: WorkTask): Promise<WorkTask>;
  saveBatch(actorId: string, tasks: WorkTask[]): Promise<WorkTask[]>;
}

export interface IRecordsRepository {
  getDocuments(actorId: string, employeeId?: string): Promise<EmployeeDocument[]>;
  saveDocument(actorId: string, doc: EmployeeDocument): Promise<EmployeeDocument>;
  deleteDocument(actorId: string, docId: string): Promise<void>;
  getProfileChangeRequests(actorId: string): Promise<ProfileChangeRequest[]>;
  saveProfileChangeRequest(req: ProfileChangeRequest): Promise<ProfileChangeRequest>;
}

export interface IPayrollRepository {
  getAdjustments(actorId: string): Promise<PayrollAdjustment[]>;
  saveAdjustment(actorId: string, adj: PayrollAdjustment): Promise<PayrollAdjustment>;
  getReviews(actorId: string): Promise<PayrollMonthReview[]>;
  saveReview(actorId: string, review: PayrollMonthReview): Promise<PayrollMonthReview>;
}

export interface IRepositoryBundle {
  auth: IAuthRepository;
  roles: IRoleRepository;
  settings: ISettingsRepository;
  employees: IEmployeeRepository;
  approvals: IApprovalRepository;
  notifications: INotificationRepository;
  audit: IAuditRepository;
  leave: ILeaveRepository;
  attendance: IAttendanceRepository;
  tasks: ITasksRepository;
  records: IRecordsRepository;
  payroll: IPayrollRepository;
  /** Restores the original sample records. */
  resetSampleData(): Promise<void>;
}
