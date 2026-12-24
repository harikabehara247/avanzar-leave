import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Send } from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import {
  formatMonthLabel,
  formatShortDate,
  getCurrentTimeIST,
  getMonthDays,
  getNowISTIso,
  getTodayIST,
  shiftMonthKey,
  toMonthKey,
} from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type {
  AttendanceCorrectionRequest,
  AttendancePolicyVersion,
  AttendanceRecord,
} from '../../core/types.ts';
import {
  AlertBox,
  AttendanceStatusBadge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  KpiCard,
  LoadingSkeleton,
  Modal,
  PageHeader,
  SectionTitle,
  StatusLabel,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';
import type { HolidayListYear, LeaveRequest } from '../leave/types.ts';
import { AttendanceClockCard } from './AttendanceClockCard.tsx';
import { evaluateEmployeeDayAttendance } from './attendanceRules.ts';

export function EmployeeAttendance() {
  const { user, portalSettings, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const [monthKey, setMonthKey] = useState(toMonthKey(today));
  const [loading, setLoading] = useState(true);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [policies, setPolicies] = useState<AttendancePolicyVersion[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrectionRequest[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidays, setHolidays] = useState<HolidayListYear[]>([]);

  const [corrOpen, setCorrOpen] = useState(false);
  const [corrDate, setCorrDate] = useState(today);
  const [corrIn, setCorrIn] = useState('10:00');
  const [corrOut, setCorrOut] = useState('19:00');
  const [corrReason, setCorrReason] = useState('');
  const [corrError, setCorrError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.attendance.getRecords(user.id),
      repos.attendance.getPolicies(),
      repos.attendance.getCorrections(user.id),
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
    ]).then(([recs, pols, corrs, reqs, hols]) => {
      if (!active) return;
      setRecords(recs.filter((r) => r.employeeId === user.id));
      setPolicies(pols);
      setCorrections(corrs.filter((c) => c.employeeId === user.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
      setRequests(reqs);
      setHolidays(hols);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const rows = useMemo(() => {
    const recMap = new Map(records.map((r) => [r.date, r]));
    const nowTime = getCurrentTimeIST();
    return getMonthDays(monthKey).map((date) =>
      evaluateEmployeeDayAttendance({
        employee: user,
        date,
        today,
        currentTimeIST: nowTime,
        attendanceEnabledDate: portalSettings.attendanceEnabledDate,
        record: recMap.get(date),
        requests,
        holidayLists: holidays,
        policyVersions: policies,
      }),
    );
  }, [monthKey, records, user, today, portalSettings.attendanceEnabledDate, requests, holidays, policies]);

  const counts = useMemo(() => {
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    for (const r of rows) {
      if (r.status === 'present') present += 1;
      else if (r.status === 'late') late += 1;
      else if (r.status === 'half_day') halfDay += 1;
      else if (r.status === 'absent') absent += 1;
    }
    return { present, late, halfDay, absent };
  }, [rows]);

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCorrError('');
    if (!corrReason.trim()) {
      setCorrError('Please explain why this correction is needed.');
      return;
    }
    setSaving(true);
    try {
      const req: AttendanceCorrectionRequest = {
        id: createId('attcor'),
        employeeId: user.id,
        date: corrDate,
        requestedSignIn: corrIn,
        requestedSignOut: corrOut,
        reason: corrReason.trim(),
        status: 'pending',
        createdAt: getNowISTIso(),
      };
      await repos.attendance.saveCorrection(req);
      setCorrOpen(false);
      setCorrReason('');
      bumpData();
      showToast('Correction request submitted to manager.');
    } catch (err) {
      setCorrError(err instanceof Error ? err.message : 'Unable to submit correction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        subtitle="Sign in/out each day and review your monthly attendance record."
        action={
          <Button variant="secondary" onClick={() => setCorrOpen(true)}>
            <Send className="w-4 h-4" />
            Request correction
          </Button>
        }
      />

      <AttendanceClockCard />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Present" value={counts.present} tone="green" icon={<Clock className="w-[18px] h-[18px]" />} />
        <KpiCard label="Late" value={counts.late} tone="amber" icon={<Clock className="w-[18px] h-[18px]" />} />
        <KpiCard label="Half day" value={counts.halfDay} tone="teal" icon={<Clock className="w-[18px] h-[18px]" />} />
        <KpiCard label="Absent" value={counts.absent} tone="red" icon={<Clock className="w-[18px] h-[18px]" />} />
      </div>

      <Card padding={false}>
        <div className="px-5 py-4 border-b border-[#E8E5F0] flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>Monthly log</SectionTitle>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              className="w-8 h-8 rounded-[8px] border border-[#E8E5F0] flex items-center justify-center hover:bg-[#F6F5FA] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-[13px] font-semibold text-[#1B1530] min-w-[120px] text-center">
              {formatMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              className="w-8 h-8 rounded-[8px] border border-[#E8E5F0] flex items-center justify-center hover:bg-[#F6F5FA] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6"><LoadingSkeleton rows={6} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Sign in</th>
                  <th className="px-4 py-3 font-medium">Sign out</th>
                  <th className="px-5 py-3 font-medium text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDF7]">
                {[...rows].reverse().map((r) => (
                  <tr key={r.date} className="hover:bg-[#FAF9FD]">
                    <td className="px-5 py-2.5 tabular-nums font-medium text-[#1B1530]">{formatShortDate(r.date)}</td>
                    <td className="px-4 py-2.5"><AttendanceStatusBadge status={r.status} label={r.label} /></td>
                    <td className="px-4 py-2.5 tabular-nums text-[#5F5875]">{r.signInTime ?? '—'}</td>
                    <td className="px-4 py-2.5 tabular-nums text-[#5F5875]">{r.signOutTime ?? '—'}</td>
                    <td className="px-5 py-2.5 tabular-nums text-right text-[#1B1530]">
                      {r.hoursWorked !== null ? `${r.hoursWorked.toFixed(1)} h` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>Correction requests</SectionTitle>
        {corrections.length === 0 ? (
          <EmptyState title="No correction requests" description="Use Request correction if you missed a sign-in or sign-out." />
        ) : (
          <ul className="divide-y divide-[#F0EDF7] text-[13px]">
            {corrections.map((c) => (
              <li key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#1B1530] tabular-nums">
                    {formatShortDate(c.date)} · {c.requestedSignIn} – {c.requestedSignOut}
                  </p>
                  <p className="text-[12px] text-[#5F5875]">{c.reason}</p>
                </div>
                <StatusLabel status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={corrOpen}
        title="Request attendance correction"
        onClose={() => setCorrOpen(false)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCorrOpen(false)}>Cancel</Button>
            <Button type="submit" form="att-corr-form" loading={saving}>Submit request</Button>
          </>
        }
      >
        <form id="att-corr-form" onSubmit={submitCorrection} className="space-y-4">
          {corrError ? <AlertBox tone="error">{corrError}</AlertBox> : null}
          <Field label="Date" htmlFor="corr-date" required>
            <Input id="corr-date" type="date" value={corrDate} onChange={(e) => setCorrDate(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sign in (IST)" htmlFor="corr-in" required>
              <Input id="corr-in" type="time" value={corrIn} onChange={(e) => setCorrIn(e.target.value)} />
            </Field>
            <Field label="Sign out (IST)" htmlFor="corr-out" required>
              <Input id="corr-out" type="time" value={corrOut} onChange={(e) => setCorrOut(e.target.value)} />
            </Field>
          </div>
          <Field label="Reason" htmlFor="corr-reason" required>
            <Textarea id="corr-reason" rows={2} value={corrReason} onChange={(e) => setCorrReason(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
