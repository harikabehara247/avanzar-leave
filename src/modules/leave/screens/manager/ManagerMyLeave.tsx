import { useEffect, useState } from 'react';
import { CalendarPlus, Wallet } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDateTimeIST,
  formatDaysUnit,
  getTodayIST,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import {
  AlertBox,
  Button,
  Card,
  EmptyState,
  KpiCard,
  LeaveTypeText,
  LoadingSkeleton,
  PageHeader,
  StatusLabel,
} from '../../../../ui/components.tsx';
import { computeEmployeeLeaveSummary } from '../../rules/balanceEngine.ts';
import type { EmployeeLeaveSummary, LeaveRequest } from '../../types.ts';

export function ManagerMyLeave() {
  const { user, leaveTypeConfigs, openApplyLeave, dataVersion } = useApp();
  const today = getTodayIST();
  const [loading, setLoading] = useState(true);
  const [myRequests, setMyRequests] = useState<LeaveRequest[]>([]);
  const [summary, setSummary] = useState<EmployeeLeaveSummary | null>(null);

  const setupNeeded = user.setupComplete === false || !user.joiningDate;

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.leave.getRequests(user.id),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(([allReqs, pols, ops, confs]) => {
      if (!active) return;
      const mine = allReqs
        .filter((r) => r.employeeId === user.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      setMyRequests(mine);
      if (!setupNeeded) {
        setSummary(
          computeEmployeeLeaveSummary({
            employeeId: user.id,
            joiningDate: user.joiningDate,
            currentDate: today,
            requests: mine,
            policyVersions: pols,
            openingBalances: ops,
            confirmations: confs,
          }),
        );
      } else {
        setSummary(null);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, user.joiningDate, setupNeeded, today, dataVersion]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My leave"
        subtitle="Your own leave record. The other manager approves your requests."
        action={
          <Button onClick={() => openApplyLeave()} disabled={setupNeeded}>
            <CalendarPlus className="w-4 h-4" />
            Apply for leave
          </Button>
        }
      />

      {setupNeeded ? (
        <AlertBox tone="warning" title="Setup needed">
          Add your joining date and current leave balance in the “Complete team setup” table before applying for leave.
        </AlertBox>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <KpiCard
              label="My leave balance"
              value={setupNeeded ? 'Setup needed' : formatDaysUnit(summary?.currentBalance ?? 0)}
              icon={<Wallet className="w-[18px] h-[18px]" />}
              tone={setupNeeded ? 'amber' : 'brand'}
            />
            <KpiCard
              label="My pending requests"
              value={myRequests.filter((r) => r.status === 'pending').length}
              subtext="Reviewed by the other manager"
              icon={<CalendarPlus className="w-[18px] h-[18px]" />}
              tone="amber"
            />
            <KpiCard
              label="Optional holidays used"
              value={
                setupNeeded
                  ? '—'
                  : `${summary?.optionalUsedThisYear ?? 0} of ${summary?.optionalLimit ?? 2}`
              }
              icon={<CalendarPlus className="w-[18px] h-[18px]" />}
              tone="blue"
            />
          </div>

          <Card padding={false}>
            {myRequests.length === 0 ? (
              <EmptyState
                title="No leave requests yet"
                description="Requests you submit will appear here for the other manager to review."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                    <tr>
                      <th className="px-5 py-3 font-medium">Type</th>
                      <th className="px-5 py-3 font-medium">Dates</th>
                      <th className="px-5 py-3 font-medium">Days</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Decided by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5F0]">
                    {myRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-5 py-3"><LeaveTypeText type={r.type} configs={leaveTypeConfigs} /></td>
                        <td className="px-5 py-3 tabular-nums">{formatDateRange(r.startDate, r.endDate)}</td>
                        <td className="px-5 py-3 tabular-nums">{r.type === 'optional' ? 'Optional' : formatDaysUnit(r.days)}</td>
                        <td className="px-5 py-3"><StatusLabel status={r.status} /></td>
                        <td className="px-5 py-3 text-[#5F5875]">
                          {r.decidedByName ? `${r.decidedByName}${r.decidedAt ? ` · ${formatDateTimeIST(r.decidedAt)}` : ''}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
