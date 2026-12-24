import { useEffect, useState } from 'react';
import { Clock, LogIn, LogOut } from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import {
  calcHoursBetween,
  getCurrentTimeIST,
  getNowISTIso,
  getTodayIST,
} from '../../core/dateUtils.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type { AttendancePolicyVersion, AttendanceRecord } from '../../core/types.ts';
import { AttendanceStatusBadge, Button, Card } from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';
import { isSignInLate } from './attendanceRules.ts';

export function AttendanceClockCard({ onChanged }: { onChanged?: () => void }) {
  const { user, bumpData, dataVersion } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [nowTime, setNowTime] = useState(getCurrentTimeIST());
  const [record, setRecord] = useState<AttendanceRecord | null>(null);
  const [policy, setPolicy] = useState<AttendancePolicyVersion | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowTime(getCurrentTimeIST()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.attendance.getRecords(user.id),
      repos.attendance.getPolicies(),
    ]).then(([recs, pols]) => {
      if (!active) return;
      setRecord(recs.find((r) => r.employeeId === user.id && r.date === today) ?? null);
      const sorted = [...pols].sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1));
      setPolicy(sorted[0] ?? null);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [user.id, today, dataVersion]);

  const handleSignIn = async () => {
    if (record?.signInTime) return; // prevent double sign-in
    setBusy(true);
    try {
      const current = getCurrentTimeIST();
      const now = getNowISTIso();
      const saved: AttendanceRecord = {
        id: record?.id ?? createId('attrec'),
        employeeId: user.id,
        date: today,
        signInTime: current,
        updatedAt: now,
      };
      await repos.attendance.saveRecord(saved);
      setRecord(saved);
      bumpData();
      onChanged?.();
      showToast(`Signed in at ${current} IST.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to sign in.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!record?.signInTime || record.signOutTime) return;
    setBusy(true);
    try {
      const current = getCurrentTimeIST();
      const saved: AttendanceRecord = {
        ...record,
        signOutTime: current,
        updatedAt: getNowISTIso(),
      };
      await repos.attendance.saveRecord(saved);
      setRecord(saved);
      bumpData();
      onChanged?.();
      showToast(`Signed out at ${current} IST.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to sign out.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const isSignedIn = Boolean(record?.signInTime && !record?.signOutTime);
  const isCompleted = Boolean(record?.signInTime && record?.signOutTime);
  const late = record?.signInTime && policy ? isSignInLate(record.signInTime, policy) : false;
  const hours = record?.signInTime
    ? calcHoursBetween(record.signInTime, record.signOutTime ?? nowTime)
    : 0;

  return (
    <Card className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-[10px] bg-[#DCFCE7] text-[#166534] flex items-center justify-center shrink-0">
          <Clock className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#1B1530]">Today’s attendance</h2>
            {isCompleted ? (
              <AttendanceStatusBadge status={late ? 'late' : 'present'} label={late ? 'Late · Signed out' : 'Signed out'} />
            ) : isSignedIn ? (
              <AttendanceStatusBadge status={late ? 'late' : 'present'} label={late ? 'Late · Signed in' : 'Signed in'} />
            ) : (
              <AttendanceStatusBadge status="not_signed_in" />
            )}
          </div>
          <p className="mt-1 text-[13px] text-[#5F5875] tabular-nums">
            {record?.signInTime ? (
              <>
                In: <strong className="text-[#1B1530]">{record.signInTime}</strong>
                {record.signOutTime ? (
                  <>
                    {' '}· Out: <strong className="text-[#1B1530]">{record.signOutTime}</strong>
                  </>
                ) : null}
                {' '}· Worked: <strong className="text-[#1B1530]">{hours.toFixed(1)} hrs</strong>
              </>
            ) : (
              <>Current time: <strong className="text-[#1B1530]">{nowTime} IST</strong> · Shift starts {policy?.startTime ?? '10:00'}</>
            )}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {!record?.signInTime ? (
          <Button variant="success" onClick={handleSignIn} loading={busy}>
            <LogIn className="w-4 h-4" />
            Sign in
          </Button>
        ) : !record.signOutTime ? (
          <Button variant="secondary" onClick={handleSignOut} loading={busy}>
            <LogOut className="w-4 h-4" />
            Sign out
          </Button>
        ) : (
          <span className="text-[12px] font-medium text-[#166534]">Recorded for today</span>
        )}
      </div>
    </Card>
  );
}
