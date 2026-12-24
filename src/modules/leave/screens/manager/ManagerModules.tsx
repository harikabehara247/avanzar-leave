import { useState } from 'react';
import { CheckSquare, Clock, FolderOpen, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { OptionalModuleKey } from '../../../../core/types.ts';
import { Card, ConfirmDialog, PageHeader, Switch } from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';

interface ModuleMeta {
  key: OptionalModuleKey;
  title: string;
  description: string;
  icon: React.ReactNode;
}

const OPTIONAL_MODULES: ModuleMeta[] = [
  {
    key: 'attendance',
    title: 'Attendance',
    description: 'Employee daily sign in/out, late & half-day tracking, calendar overlays, correction requests, and CSV export.',
    icon: <Clock className="w-5 h-5" />,
  },
  {
    key: 'tasks',
    title: 'Tasks & Daily Work',
    description: 'Replace Google Sheets with My Day tasks, status board, daily hour logs, leave-date conflict warnings, and CSV import.',
    icon: <CheckSquare className="w-5 h-5" />,
  },
  {
    key: 'records',
    title: 'Employee Records',
    description: 'Personal, job, emergency contact tabs, documents (max 2 MB each), and 30-day expiry warnings.',
    icon: <FolderOpen className="w-5 h-5" />,
  },
  {
    key: 'payroll',
    title: 'Payroll Summary',
    description: 'Attendance and leave summary for payroll with manual adjustments, month review sign-off, and CSV export. No salary or tax fields.',
    icon: <Wallet className="w-5 h-5" />,
  },
];

export function ManagerModules() {
  const { user, portalSettings, refreshSettings, bumpData } = useApp();
  const { showToast } = useToast();
  const [confirmOff, setConfirmOff] = useState<ModuleMeta | null>(null);
  const [busyKey, setBusyKey] = useState<OptionalModuleKey | null>(null);

  const applyToggle = async (mod: ModuleMeta, nextEnabled: boolean) => {
    setBusyKey(mod.key);
    try {
      await repos.settings.setModuleEnabled(user.id, mod.key, nextEnabled);
      await refreshSettings();
      bumpData();
      showToast(`${mod.title} turned ${nextEnabled ? 'ON' : 'OFF'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update module setting.', 'error');
    } finally {
      setBusyKey(null);
      setConfirmOff(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Modules"
        subtitle="Turn optional HR modules on or off. Saved data is always preserved when a module is turned off."
      />

      <Card className="flex items-start justify-between gap-4 border-[#CFC4E8] bg-[#EDE9FE]/25">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-[10px] bg-[#EDE9FE] text-[#5B21B6] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#1B1530]">Leave Management (Core)</h2>
            <p className="text-[13px] text-[#5F5875] mt-0.5">
              Always active. Balances, leave letters, approvals, team calendar, holidays, and monthly reports.
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-[#DCFCE7] text-[#166534] text-[12px] font-semibold shrink-0">
          Always ON
        </span>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {OPTIONAL_MODULES.map((mod) => {
          const enabled = portalSettings.modules[mod.key];
          return (
            <Card key={mod.key} className="flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 ${
                      enabled ? 'bg-[#EDE9FE] text-[#5B21B6]' : 'bg-[#F1F5F9] text-[#64748B]'
                    }`}
                  >
                    {mod.icon}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-[#1B1530]">{mod.title}</h3>
                    <p className="text-[13px] text-[#5F5875] mt-1 leading-relaxed">{mod.description}</p>
                  </div>
                </div>
                <Switch
                  checked={enabled}
                  disabled={busyKey === mod.key}
                  label={`Toggle ${mod.title}`}
                  onChange={(next) => {
                    if (!next) setConfirmOff(mod);
                    else applyToggle(mod, true);
                  }}
                />
              </div>
              <div className="pt-3 border-t border-[#E8E5F0] flex items-center justify-between text-[12px]">
                <span className="text-[#5F5875]">
                  {enabled ? 'Active in menus, dashboards, and routes' : 'Hidden and blocked everywhere'}
                </span>
                <span className={`font-semibold ${enabled ? 'text-[#166534]' : 'text-[#5F5875]'}`}>
                  {enabled ? 'ON' : 'OFF'}
                </span>
              </div>
            </Card>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(confirmOff)}
        title={`Turn off ${confirmOff?.title ?? 'module'}?`}
        message="This will remove its menu items, dashboard widgets, charts, and block its routes immediately. All existing records stay safely stored in the browser if you turn it back on later."
        confirmLabel="Turn off"
        destructive
        loading={Boolean(busyKey)}
        onConfirm={() => {
          if (confirmOff) applyToggle(confirmOff, false);
        }}
        onCancel={() => setConfirmOff(null)}
      />
    </div>
  );
}
