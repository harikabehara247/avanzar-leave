import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Upload } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { parseCsvRows } from '../../../../core/csvUtils.ts';
import {
  formatDayMonthWeekday,
  formatMonthLabel,
  getTodayIST,
  isValidDateStr,
  toMonthKey,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { createId } from '../../../../core/storage.ts';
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
  saveHolidayYearPreservingPast,
  savePolicyFromCurrentMonth,
} from '../../data/leaveService.ts';
import { getEffectivePolicy } from '../../rules/balanceEngine.ts';
import type { HolidayItem, HolidayListYear, LeavePolicyVersion, LeaveTypeConfig } from '../../types.ts';

function parseHolidayLines(text: string, kind: 'mandatory' | 'optional', year: number): {
  items: HolidayItem[];
  errors: string[];
} {
  if (!text.trim()) return { items: [], errors: [] };
  const rows = parseCsvRows(text);
  const items: HolidayItem[] = [];
  const errors: string[] = [];

  rows.forEach((cols, i) => {
    const lineNo = i + 1;
    const date = (cols[0] ?? '').trim();
    const name = cols.slice(1).join(',').trim();
    if (date.toLowerCase() === 'date') return; // skip header
    if (!isValidDateStr(date)) {
      errors.push(`Line ${lineNo}: "${date}" is not a valid YYYY-MM-DD date.`);
      return;
    }
    if (!date.startsWith(`${year}-`)) {
      errors.push(`Line ${lineNo}: ${date} does not match selected year ${year}.`);
      return;
    }
    if (!name) {
      errors.push(`Line ${lineNo}: Missing holiday name.`);
      return;
    }
    items.push({ id: createId('hol'), date, name, kind });
  });

  return { items, errors };
}

export function ManagerPolicyHolidays() {
  const { user, portalSettings, leaveTypeConfigs, refreshSettings, dataVersion, bumpData } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();
  const currentMonth = toMonthKey(today);
  const currentMonthStart = `${currentMonth}-01`;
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

  const [selectedYear, setSelectedYear] = useState(currentYear + 1);
  const [mandatoryText, setMandatoryText] = useState('');
  const [optionalText, setOptionalText] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [savingHolidays, setSavingHolidays] = useState(false);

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
    setLoading(true);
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
  const existingYearList = holidayLists.find((l) => l.year === selectedYear);

  const parsedPreview = useMemo(() => {
    const m = parseHolidayLines(mandatoryText, 'mandatory', selectedYear);
    const o = parseHolidayLines(optionalText, 'optional', selectedYear);
    const lockedCount = (existingYearList?.holidays ?? []).filter((h) => h.date < currentMonthStart).length;
    return {
      mandatory: m.items,
      optional: o.items,
      errors: [...m.errors, ...o.errors],
      lockedCount,
    };
  }, [mandatoryText, optionalText, selectedYear, existingYearList, currentMonthStart]);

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

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>, target: 'mandatory' | 'optional') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      if (target === 'mandatory') setMandatoryText(content);
      else setOptionalText(content);
      setShowPreview(true);
    };
    reader.readAsText(file);
  };

  const handleSaveHolidays = async () => {
    if (parsedPreview.errors.length > 0) return;
    setSavingHolidays(true);
    try {
      await saveHolidayYearPreservingPast({
        actor: user,
        year: selectedYear,
        holidays: [...parsedPreview.mandatory, ...parsedPreview.optional],
      });
      bumpData();
      setShowPreview(false);
      setMandatoryText('');
      setOptionalText('');
      showToast(`${selectedYear} holiday list saved. Holidays before ${formatMonthLabel(currentMonth)} stayed read-only.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save holiday list.', 'error');
    } finally {
      setSavingHolidays(false);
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
          Upload or paste the {currentYear + 1} mandatory and optional holiday lists below. Until then, leave requests in {currentYear + 1} warn employees that working-day counts may change.
        </AlertBox>
      ) : null}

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

      {/* Yearly Holiday Upload / Paste */}
      <Card className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <SectionTitle>Upload or paste yearly holidays</SectionTitle>
          <div className="w-32">
            <Input
              type="number"
              aria-label="Holiday year"
              min="2026"
              max="2035"
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value) || currentYear);
                setShowPreview(false);
              }}
            />
          </div>
        </div>

        <p className="text-xs text-[#5A5568]">
          Format: one holiday per line as <code className="font-mono text-[#171520]">YYYY-MM-DD,Holiday Name</code>. Holidays dated before {formatMonthLabel(currentMonth)} are locked read-only and never overwritten.
        </p>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="hol-mandatory" className="text-sm font-medium text-[#171520]">
                Mandatory holidays ({selectedYear})
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D1ECC] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload CSV
                <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => handleFile(e, 'mandatory')} />
              </label>
            </div>
            <Textarea
              id="hol-mandatory"
              rows={5}
              className="font-mono text-xs"
              value={mandatoryText}
              onChange={(e) => setMandatoryText(e.target.value)}
              placeholder={`${selectedYear}-01-01,New Year\n${selectedYear}-01-26,Republic Day`}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="hol-optional" className="text-sm font-medium text-[#171520]">
                Optional holidays ({selectedYear})
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D1ECC] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Upload CSV
                <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => handleFile(e, 'optional')} />
              </label>
            </div>
            <Textarea
              id="hol-optional"
              rows={5}
              className="font-mono text-xs"
              value={optionalText}
              onChange={(e) => setOptionalText(e.target.value)}
              placeholder={`${selectedYear}-01-14,Pongal / Makar Sankranti`}
            />
          </div>
        </div>

        <Button
          variant="secondary"
          disabled={!mandatoryText.trim() && !optionalText.trim()}
          onClick={() => setShowPreview(true)}
        >
          Preview holiday list
        </Button>

        {showPreview ? (
          <div className="border-t border-[#E5E3EC] pt-5 space-y-4">
            {parsedPreview.errors.length > 0 ? (
              <AlertBox tone="error" title="Fix these lines before saving">
                <ul className="space-y-1 text-xs">
                  {parsedPreview.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </AlertBox>
            ) : (
              <AlertBox tone="success" title="Preview ready">
                {parsedPreview.mandatory.length} mandatory and {parsedPreview.optional.length} optional holidays parsed for {selectedYear}.
                {parsedPreview.lockedCount > 0 ? ` ${parsedPreview.lockedCount} past-month holidays will be preserved read-only.` : ''}
              </AlertBox>
            )}
            <Button
              loading={savingHolidays}
              disabled={parsedPreview.errors.length > 0}
              onClick={handleSaveHolidays}
            >
              Save {selectedYear} holiday list
            </Button>
          </div>
        ) : null}
      </Card>

      {/* Existing Published Lists */}
      {holidayLists.map((list) => (
        <div key={list.year} className="grid gap-6 lg:grid-cols-2">
          <Card>
            <SectionTitle>{list.year} mandatory holidays</SectionTitle>
            <ul className="divide-y divide-[#F0EEF5] text-sm">
              {list.holidays
                .filter((h) => h.kind === 'mandatory')
                .map((h) => {
                  const locked = h.date < currentMonthStart;
                  return (
                    <li key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-medium text-[#171520] flex items-center gap-1.5">
                        {h.name}
                        {locked ? (
                          <Lock className="w-3.5 h-3.5 text-[#847E96]" aria-label="Read-only past holiday" />
                        ) : null}
                      </span>
                      <span className="text-[#1D4ED8] tabular-nums whitespace-nowrap">
                        {formatDayMonthWeekday(h.date)}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Card>

          <Card>
            <SectionTitle>{list.year} optional holidays</SectionTitle>
            <ul className="divide-y divide-[#F0EEF5] text-sm">
              {list.holidays
                .filter((h) => h.kind === 'optional')
                .map((h) => {
                  const locked = h.date < currentMonthStart;
                  return (
                    <li key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="font-medium text-[#171520] flex items-center gap-1.5">
                        {h.name}
                        {locked ? (
                          <Lock className="w-3.5 h-3.5 text-[#847E96]" aria-label="Read-only past holiday" />
                        ) : null}
                      </span>
                      <span className="text-[#5A5568] tabular-nums whitespace-nowrap">
                        {formatDayMonthWeekday(h.date)}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Card>
        </div>
      ))}
    </div>
  );
}
