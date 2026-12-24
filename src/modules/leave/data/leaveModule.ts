import type { AppModuleDefinition } from '../../../app/moduleRegistry.ts';
import { EmployeeCalendar } from '../screens/employee/EmployeeCalendar.tsx';
import { EmployeeHome } from '../screens/employee/EmployeeHome.tsx';
import { EmployeeMonthlyLog } from '../screens/employee/EmployeeMonthlyLog.tsx';
import { EmployeeMyLeave } from '../screens/employee/EmployeeMyLeave.tsx';
import { EmployeePolicy } from '../screens/employee/EmployeePolicy.tsx';
import { EmployeeProfile } from '../screens/employee/EmployeeProfile.tsx';
import { ManagerHistoryArchive } from '../screens/manager/ManagerHistoryArchive.tsx';
import { ManagerActivityLog } from '../screens/manager/ManagerActivityLog.tsx';
import { ManagerDashboard } from '../screens/manager/ManagerDashboard.tsx';
import { ManagerEmployeeDetail } from '../screens/manager/ManagerEmployeeDetail.tsx';
import { ManagerImportBalances } from '../screens/manager/ManagerImportBalances.tsx';
import { ManagerModules } from '../screens/manager/ManagerModules.tsx';
import { ManagerMonthlyReport } from '../screens/manager/ManagerMonthlyReport.tsx';
import { ManagerMyLeave } from '../screens/manager/ManagerMyLeave.tsx';
import { ManagerPolicyHolidays } from '../screens/manager/ManagerPolicyHolidays.tsx';
import { ManagerRequests } from '../screens/manager/ManagerRequests.tsx';
import { ManagerTeam } from '../screens/manager/ManagerTeam.tsx';
import { ManagerTeamCalendar } from '../screens/manager/ManagerTeamCalendar.tsx';

/**
 * Self-contained Leave module registration.
 * Registers its own routes, navigation items, and permissions without touching core.
 */
export const leaveModule: AppModuleDefinition = {
  id: 'leave',
  name: 'Leave Management',
  permissions: [
    'leave.apply',
    'leave.view.own',
    'leave.withdraw.own',
    'leave.confirm.own',
    'leave.view.all',
    'leave.approve',
    'leave.report',
    'leave.balance.adjust',
    'leave.balance.import',
    'leave.policy.manage',
    'team.view',
    'team.manage',
    'audit.view',
  ],
  navItems: [
    // Employee menu (5 bottom nav items on phone)
    {
      id: 'emp-home',
      label: 'Home',
      path: '/employee/home',
      area: 'employee',
      iconName: 'home',
      requiredPermissions: ['leave.view.own'],
      showInBottomNav: true,
      bottomNavOrder: 1,
    },
    {
      id: 'emp-my-leave',
      label: 'My leave',
      shortLabel: 'Leave',
      path: '/employee/my-leave',
      area: 'employee',
      iconName: 'file-text',
      requiredPermissions: ['leave.view.own'],
      showInBottomNav: true,
      bottomNavOrder: 2,
    },
    {
      id: 'emp-calendar',
      label: 'Calendar',
      path: '/employee/calendar',
      area: 'employee',
      iconName: 'calendar',
      requiredPermissions: ['leave.view.own'],
      showInBottomNav: true,
      bottomNavOrder: 3,
    },
    {
      id: 'emp-log',
      label: 'Monthly log',
      shortLabel: 'Log',
      path: '/employee/monthly-log',
      area: 'employee',
      iconName: 'book-open',
      requiredPermissions: ['leave.view.own'],
      showInBottomNav: true,
      bottomNavOrder: 4,
    },
    {
      id: 'emp-policy',
      label: 'Policy and holidays',
      path: '/employee/policy',
      area: 'employee',
      iconName: 'shield-check',
      requiredPermissions: ['leave.view.own'],
    },
    {
      id: 'emp-profile',
      label: 'Profile',
      path: '/employee/profile',
      area: 'employee',
      iconName: 'user',
      requiredPermissions: ['leave.view.own'],
      showInBottomNav: true,
      bottomNavOrder: 5,
    },

    {id:'mgr-history',label:'Historical data',path:'/manager/history',area:'manager',iconName:'history',requiredPermissions:['team.manage']},
    // Manager menu (5 bottom nav items on phone)
    {
      id: 'mgr-dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      path: '/manager/dashboard',
      area: 'manager',
      iconName: 'layout-dashboard',
      requiredPermissions: ['leave.view.all'],
      showInBottomNav: true,
      bottomNavOrder: 1,
    },
    {
      id: 'mgr-requests',
      label: 'Requests',
      path: '/manager/requests',
      area: 'manager',
      iconName: 'inbox',
      requiredPermissions: ['leave.approve'],
      showInBottomNav: true,
      bottomNavOrder: 2,
    },
    {
      id: 'mgr-calendar',
      label: 'Team calendar',
      shortLabel: 'Calendar',
      path: '/manager/calendar',
      area: 'manager',
      iconName: 'calendar-range',
      requiredPermissions: ['leave.view.all'],
      showInBottomNav: true,
      bottomNavOrder: 3,
    },
    {
      id: 'mgr-team',
      label: 'Team',
      path: '/manager/team',
      area: 'manager',
      iconName: 'users',
      requiredPermissions: ['team.view'],
      showInBottomNav: true,
      bottomNavOrder: 4,
    },
    {
      id: 'mgr-import',
      label: 'Import balances',
      path: '/manager/import',
      area: 'manager',
      iconName: 'upload',
      requiredPermissions: ['leave.balance.import'],
    },
    {
      id: 'mgr-report',
      label: 'Monthly report',
      shortLabel: 'Report',
      path: '/manager/report',
      area: 'manager',
      iconName: 'bar-chart-3',
      requiredPermissions: ['leave.report'],
      showInBottomNav: true,
      bottomNavOrder: 5,
    },
    {
      id: 'mgr-policy',
      label: 'Policy and holidays',
      path: '/manager/policy',
      area: 'manager',
      iconName: 'shield-check',
      requiredPermissions: ['leave.policy.manage'],
    },
    {
      id: 'mgr-my-leave',
      label: 'My leave',
      path: '/manager/my-leave',
      area: 'manager',
      iconName: 'file-text',
      requiredPermissions: ['leave.apply'],
    },
    {
      id: 'mgr-modules',
      label: 'Modules',
      path: '/manager/modules',
      area: 'manager',
      iconName: 'blocks',
      requiredPermissions: ['modules.manage'],
    },
    {
      id: 'mgr-audit',
      label: 'Activity log',
      path: '/manager/activity',
      area: 'manager',
      iconName: 'history',
      requiredPermissions: ['audit.view'],
    },
  ],
  routes: [
    {pattern:'/manager/history',area:'manager',requiredPermissions:['team.manage'],title:'Historical data',component:ManagerHistoryArchive},
    {
      pattern: '/employee/home',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'Home',
      component: EmployeeHome,
    },
    {
      pattern: '/employee/my-leave',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'My leave',
      component: EmployeeMyLeave,
    },
    {
      pattern: '/employee/calendar',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'Calendar',
      component: EmployeeCalendar,
    },
    {
      pattern: '/employee/monthly-log',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'Monthly log',
      component: EmployeeMonthlyLog,
    },
    {
      pattern: '/employee/policy',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'Policy and holidays',
      component: EmployeePolicy,
    },
    {
      pattern: '/employee/profile',
      area: 'employee',
      requiredPermissions: ['leave.view.own'],
      title: 'Profile',
      component: EmployeeProfile,
    },
    {
      pattern: '/manager/dashboard',
      area: 'manager',
      requiredPermissions: ['leave.view.all'],
      title: 'Dashboard',
      component: ManagerDashboard,
    },
    {
      pattern: '/manager/requests',
      area: 'manager',
      requiredPermissions: ['leave.approve'],
      title: 'Requests',
      component: ManagerRequests,
    },
    {
      pattern: '/manager/calendar',
      area: 'manager',
      requiredPermissions: ['leave.view.all'],
      title: 'Team calendar',
      component: ManagerTeamCalendar,
    },
    {
      pattern: '/manager/team',
      area: 'manager',
      requiredPermissions: ['team.view'],
      title: 'Team',
      component: ManagerTeam,
    },
    {
      pattern: '/manager/team/:employeeId',
      area: 'manager',
      requiredPermissions: ['team.view'],
      title: 'Employee profile',
      component: ManagerEmployeeDetail,
    },
    {
      pattern: '/manager/import',
      area: 'manager',
      requiredPermissions: ['leave.balance.import'],
      title: 'Import balances',
      component: ManagerImportBalances,
    },
    {
      pattern: '/manager/report',
      area: 'manager',
      requiredPermissions: ['leave.report'],
      title: 'Monthly report',
      component: ManagerMonthlyReport,
    },
    {
      pattern: '/manager/policy',
      area: 'manager',
      requiredPermissions: ['leave.policy.manage'],
      title: 'Policy and holidays',
      component: ManagerPolicyHolidays,
    },
    {
      pattern: '/manager/my-leave',
      area: 'manager',
      requiredPermissions: ['leave.apply'],
      title: 'My leave',
      component: ManagerMyLeave,
    },
    {
      pattern: '/manager/modules',
      area: 'manager',
      requiredPermissions: ['modules.manage'],
      title: 'Modules',
      component: ManagerModules,
    },
    {
      pattern: '/manager/activity',
      area: 'manager',
      requiredPermissions: ['audit.view'],
      title: 'Activity log',
      component: ManagerActivityLog,
    },
  ],
};
