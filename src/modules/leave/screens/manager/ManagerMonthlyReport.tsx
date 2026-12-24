import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, Copy, Download, PartyPopper } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { getQueryParam } from '../../../../app/router.tsx';
import { Donut, isInMonth, leaveByMonth, PeopleBars, SliceLegend, sumByType } from '../../../../ui/charts.tsx';
import { downloadTextFile, toCsv, toTsvForExcel } from '../../../../core/csvUtils.ts';
import {
  formatDaysCount,
  formatMonthLabel,
  getTodayIST,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { Employee } from '../../../../core/types.ts';
import {
  Button,
  Card,
  Field,
  Input,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
  SectionTitle,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { calculateMonthlyLedger } from '../../rules/balanceEngine.ts';
import type {
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../../types.ts';

interface ReportRow {
  employee: Employee;
  credited: number;
  hasOverride: boolean;
  taken: number;
  overBalance: number;
  optional: number;
  expired: number;
  remaining: number;
  confirmed: boolean;
  isEnded: boolean;
  setupNeeded: boolean;
}

export function ManagerMonthlyReport({ queryPath }: { params: Record<string, string>; queryPath: string }) {
  const { user, dataVersion, navigate } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const [monthKey, setMonthKey] = useState(() => getQueryParam(queryPath, 'month') ?? toMonthKey(today));
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceEntry[]>([]);
  const [confirmations, setConfirmations] = useState<MonthConfirmation[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.employees.getAll(user.id),
      repos.leave.getRequests(user.id),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(([emps, reqs, pols, obs, confs]) => {
      if (!active) return;
      setEmployees(emps.filter((e) => e.roleId === 'employee'));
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

  const rows = useMemo<ReportRow[]>(() => {
    return employees.map((emp) => {
      if (emp.setupComplete === false || !emp.joiningDate) {
        return {
          employee: emp,
          credited: 0,
          hasOverride: false,
          taken: 0,
          overBalance: 0,
          optional: 0,
          expired: 0,
          remaining: 0,
          confirmed: false,
          isEnded: false,
          setupNeeded: true,
        };
      }
      const ledger = calculateMonthlyLedger({
        employeeId: emp.id,
        joiningDate: emp.joiningDate,
        currentDate: today,
        throughMonth: monthKey,
        requests,
        policyVersions,
        openingBalances,
        confirmations,
      });
      const entry = ledger.find((l) => l.monthKey === monthKey);
      return {
        employee: emp,
        credited: entry?.credited ?? 0,
        hasOverride: entry?.hasOpeningOverride ?? false,
        taken: entry?.taken ?? 0,
        overBalance: entry?.overBalance ?? 0,
        optional: entry?.optionalUsed ?? 0,
        expired: entry?.expired ?? 0,
        remaining: entry?.remaining ?? 0,
        confirmed: entry?.confirmed ?? false,
        isEnded: entry?.isEnded ?? false,
        setupNeeded: false,
      };
    });
  }, [employees, today, monthKey, requests, policyVersions, openingBalances, confirmations]);

  // Everything below is worked out from the approved requests and the monthly ledger
  const total = (k: 'taken' | 'optional' | 'overBalance') => Math.round(rows.reduce((n, r) => n + r[k], 0) * 10) / 10;
  const teamIds = new Set(employees.map((e) => e.id));
  const monthRequests = requests.filter((r) => r.status === 'approved' && teamIds.has(r.employeeId) && isInMonth(r, monthKey));
  const typeSlices = sumByType(leaveByMonth(monthRequests, [monthKey]));
  const typeTotal = Math.round(typeSlices.reduce((n, x) => n + x.value, 0) * 10) / 10;
  const people = rows
    .map((r) => ({ id: r.employee.id, name: r.employee.name, value: r.taken + r.optional }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  const ended = monthKey < toMonthKey(today);

  const exportHeaders = [
    'Employee Code',
    'Name',
    'Email',
    'Department',
    'Status',
    'Credited',
    'Taken',
    'Over Balance',
    'Optional Used',
    'Expired',
    'Remaining',
    'Month Confirmed',
  ];

  const exportData = rows.map((r) => [
    r.employee.employeeCode,
    r.employee.name,
    r.employee.email,
    r.employee.department,
    r.employee.active ? 'Active' : 'Deactivated',
    r.setupNeeded ? 'Setup needed' : r.hasOverride ? 'Opening override' : r.credited,
    r.setupNeeded ? '—' : r.taken,
    r.setupNeeded ? '—' : r.overBalance,
    r.setupNeeded ? '—' : r.optional,
    r.setupNeeded ? '—' : r.expired,
    r.setupNeeded ? 'Setup needed' : r.remaining,
    r.setupNeeded ? 'Setup needed' : !r.isEnded ? 'In progress' : r.confirmed ? 'Confirmed' : 'Unconfirmed',
  ]);

  const handleCopyExcel = async () => {
    try {
      const tsv = toTsvForExcel(exportHeaders, exportData);
      await navigator.clipboard.writeText(tsv);
      showToast('Copied. Paste it into Excel.');
    } catch {
      showToast('Unable to copy to clipboard. Use CSV download instead.', 'error');
    }
  };

  const handleDownloadCsv = () => {
    const csv = toCsv(exportHeaders, exportData);
    downloadTextFile(`avanzar-leave-report-${monthKey}.csv`, csv);
    showToast(`Downloaded avanzar-leave-report-${monthKey}.csv`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly report"
        subtitle={`Leave ledger summary for ${formatMonthLabel(monthKey)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={handleCopyExcel}>
              <Copy className="w-4 h-4" aria-hidden="true" />
              Copy for Excel
            </Button>
            <Button onClick={handleDownloadCsv}>
              <Download className="w-4 h-4" aria-hidden="true" />
              Download CSV
            </Button>
          </div>
        }
      />

      <div className="max-w-xs">
        <Field label="Select month" htmlFor="report-month">
          <Input
            id="report-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
          />
        </Field>
      </div>

      {loading ? null : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-5">
            <KpiCard label="Leave taken" value={`${formatDaysCount(total('taken'))} ${total('taken') === 1 ? 'day' : 'days'}`} subtext={`by ${rows.filter((r) => r.taken > 0).length} of ${rows.length} people`} icon={<CalendarDays />} onClick={() => navigate(`/manager/requests?status=approved&month=${monthKey}`)} />
            <KpiCard label="Optional holidays" value={total('optional')} subtext="taken this month" icon={<PartyPopper />} tone="blue" onClick={() => navigate(`/manager/requests?status=approved&month=${monthKey}&type=optional`)} />
            <KpiCard label="Over balance" value={`${formatDaysCount(total('overBalance'))} ${total('overBalance') === 1 ? 'day' : 'days'}`} subtext={total('overBalance') ? 'please review' : 'everyone is within balance'} icon={<AlertTriangle />} tone={total('overBalance') ? 'red' : 'green'} />
            <KpiCard label="Logs confirmed" value={ended ? `${rows.filter((r) => r.confirmed).length} of ${rows.length}` : '—'} subtext={ended ? 'by employees' : 'opens when the month ends'} icon={<ClipboardCheck />} tone="pink" />
          </div>
          {typeTotal > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              <Card>
                <SectionTitle subtitle="Click a type to see the requests">Leave by type</SectionTitle>
                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <Donut data={typeSlices} center={formatDaysCount(typeTotal)} caption="days" size={156} onSelect={(t) => navigate(`/manager/requests?status=approved&month=${monthKey}&type=${t}`)} />
                  <SliceLegend data={typeSlices} onSelect={(t) => navigate(`/manager/requests?status=approved&month=${monthKey}&type=${t}`)} />
                </div>
              </Card>
              <Card>
                <SectionTitle subtitle="Days away, including optional holidays">Leave by person</SectionTitle>
                <PeopleBars rows={people} onSelect={(id) => navigate(`/manager/team/${id}`)} />
              </Card>
            </div>
          ) : null}
        </>
      )}

      <Card padding={false}>
        {loading ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                    <th className="py-3 px-6">Employee</th>
                    <th className="py-3 px-3 text-right">Credited</th>
                    <th className="py-3 px-3 text-right">Taken</th>
                    <th className="py-3 px-3 text-right">Over bal.</th>
                    <th className="py-3 px-3 text-right">Optional</th>
                    <th className="py-3 px-3 text-right">Expired</th>
                    <th className="py-3 px-3 text-right">Remaining</th>
                    <th className="py-3 px-6 text-right">Confirmed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF5]">
                  {rows.map((r) => (
                    <tr key={r.employee.id} className="hover:bg-[#FAF9FC]">
                      <td className="py-3 px-6">
                        <button
                          type="button"
                          onClick={() => navigate(`/manager/team/${r.employee.id}`)}
                          className="font-medium text-[#171520] hover:text-[#6D1ECC] cursor-pointer text-left"
                        >
                          {r.employee.name}
                        </button>
                        <div className="text-xs text-[#5A5568]">
                          {r.employee.department}
                          {!r.employee.active ? ' · Deactivated' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#5F5875]">
                        {r.setupNeeded ? '—' : r.hasOverride ? 'Override' : formatDaysCount(r.credited)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">{r.setupNeeded ? '—' : formatDaysCount(r.taken)}</td>
                      <td className={`py-3 px-3 text-right tabular-nums ${r.overBalance > 0 ? 'font-semibold text-[#991B1B]' : 'text-[#5F5875]'}`}>
                        {r.setupNeeded ? '—' : formatDaysCount(r.overBalance)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#1E40AF]">{r.setupNeeded ? '—' : formatDaysCount(r.optional)}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-[#5F5875]">{r.setupNeeded ? '—' : formatDaysCount(r.expired)}</td>
                      <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#1B1530]">
                        {r.setupNeeded ? (
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                            Setup needed
                          </span>
                        ) : (
                          formatDaysCount(r.remaining)
                        )}
                      </td>
                      <td className="py-3 px-6 text-right text-xs">
                        {!r.isEnded ? (
                          <span className="text-[#5A5568]">In progress</span>
                        ) : r.confirmed ? (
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

            {/* Phone Expandable Rows */}
            <ul className="md:hidden divide-y divide-[#F0EEF5]">
              {rows.map((r) => {
                const expanded = expandedId === r.employee.id;
                return (
                  <li key={r.employee.id} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : r.employee.id)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#171520]">{r.employee.name}</p>
                        <p className="text-xs text-[#5A5568] tabular-nums">
                          Taken {formatDaysCount(r.taken)} · Remaining {formatDaysCount(r.remaining)}
                        </p>
                      </div>
                      {expanded ? <ChevronUp className="w-4 h-4 text-[#847E96]" /> : <ChevronDown className="w-4 h-4 text-[#847E96]" />}
                    </button>
                    {expanded ? (
                      <dl className="mt-3 pt-3 border-t border-[#F0EEF5] grid grid-cols-2 gap-y-1.5 text-xs">
                        <dt className="text-[#5A5568]">Credited</dt>
                        <dd className="text-right tabular-nums">{r.hasOverride ? 'Override' : formatDaysCount(r.credited)}</dd>
                        <dt className="text-[#5A5568]">Over balance</dt>
                        <dd className={`text-right tabular-nums ${r.overBalance > 0 ? 'font-semibold text-[#B91C1C]' : ''}`}>
                          {formatDaysCount(r.overBalance)}
                        </dd>
                        <dt className="text-[#5A5568]">Optional used</dt>
                        <dd className="text-right tabular-nums text-[#1D4ED8]">{formatDaysCount(r.optional)}</dd>
                        <dt className="text-[#5A5568]">Expired</dt>
                        <dd className="text-right tabular-nums">{formatDaysCount(r.expired)}</dd>
                      </dl>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
