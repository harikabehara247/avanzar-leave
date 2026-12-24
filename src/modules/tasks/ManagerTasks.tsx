import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Plus, Upload } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/AppContext.tsx';
import { downloadTextFile, parseCsvRows, toCsv } from '../../core/csvUtils.ts';
import { formatShortDate, getNowISTIso, getTodayIST } from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type { Employee, TaskPriority, TaskStatus, WorkTask } from '../../core/types.ts';
import {
  AlertBox,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  SectionTitle,
  Select,
  Tabs,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';
import type { LeaveRequest } from '../leave/types.ts';

export function ManagerTasks() {
  const { user, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [tab, setTab] = useState<'table' | 'board' | 'charts'>('table');
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [project, setProject] = useState('General');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(today);
  const [estHours, setEstHours] = useState('4');

  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.employees.getAll(user.id),
      repos.tasks.getAll(user.id),
      repos.leave.getRequests(user.id),
    ]).then(([emps, list, reqs]) => {
      if (!active) return;
      const activeEmps = emps.filter((e) => e.active);
      setEmployees(activeEmps);
      if (!assigneeId && activeEmps[0]) setAssigneeId(activeEmps[0].id);
      setTasks(list);
      setLeaveRequests(reqs);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, assigneeId]);

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const leaveConflict = useMemo(() => {
    if (!assigneeId || !dueDate) return false;
    return leaveRequests.some(
      (r) => r.employeeId === assigneeId && r.status === 'approved' && r.startDate <= dueDate && r.endDate >= dueDate,
    );
  }, [assigneeId, dueDate, leaveRequests]);

  const hoursByPerson = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      const hrs = t.hourLogs.reduce((s, l) => s + l.hours, 0);
      if (hrs > 0) map.set(t.assigneeId, (map.get(t.assigneeId) ?? 0) + hrs);
    }
    return Array.from(map.entries()).map(([id, hours]) => ({
      name: empMap.get(id)?.name.split(' ')[0] ?? id,
      hours: Math.round(hours * 10) / 10,
    }));
  }, [tasks, empMap]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !assigneeId) return;
    const now = getNowISTIso();
    await repos.tasks.save(user.id, {
      id: createId('task'),
      title: title.trim(),
      description: '',
      assigneeId,
      project: project.trim() || 'General',
      priority,
      dueDate,
      estimatedHours: Number(estHours) || 2,
      status: 'todo',
      comments: [],
      history: [{ id: createId('th'), actorName: user.name, summary: 'Assigned task', timestamp: now }],
      hourLogs: [],
      createdById: user.id,
      createdAt: now,
      updatedAt: now,
    });
    setAddOpen(false);
    setTitle('');
    bumpData();
    showToast('Task assigned.');
  };

  const handleImportCsv = async () => {
    const rows = parseCsvRows(csvText).filter((r) => r.length >= 2);
    if (rows.length === 0) return;
    const hasHeader = rows[0][0].toLowerCase().includes('title');
    const dataRows = hasHeader ? rows.slice(1) : rows;
    const now = getNowISTIso();
    const toCreate: WorkTask[] = [];
    for (const cols of dataRows) {
      const taskTitle = (cols[0] ?? '').trim();
      const email = (cols[1] ?? '').trim().toLowerCase();
      const emp = employees.find((e) => e.email.toLowerCase() === email) ?? employees[0];
      if (!taskTitle || !emp) continue;
      toCreate.push({
        id: createId('task'),
        title: taskTitle,
        description: '',
        assigneeId: emp.id,
        project: (cols[2] ?? 'General').trim() || 'General',
        priority: 'medium',
        dueDate: (cols[3] ?? today).trim() || today,
        estimatedHours: Number(cols[4]) || 2,
        status: 'todo',
        comments: [],
        history: [{ id: createId('th'), actorName: user.name, summary: 'Imported via CSV', timestamp: now }],
        hourLogs: [],
        createdById: user.id,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (toCreate.length > 0) {
      await repos.tasks.saveBatch(user.id, toCreate);
      setImportOpen(false);
      setCsvText('');
      bumpData();
      showToast(`Imported ${toCreate.length} tasks.`);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Title', 'Assignee', 'Project', 'Priority', 'Due Date', 'Status', 'Logged Hours'];
    const data = tasks.map((t) => [
      t.title,
      empMap.get(t.assigneeId)?.name ?? '',
      t.project,
      t.priority,
      t.dueDate,
      t.status,
      t.hourLogs.reduce((s, l) => s + l.hours, 0).toFixed(1),
    ]);
    downloadTextFile(`avanzar-tasks-${today}.csv`, toCsv(headers, data));
    showToast('Exported tasks CSV.');
  };

  const columns: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done'];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team tasks"
        subtitle="Manage tasks, spot leave-date clashes, and review logged hours."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="w-4 h-4" />
              Import CSV
            </Button>
            <Button variant="secondary" onClick={handleExportCsv}>
              <Download className="w-4 h-4" />
              Export
            </Button>
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Assign task
            </Button>
          </div>
        }
      />

      <Tabs
        tabs={[
          { id: 'table', label: 'Table', badge: tasks.length },
          { id: 'board', label: 'Board' },
          { id: 'charts', label: 'Hours chart' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : tab === 'table' ? (
        <Card padding={false}>
          {tasks.length === 0 ? (
            <EmptyState title="No tasks yet" description="Assign a task or import rows from CSV." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Task</th>
                    <th className="px-4 py-3 font-medium">Assignee</th>
                    <th className="px-4 py-3 font-medium">Project</th>
                    <th className="px-4 py-3 font-medium">Due</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium text-right">Logged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDF7]">
                  {tasks.map((t) => {
                    const hrs = t.hourLogs.reduce((s, l) => s + l.hours, 0);
                    return (
                      <tr key={t.id} className="hover:bg-[#FAF9FD]">
                        <td className="px-5 py-3 font-semibold text-[#1B1530]">{t.title}</td>
                        <td className="px-4 py-3 text-[#5F5875]">{empMap.get(t.assigneeId)?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-[#5F5875]">{t.project}</td>
                        <td className="px-4 py-3 tabular-nums text-[#5F5875]">{formatShortDate(t.dueDate)}</td>
                        <td className="px-4 py-3 capitalize text-[#1B1530]">{t.status.replace('_', ' ')}</td>
                        <td className="px-5 py-3 tabular-nums text-right text-[#1B1530]">{hrs.toFixed(1)} h</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : tab === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {columns.map((col) => {
            const items = tasks.filter((t) => t.status === col);
            return (
              <Card key={col} className="space-y-3 bg-[#FAF9FD]">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-[#1B1530] capitalize">{col.replace('_', ' ')}</h3>
                  <span className="text-[12px] text-[#5F5875] tabular-nums">{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <p className="text-[12px] text-[#847E96]">No tasks</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((t) => (
                      <div key={t.id} className="p-3 rounded-[10px] bg-white border border-[#E8E5F0] space-y-1">
                        <p className="text-[13px] font-semibold text-[#1B1530]">{t.title}</p>
                        <p className="text-[11px] text-[#5F5875]">{empMap.get(t.assigneeId)?.name ?? '—'} · {t.project}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <SectionTitle subtitle="Logged hours by team member">Hours logged</SectionTitle>
          {hoursByPerson.length === 0 ? (
            <EmptyState title="No logged hours yet" description="Hours logged by team members will appear here." />
          ) : (
            <div className="h-72 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hoursByPerson}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5F5875' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#5F5875' }} />
                  <Tooltip />
                  <Bar dataKey="hours" fill="#6D1ECC" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={addOpen}
        title="Assign task"
        onClose={() => setAddOpen(false)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" form="mgr-task-form">Assign task</Button>
          </>
        }
      >
        <form id="mgr-task-form" onSubmit={handleCreate} className="space-y-4">
          {leaveConflict ? (
            <AlertBox tone="warning">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                This team member has approved leave on {formatShortDate(dueDate)}.
              </span>
            </AlertBox>
          ) : null}
          <Field label="Task title" htmlFor="mt-title" required>
            <Input id="mt-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Assignee" htmlFor="mt-assignee" required>
            <Select id="mt-assignee" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Project" htmlFor="mt-proj">
              <Input id="mt-proj" value={project} onChange={(e) => setProject(e.target.value)} />
            </Field>
            <Field label="Priority" htmlFor="mt-pri">
              <Select id="mt-pri" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date" htmlFor="mt-due">
              <Input id="mt-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <Field label="Est. hours" htmlFor="mt-hrs">
              <Input id="mt-hrs" type="number" step="0.5" min="0.5" value={estHours} onChange={(e) => setEstHours(e.target.value)} />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={importOpen}
        title="Import tasks from CSV"
        onClose={() => setImportOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button onClick={handleImportCsv} disabled={!csvText.trim()}>Import rows</Button>
          </>
        }
      >
        <Field label="CSV rows" htmlFor="task-csv" hint="Columns: title, email, project, dueDate (YYYY-MM-DD), estimatedHours">
          <Textarea
            id="task-csv"
            rows={6}
            className="font-mono text-xs"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="title,email,project,dueDate,estimatedHours"
          />
        </Field>
      </Modal>
    </div>
  );
}
