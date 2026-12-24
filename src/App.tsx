import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppContextProvider } from './app/AppContext.tsx';
import { AppLayout } from './app/AppLayout.tsx';
import { getAllModuleRoutes, registerModule } from './app/moduleRegistry.ts';
import { matchRoutePattern, useHashRoute } from './app/router.tsx';
import { repos } from './core/localStorageRepos.ts';
import { hasPermission } from './core/permissions.ts';
import type { Employee, PortalSettings, Role } from './core/types.ts';
import { ApplyLeaveDrawer } from './modules/leave/components/ApplyLeaveDrawer.tsx';
import { leaveModule } from './modules/leave/data/leaveModule.ts';
import { SAMPLE_PORTAL_SETTINGS } from './modules/leave/data/sampleData.ts';
import { attendanceModule, payrollModule, tasksModule } from './modules/optionalModules.ts';
import { LoginScreen } from './ui/LoginScreen.tsx';
import { ToastProvider, useToast } from './ui/ToastProvider.tsx';

// Leave is always on; the other modules can be switched on and off by a manager
registerModule(leaveModule);
registerModule(attendanceModule);
registerModule(tasksModule);
registerModule(payrollModule);

function AppRouter() {
  const { path, navigate } = useHashRoute();
  const { showToast } = useToast();
  const cleanPath = path.split('?')[0];

  const area: 'employee' | 'manager' =
    cleanPath === '/manager' || cleanPath.startsWith('/manager/') ? 'manager' : 'employee';

  const [roles, setRoles] = useState<Role[]>([]);
  const [portalSettings, setPortalSettings] = useState<PortalSettings>(SAMPLE_PORTAL_SETTINGS);
  const [employeeUser, setEmployeeUser] = useState<Employee | null>(null);
  const [managerUser, setManagerUser] = useState<Employee | null>(null);
  const [booted, setBooted] = useState(false);

  const loadSessionsAndSettings = useCallback(async () => {
    const [roleList, settings, empSession, mgrSession] = await Promise.all([
      repos.roles.getAll(),
      repos.settings.getPortalSettings(),
      repos.auth.getSession('employee'),
      repos.auth.getSession('manager'),
    ]);
    const [emp, mgr] = await Promise.all([
      empSession ? repos.employees.getSelf(empSession.userId) : Promise.resolve(null),
      mgrSession ? repos.employees.getSelf(mgrSession.userId) : Promise.resolve(null),
    ]);
    setRoles(roleList);
    setPortalSettings(settings);
    setEmployeeUser(emp);
    setManagerUser(mgr);
    setBooted(true);
  }, []);

  useEffect(() => {
    loadSessionsAndSettings();
  }, [loadSessionsAndSettings]);

  const currentUser = area === 'manager' ? managerUser : employeeUser;

  // Someone already signed in goes straight to their own portal
  useEffect(() => {
    if (!booted) return;
    if (managerUser && area !== 'manager') navigate('/manager/dashboard');
    else if (managerUser && cleanPath === '/manager') navigate('/manager/dashboard');
    else if (employeeUser && (area !== 'employee' || cleanPath === '/')) navigate('/employee/home');
  }, [booted, cleanPath, area, employeeUser, managerUser, navigate]);

  const matched = useMemo(() => {
    const routes = getAllModuleRoutes(area);
    for (const route of routes) {
      const params = matchRoutePattern(route.pattern, path);
      if (params) {
        return { route, params };
      }
    }
    return null;
  }, [area, path]);

  if (!booted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5FA] text-[14px] text-[#5F5875]">
        Loading Avanzar Leave…
      </div>
    );
  }

  const isLoginRoute = cleanPath === '/' || cleanPath === '/manager';

  if (isLoginRoute || !currentUser) {
    return (
      <LoginScreen
        onEnter={(user) => {
          if (user.roleId === 'manager') {
            setManagerUser(user);
            navigate('/manager/dashboard');
          } else {
            setEmployeeUser(user);
            navigate('/employee/home');
          }
        }}
      />
    );
  }

  const handleLogout = async () => {
    await repos.auth.logout();
    if (area === 'manager') {
      setManagerUser(null);
      navigate('/');
    } else {
      setEmployeeUser(null);
      navigate('/');
    }
  };

  const handleResetSampleData = async () => {
    await repos.resetSampleData();
    await loadSessionsAndSettings();
    navigate('/');
    showToast('Original data restored.');
  };

  const handleUserChange = (updated: Employee) => {
    if (area === 'manager') setManagerUser(updated);
    else setEmployeeUser(updated);
  };

  let content = null;
  if (matched) {
    const moduleActive = matched.route.moduleKey
      ? Boolean(portalSettings.modules[matched.route.moduleKey])
      : true;
    const allowed = matched.route.requiredPermissions.every((p) =>
      hasPermission(roles, currentUser, p),
    );
    if (!moduleActive) {
      const fallback = area === 'manager' ? '/manager/dashboard' : '/employee/home';
      content = (
        <div className="portal-card p-6 space-y-3">
          <p className="text-[14px] text-[#5F5875]">This module is currently turned off.</p>
          <button
            type="button"
            onClick={() => navigate(fallback)}
            className="text-[13px] font-medium text-[#6D1ECC] hover:underline cursor-pointer"
          >
            Return to {area === 'manager' ? 'dashboard' : 'home'}
          </button>
        </div>
      );
    } else if (allowed) {
      const Screen = matched.route.component;
      content = <Screen params={matched.params} queryPath={path} />;
    } else {
      content = (
        <div className="portal-card p-6 text-[14px] text-[#991B1B]">
          You do not have permission to view this screen.
        </div>
      );
    }
  } else {
    const fallback = area === 'manager' ? '/manager/dashboard' : '/employee/home';
    content = (
      <div className="portal-card p-6 space-y-3">
        <p className="text-[14px] text-[#5F5875]">Page not found.</p>
        <button
          type="button"
          onClick={() => navigate(fallback)}
          className="text-[13px] font-medium text-[#6D1ECC] hover:underline cursor-pointer"
        >
          Return to {area === 'manager' ? 'dashboard' : 'home'}
        </button>
      </div>
    );
  }

  return (
    <AppContextProvider
      user={currentUser}
      roles={roles}
      area={area}
      portalSettings={portalSettings}
      onSettingsChange={setPortalSettings}
      onUserChange={handleUserChange}
      navigate={navigate}
      logout={handleLogout}
      resetSampleData={handleResetSampleData}
    >
      <AppLayout currentPath={path}>{content}</AppLayout>
      <ApplyLeaveDrawer />
    </AppContextProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppRouter />
    </ToastProvider>
  );
}
