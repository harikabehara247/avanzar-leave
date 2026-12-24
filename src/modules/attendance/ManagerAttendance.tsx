import React, { useEffect, useMemo, useState } from 'react';
import { Check,
  Clock, Download, Pencil, Settings2, X } from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import { getQueryParam } from '../../app/router.tsx';
import { downloadTextFile, toCsv } from '../../core/csvUtils.ts';
import {
  formatShortDate,
  getCurrentTimeIST,
  getNowISTIso,
  getTodayIST,
} from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type {
  AttendanceCorrectionRequest,
  AttendancePolicyVersion,
  AttendanceRecord,
  Employee,
} from '../../core/types.ts';
import {
  AlertBox,
  AttendanceStatusBadge,
  Avatar,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  KpiCard,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  Tabs,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';
import type { HolidayListYear, LeaveRequest } from '../leave/types.ts';
import {
  DEFAULT_ATTENDANCE_POLICY,
  evaluateEmployeeDayAttendance,
  getEffectiveAttendancePolicy,
} from './attendanceRules.ts';

type AttTab = 'daily' | 'corrections' | 'settings';

export function ManagerAttendance({ queryPath }: { params: Record<string, string>; queryPath: string }) {
  const { user, portalSettings, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [tab, setTab] = useState<AttTab>('daily');
  const [selectedDate, setSelectedDate] = useState(getQueryParam(queryPath, 'date') ?? today);
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [policies, setPolicies] = useState<AttendancePolicyVersion[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrectionRequest[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [holidays, setHolidays] = useState<HolidayListYear[]>([]);

  // Manual override modal
  const [overrideEmp, setOverrideEmp] = useState<Employee | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<'present' | 'late' | 'half_day' | 'absent'>('present');
  const [overrideReason, setOverrideReason] = useState('');
  const [saving, setSaving] = useState(false);

  // Policy draft
  const [polStart, setPolStart] = useState(DEFAULT_ATTENDANCE_POLICY.startTime);
  const [polEnd, setPolEnd] = useState(DEFAULT_ATTENDANCE_POLICY.endTime);
  const [polGrace, setPolGrace] = useState(String(DEFAULT_ATTENDANCE_POLICY.lateGraceMinutes));
  const [polHalf, setPolHalf] = useState(String(DEFAULT_ATTENDANCE_POLICY.halfDayHours));

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      repos.employees.getAll(user.id),
      repos.attendance.getRecords(user.id),
      repos.attendance.getPolicies(),
      repos.attendance.getCorrections(user.id),
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
    ]).then(([emps, recs, pols, corrs, reqs, hols]) => {
      if (!active) return;
      setEmployees(emps.filter((e) => e.active && e.roleId === 'employee'));
      setRecords(recs);
      setPolicies(pols);
      setCorrections([...corrs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
      setRequests(reqs);
      setHolidays(hols);
      const eff = getEffectiveAttendancePolicy(pols, today);
      setPolStart(eff.startTime);
      setPolEnd(eff.endTime);
      setPolGrace(String(eff.lateGraceMinutes));
      setPolHalf(String(eff.halfDayHours));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion, today]);

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const dailyRows = useMemo(() => {
    const nowTime = getCurrentTimeIST();
    return employees.map((emp) => {
      const rec = records.find((r) => r.employeeId === emp.id && r.date === selectedDate);
      const evalDay = evaluateEmployeeDayAttendance({
        employee: emp,
        date: selectedDate,
        today,
        currentTimeIST: nowTime,
        attendanceEnabledDate: portalSettings.attendanceEnabledDate,
        record: rec,
        requests,
        holidayLists: holidays,
        policyVersions: policies,
      });
      return { emp, evalDay };
    });
  }, [employees, records, selectedDate, today, portalSettings.attendanceEnabledDate, requests, holidays, policies]);

  const counts = useMemo(() => {
    const c = { present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0 };
    for (const row of dailyRows) {
      if (row.evalDay.status === 'present') c.present += 1;
      else if (row.evalDay.status === 'late') c.late += 1;
      else if (row.evalDay.status === 'half_day') c.half_day += 1;
      else if (row.evalDay.status === 'absent') c.absent += 1;
      else if (row.evalDay.status === 'on_leave') c.on_leave += 1;
    }
    return c;
  }, [dailyRows]);

  const pendingCorrections = corrections.filter((c) => c.status === 'pending');

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideEmp) return;
    if (!overrideReason.trim()) {
      showToast('A reason is required for manual overrides.', 'error');
      return;
    }
    setSaving(true);
    try {
      const existing = records.find((r) => r.employeeId === overrideEmp.id && r.date === selectedDate);
      const saved: AttendanceRecord = {
        id: existing?.id ?? createId('attrec'),
        employeeId: overrideEmp.id,
        date: selectedDate,
        signInTime: existing?.signInTime,
        signOutTime: existing?.signOutTime,
        manualOverrideStatus: overrideStatus,
        manualReason: overrideReason.trim(),
        updatedById: user.id,
        updatedAt: getNowISTIso(),
      };
      await repos.attendance.saveRecord(saved);
      await repos.audit.append({
        id: createId('aud'),
        actorId: user.id,
        actorName: user.name,
        action: 'attendance.override',
        entityType: 'attendance',
        entityId: `${overrideEmp.id}:${selectedDate}`,
        summary: `${user.name} set ${overrideEmp.name} to ${overrideStatus} on ${selectedDate} (${overrideReason.trim()}).`,
        oldValue: existing?.manualOverrideStatus ?? null,
        newValue: { status: overrideStatus, reason: overrideReason.trim() },
        timestamp: saved.updatedAt,
      });
      setOverrideEmp(null);
      setOverrideReason('');
      bumpData();
      showToast(`Updated ${overrideEmp.name}'s attendance.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save override.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDecideCorrection = async (corr: AttendanceCorrectionRequest, decision: 'approved' | 'rejected') => {
    setSaving(true);
    try {
      const now = getNowISTIso();
      await repos.attendance.saveCorrection({
        ...corr,
        status: decision,
        decidedById: user.id,
        decidedAt: now,
      });
      if (decision === 'approved') {
        const existing = records.find((r) => r.employeeId === corr.employeeId && r.date === corr.date);
        await repos.attendance.saveRecord({
          id: existing?.id ?? createId('attrec'),
          employeeId: corr.employeeId,
          date: corr.date,
          signInTime: corr.requestedSignIn,
          signOutTime: corr.requestedSignOut,
          note: `Correction approved by ${user.name}`,
          updatedById: user.id,
          updatedAt: now,
        });
      }
      bumpData();
      showToast(`Correction ${decision}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await repos.attendance.savePolicy(user.id, {
        effectiveDate: today,
        startTime: polStart,
        endTime: polEnd,
        lateGraceMinutes: Number(polGrace) || 0,
        halfDayHours: Number(polHalf) || 4,
        updatedAt: getNowISTIso(),
        updatedById: user.id,
      });
      bumpData();
      showToast('Attendance rules updated from today onward.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save policy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Employee', 'Department', 'Date', 'Status', 'Sign In', 'Sign Out', 'Hours', 'Override Reason'];
    const data = dailyRows.map(({ emp, evalDay }) => [
      emp.name,
      emp.department,
      selectedDate,
      evalDay.label,
      evalDay.signInTime ?? '',
      evalDay.signOutTime ?? '',
      evalDay.hoursWorked !== null ? evalDay.hoursWorked.toFixed(2) : '',
      evalDay.record?.manualReason ?? '',
    ]);
    downloadTextFile(`avanzar-attendance-${selectedDate}.csv`, toCsv(headers, data));
    showToast(`Exported attendance for ${selectedDate}.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team attendance"
        subtitle="Who is in today, sign-in times, corrections and rules."
        action={
          <Button variant="secondary" onClick={handleExportCsv}>
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
        }
      />

      <Tabs
        tabs={[
          { id: 'daily', label: 'Daily board' },
          { id: 'corrections', label: 'Corrections', badge: pendingCorrections.length },
          { id: 'settings', label: 'Rules' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : tab === 'daily' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-48">
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-48"
              aria-label="Select date"
            />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <KpiCard label="Present" value={counts.present} tone="green" icon={<Check className="w-[18px] h-[18px]" />} />
            <KpiCard label="Late" value={counts.late} tone="amber" icon={<Clock className="w-[18px] h-[18px]" />} />
            <KpiCard label="Half day" value={counts.half_day} tone="teal" icon={<Check className="w-[18px] h-[18px]" />} />
            <KpiCard label="Absent" value={counts.absent} tone="red" icon={<X className="w-[18px] h-[18px]" />} />
            <KpiCard label="On leave" value={counts.on_leave} tone="brand" icon={<Check className="w-[18px] h-[18px]" />} />
          </div>

          <Card padding={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Team member</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Sign in</th>
                    <th className="px-4 py-3 font-medium">Sign out</th>
                    <th className="px-4 py-3 font-medium text-right">Hours</th>
                    <th className="px-5 py-3 font-medium text-right">Override</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDF7]">
                  {dailyRows.map(({ emp, evalDay }) => (
                    <tr key={emp.id} className="hover:bg-[#FAF9FD]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="sm" />
                          <div>
                            <p className="font-semibold text-[#1B1530]">{emp.name}</p>
                            <p className="text-[12px] text-[#5F5875]">{emp.department}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <AttendanceStatusBadge status={evalDay.status} label={evalDay.label} />
                        {evalDay.record?.manualReason ? (
                          <span className="block text-[11px] text-[#5F5875] mt-0.5">{evalDay.record.manualReason}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#5F5875]">{evalDay.signInTime ?? '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-[#5F5875]">{evalDay.signOutTime ?? '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-right text-[#1B1530]">
                        {evalDay.hoursWorked !== null ? `${evalDay.hoursWorked.toFixed(1)} h` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setOverrideEmp(emp);
                            setOverrideReason(evalDay.record?.manualReason ?? '');
                          }}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : tab === 'corrections' ? (
        <Card padding={false}>
          {corrections.length === 0 ? (
            <EmptyState title="No correction requests" description="Attendance corrections submitted by employees appear here." />
          ) : (
            <ul className="divide-y divide-[#F0EDF7]">
              {corrections.map((corr) => {
                const emp = empMap.get(corr.employeeId);
                return (
                  <li key={corr.id} className="p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-[14px] font-semibold text-[#1B1530]">
                        {emp?.name ?? 'Employee'} · <span className="tabular-nums">{formatShortDate(corr.date)}</span>
                      </p>
                      <p className="text-[13px] text-[#5F5875] tabular-nums">
                        Requested: <strong>{corr.requestedSignIn}</strong> – <strong>{corr.requestedSignOut}</strong> · {corr.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {corr.status === 'pending' ? (
                        <>
                          <Button variant="danger" size="sm" loading={saving} onClick={() => handleDecideCorrection(corr, 'rejected')}>
                            Reject
                          </Button>
                          <Button variant="success" size="sm" loading={saving} onClick={() => handleDecideCorrection(corr, 'approved')}>
                            Approve
                          </Button>
                        </>
                      ) : (
                        <StatusLabel status={corr.status} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        <Card className="max-w-xl space-y-4">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[#1B1530]">
            <Settings2 className="w-4 h-4 text-[#6D1ECC]" />
            Shift &amp; attendance rules
          </div>
          <AlertBox tone="info">
            Changes apply from today ({formatShortDate(today)}) onward and never alter past days.
          </AlertBox>
          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Shift start (IST)" htmlFor="pol-start">
                <Input id="pol-start" type="time" value={polStart} onChange={(e) => setPolStart(e.target.value)} />
              </Field>
              <Field label="Shift end (IST)" htmlFor="pol-end">
                <Input id="pol-end" type="time" value={polEnd} onChange={(e) => setPolEnd(e.target.value)} />
              </Field>
              <Field label="Late grace (minutes)" htmlFor="pol-grace">
                <Input id="pol-grace" type="number" min="0" max="120" value={polGrace} onChange={(e) => setPolGrace(e.target.value)} />
              </Field>
              <Field label="Half-day threshold (hrs)" htmlFor="pol-half">
                <Input id="pol-half" type="number" step="0.5" min="1" max="8" value={polHalf} onChange={(e) => setPolHalf(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" loading={saving}>Save attendance rules</Button>
          </form>
        </Card>
      )}

      <Modal
        open={Boolean(overrideEmp)}
        title={`Override attendance — ${overrideEmp?.name ?? ''}`}
        onClose={() => setOverrideEmp(null)}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOverrideEmp(null)}>Cancel</Button>
            <Button type="submit" form="override-form" loading={saving}>Save override</Button>
          </>
        }
      >
        <form id="override-form" onSubmit={handleSaveOverride} className="space-y-4">
          <Field label="Status" htmlFor="ov-status">
            <Select
              id="ov-status"
              value={overrideStatus}
              onChange={(e) => setOverrideStatus(e.target.value as 'present' | 'late' | 'half_day' | 'absent')}
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="half_day">Half day</option>
              <option value="absent">Absent</option>
            </Select>
          </Field>
          <Field label="Reason (required & audited)" htmlFor="ov-reason" required>
            <Textarea id="ov-reason" rows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
