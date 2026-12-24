import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Plus } from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import { downloadTextFile, toCsv } from '../../core/csvUtils.ts';
import {
  formatDateTimeIST,
  formatDaysCount,
  formatMonthLabel,
  getMonthDays,
  getNowISTIso,
  getTodayIST,
  toMonthKey,
} from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type {
  AttendancePolicyVersion,
  AttendanceRecord,
  Employee,
  PayrollAdjustment,
  PayrollMonthReview,
} from '../../core/types.ts';
import {
  Button,
  Card,
  Field,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';
import { evaluateEmployeeDayAttendance } from '../attendance/attendanceRules.ts';
import { calculateMonthlyLedger } from '../leave/rules/balanceEngine.ts';
import type {
  HolidayListYear,
  LeavePolicyVersion,
  LeaveRequest,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../leave/types.ts';

export function ManagerPayrollSummary() {
  const { user, portalSettings, isModuleEnabled, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const attendanceOn = isModuleEnabled('attendance');

  const [monthKey, setMonthKey] = useState(toMonthKey(today));
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceEntry[]>([]);
  const [confirmations, setConfirmations] = useState<MonthConfirmation[]>([]);
  const [attRecords, setAttRecords] = useState<AttendanceRecord[]>([]);
  const [attPolicies, setAttPolicies] = useState<AttendancePolicyVersion[]>([]);
  const [holidays, setHolidays] = useState<HolidayListYear[]>([]);
  const [adjustments, setAdjustments] = useState<PayrollAdjustment[]>([]);
  const [reviews, setReviews] = useState<PayrollMonthReview[]>([]);

  const [adjTarget, setAdjTarget] = useState<Employee | null>(null);
  const [adjDelta, setAdjDelta] = useState('0');
  const [adjReason, setAdjReason] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.employees.getAll(user.id),
      repos.leave.getRequests(user.id),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
      repos.leave.getHolidayLists(),
      repos.payroll.getAdjustments(user.id),
      repos.payroll.getReviews(user.id),
      attendanceOn ? repos.attendance.getRecords(user.id) : Promise.resolve([]),
      attendanceOn ? repos.attendance.getPolicies() : Promise.resolve([]),
    ]).then(([emps, reqs, pols, obs, confs, hols, adjs, revs, aRecs, aPols]) => {
      if (!active) return;
      setEmployees(emps.filter((e) => e.active));
      setRequests(reqs);
      setPolicyVersions(pols);
      setOpeningBalances(obs);
      setConfirmations(confs);
      setHolidays(hols);
      setAdjustments(adjs);
      setReviews(revs);
      setAttRecords(aRecs);
      setAttPolicies(aPols);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, attendanceOn]);

  const monthReview = reviews.find((r) => r.monthKey === monthKey);

  const rows = useMemo(() => {
    const days = getMonthDays(monthKey);
    return employees.map((emp) => {
      const setupNeeded = emp.setupComplete === false || !emp.joiningDate;
      let leaveTaken = 0;
      let overBalance = 0;
      if (!setupNeeded) {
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
        leaveTaken = entry?.taken ?? 0;
        overBalance = entry?.overBalance ?? 0;
      }

      let presentDays = 0;
      let absentDays = 0;
      let lateDays = 0;
      if (attendanceOn) {
        for (const d of days) {
          const rec = attRecords.find((r) => r.employeeId === emp.id && r.date === d);
          if (emp.roleId !== 'employee') continue; // managers do not sign in
          const ev = evaluateEmployeeDayAttendance({
            employee: emp,
            date: d,
            today,
            currentTimeIST: '12:00',
            attendanceEnabledDate: portalSettings.attendanceEnabledDate,
            record: rec,
            requests,
            holidayLists: holidays,
            policyVersions: attPolicies,
          });
          if (ev.status === 'present') presentDays += 1;
          else if (ev.status === 'late') {
            presentDays += 1;
            lateDays += 1;
          } else if (ev.status === 'half_day') presentDays += 0.5;
          else if (ev.status === 'absent') absentDays += 1;
        }
      }

      const adjTotal = adjustments
        .filter((a) => a.employeeId === emp.id && a.monthKey === monthKey)
        .reduce((s, a) => s + a.deltaDays, 0);

      return { emp, setupNeeded, leaveTaken, overBalance, presentDays, absentDays, lateDays, adjTotal };
    });
  }, [
    employees,
    monthKey,
    today,
    requests,
    policyVersions,
    openingBalances,
    confirmations,
    attendanceOn,
    attRecords,
    attPolicies,
    holidays,
    portalSettings.attendanceEnabledDate,
    adjustments,
  ]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget || !adjReason.trim()) return;
    const delta = Number(adjDelta);
    if (!Number.isFinite(delta)) return;
    await repos.payroll.saveAdjustment(user.id, {
      id: createId('padj'),
      employeeId: adjTarget.id,
      monthKey,
      deltaDays: delta,
      reason: adjReason.trim(),
      createdById: user.id,
      createdByName: user.name,
      createdAt: getNowISTIso(),
    });
    setAdjTarget(null);
    setAdjDelta('0');
    setAdjReason('');
    bumpData();
    showToast('Adjustment saved.');
  };

  const handleMarkReviewed = async () => {
    await repos.payroll.saveReview(user.id, {
      monthKey,
      reviewedAt: getNowISTIso(),
      reviewedById: user.id,
      reviewedByName: user.name,
    });
    bumpData();
    showToast(`${formatMonthLabel(monthKey)} marked as reviewed.`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Employee',
      'Department',
      'Leave Taken',
      'Over Balance',
      ...(attendanceOn ? ['Present Days', 'Late Days', 'Absent Days'] : []),
      'Adjustments (Days)',
      'Reviewed',
    ];
    const data = rows.map((r) => [
      r.emp.name,
      r.emp.department,
      r.setupNeeded ? 'Setup needed' : r.leaveTaken,
      r.setupNeeded ? '—' : r.overBalance,
      ...(attendanceOn ? (r.emp.roleId === 'employee' ? [r.presentDays, r.lateDays, r.absentDays] : ['', '', '']) : []),
      r.adjTotal,
      monthReview ? `Yes (${monthReview.reviewedByName})` : 'No',
    ]);
    downloadTextFile(`avanzar-payroll-summary-${monthKey}.csv`, toCsv(headers, data));
    showToast('Exported payroll summary CSV.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll summary"
        subtitle="Attendance and leave summary for payroll. Export-ready day counts only — no salary, tax, PF, or deduction calculations."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {!monthReview ? (
              <Button variant="secondary" onClick={handleMarkReviewed}>
                <CheckCircle2 className="w-4 h-4" />
                Mark month reviewed
              </Button>
            ) : null}
            <Button onClick={handleExportCsv}>
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          type="month"
          value={monthKey}
          onChange={(e) => setMonthKey(e.target.value)}
          className="w-48"
          aria-label="Select month"
        />
        {monthReview ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#DCFCE7] text-[#166534] text-[12px] font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            Reviewed by {monthReview.reviewedByName} on {formatDateTimeIST(monthReview.reviewedAt)}
          </span>
        ) : null}
      </div>

      <Card padding={false}>
        {loading ? (
          <div className="p-6"><LoadingSkeleton rows={6} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                <tr>
                  <th className="px-5 py-3 font-medium">Team member</th>
                  <th className="px-4 py-3 font-medium text-right">Leave taken</th>
                  <th className="px-4 py-3 font-medium text-right">Over balance</th>
                  {attendanceOn ? (
                    <>
                      <th className="px-4 py-3 font-medium text-right">Present</th>
                      <th className="px-4 py-3 font-medium text-right">Late</th>
                      <th className="px-4 py-3 font-medium text-right">Absent</th>
                    </>
                  ) : null}
                  <th className="px-4 py-3 font-medium text-right">Adjustments</th>
                  <th className="px-5 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDF7]">
                {rows.map((r) => (
                  <tr key={r.emp.id} className="hover:bg-[#FAF9FD]">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-[#1B1530]">{r.emp.name}</p>
                      <p className="text-[12px] text-[#5F5875]">{r.emp.department}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {r.setupNeeded ? (
                        <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                          Setup needed
                        </span>
                      ) : (
                        formatDaysCount(r.leaveTaken)
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#991B1B]">
                      {r.setupNeeded ? '—' : formatDaysCount(r.overBalance)}
                    </td>
                    {attendanceOn ? (
                      <>
                        <td className="px-4 py-3 text-right tabular-nums text-[#166534]">{r.emp.roleId === 'employee' ? formatDaysCount(r.presentDays) : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#92400E]">{r.emp.roleId === 'employee' ? r.lateDays : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#991B1B]">{r.emp.roleId === 'employee' ? r.absentDays : '—'}</td>
                      </>
                    ) : null}
                    <td className="px-4 py-3 text-right tabular-nums text-[#1B1530]">
                      {r.adjTotal === 0 ? '—' : `${r.adjTotal > 0 ? '+' : ''}${r.adjTotal}`}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => setAdjTarget(r.emp)}>
                        <Plus className="w-3.5 h-3.5" />
                        Adjust
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(adjTarget)}
        title={`Day adjustment — ${adjTarget?.name ?? ''}`}
        onClose={() => setAdjTarget(null)}
        maxWidth="max-w-sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjTarget(null)}>Cancel</Button>
            <Button type="submit" form="payroll-adj-form">Save adjustment</Button>
          </>
        }
      >
        <form id="payroll-adj-form" onSubmit={handleSaveAdjustment} className="space-y-4">
          <Field label="Day adjustment (+ or -)" htmlFor="pa-delta" required>
            <Input id="pa-delta" type="number" step="0.5" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} />
          </Field>
          <Field label="Reason" htmlFor="pa-reason" required>
            <Textarea id="pa-reason" rows={2} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
