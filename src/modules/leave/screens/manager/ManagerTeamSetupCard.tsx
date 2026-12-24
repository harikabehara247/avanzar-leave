import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Save } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { Employee } from '../../../../core/types.ts';
import {
  AlertBox,
  Avatar,
  Button,
  Card,
  Input,
  SectionTitle,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';

export function ManagerTeamSetupCard({
  employees,
  onSaved,
}: {
  employees: Employee[];
  onSaved: () => void;
}) {
  const { user, bumpData } = useApp();
  const { showToast } = useToast();

  const [drafts, setDrafts] = useState<Record<string, { joiningDate: string; balance: string }>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const next: Record<string, { joiningDate: string; balance: string }> = {};
    for (const emp of employees) {
      next[emp.id] = {
        joiningDate: emp.joiningDate || '',
        balance: '',
      };
    }
    setDrafts(next);
  }, [employees]);

  const incompleteCount = employees.filter((e) => e.setupComplete === false || !e.joiningDate).length;
  if (incompleteCount === 0) return null;

  const handleSaveAll = async () => {
    setError('');
    const toSave: Array<{ employeeId: string; joiningDate: string; balance: number }> = [];
    for (const emp of employees) {
      const d = drafts[emp.id];
      if (!d || (emp.setupComplete !== false && emp.joiningDate)) continue;
      if (!d.balance.trim()) continue;
      if (!d.joiningDate) {
        setError(`Enter a joining date for ${emp.name}.`);
        return;
      }
      const num = Number(d.balance === '' ? '0' : d.balance);
      if (!Number.isFinite(num) || num < 0) {
        setError(`Enter a valid leave balance (0 or higher) for ${emp.name}.`);
        return;
      }
      toSave.push({ employeeId: emp.id, joiningDate: d.joiningDate, balance: num });
    }

    if (toSave.length === 0) {
      setError('Fill in at least one person’s joining date and balance before saving.');
      return;
    }

    setSaving(true);
    try {
      await repos.employees.completeTeamSetupBatch(user.id, toSave);
      bumpData();
      onSaved();
      showToast(`Saved setup for ${toSave.length} team ${toSave.length === 1 ? 'member' : 'members'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-[#CFC4E8] space-y-4">
      <SectionTitle
        subtitle={`${incompleteCount} of ${employees.length} team members need joining date and current leave balance before accrual and balance charts begin.`}
        action={
          <Button size="sm" onClick={handleSaveAll} loading={saving}>
            <Save className="w-4 h-4" />
            Save filled rows
          </Button>
        }
      >
        <span className="inline-flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-[#6D1ECC]" />
          Complete team setup
        </span>
      </SectionTitle>

      {error ? <AlertBox tone="error">{error}</AlertBox> : null}

      <div className="overflow-x-auto border border-[#E8E5F0] rounded-[12px]">
        <table className="w-full text-[13px] text-left">
          <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
            <tr>
              <th className="px-4 py-2.5 font-medium">Team member</th>
              <th className="px-4 py-2.5 font-medium">Role / Dept</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium min-w-[160px]">Joining date</th>
              <th className="px-4 py-2.5 font-medium min-w-[130px]">Current balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E5F0] bg-white">
            {employees.map((emp) => {
              const done = emp.setupComplete !== false && Boolean(emp.joiningDate);
              const d = drafts[emp.id] ?? { joiningDate: emp.joiningDate || '', balance: '' };
              return (
                <tr key={emp.id}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="xs" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1B1530] truncate">{emp.name}</p>
                        <p className="text-[11px] text-[#5F5875] truncate">{emp.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-[#5F5875]">
                    {emp.roleId === 'manager' ? 'Manager' : emp.department}
                  </td>
                  <td className="px-4 py-2.5">
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#166534]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                        Setup needed
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <Input
                      type="date"
                      disabled={done}
                      value={d.joiningDate}
                      aria-label={`Joining date for ${emp.name}`}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [emp.id]: { ...d, joiningDate: e.target.value },
                        }))
                      }
                      className="h-9 text-[13px]"
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <Input
                      type="number"
                      disabled={done}
                      min={0}
                      step={0.5}
                      placeholder={done ? 'Already set' : 'e.g. 6'}
                      value={d.balance}
                      aria-label={`Leave balance for ${emp.name}`}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [emp.id]: { ...d, balance: e.target.value },
                        }))
                      }
                      className="h-9 text-[13px] tabular-nums"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
