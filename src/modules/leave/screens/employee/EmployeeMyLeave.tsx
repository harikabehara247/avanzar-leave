import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Plus } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { getQueryParam } from '../../../../app/router.tsx';
import { formatDateRange, formatDaysUnit } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { ApprovalStatus } from '../../../../core/types.ts';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  LeaveTypeText,
  LoadingSkeleton,
  OverBalanceFlag,
  PageHeader,
  StatusLabel,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { LeaveRequestDetail } from '../../components/LeaveRequestDetail.tsx';
import { withdrawLeaveRequest } from '../../data/leaveService.ts';
import type { LeaveRequest } from '../../types.ts';

type FilterTab = 'all' | ApprovalStatus;

export function EmployeeMyLeave({ queryPath }: { params: Record<string, string>; queryPath: string }) {
  const { user, leaveTypeConfigs, dataVersion, bumpData, openApplyLeave } = useApp();
  const { showToast } = useToast();
  const initialStatus = (getQueryParam(queryPath, 'status') as FilterTab | null) ?? 'all';

  const [filter, setFilter] = useState<FilterTab>(
    ['all', 'pending', 'approved', 'rejected', 'withdrawn'].includes(initialStatus)
      ? initialStatus
      : 'all',
  );
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<LeaveRequest | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<LeaveRequest | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [expandedMobileId, setExpandedMobileId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    repos.leave.getRequests(user.id).then((list) => {
      if (!active) return;
      setRequests([...list].sort((a, b) => (a.startDate < b.startDate ? 1 : -1)));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const counts = useMemo(() => {
    const c: Record<FilterTab, number> = {
      all: requests.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      withdrawn: 0,
    };
    for (const r of requests) c[r.status] += 1;
    return c;
  }, [requests]);

  const filtered = useMemo(
    () => (filter === 'all' ? requests : requests.filter((r) => r.status === filter)),
    [requests, filter],
  );

  const handleWithdraw = async () => {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    try {
      await withdrawLeaveRequest({ actor: user, requestId: withdrawTarget.id });
      bumpData();
      setWithdrawTarget(null);
      setSelected(null);
      showToast('Leave request withdrawn.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to withdraw request.', 'error');
    } finally {
      setWithdrawing(false);
    }
  };

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'pending', label: `Pending (${counts.pending})` },
    { id: 'approved', label: `Approved (${counts.approved})` },
    { id: 'rejected', label: `Rejected (${counts.rejected})` },
    { id: 'withdrawn', label: `Withdrawn (${counts.withdrawn})` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My leave"
        subtitle="Track requests, check approval history, or withdraw pending leave"
        action={
          <Button onClick={() => openApplyLeave()}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Apply for leave
          </Button>
        }
      />

      {/* Interactive filter controls */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 bg-[#EAE7F2] rounded-lg" role="tablist" aria-label="Filter by status">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`h-9 px-3 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#171520] shadow-xs'
                  : 'text-[#5A5568] hover:text-[#171520]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <Card padding={false}>
        {loading ? (
          <div className="p-6">
            <LoadingSkeleton rows={4} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-8 h-8" />}
            title="No leave requests here"
            description={
              filter === 'all'
                ? 'Apply for casual, sick, or optional holiday leave to get started.'
                : `You do not have any ${filter} requests right now.`
            }
            action={
              filter === 'all' ? (
                <Button variant="secondary" onClick={() => openApplyLeave()}>
                  Apply for leave
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setFilter('all')}>
                  Show all requests
                </Button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                    <th className="py-3 px-6">Dates</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Days</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF5]">
                  {filtered.map((req) => (
                    <tr key={req.id} className="hover:bg-[#FAF9FC] transition-colors">
                      <td className="py-3.5 px-6 font-medium text-[#171520] tabular-nums">
                        <div>{formatDateRange(req.startDate, req.endDate)}</div>
                        {req.duration !== 'full' ? (
                          <div className="text-xs font-normal text-[#5A5568]">
                            {req.duration === 'first_half' ? 'First half' : 'Second half'}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-[#4A4557]">
                        <LeaveTypeText type={req.type} configs={leaveTypeConfigs} />
                        {req.overBalanceDays > 0 ? (
                          <div className="mt-0.5">
                            <OverBalanceFlag days={req.overBalanceDays} />
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-[#171520] tabular-nums">
                        {req.type === 'optional' ? 'Opt' : formatDaysUnit(req.days)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel status={req.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelected(req)}
                            className="text-sm font-medium text-[#6D1ECC] hover:underline cursor-pointer"
                          >
                            Details
                          </button>
                          {req.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => setWithdrawTarget(req)}
                              className="text-sm font-medium text-[#B91C1C] hover:underline cursor-pointer"
                            >
                              Withdraw
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone Expandable Rows */}
            <ul className="md:hidden divide-y divide-[#F0EEF5]">
              {filtered.map((req) => {
                const expanded = expandedMobileId === req.id;
                return (
                  <li key={req.id} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedMobileId(expanded ? null : req.id)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                      aria-expanded={expanded}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171520] tabular-nums">
                          {formatDateRange(req.startDate, req.endDate)}
                        </p>
                        <p className="text-xs text-[#5A5568] mt-0.5">
                          <LeaveTypeText type={req.type} configs={leaveTypeConfigs} />
                          <span aria-hidden="true"> · </span>
                          {req.type === 'optional' ? 'Optional' : formatDaysUnit(req.days)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusLabel status={req.status} />
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-[#847E96]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#847E96]" />
                        )}
                      </div>
                    </button>

                    {expanded ? (
                      <div className="mt-3 pt-3 border-t border-[#F0EEF5] space-y-2 text-sm">
                        {req.overBalanceDays > 0 ? <OverBalanceFlag days={req.overBalanceDays} /> : null}
                        {req.reason ? (
                          <p className="text-xs text-[#4A4557]">Reason: {req.reason}</p>
                        ) : null}
                        {req.decisionComment ? (
                          <p className="text-xs text-[#4A4557]">Manager note: {req.decisionComment}</p>
                        ) : null}
                        <div className="flex items-center gap-3 pt-1">
                          <Button variant="secondary" size="sm" onClick={() => setSelected(req)}>
                            View timeline
                          </Button>
                          {req.status === 'pending' ? (
                            <Button variant="danger" size="sm" onClick={() => setWithdrawTarget(req)}>
                              Withdraw
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <LeaveRequestDetail
        request={selected}
        onClose={() => setSelected(null)}
        onWithdraw={(req) => setWithdrawTarget(req)}
      />

      <ConfirmDialog
        open={Boolean(withdrawTarget)}
        title="Withdraw this request?"
        message={
          withdrawTarget
            ? `Your pending request for ${formatDateRange(withdrawTarget.startDate, withdrawTarget.endDate)} will be marked as withdrawn.`
            : ''
        }
        confirmLabel="Withdraw"
        destructive
        loading={withdrawing}
        onConfirm={handleWithdraw}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
}
