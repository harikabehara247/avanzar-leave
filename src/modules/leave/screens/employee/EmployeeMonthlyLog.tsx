import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatDateTimeIST,
  formatDaysCount,
  formatMonthLabel,
  getTodayIST,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import {
  Button,
  Card,
  ConfirmDialog,
  LoadingSkeleton,
  PageHeader,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { confirmEmployeeMonth } from '../../data/leaveService.ts';
import { computeEmployeeLeaveSummary } from '../../rules/balanceEngine.ts';
import type {
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  MonthlyLedgerRow,
  OpeningBalanceEntry,
} from '../../types.ts';

export function EmployeeMonthlyLog() {
  const { user, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceEntry[]>([]);
  const [confirmations, setConfirmations] = useState<MonthConfirmation[]>([]);
  const [confirmTarget, setConfirmTarget] = useState<MonthlyLedgerRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.leave.getRequests(user.id),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(([reqs, pols, obs, confs]) => {
      if (!active) return;
      setRequests(reqs);
      setPolicyVersions(pols);
      setOpeningBalances(obs);
      setConfirmations(confs);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const setupNeeded = user.setupComplete === false || !user.joiningDate;

  const rows = useMemo(() => {
    if (setupNeeded) return [];
    const summary = computeEmployeeLeaveSummary({
      employeeId: user.id,
      joiningDate: user.joiningDate,
      currentDate: today,
      requests,
      policyVersions,
      openingBalances,
      confirmations,
    });
    return [...summary.ledger].reverse();
  }, [setupNeeded, user.id, user.joiningDate, today, requests, policyVersions, openingBalances, confirmations]);

  const handleConfirm = async () => {
    if (!confirmTarget) return;
    setSaving(true);
    try {
      await confirmEmployeeMonth(user, confirmTarget.monthKey);
      bumpData();
      setConfirmTarget(null);
      showToast(`${formatMonthLabel(confirmTarget.monthKey)} confirmed.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to confirm month.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly log"
        subtitle="Confirm each month once it ends. Late approvals in past months reset confirmations automatically."
      />

      <Card padding={false}>
        {loading ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : setupNeeded ? (
          <div className="p-8 text-center text-[13px] text-[#5F5875]">
            <p className="text-[15px] font-semibold text-[#1B1530]">Setup needed</p>
            <p className="mt-1">Your monthly leave log will appear once your manager enters your joining date and current balance.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                    <th className="py-3 px-6">Month</th>
                    <th className="py-3 px-3 text-right">Credited</th>
                    <th className="py-3 px-3 text-right">Taken</th>
                    <th className="py-3 px-3 text-right">Over balance</th>
                    <th className="py-3 px-3 text-right">Optional</th>
                    <th className="py-3 px-3 text-right">Expired</th>
                    <th className="py-3 px-3 text-right">Remaining</th>
                    <th className="py-3 px-6 text-right">Confirmation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF5]">
                  {rows.map((row) => (
                    <tr key={row.monthKey} className="hover:bg-[#FAF9FC]">
                      <td className="py-3.5 px-6 font-medium text-[#171520]">
                        {formatMonthLabel(row.monthKey)}
                        {row.hasOpeningOverride ? (
                          <div className="text-xs font-normal text-[#5A5568]">
                            Opening balance set ({formatDaysCount(row.openingBalance)}, includes credit)
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#4A4557]">
                        {row.hasOpeningOverride ? '—' : formatDaysCount(row.credited)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#171520]">
                        {formatDaysCount(row.taken)}
                      </td>
                      <td className={`py-3.5 px-3 text-right tabular-nums ${row.overBalance > 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#5A5568]'}`}>
                        {formatDaysCount(row.overBalance)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#1D4ED8]">
                        {formatDaysCount(row.optionalUsed)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#5A5568]">
                        {formatDaysCount(row.expired)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-[#171520]">
                        {formatDaysCount(row.remaining)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        {!row.isEnded ? (
                          <span className="inline-flex items-center gap-1 text-xs text-[#5A5568]">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            In progress
                          </span>
                        ) : row.confirmed ? (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]"
                            title={row.confirmedAt ? `Confirmed ${formatDateTimeIST(row.confirmedAt)}` : undefined}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Confirmed
                          </span>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => setConfirmTarget(row)}>
                            Confirm
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone Expandable Rows */}
            <ul className="md:hidden divide-y divide-[#F0EEF5]">
              {rows.map((row) => {
                const expanded = expandedMonth === row.monthKey;
                return (
                  <li key={row.monthKey} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedMonth(expanded ? null : row.monthKey)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                      aria-expanded={expanded}
                    >
                      <div>
                        <p className="text-sm font-medium text-[#171520]">{formatMonthLabel(row.monthKey)}</p>
                        <p className="text-xs text-[#5A5568] mt-0.5 tabular-nums">
                          Remaining: <span className="font-semibold text-[#171520]">{formatDaysCount(row.remaining)}</span>
                          <span aria-hidden="true"> · </span>
                          {!row.isEnded ? 'In progress' : row.confirmed ? 'Confirmed' : 'Needs confirmation'}
                        </p>
                      </div>
                      {expanded ? <ChevronUp className="w-4 h-4 text-[#847E96]" /> : <ChevronDown className="w-4 h-4 text-[#847E96]" />}
                    </button>

                    {expanded ? (
                      <div className="mt-3 pt-3 border-t border-[#F0EEF5] space-y-3">
                        <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
                          <dt className="text-[#5A5568]">Credited</dt>
                          <dd className="text-right tabular-nums text-[#171520]">
                            {row.hasOpeningOverride ? `Opening (${formatDaysCount(row.openingBalance)})` : formatDaysCount(row.credited)}
                          </dd>
                          <dt className="text-[#5A5568]">Taken</dt>
                          <dd className="text-right tabular-nums text-[#171520]">{formatDaysCount(row.taken)}</dd>
                          <dt className="text-[#5A5568]">Over balance</dt>
                          <dd className={`text-right tabular-nums ${row.overBalance > 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#171520]'}`}>
                            {formatDaysCount(row.overBalance)}
                          </dd>
                          <dt className="text-[#5A5568]">Optional used</dt>
                          <dd className="text-right tabular-nums text-[#1D4ED8]">{formatDaysCount(row.optionalUsed)}</dd>
                          <dt className="text-[#5A5568]">Expired</dt>
                          <dd className="text-right tabular-nums text-[#171520]">{formatDaysCount(row.expired)}</dd>
                        </dl>
                        {row.isEnded && !row.confirmed ? (
                          <Button size="sm" className="w-full" onClick={() => setConfirmTarget(row)}>
                            Confirm {formatMonthLabel(row.monthKey)}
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

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget ? `Confirm ${formatMonthLabel(confirmTarget.monthKey)}?` : ''}
        message={
          confirmTarget
            ? `You are confirming that ${formatDaysCount(confirmTarget.taken)} taken and ${formatDaysCount(confirmTarget.remaining)} remaining match your records.`
            : ''
        }
        confirmLabel="Confirm month"
        loading={saving}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}
