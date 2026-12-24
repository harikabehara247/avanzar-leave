import type { ComponentType } from 'react';
import type { OptionalModuleKey, Permission } from '../core/types.ts';

export interface ModuleNavItem {
  id: string;
  label: string;
  shortLabel?: string; // concise label for phone bottom nav
  path: string;
  area: 'employee' | 'manager';
  moduleKey?: OptionalModuleKey;
  iconName:
    | 'home'
    | 'file-text'
    | 'calendar'
    | 'book-open'
    | 'user'
    | 'layout-dashboard'
    | 'inbox'
    | 'users'
    | 'upload'
    | 'bar-chart-3'
    | 'shield-check'
    | 'history'
    | 'calendar-range'
    | 'clock'
    | 'check-square'
    | 'folder-open'
    | 'wallet'
    | 'blocks';
  requiredPermissions: Permission[];
  showInBottomNav?: boolean;
  bottomNavOrder?: number;
}

export interface ModuleRoute {
  pattern: string;
  area: 'employee' | 'manager';
  moduleKey?: OptionalModuleKey;
  requiredPermissions: Permission[];
  title: string;
  component: ComponentType<{
    params: Record<string, string>;
    queryPath: string;
  }>;
}

export interface AppModuleDefinition {
  id: string;
  name: string;
  moduleKey?: OptionalModuleKey;
  permissions: Permission[];
  navItems: ModuleNavItem[];
  routes: ModuleRoute[];
}

const registry: AppModuleDefinition[] = [];

export function registerModule(mod: AppModuleDefinition): void {
  if (registry.some((m) => m.id === mod.id)) return;
  registry.push(mod);
}

export function getRegisteredModules(): AppModuleDefinition[] {
  return [...registry];
}

export function getAllNavItems(area: 'employee' | 'manager'): ModuleNavItem[] {
  return registry.flatMap((m) => m.navItems.filter((n) => n.area === area));
}

export function getAllModuleRoutes(area: 'employee' | 'manager'): ModuleRoute[] {
  return registry.flatMap((m) => m.routes.filter((r) => r.area === area));
}
