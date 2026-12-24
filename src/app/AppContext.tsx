import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { repos } from '../core/localStorageRepos.ts';
import { hasPermission } from '../core/permissions.ts';
import type { Employee, OptionalModuleKey, Permission, PortalSettings, Role } from '../core/types.ts';
import { DEFAULT_LEAVE_TYPE_CONFIGS, type LeaveTypeConfig } from '../modules/leave/types.ts';

interface AppContextValue {
  user: Employee;
  roles: Role[];
  area: 'employee' | 'manager';
  portalSettings: PortalSettings;
  leaveTypeConfigs: LeaveTypeConfig[];
  isModuleEnabled: (key?: OptionalModuleKey) => boolean;
  dataVersion: number;
  bumpData: () => void;
  refreshSettings: () => Promise<void>;
  updateCurrentUser: (emp: Employee) => void;
  can: (permission: Permission) => boolean;
  navigate: (to: string) => void;
  logout: () => Promise<void>;
  resetSampleData: () => Promise<void>;
  openApplyLeave: (initialDate?: string) => void;
  applyLeaveState: { open: boolean; initialDate?: string };
  closeApplyLeave: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppContextProvider({
  user,
  roles,
  area,
  portalSettings: initialSettings,
  onSettingsChange,
  onUserChange,
  navigate,
  logout,
  resetSampleData,
  children,
}: {
  user: Employee;
  roles: Role[];
  area: 'employee' | 'manager';
  portalSettings: PortalSettings;
  onSettingsChange: (s: PortalSettings) => void;
  onUserChange: (emp: Employee) => void;
  navigate: (to: string) => void;
  logout: () => Promise<void>;
  resetSampleData: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [dataVersion, setDataVersion] = useState(0);
  const [portalSettings, setPortalSettings] = useState<PortalSettings>(
    initialSettings,
  );
  const [leaveTypeConfigs, setLeaveTypeConfigs] = useState<LeaveTypeConfig[]>(
    DEFAULT_LEAVE_TYPE_CONFIGS,
  );
  const [applyLeaveState, setApplyLeaveState] = useState<{ open: boolean; initialDate?: string }>({
    open: false,
  });

  useEffect(() => {
    setPortalSettings(initialSettings);
  }, [initialSettings]);

  const refreshSettings = useCallback(async () => {
    const [settings, configs] = await Promise.all([
      repos.settings.getPortalSettings(),
      repos.leave.getLeaveTypeConfigs(),
    ]);
    setPortalSettings(settings);
    setLeaveTypeConfigs(configs);
    onSettingsChange(settings);
  }, [onSettingsChange]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings, dataVersion]);

  const bumpData = useCallback(() => setDataVersion((v) => v + 1), []);

  const isModuleEnabled = useCallback(
    (key?: OptionalModuleKey) => {
      if (!key) return true;
      return Boolean(portalSettings.modules[key]);
    },
    [portalSettings.modules],
  );

  const can = useCallback(
    (permission: Permission) => hasPermission(roles, user, permission),
    [roles, user],
  );

  const openApplyLeave = useCallback((initialDate?: string) => {
    setApplyLeaveState({ open: true, initialDate });
  }, []);

  const closeApplyLeave = useCallback(() => {
    setApplyLeaveState({ open: false });
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        roles,
        area,
        portalSettings,
        leaveTypeConfigs,
        isModuleEnabled,
        dataVersion,
        bumpData,
        refreshSettings,
        updateCurrentUser: onUserChange,
        can,
        navigate,
        logout,
        resetSampleData,
        openApplyLeave,
        applyLeaveState,
        closeApplyLeave,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppContextProvider');
  return ctx;
}
