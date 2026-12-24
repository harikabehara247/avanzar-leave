import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDaysCount,
  formatDaysUnit,
  formatMonthLabel,
  formatShortDate,
  getTodayIST,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { Employee } from '../../../../core/types.ts';
import { EmployeeRecordsPanel } from '../../../records/EmployeeRecordsPanel.tsx';
import {
  AlertBox,
  Avatar,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  LeaveTypeText,
  LoadingSkeleton,
  OverBalanceFlag,
  PageHeader,
  SectionTitle,
  StatusLabel,
  Tabs,
  Textarea,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { adjustOpeningBalance } from '../../data/leaveService.ts';
import { computeEmployeeLeaveSummary } from '../../rules/balanceEngine.ts';
import type {
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../../types.ts';

type DetailTab = 'leave' | 'personal' | 'job' | 'emergency' | 'documents';

export function ManagerEmployeeDetail({ params }: { params: Record<string, string>; queryPath: string }) {
  const { user, leaveTypeConfigs, isModuleEnabled, dataVersion, bumpData, navigate } = useApp();
  const { showToast } = useToast();
  const recordsOn = isModuleEnabled('records');
  const employeeId = params.employeeId;
  const today = getTodayIST();
  const currentMonth = toMonthKey(today);

  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceEntry[]>([]);
  const [confirmations, setConfirmations] = useState<MonthConfirmation[]>([]);

  const [adjMonth, setAdjMonth] = useState(currentMonth);
  const [adjBalance, setAdjBalance] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [tab, setTab] = useState<DetailTab>('leave');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.employees.getById(user.id, employeeId),
      repos.leave.getRequests(user.id),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(([emp, allReqs, pols, obs, confs]) => {
      if (!active) return;
      setEmployee(emp);
      setRequests(
        allReqs
          .filter((r) => r.employeeId === employeeId)
          .sort((a, b) => (a.startDate < b.startDate ? 1 : -1)),
      );
      setPolicyVersions(pols);
      setOpeningBalances(obs);
      setConfirmations(confs);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, employeeId, dataVersion]);

  const setupNeeded = !employee || employee.setupComplete === false || !employee.joiningDate;

  const summary = useMemo(() => {
    if (!employee || setupNeeded) return null;
    return computeEmployeeLeaveSummary({
      employeeId: employee.id,
      joiningDate: employee.joiningDate,
      currentDate: today,
      requests,
      policyVersions,
      openingBalances,
      confirmations,
    });
  }, [employee, setupNeeded, today, requests, policyVersions, openingBalances, confirmations]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setAdjError('');
    const num = Number(adjBalance);
    if (adjBalance.trim() === '' || !Number.isFinite(num) || num < 0) {
      setAdjError('Enter a valid non-negative balance (e.g. 8 or 9.5).');
      return;
    }
    if (!adjReason.trim()) {
      setAdjError('A reason is required for every opening balance correction.');
      return;
    }
    setSavingAdj(true);
    try {
      await adjustOpeningBalance({
        actor: user,
        employee,
        effectiveMonth: adjMonth,
        balance: num,
        reason: adjReason,
      });
      bumpData();
      setAdjBalance('');
      setAdjReason('');
      showToast(`Opening balance updated for ${formatMonthLabel(adjMonth)}.`);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : 'Unable to save balance correction.');
    } finally {
      setSavingAdj(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!employee) {
    return (
      <Card>
        <p className="text-sm text-[#5F5875]">Employee record not found.</p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => navigate('/manager/team')}>
          Back to team
        </Button>
      </Card>
    );
  }

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'leave', label: 'Leave & balances' },
    ...(recordsOn
      ? [
          { id: 'personal' as const, label: 'Personal' },
          { id: 'job' as const, label: 'Job' },
          { id: 'emergency' as const, label: 'Emergency contact' },
          { id: 'documents' as const, label: 'Documents' },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/manager/team')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5F5875] hover:text-[#1B1530] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to team
      </button>

      <PageHeader
        title={employee.name}
        subtitle={`${employee.designation} · ${employee.department} · ${employee.joiningDate ? `Joined ${formatShortDate(employee.joiningDate)}` : 'Joining date: Setup needed'}${!employee.active ? ' · Deactivated' : ''}`}
      />

      {recordsOn ? <Tabs tabs={tabs} active={tab} onChange={setTab} /> : null}

      {recordsOn && (tab === 'personal' || tab === 'job' || tab === 'emergency' || tab === 'documents') ? (
        <EmployeeRecordsPanel
          employee={employee}
          section={tab}
          canEditAll
          onEmployeeUpdated={(emp) => {
            setEmployee(emp);
            bumpData();
          }}
        />
      ) : (
        <>
          {setupNeeded ? (
            <AlertBox tone="warning" title="Setup needed">
              Complete this person’s joining date and current leave balance in the Dashboard “Complete team setup” table before balance history starts.
            </AlertBox>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-start">
            <Card className="space-y-5">
              <div className="flex items-center gap-4">
                <Avatar name={employee.name} avatarUrl={employee.avatarUrl} size="lg" />
                <div>
                  <p className="text-sm text-[#5F5875]">{employee.email}</p>
                  <p className="text-xs text-[#5F5875] mt-0.5 tabular-nums">{employee.employeeCode}</p>
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#E8E5F0]">
                <div>
                  <dt className="text-xs text-[#5F5875]">Current balance</dt>
                  <dd className="mt-1 text-[22px] font-semibold text-[#1B1530] tabular-nums">
                    {summary ? formatDaysCount(summary.currentBalance) : 'Setup needed'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5F5875]">Pending</dt>
                  <dd className="mt-1 text-[22px] font-semibold text-[#92400E] tabular-nums">
                    {summary ? formatDaysCount(summary.pendingDays) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5F5875]">Optional used</dt>
                  <dd className="mt-1 text-[22px] font-semibold text-[#1E40AF] tabular-nums">
                    {summary ? `${summary.optionalUsedThisYear}/${summary.optionalLimit}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5F5875]">Over balance</dt>
                  <dd className={`mt-1 text-[22px] font-semibold tabular-nums ${summary && summary.totalOverBalanceThisYear > 0 ? 'text-[#991B1B]' : 'text-[#1B1530]'}`}>
                    {summary ? formatDaysCount(summary.totalOverBalanceThisYear) : '—'}
                  </dd>
                </div>
              </dl>
            </Card>

        <Card>
          <SectionTitle>Opening balance correction</SectionTitle>
          <p className="text-xs text-[#5A5568] mb-4">
            An opening balance entered for the selected month already includes that month’s leave credit. A reason is required and logged in the activity log.
          </p>
          {adjError ? (
            <div className="mb-4">
              <AlertBox tone="error">{adjError}</AlertBox>
            </div>
          ) : null}
          <form onSubmit={handleAdjust} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Effective month" htmlFor="adj-month" required>
                <Input
                  id="adj-month"
                  type="month"
                  value={adjMonth}
                  onChange={(e) => setAdjMonth(e.target.value)}
                />
              </Field>
              <Field label="Opening balance" htmlFor="adj-bal" required>
                <Input
                  id="adj-bal"
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="e.g. 9.5"
                  value={adjBalance}
                  onChange={(e) => setAdjBalance(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Reason for correction" htmlFor="adj-reason" required>
              <Textarea
                id="adj-reason"
                rows={2}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Explain why this balance is being adjusted"
              />
            </Field>
            <Button type="submit" loading={savingAdj}>
              Save opening balance
            </Button>
          </form>
        </Card>
      </div>

      {/* Month-by-month record */}
      <Card padding={false}>
        <div className="px-4 md:px-6 pt-4 md:pt-6 pb-3">
          <SectionTitle>Month-by-month record</SectionTitle>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-y border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                <th className="py-2.5 px-6">Month</th>
                <th className="py-2.5 px-3 text-right">Credited</th>
                <th className="py-2.5 px-3 text-right">Taken</th>
                <th className="py-2.5 px-3 text-right">Over bal.</th>
                <th className="py-2.5 px-3 text-right">Optional</th>
                <th className="py-2.5 px-3 text-right">Expired</th>
                <th className="py-2.5 px-3 text-right">Remaining</th>
                <th className="py-2.5 px-6 text-right">Confirmed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EEF5]">
              {[...(summary?.ledger ?? [])].reverse().map((row) => (
                <tr key={row.monthKey}>
                  <td className="py-3 px-6 font-medium text-[#171520]">
                    {formatMonthLabel(row.monthKey)}
                    {row.hasOpeningOverride ? (
                      <span className="block text-xs font-normal text-[#5A5568]">
                        Override: {formatDaysCount(row.openingBalance)} ({row.openingOverrideReason})
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#4A4557]">
                    {row.hasOpeningOverride ? '—' : formatDaysCount(row.credited)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">{formatDaysCount(row.taken)}</td>
                  <td className={`py-3 px-3 text-right tabular-nums ${row.overBalance > 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#5A5568]'}`}>
                    {formatDaysCount(row.overBalance)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#1D4ED8]">{formatDaysCount(row.optionalUsed)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#5A5568]">{formatDaysCount(row.expired)}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#171520]">{formatDaysCount(row.remaining)}</td>
                  <td className="py-3 px-6 text-right text-xs">
                    {!row.isEnded ? (
                      <span className="text-[#5A5568]">Current</span>
                    ) : row.confirmed ? (
                      <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Yes
                      </span>
                    ) : (
                      <span className="text-[#B45309] font-medium">No</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Leave History */}
      <Card>
        <SectionTitle>Leave history ({requests.length})</SectionTitle>
        {requests.length === 0 ? (
          <p className="text-sm text-[#5A5568]">No leave requests submitted yet.</p>
        ) : (
          <ul className="divide-y divide-[#F0EEF5]">
            {requests.map((req) => (
              <li key={req.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-[#171520] tabular-nums">
                    {formatDateRange(req.startDate, req.endDate)}
                  </p>
                  <p className="text-xs text-[#5A5568]">
                    <LeaveTypeText type={req.type} configs={leaveTypeConfigs} /> ·{' '}
                    {req.type === 'optional' ? 'Optional holiday' : formatDaysUnit(req.days)}
                    {req.reason ? ` · ${req.reason}` : ''}
                  </p>
                  <OverBalanceFlag days={req.overBalanceDays} />
                </div>
                <StatusLabel status={req.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
        </>
      )}

    </div>
  );
}
