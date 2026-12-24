import type { Employee, Permission, Role, RoleId } from './types.ts';

export const DEFAULT_ROLES: Role[] = [
  {
    id: 'employee',
    name: 'Employee',
    description: 'Can view own leave balance, apply for leave, withdraw pending requests, confirm past months, and use enabled employee modules.',
    permissions: [
      'leave.apply',
      'leave.view.own',
      'leave.withdraw.own',
      'leave.confirm.own',
      'attendance.clock',
      'tasks.manage.own',
      'records.view.own',
    ],
  },
  {
    id: 'manager',
    name: 'Manager',
    description: 'Full access to leave approvals, edits, team directory, reports, policies, activity log, and optional module switches.',
    permissions: [
      'leave.apply',
      'leave.view.own',
      'leave.withdraw.own',
      'leave.confirm.own',
      'leave.view.all',
      'leave.approve',
      'leave.edit.all',
      'leave.report',
      'leave.balance.adjust',
      'leave.balance.import',
      'leave.policy.manage',
      'team.view',
      'team.manage',
      'audit.view',
      'modules.manage',
      'attendance.clock',
      'attendance.view.all',
      'attendance.manage',
      'tasks.manage.own',
      'tasks.view.all',
      'records.view.own',
      'records.manage',
      'payroll.view',
      'payroll.manage',
    ],
  },
];

export class PermissionError extends Error {
  public readonly permission: Permission;
  constructor(permission: Permission, message?: string) {
    super(message ?? `You do not have permission to perform this action (${permission}).`);
    this.name = 'PermissionError';
    this.permission = permission;
  }
}

export class ModuleDisabledError extends Error {
  public readonly moduleKey: string;
  constructor(moduleKey: string) {
    super(`The ${moduleKey} module is currently turned off by the manager.`);
    this.name = 'ModuleDisabledError';
    this.moduleKey = moduleKey;
  }
}

export function getRoleById(roles: Role[], roleId: RoleId): Role | undefined {
  return roles.find((r) => r.id === roleId);
}

export function hasPermission(
  roles: Role[],
  employee: Employee | null | undefined,
  permission: Permission,
): boolean {
  if (!employee || !employee.active) return false;
  const role = getRoleById(roles, employee.roleId);
  if (!role) return false;
  return role.permissions.includes(permission);
}

export function assertPermission(
  roles: Role[],
  employee: Employee | null | undefined,
  permission: Permission,
): void {
  if (!hasPermission(roles, employee, permission)) {
    throw new PermissionError(permission);
  }
}
