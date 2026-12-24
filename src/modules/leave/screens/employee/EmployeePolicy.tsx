import { useEffect, useState } from 'react';
import { useApp } from '../../../../app/AppContext.tsx';
import { formatDayMonthWeekday, getTodayIST, toMonthKey } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import {
  AlertBox,
  Card,
  LoadingSkeleton,
  PageHeader,
  SectionTitle,
} from '../../../../ui/components.tsx';
import { getEffectivePolicy } from '../../rules/balanceEngine.ts';
import type { HolidayListYear, LeavePolicyVersion } from '../../types.ts';

export function EmployeePolicy() {
  const { dataVersion } = useApp();
  const today = getTodayIST();
  const currentYear = Number(today.slice(0, 4));
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([repos.leave.getHolidayLists(), repos.leave.getPolicyVersions()]).then(
      ([hols, pols]) => {
        if (!active) return;
        setHolidayLists(hols);
        setPolicyVersions(pols);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [dataVersion]);

  const policy = getEffectivePolicy(policyVersions, toMonthKey(today));
  const hasNextYear = holidayLists.some((l) => l.year === currentYear + 1 && l.holidays.length > 0);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Policy and holidays" />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Policy and holidays"
        subtitle="Current leave rules and published company holiday lists"
      />

      {!hasNextYear ? (
        <AlertBox tone="warning" title={`${currentYear + 1} holiday list not yet published`}>
          Requests dated in {currentYear + 1} will show a notice that working-day counts may change once holidays are published.
        </AlertBox>
      ) : null}

      <Card>
        <SectionTitle>Leave policy summary</SectionTitle>
        <ul className="space-y-3 text-sm text-[#353042] leading-relaxed">
          <li>
            <span className="font-semibold text-[#1B1530]">Monthly credit:</span> {policy.monthlyCredit}{' '}
            {policy.monthlyCredit === 1 ? 'leave' : 'leaves'} on the 1st of every month ({policy.monthlyCredit * 12} per year). Casual, sick, and paid leave share one balance.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Joining month credit:</span> Join on day 1–{policy.joiningCutoffFull} for {policy.monthlyCredit}; day {policy.joiningCutoffFull + 1}–{policy.joiningCutoffHalf} for {policy.monthlyCredit / 2}; after day {policy.joiningCutoffHalf} for 0.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Carry-forward limit:</span> Unused leave carries forward up to {policy.carryForwardLimit} days. Credits above {policy.carryForwardLimit} expire.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Working days:</span> Monday to Friday plus the 1st, 3rd, and 5th Saturdays. Sundays, 2nd and 4th Saturdays, and mandatory holidays never count as leave.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Optional holidays:</span> Choose up to {policy.optionalHolidayLimit} optional holidays per calendar year (subject to approval). They do not reduce your leave balance. Optional holidays falling on an already-off day cannot be chosen.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Half-day leave:</span> One date only (0.5 day). First half and second half on the same date can be submitted separately.
          </li>
          <li>
            <span className="font-semibold text-[#171520]">Over balance:</span> Allowed when necessary, flagged to both employee and manager. Balance stops at 0 and extra days are not deducted from future credits.
          </li>
        </ul>
      </Card>

      {holidayLists.map((list) => {
        const mandatory = list.holidays.filter((h) => h.kind === 'mandatory');
        const optional = list.holidays.filter((h) => h.kind === 'optional');
        return (
          <div key={list.year} className="grid gap-6 lg:grid-cols-2">
            <Card>
              <SectionTitle>{list.year} mandatory holidays ({mandatory.length})</SectionTitle>
              <ul className="divide-y divide-[#F0EEF5] text-sm">
                {mandatory.map((h) => (
                  <li key={h.id} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="font-medium text-[#171520]">{h.name}</span>
                    <span className="text-[#1D4ED8] tabular-nums whitespace-nowrap">
                      {formatDayMonthWeekday(h.date)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <SectionTitle>{list.year} optional holidays ({optional.length})</SectionTitle>
              <ul className="divide-y divide-[#F0EEF5] text-sm">
                {optional.map((h) => (
                  <li key={h.id} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="font-medium text-[#171520]">{h.name}</span>
                    <span className="text-[#5A5568] tabular-nums whitespace-nowrap">
                      {formatDayMonthWeekday(h.date)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      })}
    </div>
  );
}
