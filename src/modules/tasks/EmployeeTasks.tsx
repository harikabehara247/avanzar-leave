import React, { useEffect, useMemo, useState } from 'react';
import { Clock, MessageSquarePlus, Plus } from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import { formatShortDate, getNowISTIso, getTodayIST } from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type { TaskPriority, TaskStatus, WorkTask } from '../../core/types.ts';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Tabs,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';

const STATUS_BADGE: Record<TaskStatus, { label: string; bg: string; text: string }> = {
  todo: { label: 'To do', bg: '#F1F5F9', text: '#475569' },
  in_progress: { label: 'In progress', bg: '#DBEAFE', text: '#1E40AF' },
  blocked: { label: 'Blocked', bg: '#FEE2E2', text: '#991B1B' },
  done: { label: 'Done', bg: '#DCFCE7', text: '#166534' },
};

export function EmployeeTasks() {
  const { user, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [tab, setTab] = useState<'my_day' | 'all'>('my_day');
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<WorkTask[]>([]);

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [project, setProject] = useState('General');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(today);
  const [estHours, setEstHours] = useState('2');

  const [logTarget, setLogTarget] = useState<WorkTask | null>(null);
  const [logHours, setLogHours] = useState('1');
  const [logNote, setLogNote] = useState('');

  const [commentTarget, setCommentTarget] = useState<WorkTask | null>(null);
  const [commentText, setCommentText] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    repos.tasks.getAll(user.id).then((list) => {
      if (!active) return;
      setTasks(list.filter((t) => t.assigneeId === user.id).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const visible = useMemo(() => {
    if (tab === 'my_day') {
      return tasks.filter((t) => t.dueDate <= today || t.status === 'in_progress');
    }
    return tasks;
  }, [tasks, tab, today]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const now = getNowISTIso();
    const task: WorkTask = {
      id: createId('task'),
      title: title.trim(),
      description: '',
      assigneeId: user.id,
      project: project.trim() || 'General',
      priority,
      dueDate,
      estimatedHours: Number(estHours) || 1,
      status: 'todo',
      comments: [],
      history: [{ id: createId('th'), actorName: user.name, summary: 'Created task', timestamp: now }],
      hourLogs: [],
      createdById: user.id,
      createdAt: now,
      updatedAt: now,
    };
    await repos.tasks.save(user.id, task);
    setAddOpen(false);
    setTitle('');
    bumpData();
    showToast('Task added.');
  };

  const handleStatusChange = async (task: WorkTask, status: TaskStatus) => {
    const now = getNowISTIso();
    await repos.tasks.save(user.id, {
      ...task,
      status,
      updatedAt: now,
      history: [
        ...task.history,
        { id: createId('th'), actorName: user.name, summary: `Moved to ${STATUS_BADGE[status].label}`, timestamp: now },
      ],
    });
    bumpData();
  };

  const handleLogHours = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTarget) return;
    const hrs = Number(logHours);
    if (!Number.isFinite(hrs) || hrs <= 0) return;
    const now = getNowISTIso();
    await repos.tasks.save(user.id, {
      ...logTarget,
      hourLogs: [
        ...logTarget.hourLogs,
        { id: createId('hl'), employeeId: user.id, date: today, hours: hrs, note: logNote.trim(), createdAt: now },
      ],
      updatedAt: now,
    });
    setLogTarget(null);
    setLogNote('');
    bumpData();
    showToast(`Logged ${hrs} hr${hrs === 1 ? '' : 's'}.`);
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentTarget || !commentText.trim()) return;
    const now = getNowISTIso();
    await repos.tasks.save(user.id, {
      ...commentTarget,
      comments: [
        ...commentTarget.comments,
        { id: createId('tc'), authorId: user.id, authorName: user.name, text: commentText.trim(), createdAt: now },
      ],
      updatedAt: now,
    });
    setCommentTarget(null);
    setCommentText('');
    bumpData();
    showToast('Comment posted.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My tasks"
        subtitle="Track daily work, log hours, and keep status updated."
        action={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="w-4 h-4" />
            Quick add
          </Button>
        }
      />

      <Tabs
        tabs={[
          { id: 'my_day', label: 'My day' },
          { id: 'all', label: 'All tasks', badge: tasks.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            title="No tasks yet"
            description="Add a task for today to start tracking daily work and hours."
            action={<Button onClick={() => setAddOpen(true)}>Add first task</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((task) => {
            const totalHours = task.hourLogs.reduce((sum, l) => sum + l.hours, 0);
            const badge = STATUS_BADGE[task.status];
            return (
              <Card key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold text-[#1B1530]">{task.title}</span>
                    <span
                      style={{ backgroundColor: badge.bg, color: badge.text }}
                      className="px-2 py-0.5 rounded-md text-[11px] font-semibold"
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#5F5875] tabular-nums">
                    {task.project} · Due {formatShortDate(task.dueDate)} · Priority: {task.priority} · Logged {totalHours.toFixed(1)} / {task.estimatedHours} h
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Select
                    value={task.status}
                    onChange={(e) => handleStatusChange(task, e.target.value as TaskStatus)}
                    className="h-9 text-[12px] w-32"
                    aria-label={`Status for ${task.title}`}
                  >
                    <option value="todo">To do</option>
                    <option value="in_progress">In progress</option>
                    <option value="blocked">Blocked</option>
                    <option value="done">Done</option>
                  </Select>
                  <Button variant="secondary" size="sm" onClick={() => setLogTarget(task)}>
                    <Clock className="w-3.5 h-3.5" />
                    Log hrs
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setCommentTarget(task)} aria-label="Add comment">
                    <MessageSquarePlus className="w-4 h-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={addOpen}
        title="Quick add task"
        onClose={() => setAddOpen(false)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" form="add-task-form">Add task</Button>
          </>
        }
      >
        <form id="add-task-form" onSubmit={handleCreate} className="space-y-4">
          <Field label="Task title" htmlFor="tk-title" required>
            <Input id="tk-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Project" htmlFor="tk-proj">
              <Input id="tk-proj" value={project} onChange={(e) => setProject(e.target.value)} />
            </Field>
            <Field label="Priority" htmlFor="tk-pri">
              <Select id="tk-pri" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date" htmlFor="tk-due">
              <Input id="tk-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            <Field label="Est. hours" htmlFor="tk-hrs">
              <Input id="tk-hrs" type="number" step="0.5" min="0.5" value={estHours} onChange={(e) => setEstHours(e.target.value)} />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(logTarget)}
        title={`Log hours — ${logTarget?.title ?? ''}`}
        onClose={() => setLogTarget(null)}
        maxWidth="max-w-sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogTarget(null)}>Cancel</Button>
            <Button type="submit" form="log-hrs-form">Save log</Button>
          </>
        }
      >
        <form id="log-hrs-form" onSubmit={handleLogHours} className="space-y-4">
          <Field label="Hours worked" htmlFor="hl-hrs" required>
            <Input id="hl-hrs" type="number" step="0.5" min="0.5" value={logHours} onChange={(e) => setLogHours(e.target.value)} />
          </Field>
          <Field label="Note" htmlFor="hl-note">
            <Textarea id="hl-note" rows={2} value={logNote} onChange={(e) => setLogNote(e.target.value)} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(commentTarget)}
        title="Add comment"
        onClose={() => setCommentTarget(null)}
        maxWidth="max-w-sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCommentTarget(null)}>Cancel</Button>
            <Button type="submit" form="comment-task-form">Post comment</Button>
          </>
        }
      >
        <form id="comment-task-form" onSubmit={handleComment} className="space-y-4">
          <Field label="Comment" htmlFor="tc-text" required>
            <Textarea id="tc-text" rows={3} value={commentText} onChange={(e) => setCommentText(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
