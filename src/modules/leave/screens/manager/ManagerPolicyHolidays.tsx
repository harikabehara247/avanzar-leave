import React, { useEffect, useState } from 'react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatMonthLabel,
  getTodayIST,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import {
  AlertBox,
  Button,
  Card,
  Field,
  Input,
  LoadingSkeleton,
  PageHeader,
  SectionTitle,
  Textarea,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import {
  savePolicyFromCurrentMonth,
} from '../../data/leaveService.ts';
import { getEffectivePolicy } from '../../rules/balanceEngine.ts';
import { ManagerHolidayCalendar } from './ManagerHolidayCalendar.tsx';
import type { HolidayListYear, LeavePolicyVersion, LeaveTypeConfig } from '../../types.ts';

export function ManagerPolicyHolidays() {
  const { user, portalSettings, leaveTypeConfigs, refreshSettings, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const currentMonth = toMonthKey(today);
  const currentYear = Number(today.slice(0, 4));

  const [loading, setLoading] = useState(true);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);

  const [monthlyCredit, setMonthlyCredit] = useState('1');
  const [carryForwardLimit, setCarryForwardLimit] = useState('12');
  const [joiningCutoffFull, setJoiningCutoffFull] = useState('10');
  const [joiningCutoffHalf, setJoiningCutoffHalf] = useState('20');
  const [optionalHolidayLimit, setOptionalHolidayLimit] = useState('2');
  const [policyError, setPolicyError] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [welcomeDraft, setWelcomeDraft] = useState(portalSettings.employeeWelcomeMessage ?? '');
  const [savingWelcome, setSavingWelcome] = useState(false);
  const [typeDrafts, setTypeDrafts] = useState<LeaveTypeConfig[]>(leaveTypeConfigs);
  const [savingTypes, setSavingTypes] = useState(false);

  useEffect(() => {
    setWelcomeDraft(portalSettings.employeeWelcomeMessage ?? '');
  }, [portalSettings.employeeWelcomeMessage]);

  useEffect(() => {
    setTypeDrafts(leaveTypeConfigs);
  }, [leaveTypeConfigs]);

  useEffect(() => {
    let active = true;
    Promise.all([repos.leave.getPolicyVersions(), repos.leave.getHolidayLists()]).then(
      ([pols, hols]) => {
        if (!active) return;
        setPolicyVersions(pols);
        setHolidayLists(hols);
        const eff = getEffectivePolicy(pols, currentMonth);
        setMonthlyCredit(String(eff.monthlyCredit));
        setCarryForwardLimit(String(eff.carryForwardLimit));
        setJoiningCutoffFull(String(eff.joiningCutoffFull));
        setJoiningCutoffHalf(String(eff.joiningCutoffHalf));
        setOptionalHolidayLimit(String(eff.optionalHolidayLimit));
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [dataVersion, currentMonth]);

  const missingNextYear = !holidayLists.some((l) => l.year === currentYear + 1 && l.holidays.length > 0);
  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyError('');
    setSavingPolicy(true);
    try {
      await savePolicyFromCurrentMonth({
        actor: user,
        monthlyCredit: Number(monthlyCredit),
        carryForwardLimit: Number(carryForwardLimit),
        joiningCutoffFull: Number(joiningCutoffFull),
        joiningCutoffHalf: Number(joiningCutoffHalf),
        optionalHolidayLimit: Number(optionalHolidayLimit),
      });
      bumpData();
      showToast(`Policy updated effective ${formatMonthLabel(currentMonth)}. Past months are unchanged.`);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : 'Unable to save policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveWelcome = async () => {
    setSavingWelcome(true);
    try {
      await repos.settings.setWelcomeMessage(user.id, welcomeDraft);
      await refreshSettings();
      bumpData();
      showToast('Employee welcome message saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save welcome message.', 'error');
    } finally {
      setSavingWelcome(false);
    }
  };

  const handleSaveLeaveTypes = async () => {
    setSavingTypes(true);
    try {
      await repos.leave.saveLeaveTypeConfigs(user.id, typeDrafts);
      await refreshSettings();
      bumpData();
      showToast('Leave types and letter templates updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save leave types.', 'error');
    } finally {
      setSavingTypes(false);
    }
  };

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
        subtitle={`Policy changes apply from ${formatMonthLabel(currentMonth)} onward and never change past months.`}
      />

      {missingNextYear ? (
        <AlertBox tone="warning" title={`${currentYear + 1} holiday list is missing`}>
          Select {currentYear + 1} and add or import the mandatory and optional holiday lists below. Until then, leave requests in {currentYear + 1} warn employees that working-day counts may change.
        </AlertBox>
      ) : null}

      <ManagerHolidayCalendar lists={holidayLists} />

      {/* Policy Settings */}
      <Card>
        <SectionTitle>Leave policy settings</SectionTitle>
        {policyError ? (
          <div className="mb-4">
            <AlertBox tone="error">{policyError}</AlertBox>
          </div>
        ) : null}
        <form onSubmit={handleSavePolicy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Monthly leave credit" htmlFor="pol-credit" hint="Credited on the 1st of each month">
              <Input
                id="pol-credit"
                type="number"
                step="0.5"
                min="0.5"
                value={monthlyCredit}
                onChange={(e) => setMonthlyCredit(e.target.value)}
              />
            </Field>
            <Field label="Carry-forward limit" htmlFor="pol-cap" hint="Credits above this expire">
              <Input
                id="pol-cap"
                type="number"
                step="0.5"
                min="1"
                value={carryForwardLimit}
                onChange={(e) => setCarryForwardLimit(e.target.value)}
              />
            </Field>
            <Field label="Optional holidays per year" htmlFor="pol-opt">
              <Input
                id="pol-opt"
                type="number"
                min="0"
                max="10"
                value={optionalHolidayLimit}
                onChange={(e) => setOptionalHolidayLimit(e.target.value)}
              />
            </Field>
            <Field label="Full-credit joining cut-off day" htmlFor="pol-cut1" hint="Day 1 to this day gets full credit">
              <Input
                id="pol-cut1"
                type="number"
                min="1"
                max="28"
                value={joiningCutoffFull}
                onChange={(e) => setJoiningCutoffFull(e.target.value)}
              />
            </Field>
            <Field label="Half-credit joining cut-off day" htmlFor="pol-cut2" hint="Later than this day gets 0 credit">
              <Input
                id="pol-cut2"
                type="number"
                min="2"
                max="31"
                value={joiningCutoffHalf}
                onChange={(e) => setJoiningCutoffHalf(e.target.value)}
              />
            </Field>
          </div>
          <div className="pt-2">
            <Button type="submit" loading={savingPolicy}>
              Save policy from {formatMonthLabel(currentMonth)}
            </Button>
          </div>
        </form>
        <p className="mt-4 text-xs text-[#5F5875]">
          Active policy versions: {policyVersions.map((v) => `${formatMonthLabel(v.effectiveMonth)} (limit ${v.carryForwardLimit}, cut-offs ${v.joiningCutoffFull}/${v.joiningCutoffHalf})`).join(' · ')}
        </p>
      </Card>

      {/* Welcome message */}
      <Card className="space-y-4">
        <SectionTitle subtitle="Shown on the employee home greeting banner.">Employee welcome message</SectionTitle>
        <div className="flex flex-col sm:flex-row gap-3">
          <Input
            value={welcomeDraft}
            onChange={(e) => setWelcomeDraft(e.target.value)}
            placeholder="Write a short greeting line for employees…"
            aria-label="Employee welcome message"
          />
          <Button onClick={handleSaveWelcome} loading={savingWelcome} className="shrink-0">
            Save message
          </Button>
        </div>
      </Card>

      {/* Editable Leave Types & Templates */}
      <Card className="space-y-4">
        <SectionTitle
          subtitle="Rename leave types, adjust colors, and customize default letter templates."
          action={
            <Button size="sm" onClick={handleSaveLeaveTypes} loading={savingTypes}>
              Save leave types
            </Button>
          }
        >
          Leave types &amp; letter templates
        </SectionTitle>
        <div className="space-y-4">
          {typeDrafts.map((cfg, idx) => (
            <div key={cfg.id} className="p-4 rounded-[12px] border border-[#E8E5F0] bg-[#FAF9FD] space-y-3">
              <div className="grid sm:grid-cols-4 gap-3 items-end">
                <Field label="Label" htmlFor={`lt-label-${cfg.id}`}>
                  <Input
                    id={`lt-label-${cfg.id}`}
                    value={cfg.label}
                    onChange={(e) =>
                      setTypeDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                      )
                    }
                  />
                </Field>
                <Field label="Text color" htmlFor={`lt-fg-${cfg.id}`}>
                  <Input
                    id={`lt-fg-${cfg.id}`}
                    value={cfg.textColor}
                    onChange={(e) =>
                      setTypeDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, textColor: e.target.value } : item)),
                      )
                    }
                  />
                </Field>
                <Field label="Background color" htmlFor={`lt-bg-${cfg.id}`}>
                  <Input
                    id={`lt-bg-${cfg.id}`}
                    value={cfg.bgColor}
                    onChange={(e) =>
                      setTypeDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, bgColor: e.target.value } : item)),
                      )
                    }
                  />
                </Field>
                <label className="inline-flex items-center gap-2 text-[13px] text-[#1B1530] h-10 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.usesBalance}
                    onChange={(e) =>
                      setTypeDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, usesBalance: e.target.checked } : item)),
                      )
                    }
                    className="w-4 h-4 accent-[#6D1ECC]"
                  />
                  Deducts balance
                </label>
              </div>
              <Field label="Default letter subject" htmlFor={`lt-subj-${cfg.id}`}>
                <Input
                  id={`lt-subj-${cfg.id}`}
                  value={cfg.letterSubjectTemplate}
                  onChange={(e) =>
                    setTypeDrafts((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, letterSubjectTemplate: e.target.value } : item)),
                    )
                  }
                />
              </Field>
              <Field label="Default letter body" htmlFor={`lt-body-${cfg.id}`}>
                <Textarea
                  id={`lt-body-${cfg.id}`}
                  rows={2}
                  value={cfg.letterBodyTemplate}
                  onChange={(e) =>
                    setTypeDrafts((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, letterBodyTemplate: e.target.value } : item)),
                    )
                  }
                />
              </Field>
            </div>
          ))}
        </div>
      </Card>

    </div>
  );
}
