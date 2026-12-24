import type { AppModuleDefinition } from '../app/moduleRegistry.ts';
import { EmployeeAttendance } from './attendance/EmployeeAttendance.tsx';
import { ManagerAttendance } from './attendance/ManagerAttendance.tsx';
import { ManagerPayrollSummary } from './payroll/ManagerPayrollSummary.tsx';
import { EmployeeTasks } from './tasks/EmployeeTasks.tsx';
import { ManagerTasks } from './tasks/ManagerTasks.tsx';

export const attendanceModule: AppModuleDefinition = {
  id: 'attendance',
  name: 'Attendance',
  moduleKey: 'attendance',
  permissions: ['attendance.clock', 'attendance.view.all', 'attendance.manage'],
  navItems: [
    {
      id: 'emp-attendance',
      label: 'Attendance',
      path: '/employee/attendance',
      area: 'employee',
      moduleKey: 'attendance',
      iconName: 'clock',
      requiredPermissions: ['attendance.clock'],
    },
    {
      id: 'mgr-attendance',
      label: 'Attendance',
      path: '/manager/attendance',
      area: 'manager',
      moduleKey: 'attendance',
      iconName: 'clock',
      requiredPermissions: ['attendance.view.all'],
    },
  ],
  routes: [
    {
      pattern: '/employee/attendance',
      area: 'employee',
      moduleKey: 'attendance',
      requiredPermissions: ['attendance.clock'],
      title: 'Attendance',
      component: EmployeeAttendance,
    },
    {
      pattern: '/manager/attendance',
      area: 'manager',
      moduleKey: 'attendance',
      requiredPermissions: ['attendance.view.all'],
      title: 'Attendance',
      component: ManagerAttendance,
    },
  ],
};

export const tasksModule: AppModuleDefinition = {
  id: 'tasks',
  name: 'Tasks & Daily Work',
  moduleKey: 'tasks',
  permissions: ['tasks.manage.own', 'tasks.view.all'],
  navItems: [
    {
      id: 'emp-tasks',
      label: 'My tasks',
      path: '/employee/tasks',
      area: 'employee',
      moduleKey: 'tasks',
      iconName: 'check-square',
      requiredPermissions: ['tasks.manage.own'],
    },
    {
      id: 'mgr-tasks',
      label: 'Tasks',
      path: '/manager/tasks',
      area: 'manager',
      moduleKey: 'tasks',
      iconName: 'check-square',
      requiredPermissions: ['tasks.view.all'],
    },
  ],
  routes: [
    {
      pattern: '/employee/tasks',
      area: 'employee',
      moduleKey: 'tasks',
      requiredPermissions: ['tasks.manage.own'],
      title: 'My tasks',
      component: EmployeeTasks,
    },
    {
      pattern: '/manager/tasks',
      area: 'manager',
      moduleKey: 'tasks',
      requiredPermissions: ['tasks.view.all'],
      title: 'Tasks',
      component: ManagerTasks,
    },
  ],
};

export const payrollModule: AppModuleDefinition = {
  id: 'payroll',
  name: 'Payroll Summary',
  moduleKey: 'payroll',
  permissions: ['payroll.view', 'payroll.manage'],
  navItems: [
    {
      id: 'mgr-payroll',
      label: 'Payroll summary',
      path: '/manager/payroll',
      area: 'manager',
      moduleKey: 'payroll',
      iconName: 'wallet',
      requiredPermissions: ['payroll.view'],
    },
  ],
  routes: [
    {
      pattern: '/manager/payroll',
      area: 'manager',
      moduleKey: 'payroll',
      requiredPermissions: ['payroll.view'],
      title: 'Payroll summary',
      component: ManagerPayrollSummary,
    },
  ],
};
