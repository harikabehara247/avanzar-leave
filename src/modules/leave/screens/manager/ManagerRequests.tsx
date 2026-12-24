import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Download,
  Paperclip,
  Pencil,
  X,
} from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { getQueryParam } from '../../../../app/router.tsx';
import {
  formatDateRange,
  formatDateTimeIST,
  formatDaysUnit,
  formatMonthLabel,
  formatShortDate,
} from '../../../../core/dateUtils.ts';
import { isInMonth } from '../../../../ui/charts.tsx';
import { formatBytes, getFileFromIdb } from '../../../../core/indexedDb.ts';
import type { ApprovalStatus, Employee } from '../../../../core/types.ts';
import {
  AlertBox,
  Avatar,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Input,
  LeaveTypeText,
  LoadingSkeleton,
  Modal,
  OverBalanceFlag,
  PageHeader,
  Select,
  StatusLabel,
  Tabs,
  Textarea,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import {
  decideLeaveRequest,
  editLeaveRequestByManager,
  getSummariesForTeam,
  undoLeaveDecision,
} from '../../data/leaveService.ts';
import type {
  EmployeeLeaveSummary,
  LeaveDuration,
  LeaveRequest,
  LeaveType,
} from '../../types.ts';

const PAGE_SIZE = 12;

type FilterTab = 'pending' | 'approved' | 'rejected' | 'all';

function overlaps(a: LeaveRequest, b: LeaveRequest): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function ManagerRequests({ queryPath }: { params: Record<string, string>; queryPath: string }) {
  const { user, leaveTypeConfigs, bumpData, dataVersion } = useApp();
  const { showToast } = useToast();

  const initialStatus = (getQueryParam(queryPath, 'status') as FilterTab | null) ?? 'pending';
  const initialId = getQueryParam(queryPath, 'id');

  const [tab, setTab] = useState<FilterTab>(
    ['pending', 'approved', 'rejected', 'all'].includes(initialStatus) ? initialStatus : 'pending',
  );
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projections, setProjections] = useState<Map<string, { balanceAfter: number; overBalanceDays: number }>>(new Map());
  const [summaries, setSummaries] = useState<Map<string, EmployeeLeaveSummary>>(new Map());
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [typeFilter, setTypeFilter] = useState<LeaveType | ''>('');
  const [monthFilter, setMonthFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [viewing, setViewing] = useState<LeaveRequest | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Manager Edit Modal
  const [editTarget, setEditTarget] = useState<LeaveRequest | null>(null);
  const [editType, setEditType] = useState<LeaveType>('casual');
  const [editDuration, setEditDuration] = useState<LeaveDuration>('full');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editStatus, setEditStatus] = useState<ApprovalStatus>('approved');
  const [editReasonText, setEditReasonText] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');

  useEffect(() => {
    let active = true;
    getSummariesForTeam(user.id).then((res) => {
      if (!active) return;
      setEmployees(res.employees);
      setSummaries(res.summariesById);
      setProjections(res.projections);
      setRequests([...res.requests].sort((a, b) => (a.startDate < b.startDate ? -1 : 1)));
      if (initialId) {
        const hit = res.requests.find((r) => r.id === initialId);
        if (hit) setViewing(hit);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, initialId]);

  useEffect(() => {
    let url: string | null = null;
    if (!viewing?.attachment) {
      setAttachmentUrl(null);
      return;
    }
    let active = true;
    getFileFromIdb(viewing.attachment.id).then((stored) => {
      if (!active || !stored) return;
      url = URL.createObjectURL(stored.data);
      setAttachmentUrl(url);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [viewing?.attachment]);

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const pendingList = useMemo(() => requests.filter((r) => r.status === 'pending'), [requests]);

  // Links from charts and cards can open this page with filters already set
  useEffect(() => {
    const status = getQueryParam(queryPath, 'status') as FilterTab | null;
    if (status && ['pending', 'approved', 'rejected', 'all'].includes(status)) setTab(status);
    setTypeFilter((getQueryParam(queryPath, 'type') as LeaveType | null) ?? '');
    setMonthFilter(getQueryParam(queryPath, 'month') ?? '');
    setSearch('');
    setPage(0);
  }, [queryPath]);

  const months = useMemo(() => {
    const keys = new Set(requests.flatMap((r) => (r.type === 'optional' ? [r.startDate.slice(0, 7)] : Object.keys(r.daysByMonth))));
    if (monthFilter) keys.add(monthFilter);
    return [...keys].sort().reverse();
  }, [requests, monthFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = requests.filter((r) => tab === 'all' || r.status === tab);
    if (tab === 'pending') return list;
    return list
      .filter((r) => !typeFilter || r.type === typeFilter)
      .filter((r) => !monthFilter || isInMonth(r, monthFilter))
      .filter((r) => !q || (empMap.get(r.employeeId)?.name.toLowerCase() ?? '').includes(q))
      .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  }, [requests, tab, typeFilter, monthFilter, search, empMap]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const shownPage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE);
  const filteredDays = Math.round(filtered.reduce((n, r) => n + (r.type === 'optional' ? 1 : monthFilter ? r.daysByMonth[monthFilter] ?? 0 : r.days), 0) * 10) / 10;

  const othersAwayFor = (req: LeaveRequest): Employee[] => {
    const ids = new Set(
      requests
        .filter((r) => r.id !== req.id && r.status === 'approved' && overlaps(r, req))
        .map((r) => r.employeeId),
    );
    return Array.from(ids)
      .map((id) => empMap.get(id))
      .filter((e): e is Employee => Boolean(e));
  };

  const advanceAfterDecision = (decidedId: string) => {
    if (viewing?.id !== decidedId) return;
    const remaining = pendingList.filter((r) => r.id !== decidedId);
    setViewing(remaining[0] ?? null);
  };

  const handleApprove = async (req: LeaveRequest) => {
    setBusyId(req.id);
    try {
      await decideLeaveRequest({ actor: user, requestId: req.id, decision: 'approved' });
      const name = empMap.get(req.employeeId)?.name ?? 'Employee';
      bumpData();
      advanceAfterDecision(req.id);
      showToast(`Approved ${name}'s request.`, {
        tone: 'success',
        action: {
          label: 'Undo',
          onClick: async () => {
            await undoLeaveDecision({ actor: user, requestId: req.id });
            bumpData();
            showToast('Decision undone.', 'info');
          },
        },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to approve.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUndo = async (req: LeaveRequest) => {
    setBusyId(req.id);
    try {
      await undoLeaveDecision({ actor: user, requestId: req.id });
      setViewing(null);
      bumpData();
      showToast('Moved back to pending. The balance has been updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to undo this decision.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setRejectError('Please enter a short reason for rejecting this request.');
      return;
    }
    setBusyId(rejectTarget.id);
    setRejectError('');
    try {
      await decideLeaveRequest({
        actor: user,
        requestId: rejectTarget.id,
        decision: 'rejected',
        comment: rejectReason.trim(),
      });
      const id = rejectTarget.id;
      setRejectTarget(null);
      setRejectReason('');
      bumpData();
      advanceAfterDecision(id);
      showToast('Leave request rejected.');
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Unable to reject.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkApprove = async () => {
    const chosen = pendingList.filter((r) => selectedIds.has(r.id));
    if (chosen.length === 0) return;

    // Block over-balance or clashing/overlapping requests in bulk
    for (const r of chosen) {
      const over = projections.get(r.id)?.overBalanceDays ?? 0;
      if (over > 0) {
        const name = empMap.get(r.employeeId)?.name ?? 'An employee';
        showToast(
          `${name}’s request is ${formatDaysUnit(over)} over balance. Please review it on its own.`,
          'error',
        );
        return;
      }
      if (chosen.some((other) => other.id !== r.id && other.employeeId === r.employeeId && overlaps(r, other))) {
        showToast('Two of these requests are for the same person on the same dates. Please review them one by one.', 'error');
        return;
      }
    }

    let ok = 0;
    for (const r of chosen) {
      try {
        await decideLeaveRequest({ actor: user, requestId: r.id, decision: 'approved' });
        ok += 1;
      } catch {
        // skip errors individually
      }
    }
    setSelectedIds(new Set());
    bumpData();
    showToast(`Approved ${ok} ${ok === 1 ? 'request' : 'requests'}.`);
  };

  const openEdit = (req: LeaveRequest) => {
    setEditTarget(req);
    setEditType(req.type);
    setEditDuration(req.duration);
    setEditStart(req.startDate);
    setEditEnd(req.endDate);
    setEditStatus(req.status);
    setEditReasonText(req.reason);
    setEditNote('');
    setEditError('');
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    if (!editNote.trim()) {
      setEditError('A reason is required for editing a leave record.');
      return;
    }
    try {
      await editLeaveRequestByManager({
        actor: user,
        requestId: editTarget.id,
        type: editType,
        duration: editDuration,
        startDate: editStart,
        endDate: editEnd,
        status: editStatus,
        reason: editReasonText,
        editReason: editNote,
      });
      setEditTarget(null);
      setViewing(null);
      bumpData();
      showToast('Leave record updated and employee notified.');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save edits.');
    }
  };

  const viewingEmp = viewing ? empMap.get(viewing.employeeId) : undefined;
  const viewingHasSetup = viewing ? summaries.has(viewing.employeeId) : false;
  const viewingBal = viewing ? summaries.get(viewing.employeeId)?.currentBalance ?? 0 : 0;
  const viewingIsSelf = viewing ? viewing.employeeId === user.id : false;
  const viewingHistory = viewing
    ? requests
        .filter((r) => r.employeeId === viewing.employeeId && r.id !== viewing.id)
        .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
        .slice(0, 5)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave requests"
        subtitle="Decide new requests and look up past leave."
        action={
          tab === 'pending' && selectedIds.size > 0 ? (
            <Button variant="success" onClick={handleBulkApprove}>
              <CheckCheck className="w-4 h-4" />
              Approve selected ({selectedIds.size})
            </Button>
          ) : null
        }
      />

      <Tabs
        tabs={[
          { id: 'pending', label: 'Pending', badge: pendingList.length },
          { id: 'approved', label: 'Approved' },
          { id: 'rejected', label: 'Rejected' },
          { id: 'all', label: 'All' },
        ]}
        active={tab}
        onChange={(t) => {
          setTab(t);
          setPage(0);
          setSelectedIds(new Set());
        }}
      />

      {tab !== 'pending' && !loading ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-56">
            <Input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search by name"
              aria-label="Search by name"
            />
          </div>
          <div className="flex-1 min-w-[130px] sm:flex-none sm:w-44">
            <Select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as LeaveType | '');
                setPage(0);
              }}
              aria-label="Filter by leave type"
            >
              <option value="">All types</option>
              {leaveTypeConfigs.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </Select>
          </div>
          <div className="flex-1 min-w-[130px] sm:flex-none sm:w-44">
            <Select
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter by month"
            >
              <option value="">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>{formatMonthLabel(m)}</option>
              ))}
            </Select>
          </div>
          {search || typeFilter || monthFilter ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setTypeFilter('');
                setMonthFilter('');
                setPage(0);
              }}
            >
              Clear filters
            </Button>
          ) : null}
          <p className="sm:ml-auto text-[13px] text-[#5F5875] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'request' : 'requests'}, {formatDaysUnit(filteredDays)}
          </p>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            title={tab === 'pending' ? 'Nothing is waiting' : 'No requests match'}
            description={tab === 'pending' ? 'New leave requests will appear here.' : 'Try a different name, type or month.'}
          />
        </Card>
      ) : tab !== 'pending' ? (
        <Card padding={false} className="overflow-hidden">
          <table className="hidden md:table w-full text-[13px]">
            <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-left text-[12px] text-[#5F5875]">
              <tr>
                <th className="py-3 pl-5 pr-3 font-medium">Employee</th>
                <th className="py-3 px-3 font-medium">Type</th>
                <th className="py-3 px-3 font-medium">Dates</th>
                <th className="py-3 px-3 font-medium text-right">Days</th>
                <th className="py-3 px-3 font-medium hidden xl:table-cell">Applied</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium hidden lg:table-cell">Decided by</th>
                <th className="py-3 pl-3 pr-5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDF7]">
              {pageRows.map((r) => {
                const e = empMap.get(r.employeeId);
                return (
                  <tr key={r.id} onClick={() => setViewing(r)} className="hover:bg-[#FAF8FE] cursor-pointer">
                    <td className="py-2.5 pl-5 pr-3">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={e?.name ?? 'Employee'} avatarUrl={e?.avatarUrl} size="xs" />
                        <span className="font-semibold text-[#1B1530] whitespace-nowrap">{e?.name}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3"><LeaveTypeText type={r.type} configs={leaveTypeConfigs} /></td>
                    <td className="py-2.5 px-3 text-[#1B1530] tabular-nums whitespace-nowrap">
                      {formatDateRange(r.startDate, r.endDate)}
                      {r.duration !== 'full' ? <span className="text-[#5F5875]">, {r.duration === 'first_half' ? 'first half' : 'second half'}</span> : null}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-[#1B1530] tabular-nums">{r.type === 'optional' ? 1 : r.days}</td>
                    <td className="py-2.5 px-3 text-[#5F5875] tabular-nums whitespace-nowrap hidden xl:table-cell">{formatShortDate(r.createdAt.slice(0, 10))}</td>
                    <td className="py-2.5 px-3"><StatusLabel status={r.status} /></td>
                    <td className="py-2.5 px-3 text-[#5F5875] whitespace-nowrap hidden lg:table-cell">{r.decidedByName ?? '—'}</td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setViewing(r);
                        }}
                        className="font-medium text-[#6D1ECC] hover:underline cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="md:hidden divide-y divide-[#F0EDF7]">
            {pageRows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setViewing(r)} className="w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer">
                  <Avatar name={empMap.get(r.employeeId)?.name ?? 'Employee'} avatarUrl={empMap.get(r.employeeId)?.avatarUrl} size="sm" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-semibold text-[#1B1530]">{empMap.get(r.employeeId)?.name}</span>
                    <span className="block text-[12px] text-[#5F5875] tabular-nums">
                      {formatDateRange(r.startDate, r.endDate)}, {leaveTypeConfigs.find((c) => c.id === r.type)?.label}
                    </span>
                  </span>
                  <StatusLabel status={r.status} />
                </button>
              </li>
            ))}
          </ul>
          {pageCount > 1 ? (
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-[#E8E5F0] text-[13px] text-[#5F5875]">
              <span className="tabular-nums">Page {shownPage + 1} of {pageCount}</span>
              <span className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Previous</Button>
                <Button variant="secondary" size="sm" disabled={shownPage >= pageCount - 1} onClick={() => setPage(shownPage + 1)}>Next</Button>
              </span>
            </div>
          ) : null}
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => {
            const emp = empMap.get(req.employeeId);
            const hasSetup = summaries.has(req.employeeId);
            const balNow = summaries.get(req.employeeId)?.currentBalance ?? 0;
            const balAfter = projections.get(req.id)?.balanceAfter ?? balNow;
            const over = projections.get(req.id)?.overBalanceDays ?? 0;
            const others = othersAwayFor(req);
            const checked = selectedIds.has(req.id);
            const isSelf = req.employeeId === user.id;

            return (
              <Card key={req.id} className="p-4 md:p-5">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {req.status === 'pending' && !isSelf ? (
                      <input
                        type="checkbox"
                        checked={checked}
                        aria-label={`Select ${emp?.name ?? 'employee'} request`}
                        onChange={(e) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(req.id);
                            else next.delete(req.id);
                            return next;
                          });
                        }}
                        className="mt-2.5 w-4 h-4 accent-[#6D1ECC] cursor-pointer shrink-0"
                      />
                    ) : null}

                    <Avatar name={emp?.name ?? 'User'} avatarUrl={emp?.avatarUrl} size="md" />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-[#1B1530]">
                          {emp?.name ?? 'Unknown'}
                        </span>
                        <LeaveTypeText type={req.type} configs={leaveTypeConfigs} />
                        <StatusLabel status={req.status} />
                        <OverBalanceFlag days={projections.get(req.id)?.overBalanceDays ?? req.overBalanceDays} />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#5F5875] tabular-nums">
                        <span className="font-medium text-[#1B1530]">
                          {formatDateRange(req.startDate, req.endDate)}
                          {req.duration !== 'full'
                            ? ` (${req.duration === 'first_half' ? '1st half' : '2nd half'})`
                            : ''}
                        </span>
                        <span>
                          {req.type === 'optional' ? 'Optional holiday' : formatDaysUnit(req.days)}
                        </span>
                        {req.status === 'pending' && req.type !== 'optional' ? (
                          hasSetup ? (
                            <span>
                              Balance: <strong className="text-[#1B1530]">{balNow}</strong> →{' '}
                              <strong className={over > 0 ? 'text-[#991B1B]' : 'text-[#166534]'}>
                                {balAfter}
                              </strong>
                              {over > 0 ? ` (${over} over)` : ''}
                            </span>
                          ) : (
                            <span className="text-[#92400E] font-medium">Setup needed</span>
                          )
                        ) : null}
                        {req.decidedByName ? (
                          <span className="text-[#5F5875]">
                            Decided by <strong className="text-[#1B1530]">{req.decidedByName}</strong>
                            {req.decidedAt ? ` on ${formatDateTimeIST(req.decidedAt)}` : ''}
                          </span>
                        ) : null}
                      </div>

                      {/* First 2 lines of leave letter */}
                      <p className="text-[13px] text-[#5F5875] line-clamp-2 leading-relaxed">
                        <strong className="text-[#1B1530] font-medium">
                          {req.letterSubject ? `${req.letterSubject}: ` : ''}
                        </strong>
                        {req.letterBody || req.reason}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#5F5875]">
                        {others.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[#92400E] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Also away: {others.map((o) => o.name.split(' ')[0]).join(', ')}
                          </span>
                        ) : null}
                        {req.attachment ? (
                          <span className="inline-flex items-center gap-1 text-[#6D1ECC]">
                            <Paperclip className="w-3.5 h-3.5" />
                            {req.attachment.fileName}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => setViewing(req)}>
                      View
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(req)} aria-label="Edit request">
                      <Pencil className="w-4 h-4" />
                    </Button>
                    {req.status === 'pending' ? (
                      isSelf ? (
                        <span className="text-[12px] font-medium text-[#92400E] px-2.5 py-1 rounded-md bg-[#FEF3C7]">
                          Other manager decides
                        </span>
                      ) : (
                        <>
                          <Button
                            variant="secondary"
                            className="!text-[#991B1B]"
                            size="sm"
                            onClick={() => {
                              setRejectTarget(req);
                              setRejectReason('');
                              setRejectError('');
                            }}
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </Button>
                          <Button
                            variant="success"
                            size="sm"
                            loading={busyId === req.id}
                            onClick={() => handleApprove(req)}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </Button>
                        </>
                      )
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* View Side Panel with sticky Approve / Reject + auto-advance */}
      <Drawer
        open={Boolean(viewing)}
        title={viewingEmp?.name ?? 'Leave letter'}
        subtitle={viewing ? `${formatDateRange(viewing.startDate, viewing.endDate)} · Submitted ${formatDateTimeIST(viewing.createdAt)}` : undefined}
        onClose={() => setViewing(null)}
        footer={
          viewing ? (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" onClick={() => openEdit(viewing)}>
                <Pencil className="w-4 h-4" />
                Edit
              </Button>
              {viewing.status === 'pending' && !viewingIsSelf ? (
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    onClick={() => {
                      setRejectTarget(viewing);
                      setRejectReason('');
                      setRejectError('');
                    }}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="success"
                    loading={busyId === viewing.id}
                    onClick={() => handleApprove(viewing)}
                  >
                    <Check className="w-4 h-4" />
                    Approve
                  </Button>
                </div>
              ) : (viewing.status === 'approved' || viewing.status === 'rejected') && !viewingIsSelf ? (
                <Button variant="secondary" loading={busyId === viewing.id} onClick={() => handleUndo(viewing)}>
                  Undo decision
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setViewing(null)}>
                  Close
                </Button>
              )}
            </div>
          ) : null
        }
      >
        {viewing ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3 pb-4 border-b border-[#E8E5F0]">
              <Avatar name={viewingEmp?.name ?? 'User'} avatarUrl={viewingEmp?.avatarUrl} size="lg" />
              <div>
                <p className="text-[15px] font-semibold text-[#1B1530]">{viewingEmp?.name}</p>
                <p className="text-[13px] text-[#5F5875]">
                  {viewingEmp?.designation} · {viewingEmp?.department}
                </p>
                <p className="text-[12px] text-[#5F5875] mt-0.5 tabular-nums">
                  Current balance:{' '}
                  <strong className="text-[#1B1530]">
                    {viewingHasSetup ? formatDaysUnit(viewingBal) : 'Setup needed'}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <LeaveTypeText type={viewing.type} configs={leaveTypeConfigs} />
              <StatusLabel status={viewing.status} />
              <OverBalanceFlag days={projections.get(viewing.id)?.overBalanceDays ?? viewing.overBalanceDays} />
            </div>

            <div className="p-4 rounded-[12px] bg-[#F6F5FA] border border-[#E8E5F0] space-y-2.5">
              <p className="text-[12px] font-semibold text-[#5F5875] uppercase tracking-wider">
                Full leave letter
              </p>
              <p className="text-[15px] font-semibold text-[#1B1530]">
                {viewing.letterSubject || viewing.reason}
              </p>
              <p className="text-[14px] text-[#1B1530] whitespace-pre-wrap leading-relaxed">
                {viewing.letterBody || viewing.reason}
              </p>
              {viewing.attachment ? (
                <div className="pt-3 border-t border-[#E8E5F0] flex items-center justify-between gap-2 text-[13px]">
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Paperclip className="w-4 h-4 text-[#6D1ECC] shrink-0" />
                    <span className="truncate font-medium">{viewing.attachment.fileName}</span>
                    <span className="text-[12px] text-[#5F5875]">({formatBytes(viewing.attachment.sizeBytes)})</span>
                  </span>
                  {attachmentUrl ? (
                    <a
                      href={attachmentUrl}
                      download={viewing.attachment.fileName}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6D1ECC] hover:underline shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            {othersAwayFor(viewing).length > 0 ? (
              <AlertBox tone="warning" title="Also away on these dates">
                {othersAwayFor(viewing).map((o) => o.name).join(', ')}
              </AlertBox>
            ) : null}

            <div className="pt-3 border-t border-[#E8E5F0] space-y-2">
              <h3 className="text-[13px] font-semibold text-[#1B1530]">Recent leave history</h3>
              {viewingHistory.length === 0 ? (
                <p className="text-[12px] text-[#5F5875]">No previous leave requests.</p>
              ) : (
                <ul className="space-y-2 text-[12px]">
                  {viewingHistory.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F1EEF7] last:border-0">
                      <span className="tabular-nums text-[#1B1530]">
                        {formatDateRange(h.startDate, h.endDate)} · {h.type}
                      </span>
                      <StatusLabel status={h.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Mandatory Reason Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        title="Reject leave request"
        onClose={() => setRejectTarget(null)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={busyId === rejectTarget?.id} onClick={handleRejectConfirm}>
              Reject request
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {rejectError ? <AlertBox tone="error">{rejectError}</AlertBox> : null}
          <Field label="Reason for rejection" htmlFor="reject-reason" required>
            <Textarea
              id="reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain briefly so the employee knows why…"
            />
          </Field>
        </div>
      </Modal>

      {/* Manager Edit Leave Request Modal */}
      <Modal
        open={Boolean(editTarget)}
        title="Edit leave request"
        onClose={() => setEditTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={handleSaveEdit}>Save changes</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          {editError ? <AlertBox tone="error">{editError}</AlertBox> : null}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Leave type" htmlFor="ed-type">
              <Select id="ed-type" value={editType} onChange={(e) => setEditType(e.target.value as LeaveType)}>
                <option value="casual">Casual</option>
                <option value="sick">Sick</option>
                <option value="paid">Paid</option>
                <option value="optional">Optional holiday</option>
              </Select>
            </Field>
            <Field label="Status" htmlFor="ed-status">
              <Select id="ed-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value as ApprovalStatus)}>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="withdrawn">Withdrawn</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="ed-start">
              <Input id="ed-start" type="date" value={editStart} onChange={(e) => setEditStart(e.target.value)} />
            </Field>
            <Field label="To" htmlFor="ed-end">
              <Input id="ed-end" type="date" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} />
            </Field>
          </div>
          <Field label="Duration" htmlFor="ed-dur">
            <Select id="ed-dur" value={editDuration} onChange={(e) => setEditDuration(e.target.value as LeaveDuration)}>
              <option value="full">Full day</option>
              <option value="first_half">First half</option>
              <option value="second_half">Second half</option>
            </Select>
          </Field>
          <Field label="Note / summary" htmlFor="ed-reason">
            <Input id="ed-reason" value={editReasonText} onChange={(e) => setEditReasonText(e.target.value)} />
          </Field>
          <Field label="Reason for manager edit (audited & sent to employee)" htmlFor="ed-note" required>
            <Textarea id="ed-note" rows={2} value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="e.g. Changed casual to sick after medical note" />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
