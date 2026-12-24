import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Plus, Search, Upload, UserCheck, UserX } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { formatDaysCount, formatShortDate, getNowISTIso, getTodayIST } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { createId } from '../../../../core/storage.ts';
import { downloadTextFile, toCsv } from '../../../../core/csvUtils.ts';
import { EMPLOYEE_HEADERS, nextEmployeeCode, validateEmployeeInput } from '../../admin/adminCsv.ts';
import { ManagerEmployeeImport } from './ManagerEmployeeImport.tsx';
import type { Employee } from '../../../../core/types.ts';
import {
  AlertBox,
  Avatar,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { getSummariesForTeam } from '../../data/leaveService.ts';
import type { EmployeeLeaveSummary } from '../../types.ts';
import { ManagerTeamSetupCard } from './ManagerTeamSetupCard.tsx';

export function ManagerTeam() {
  const { user, dataVersion, bumpData, navigate } = useApp();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summaries, setSummaries] = useState<Map<string, EmployeeLeaveSummary>>(new Map());
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    department: 'Tech',
    designation: '',
    joiningDate: '',
    employeeCode: '',
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<Employee | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getSummariesForTeam(user.id).then((data) => {
      if (!active) return;
      setEmployees(data.employees);
      setSummaries(data.summariesById);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (!showInactive && !emp.active) return false;
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q)
      );
    });
  }, [employees, search, showInactive]);

  const openAdd = () => {
    setEditing(null);
    setFormError('');
    setForm({
      name: '',
      email: '',
      department: 'Tech',
      designation: '',
      joiningDate: '',
      employeeCode: nextEmployeeCode(employees.map(e=>e.employeeCode)),
    });
    setFormOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setFormError('');
    setForm({
      name: emp.name,
      email: emp.email,
      department: emp.department,
      designation: emp.designation,
      joiningDate: emp.joiningDate,
      employeeCode: emp.employeeCode,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const errors = validateEmployeeInput(form, employees.filter(e=>e.id!==editing?.id), getTodayIST());
    if (errors.length) {setFormError(errors.join(' '));return;}
    setSaving(true);
    try {
      const now = getNowISTIso();
      if (editing) {
        await repos.employees.update(user.id, editing.id, {
          name: form.name,
          email: form.email,
          department: form.department,
          designation: form.designation,
          joiningDate: form.joiningDate,
          employeeCode: form.employeeCode,
        });
        await repos.audit.append({
          id: createId('aud'),
          actorId: user.id,
          actorName: user.name,
          action: 'employee.updated',
          entityType: 'employee',
          entityId: editing.id,
          summary: `${user.name} updated details for ${form.name}.`,
          oldValue: { name: editing.name, department: editing.department, joiningDate: editing.joiningDate },
          newValue: { name: form.name, department: form.department, joiningDate: form.joiningDate },
          timestamp: now,
        });
        showToast('Team member updated.');
      } else {
        const created = await repos.employees.create(user.id, {
          name: form.name,
          email: form.email,
          department: form.department,
          designation: form.designation || 'Team Member',
          joiningDate: form.joiningDate,
          employeeCode: form.employeeCode || `AVZ-${employees.length + 1}`,
          roleId: 'employee',
          active: true,
        });
        await repos.audit.append({
          id: createId('aud'),
          actorId: user.id,
          actorName: user.name,
          action: 'employee.created',
          entityType: 'employee',
          entityId: created.id,
          summary: `${user.name} added ${created.name} to the team.`,
          oldValue: null,
          newValue: { email: created.email, joiningDate: created.joiningDate },
          timestamp: now,
        });
        showToast(`${created.name} added.`);
      }
      bumpData();
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save team member.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    setSaving(true);
    try {
      const next = !toggleTarget.active;
      await repos.employees.setActive(user.id, toggleTarget.id, next);
      await repos.audit.append({
        id: createId('aud'),
        actorId: user.id,
        actorName: user.name,
        action: next ? 'employee.reactivated' : 'employee.deactivated',
        entityType: 'employee',
        entityId: toggleTarget.id,
        summary: `${user.name} ${next ? 'reactivated' : 'deactivated'} ${toggleTarget.name} (history retained).`,
        oldValue: { active: toggleTarget.active },
        newValue: { active: next },
        timestamp: getNowISTIso(),
      });
      bumpData();
      setToggleTarget(null);
      showToast(`${toggleTarget.name} ${next ? 'reactivated' : 'deactivated'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        subtitle="Joining dates, balances and access. Past records are never deleted."
        action={
          <>
            <Button variant="secondary" disabled={loading} onClick={()=>setImportOpen(true)}><Upload className="w-4 h-4"/> Import employees</Button>
            <Button variant="secondary" disabled={loading} onClick={()=>downloadTextFile('employees.csv',toCsv(EMPLOYEE_HEADERS,employees.map(e=>EMPLOYEE_HEADERS.map(k=>e[k as keyof typeof e] as string))))}><Download className="w-4 h-4"/> Export employees</Button>
            <Button onClick={openAdd} disabled={loading}><Plus className="w-4 h-4" aria-hidden="true" /> Add employee</Button>
          </>
        }
      />

      <ManagerEmployeeImport employees={employees} open={importOpen} onClose={()=>setImportOpen(false)} />
      <ManagerTeamSetupCard employees={employees} onSaved={bumpData} />

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#847E96] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or department"
            className="pl-9"
            aria-label="Search team"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-[13px] text-[#5F5875] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 accent-[#6D1ECC]"
          />
          Show deactivated
        </label>
      </div>

      <Card padding={false}>
        {loading ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E5F0] bg-[#FAF9FD] text-left text-[12px] font-medium text-[#5F5875]">
                    <th className="py-3 px-6">Team member</th>
                    <th className="py-3 px-4">Role / Dept</th>
                    <th className="py-3 px-4">Joined</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDF7]">
                  {filtered.map((emp) => {
                    const setupDone = emp.setupComplete !== false && Boolean(emp.joiningDate);
                    const sum = summaries.get(emp.id);
                    return (
                      <tr key={emp.id} className="hover:bg-[#FAF9FD]">
                        <td className="py-3 px-6">
                          <button
                            type="button"
                            onClick={() => navigate(`/manager/team/${emp.id}`)}
                            className="flex items-center gap-3 text-left group cursor-pointer"
                          >
                            <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="sm" />
                            <div>
                              <p className="font-semibold text-[#1B1530] group-hover:text-[#6D1ECC] flex items-center gap-2">
                                {emp.name}
                                {emp.roleId === 'manager' ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[#EDE9FE] text-[#5B21B6] text-[10px] font-semibold uppercase">
                                    Manager
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-[12px] text-[#5F5875]">{emp.email}</p>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-[#5F5875]">{emp.department}</td>
                        <td className="py-3 px-4 text-[#5F5875] tabular-nums whitespace-nowrap">
                          {emp.joiningDate ? formatShortDate(emp.joiningDate) : 'Setup needed'}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {setupDone ? (
                            <span className="font-semibold text-[#1B1530]">
                              {formatDaysCount(sum?.currentBalance ?? 0)}
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                              Setup needed
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col gap-0.5">
                            {emp.active ? (
                              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#166534]">
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5F5875]">
                                <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                                Deactivated
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-6 text-right">
                          <div className="inline-flex items-center gap-3 text-[12px] font-medium">
                            <button
                              type="button"
                              onClick={() => openEdit(emp)}
                              className="text-[#6D1ECC] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                            {emp.id !== user.id ? (
                              <button
                                type="button"
                                onClick={() => setToggleTarget(emp)}
                                className={emp.active ? 'text-[#991B1B] hover:underline cursor-pointer' : 'text-[#166534] hover:underline cursor-pointer'}
                              >
                                {emp.active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phone Expandable Rows */}
            <ul className="md:hidden divide-y divide-[#F0EDF7]">
              {filtered.map((emp) => {
                const expanded = expandedId === emp.id;
                const setupDone = emp.setupComplete !== false && Boolean(emp.joiningDate);
                const sum = summaries.get(emp.id);
                return (
                  <li key={emp.id} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : emp.id)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#1B1530] truncate">{emp.name}</p>
                          <p className="text-[12px] text-[#5F5875] truncate">
                            {emp.department} · {setupDone ? `${formatDaysCount(sum?.currentBalance ?? 0)} days` : 'Setup needed'}
                            {!emp.active ? ' · Deactivated' : ''}
                          </p>
                        </div>
                      </div>
                      {expanded ? <ChevronUp className="w-4 h-4 text-[#847E96]" /> : <ChevronDown className="w-4 h-4 text-[#847E96]" />}
                    </button>
                    {expanded ? (
                      <div className="mt-3 pt-3 border-t border-[#F0EDF7] flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" onClick={() => navigate(`/manager/team/${emp.id}`)}>
                          Profile
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(emp)}>
                          Edit
                        </Button>
                        {emp.id !== user.id ? (
                          <Button
                            size="sm"
                            variant={emp.active ? 'danger' : 'primary'}
                            onClick={() => setToggleTarget(emp)}
                          >
                            {emp.active ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        title={editing ? 'Edit team member' : 'Add team member'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" form="emp-form" loading={saving}>
              {editing ? 'Save changes' : 'Add member'}
            </Button>
          </>
        }
      >
        <form id="emp-form" onSubmit={handleSave} className="space-y-4">
          {formError ? <AlertBox tone="error">{formError}</AlertBox> : null}
          <Field label="Full name" htmlFor="emp-name" required>
            <Input id="emp-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Work email" htmlFor="emp-email" required>
            <Input id="emp-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Department" htmlFor="emp-dept" required>
              <Input id="emp-dept" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </Field>
            <Field label="Employee code" htmlFor="emp-code">
              <Input id="emp-code" value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Designation" htmlFor="emp-title">
              <Input id="emp-title" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </Field>
            <Field label="Joining date" htmlFor="emp-join">
              <Input id="emp-join" type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
            </Field>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.active ? `Deactivate ${toggleTarget.name}?` : `Reactivate ${toggleTarget?.name}?`}
        message={
          toggleTarget?.active
            ? 'They will no longer be able to sign in or submit new requests. All past leave records and history remain preserved.'
            : 'They will regain access to the portal immediately.'
        }
        confirmLabel={toggleTarget?.active ? 'Deactivate' : 'Reactivate'}
        destructive={Boolean(toggleTarget?.active)}
        loading={saving}
        onConfirm={handleToggleActive}
        onCancel={() => setToggleTarget(null)}
      />

    </div>
  );
}
