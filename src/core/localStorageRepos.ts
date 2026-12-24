import { validateEmployeeInput } from '../modules/leave/admin/adminCsv.ts';
import { getCurrentTimeIST, getNowISTIso, getTodayIST, toMonthKey } from './dateUtils.ts';
import { isStartingPassword } from './password.ts';
import {
  DEFAULT_ROLES,
  ModuleDisabledError,
  PermissionError,
  assertPermission,
  hasPermission,
} from './permissions.ts';
import type { IRepositoryBundle } from './repositories.ts';
import {
  SCHEMA_VERSION,
  clearAppStorage,
  clearOldSchemaVersions,
  createId,
  getStorageKeys,
  readStorage,
  writeStorage,
} from './storage.ts';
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
import {
  buildSampleData,
  fillSampleAttendance,
  SAMPLE_PORTAL_SETTINGS,
} from '../modules/leave/data/sampleData.ts';
import {
  DEFAULT_LEAVE_TYPE_CONFIGS,
  type HolidayListYear,
  type LeavePolicyVersion,
  type LeaveRequest,
  type LeaveTypeConfig,
  type MonthConfirmation,
  type OpeningBalanceEntry,
} from '../modules/leave/types.ts';

const KEYS = getStorageKeys();

function writeSeed(seed: ReturnType<typeof buildSampleData>): void {
  writeStorage(KEYS.roles, DEFAULT_ROLES);
  writeStorage(KEYS.portalSettings, seed.portalSettings);
  writeStorage(KEYS.employees, seed.employees);
  writeStorage(KEYS.policyVersions, seed.policyVersions);
  writeStorage(KEYS.leaveTypeConfigs, seed.leaveTypeConfigs);
  writeStorage(KEYS.holidayLists, seed.holidayLists);
  writeStorage(KEYS.openingBalances, seed.openingBalances);
  writeStorage(KEYS.leaveRequests, seed.requests);
  writeStorage(KEYS.approvals, seed.approvals);
  writeStorage(KEYS.confirmations, seed.confirmations);
  writeStorage(KEYS.notifications, seed.notifications);
  writeStorage(KEYS.audit, seed.audit);
  writeStorage(KEYS.attendanceRecords, seed.attendanceRecords);
  writeStorage(KEYS.attendancePolicies, seed.attendancePolicies);
  writeStorage(KEYS.attendanceCorrections, seed.attendanceCorrections);
  writeStorage(KEYS.tasks, seed.tasks);
  writeStorage(KEYS.documents, []);
  writeStorage(KEYS.profileChangeRequests, []);
  writeStorage(KEYS.payrollAdjustments, []);
  writeStorage(KEYS.payrollReviews, []);
  writeStorage(KEYS.attendanceFilledThrough, getTodayIST());
  writeStorage(KEYS.schemaVersion, SCHEMA_VERSION);
}

function ensureSeeded(): void {
  const version = readStorage<number | null>(KEYS.schemaVersion, null);
  const existing = readStorage<Employee[] | null>(KEYS.employees, null);
  if (version === SCHEMA_VERSION && existing && existing.length > 0) return;
  clearOldSchemaVersions();
  writeSeed(buildSampleData(getTodayIST(), getCurrentTimeIST()));
}

/**
 * Sample attendance continues day by day when someone reopens the demo later.
 * Anything a viewer changed is left alone.
 */
function continueSampleAttendance(): void {
  ensureSeeded();
  const today = getTodayIST();
  const next = fillSampleAttendance({
    records: readStorage<AttendanceRecord[]>(KEYS.attendanceRecords, []),
    employees: readStorage<Employee[]>(KEYS.employees, []),
    requests: readStorage<LeaveRequest[]>(KEYS.leaveRequests, []),
    holidayLists: readStorage<HolidayListYear[]>(KEYS.holidayLists, []),
    from: readStorage<string>(KEYS.attendanceFilledThrough, today),
    today,
    nowTime: getCurrentTimeIST(),
  });
  writeStorage(KEYS.attendanceRecords, next);
  writeStorage(KEYS.attendanceFilledThrough, today);
}

function getRolesSync(): Role[] {
  ensureSeeded();
  return readStorage<Role[]>(KEYS.roles, DEFAULT_ROLES);
}

function getEmployeesSync(): Employee[] {
  ensureSeeded();
  return readStorage<Employee[]>(KEYS.employees, []);
}

function getActorSync(actorId: string): Employee | undefined {
  return getEmployeesSync().find((e) => e.id === actorId);
}

function getSettingsSync(): PortalSettings {
  ensureSeeded();
  return readStorage<PortalSettings>(KEYS.portalSettings, SAMPLE_PORTAL_SETTINGS);
}

function assertModuleEnabled(moduleKey: OptionalModuleKey): void {
  const settings = getSettingsSync();
  if (!settings.modules[moduleKey]) {
    throw new ModuleDisabledError(moduleKey);
  }
}

type SessionMap = Partial<Record<'employee' | 'manager', AuthSession>>;

export function createLocalStorageRepositories(): IRepositoryBundle {
  continueSampleAttendance();

  return {
    auth: {
      async getSession(area) {
        const session = readStorage<SessionMap>(KEYS.sessions, {})[area];
        if (!session) return null;
        const user = getEmployeesSync().find((e) => e.id === session.userId);
        return user && user.active ? session : null;
      },

      async signIn(email, password) {
        const wanted = email.trim().toLowerCase();
        const user = getEmployeesSync().find((e) => e.email.toLowerCase() === wanted);
        // Same message for both, so the page does not reveal which emails exist
        if (!(await isStartingPassword(password)) || !user) throw new Error('The email or password is not correct.');
        if (!user.active) throw new Error('This account is not active. Please contact your manager.');
        const area = user.roleId;
        const session: AuthSession = { userId: user.id, area, loginAt: getNowISTIso() };
        writeStorage(KEYS.sessions, { [area]: session });
        return { user, session };
      },

      async logout() {
        writeStorage(KEYS.sessions, {});
      },
    },

    roles: {
      async getAll() {
        return getRolesSync();
      },
    },

    settings: {
      async getPortalSettings() {
        return getSettingsSync();
      },

      async setModuleEnabled(actorId, moduleKey, enabled) {
        const actor = getActorSync(actorId);
        assertPermission(getRolesSync(), actor, 'modules.manage');
        const settings = getSettingsSync();
        const prev = settings.modules[moduleKey];
        const next: PortalSettings = {
          ...settings,
          modules: { ...settings.modules, [moduleKey]: enabled },
          attendanceEnabledDate:
            moduleKey === 'attendance' && enabled && !settings.attendanceEnabledDate
              ? getTodayIST()
              : settings.attendanceEnabledDate,
          updatedAt: getNowISTIso(),
          updatedById: actorId,
        };
        writeStorage(KEYS.portalSettings, next);

        const auditList = readStorage<AuditEntry[]>(KEYS.audit, []);
        auditList.unshift({
          id: createId('aud'),
          actorId,
          actorName: actor?.name ?? 'Manager',
          action: 'module.toggled',
          entityType: 'module',
          entityId: moduleKey,
          summary: `${actor?.name ?? 'Manager'} turned the ${moduleKey} module ${enabled ? 'ON' : 'OFF'}.`,
          oldValue: { [moduleKey]: prev },
          newValue: { [moduleKey]: enabled },
          timestamp: next.updatedAt,
        });
        writeStorage(KEYS.audit, auditList);
        return next;
      },

      async setWelcomeMessage(actorId, message) {
        const actor = getActorSync(actorId);
        assertPermission(getRolesSync(), actor, 'leave.policy.manage');
        const settings = getSettingsSync();
        const prev = settings.employeeWelcomeMessage;
        const next: PortalSettings = {
          ...settings,
          employeeWelcomeMessage: message.trim(),
          updatedAt: getNowISTIso(),
          updatedById: actorId,
        };
        writeStorage(KEYS.portalSettings, next);

        const auditList = readStorage<AuditEntry[]>(KEYS.audit, []);
        auditList.unshift({
          id: createId('aud'),
          actorId,
          actorName: actor?.name ?? 'Manager',
          action: 'settings.welcome_updated',
          entityType: 'portal_settings',
          entityId: 'welcome_message',
          summary: `${actor?.name ?? 'Manager'} updated the employee welcome message.`,
          oldValue: prev,
          newValue: next.employeeWelcomeMessage,
          timestamp: next.updatedAt,
        });
        writeStorage(KEYS.audit, auditList);
        return next;
      },
    },

    employees: {
      async getAll(actorId) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'team.view');
        return getEmployeesSync();
      },
      async getById(actorId, id) {
        if (actorId !== id) {
          assertPermission(getRolesSync(), getActorSync(actorId), 'team.view');
        }
        return getEmployeesSync().find((e) => e.id === id) ?? null;
      },
      async getSelf(actorId) {
        return getActorSync(actorId) ?? null;
      },
      async create(actorId, input) {
        return (await this.createBatch(actorId, [input]))[0];
      },
      async createBatch(actorId, inputs) {
        const actor = getActorSync(actorId);
        assertPermission(getRolesSync(), actor, 'team.manage');
        const employees = getEmployeesSync();
        const now = getNowISTIso();
        const created: Employee[] = [];
        for (const input of inputs) {
          const errors = validateEmployeeInput(input, [...employees, ...created], getTodayIST());
          if (errors.length) throw new Error(errors.join(' '));
          if (input.roleId !== 'employee') throw new Error('New accounts must be employees.');
          const next: Employee = {
            ...input,
            id: createId('emp'),
            email: input.email.trim().toLowerCase(),
            name: input.name.trim(),
            department: input.department.trim(),
            employeeCode: input.employeeCode.trim(),
            setupComplete: false,
            createdAt: now,
            updatedAt: now,
          };
          created.push(next);
        }
        writeStorage(KEYS.employees, [...employees, ...created]);
        return created;
      },
      async update(actorId, id, patch) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'team.manage');
        const employees = getEmployeesSync();
        const idx = employees.findIndex((e) => e.id === id);
        if (idx === -1) throw new Error('Employee not found.');
        if (patch.roleId && patch.roleId !== employees[idx].roleId) throw new Error('Role changes are not supported here.');
        if (patch.active !== undefined && patch.active !== employees[idx].active) throw new Error('Use activate/deactivate to change access.');
        const updated: Employee = { ...employees[idx], ...patch, updatedAt: getNowISTIso() };
        updated.name = updated.name.trim();
        updated.email = updated.email.trim().toLowerCase();
        updated.employeeCode = updated.employeeCode.trim();
        const errors = validateEmployeeInput(updated, employees.filter(e => e.id !== id), getTodayIST());
        if (errors.length) throw new Error(errors.join(' '));
        employees[idx] = updated;
        writeStorage(KEYS.employees, employees);
        return updated;
      },
      async updateOwnContact(actorId, patch) {
        const employees = getEmployeesSync();
        const idx = employees.findIndex((e) => e.id === actorId);
        if (idx === -1) throw new Error('Account not found.');
        const updated: Employee = { ...employees[idx], ...patch, updatedAt: getNowISTIso() };
        employees[idx] = updated;
        writeStorage(KEYS.employees, employees);
        return updated;
      },
      async setActive(actorId, id, active) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'team.manage');
        const employees = getEmployeesSync();
        const idx = employees.findIndex((e) => e.id === id);
        if (idx === -1) throw new Error('Employee not found.');
        if (employees[idx].roleId === 'manager' && !active) {
          const activeManagers = employees.filter((e) => e.roleId === 'manager' && e.active);
          if (activeManagers.length <= 1) {
            throw new Error('At least one active manager account is required.');
          }
        }
        const updated: Employee = { ...employees[idx], active, updatedAt: getNowISTIso() };
        employees[idx] = updated;
        writeStorage(KEYS.employees, employees);
        return updated;
      },
      async completeTeamSetupBatch(actorId, rows) {
        const actor = getActorSync(actorId);
        assertPermission(getRolesSync(), actor, 'team.manage');
        const employees = getEmployeesSync();
        const openings = readStorage<OpeningBalanceEntry[]>(KEYS.openingBalances, []);
        const currentMonth = toMonthKey(getTodayIST());
        const now = getNowISTIso();
        let updatedCount = 0;

        for (const row of rows) {
          const idx = employees.findIndex((e) => e.id === row.employeeId);
          if (idx === -1 || (employees[idx].setupComplete !== false && employees[idx].joiningDate)) continue;
          const jd = row.joiningDate.trim();
          if (!jd) continue;
          if (!Number.isFinite(row.balance) || row.balance < 0) continue;

          employees[idx] = {
            ...employees[idx],
            joiningDate: jd,
            setupComplete: true,
            updatedAt: now,
          };

          const existingIdx = openings.findIndex(
            (o) => o.employeeId === row.employeeId && o.effectiveMonth === currentMonth,
          );
          const entry: OpeningBalanceEntry = {
            id: existingIdx === -1 ? createId('ob') : openings[existingIdx].id,
            employeeId: row.employeeId,
            effectiveMonth: currentMonth,
            balance: Math.round(row.balance * 100) / 100,
            reason: 'Initial team setup',
            source: 'manual',
            startsLedger: true,
            updatedAt: now,
            updatedById: actorId,
          };
          if (existingIdx === -1) openings.push(entry);
          else openings[existingIdx] = entry;
          updatedCount += 1;
        }

        writeStorage(KEYS.employees, employees);
        writeStorage(KEYS.openingBalances, openings);

        if (updatedCount > 0) {
          const auditList = readStorage<AuditEntry[]>(KEYS.audit, []);
          auditList.unshift({
            id: createId('aud'),
            actorId,
            actorName: actor?.name ?? 'Manager',
            action: 'team.setup_saved',
            entityType: 'team',
            entityId: 'team-setup',
            summary: `${actor?.name ?? 'Manager'} saved joining dates and balances for ${updatedCount} team ${updatedCount === 1 ? 'member' : 'members'}.`,
            timestamp: now,
          });
          writeStorage(KEYS.audit, auditList);
        }

        return employees;
      },
      async getManagerDirectory() {
        return getEmployeesSync()
          .filter((e) => e.roleId === 'manager' && e.active)
          .map(({ id, name, email }) => ({ id, name, email }));
      },
    },

    approvals: {
      async getAll() {
        ensureSeeded();
        return readStorage<ApprovalRecord[]>(KEYS.approvals, []);
      },
      async getById(id) {
        ensureSeeded();
        return readStorage<ApprovalRecord[]>(KEYS.approvals, []).find((a) => a.id === id) ?? null;
      },
      async save(record) {
        const list = readStorage<ApprovalRecord[]>(KEYS.approvals, []);
        const idx = list.findIndex((a) => a.id === record.id);
        if (idx === -1) list.push(record);
        else list[idx] = record;
        writeStorage(KEYS.approvals, list);
        return record;
      },
    },

    notifications: {
      async getForRecipient(recipientId) {
        ensureSeeded();
        const settings = getSettingsSync();
        return readStorage<AppNotification[]>(KEYS.notifications, [])
          .filter((n) => {
            if (n.recipientId !== recipientId) return false;
            if (n.module === 'attendance' && !settings.modules.attendance) return false;
            if (n.module === 'tasks' && !settings.modules.tasks) return false;
            if (n.module === 'records' && !settings.modules.records) return false;
            if (n.module === 'payroll' && !settings.modules.payroll) return false;
            return true;
          })
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      },
      async create(notification) {
        const list = readStorage<AppNotification[]>(KEYS.notifications, []);
        list.unshift(notification);
        writeStorage(KEYS.notifications, list);
        return notification;
      },
      async markRead(recipientId, notificationId) {
        const list = readStorage<AppNotification[]>(KEYS.notifications, []).map((n) =>
          n.id === notificationId && n.recipientId === recipientId ? { ...n, read: true } : n,
        );
        writeStorage(KEYS.notifications, list);
      },
      async markAllRead(recipientId) {
        const list = readStorage<AppNotification[]>(KEYS.notifications, []).map((n) =>
          n.recipientId === recipientId ? { ...n, read: true } : n,
        );
        writeStorage(KEYS.notifications, list);
      },
    },

    audit: {
      async getAll(actorId) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'audit.view');
        return readStorage<AuditEntry[]>(KEYS.audit, []).sort((a, b) =>
          a.timestamp < b.timestamp ? 1 : -1,
        );
      },
      async append(entry) {
        const list = readStorage<AuditEntry[]>(KEYS.audit, []);
        const clean: AuditEntry = {
          ...entry,
          oldValue: entry.oldValue,
          newValue: entry.newValue,
        };
        list.unshift(clean);
        writeStorage(KEYS.audit, list);
        return clean;
      },
    },

    leave: {
      async getRequests(actorId) {
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        if (!actor) throw new PermissionError('leave.view.own');
        const all = readStorage<LeaveRequest[]>(KEYS.leaveRequests, []);
        if (hasPermission(roles, actor, 'leave.view.all')) return all;
        assertPermission(roles, actor, 'leave.view.own');
        return all.filter((r) => r.employeeId === actorId);
      },
      async getRequestById(actorId, id) {
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<LeaveRequest[]>(KEYS.leaveRequests, []);
        const found = all.find((r) => r.id === id) ?? null;
        if (!found) return null;
        if (found.employeeId !== actorId) {
          assertPermission(roles, actor, 'leave.view.all');
        }
        return found;
      },
      async saveRequest(request) {
        const list = readStorage<LeaveRequest[]>(KEYS.leaveRequests, []);
        const idx = list.findIndex((r) => r.id === request.id);
        if (idx === -1) list.unshift(request);
        else list[idx] = request;
        writeStorage(KEYS.leaveRequests, list);
        return request;
      },
      async getLeaveTypeConfigs() {
        ensureSeeded();
        return readStorage<LeaveTypeConfig[]>(KEYS.leaveTypeConfigs, DEFAULT_LEAVE_TYPE_CONFIGS);
      },
      async saveLeaveTypeConfigs(actorId, configs) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.policy.manage');
        writeStorage(KEYS.leaveTypeConfigs, configs);
        return configs;
      },
      async getHolidayLists() {
        ensureSeeded();
        return readStorage<HolidayListYear[]>(KEYS.holidayLists, []).sort((a, b) => a.year - b.year);
      },
      async saveHolidayList(actorId, holidayList) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.policy.manage');
        const list = readStorage<HolidayListYear[]>(KEYS.holidayLists, []);
        const idx = list.findIndex((h) => h.year === holidayList.year);
        if (idx === -1) list.push(holidayList);
        else list[idx] = holidayList;
        writeStorage(KEYS.holidayLists, list);
        return holidayList;
      },
      async getPolicyVersions() {
        ensureSeeded();
        return readStorage<LeavePolicyVersion[]>(KEYS.policyVersions, []);
      },
      async savePolicyVersion(actorId, version) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.policy.manage');
        const list = readStorage<LeavePolicyVersion[]>(KEYS.policyVersions, []);
        const idx = list.findIndex((v) => v.effectiveMonth === version.effectiveMonth);
        if (idx === -1) list.push(version);
        else list[idx] = version;
        writeStorage(KEYS.policyVersions, list);
        return version;
      },
      async getOpeningBalances(actorId) {
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<OpeningBalanceEntry[]>(KEYS.openingBalances, []);
        if (hasPermission(roles, actor, 'leave.view.all')) return all;
        return all.filter((o) => o.employeeId === actorId);
      },
      async saveOpeningBalance(actorId, entry) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.balance.adjust');
        const list = readStorage<OpeningBalanceEntry[]>(KEYS.openingBalances, []);
        const idx = list.findIndex(
          (o) => o.employeeId === entry.employeeId && o.effectiveMonth === entry.effectiveMonth,
        );
        if (idx === -1) list.push(entry);
        else list[idx] = entry;
        writeStorage(KEYS.openingBalances, list);
        return entry;
      },
      async saveOpeningBalancesBatch(actorId, entries) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.balance.import');
        const list = readStorage<OpeningBalanceEntry[]>(KEYS.openingBalances, []);
        for (const entry of entries) {
          const idx = list.findIndex(
            (o) => o.employeeId === entry.employeeId && o.effectiveMonth === entry.effectiveMonth,
          );
          if (idx === -1) list.push(entry);
          else list[idx] = entry;
        }
        writeStorage(KEYS.openingBalances, list);
        return entries;
      },
      async getConfirmations(actorId) {
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<MonthConfirmation[]>(KEYS.confirmations, []);
        if (hasPermission(roles, actor, 'leave.view.all')) return all;
        return all.filter((c) => c.employeeId === actorId);
      },
      async saveConfirmation(actorId, confirmation) {
        assertPermission(getRolesSync(), getActorSync(actorId), 'leave.confirm.own');
        if (confirmation.employeeId !== actorId) {
          throw new PermissionError('leave.confirm.own', 'You can only confirm your own monthly log.');
        }
        const list = readStorage<MonthConfirmation[]>(KEYS.confirmations, []);
        const idx = list.findIndex((c) => c.id === confirmation.id);
        if (idx === -1) list.push(confirmation);
        else list[idx] = confirmation;
        writeStorage(KEYS.confirmations, list);
        return confirmation;
      },
      async deleteConfirmationsForMonths(employeeId, monthKeys) {
        if (monthKeys.length === 0) return;
        const set = new Set(monthKeys);
        const list = readStorage<MonthConfirmation[]>(KEYS.confirmations, []).filter(
          (c) => !(c.employeeId === employeeId && set.has(c.monthKey)),
        );
        writeStorage(KEYS.confirmations, list);
      },
    },

    attendance: {
      async getRecords(actorId) {
        assertModuleEnabled('attendance');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<AttendanceRecord[]>(KEYS.attendanceRecords, []);
        if (hasPermission(roles, actor, 'attendance.view.all')) return all;
        return all.filter((r) => r.employeeId === actorId);
      },
      async saveRecord(record) {
        assertModuleEnabled('attendance');
        const list = readStorage<AttendanceRecord[]>(KEYS.attendanceRecords, []);
        const idx = list.findIndex((r) => r.employeeId === record.employeeId && r.date === record.date);
        if (idx === -1) list.push(record);
        else list[idx] = record;
        writeStorage(KEYS.attendanceRecords, list);
        return record;
      },
      async getPolicies() {
        ensureSeeded();
        return readStorage<AttendancePolicyVersion[]>(KEYS.attendancePolicies, []);
      },
      async savePolicy(actorId, policy) {
        assertModuleEnabled('attendance');
        assertPermission(getRolesSync(), getActorSync(actorId), 'attendance.manage');
        const list = readStorage<AttendancePolicyVersion[]>(KEYS.attendancePolicies, []);
        const idx = list.findIndex((p) => p.effectiveDate === policy.effectiveDate);
        if (idx === -1) list.push(policy);
        else list[idx] = policy;
        writeStorage(KEYS.attendancePolicies, list);
        return policy;
      },
      async getCorrections(actorId) {
        assertModuleEnabled('attendance');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<AttendanceCorrectionRequest[]>(KEYS.attendanceCorrections, []);
        if (hasPermission(roles, actor, 'attendance.view.all')) return all;
        return all.filter((c) => c.employeeId === actorId);
      },
      async saveCorrection(req) {
        assertModuleEnabled('attendance');
        const list = readStorage<AttendanceCorrectionRequest[]>(KEYS.attendanceCorrections, []);
        const idx = list.findIndex((c) => c.id === req.id);
        if (idx === -1) list.unshift(req);
        else list[idx] = req;
        writeStorage(KEYS.attendanceCorrections, list);
        return req;
      },
    },

    tasks: {
      async getAll(actorId) {
        assertModuleEnabled('tasks');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<WorkTask[]>(KEYS.tasks, []);
        if (hasPermission(roles, actor, 'tasks.view.all')) return all;
        return all.filter((t) => t.assigneeId === actorId);
      },
      async save(actorId, task) {
        assertModuleEnabled('tasks');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        if (task.assigneeId !== actorId) {
          assertPermission(roles, actor, 'tasks.view.all');
        }
        const list = readStorage<WorkTask[]>(KEYS.tasks, []);
        const idx = list.findIndex((t) => t.id === task.id);
        if (idx === -1) list.unshift(task);
        else list[idx] = task;
        writeStorage(KEYS.tasks, list);
        return task;
      },
      async saveBatch(actorId, tasks) {
        assertModuleEnabled('tasks');
        assertPermission(getRolesSync(), getActorSync(actorId), 'tasks.view.all');
        const list = readStorage<WorkTask[]>(KEYS.tasks, []);
        writeStorage(KEYS.tasks, [...tasks, ...list]);
        return tasks;
      },
    },

    records: {
      async getDocuments(actorId, employeeId) {
        assertModuleEnabled('records');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<EmployeeDocument[]>(KEYS.documents, []);
        if (hasPermission(roles, actor, 'records.manage')) {
          return employeeId ? all.filter((d) => d.employeeId === employeeId) : all;
        }
        return all.filter((d) => d.employeeId === actorId);
      },
      async saveDocument(actorId, doc) {
        assertModuleEnabled('records');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        if (doc.employeeId !== actorId) {
          assertPermission(roles, actor, 'records.manage');
        }
        const list = readStorage<EmployeeDocument[]>(KEYS.documents, []);
        const idx = list.findIndex((d) => d.id === doc.id);
        if (idx === -1) list.unshift(doc);
        else list[idx] = doc;
        writeStorage(KEYS.documents, list);
        return doc;
      },
      async deleteDocument(actorId, docId) {
        assertModuleEnabled('records');
        assertPermission(getRolesSync(), getActorSync(actorId), 'records.manage');
        const list = readStorage<EmployeeDocument[]>(KEYS.documents, []).filter((d) => d.id !== docId);
        writeStorage(KEYS.documents, list);
      },
      async getProfileChangeRequests(actorId) {
        assertModuleEnabled('records');
        const roles = getRolesSync();
        const actor = getActorSync(actorId);
        const all = readStorage<ProfileChangeRequest[]>(KEYS.profileChangeRequests, []);
        if (hasPermission(roles, actor, 'records.manage')) return all;
        return all.filter((r) => r.employeeId === actorId);
      },
      async saveProfileChangeRequest(req) {
        assertModuleEnabled('records');
        const list = readStorage<ProfileChangeRequest[]>(KEYS.profileChangeRequests, []);
        const idx = list.findIndex((r) => r.id === req.id);
        if (idx === -1) list.unshift(req);
        else list[idx] = req;
        writeStorage(KEYS.profileChangeRequests, list);
        return req;
      },
    },

    payroll: {
      async getAdjustments(actorId) {
        assertModuleEnabled('payroll');
        assertPermission(getRolesSync(), getActorSync(actorId), 'payroll.view');
        return readStorage<PayrollAdjustment[]>(KEYS.payrollAdjustments, []);
      },
      async saveAdjustment(actorId, adj) {
        assertModuleEnabled('payroll');
        assertPermission(getRolesSync(), getActorSync(actorId), 'payroll.manage');
        const list = readStorage<PayrollAdjustment[]>(KEYS.payrollAdjustments, []);
        list.unshift(adj);
        writeStorage(KEYS.payrollAdjustments, list);
        return adj;
      },
      async getReviews(actorId) {
        assertModuleEnabled('payroll');
        assertPermission(getRolesSync(), getActorSync(actorId), 'payroll.view');
        return readStorage<PayrollMonthReview[]>(KEYS.payrollReviews, []);
      },
      async saveReview(actorId, review) {
        assertModuleEnabled('payroll');
        assertPermission(getRolesSync(), getActorSync(actorId), 'payroll.manage');
        const list = readStorage<PayrollMonthReview[]>(KEYS.payrollReviews, []);
        const idx = list.findIndex((r) => r.monthKey === review.monthKey);
        if (idx === -1) list.push(review);
        else list[idx] = review;
        writeStorage(KEYS.payrollReviews, list);
        return review;
      },
    },

    async resetSampleData() {
      clearAppStorage();
      ensureSeeded();
    },
  };
}

export const repos: IRepositoryBundle = createLocalStorageRepositories();
