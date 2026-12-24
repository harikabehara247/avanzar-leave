import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Eye, FileUp, Paperclip, Send, X } from 'lucide-react';
import { useApp } from '../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDaysUnit,
  formatShortDate,
  getTodayIST,
} from '../../../core/dateUtils.ts';
import { formatBytes, saveFileToIdb } from '../../../core/indexedDb.ts';
import { repos } from '../../../core/localStorageRepos.ts';
import { createId } from '../../../core/storage.ts';
import {
  AlertBox,
  Button,
  Drawer,
  Field,
  Input,
  Select,
  Textarea,
} from '../../../ui/components.tsx';
import { useToast } from '../../../ui/ToastProvider.tsx';
import { getLeaveTypeConfig, submitLeaveRequest } from '../data/leaveService.ts';
import { validateLeaveRequest } from '../rules/validation.ts';
import { buildHolidayMaps } from '../rules/workingDays.ts';
import type {
  HolidayListYear,
  LeaveAttachmentMeta,
  LeaveDuration,
  LeavePolicyVersion,
  LeaveRequest,
  LeaveType,
  MonthConfirmation,
  OpeningBalanceEntry,
} from '../types.ts';

function applyTemplate(tpl: string, dates: string): string {
  return tpl.replaceAll('{{dates}}', dates);
}

export function ApplyLeaveDrawer() {
  const {
    user,
    leaveTypeConfigs,
    applyLeaveState,
    closeApplyLeave,
    bumpData,
    dataVersion,
  } = useApp();
  const { showToast } = useToast();

  const today = getTodayIST();
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [type, setType] = useState<LeaveType>('casual');
  const [duration, setDuration] = useState<LeaveDuration>('full');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [subject, setSubject] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [subjectEdited, setSubjectEdited] = useState(false);
  const [bodyEdited, setBodyEdited] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [existingRequests, setExistingRequests] = useState<LeaveRequest[]>([]);
  const [holidayLists, setHolidayLists] = useState<HolidayListYear[]>([]);
  const [policyVersions, setPolicyVersions] = useState<LeavePolicyVersion[]>([]);
  const [openingBalances, setOpeningBalances] = useState<OpeningBalanceEntry[]>([]);
  const [confirmations, setConfirmations] = useState<MonthConfirmation[]>([]);

  useEffect(() => {
    if (!applyLeaveState.open) return;
    const init = applyLeaveState.initialDate ?? today;
    setStep('form');
    setStartDate(init);
    setEndDate(init);
    setType('casual');
    setDuration('full');
    setSubjectEdited(false);
    setBodyEdited(false);
    setAttachmentFile(null);
    setAttachmentError('');
    setSubmitError('');

    Promise.all([
      repos.leave.getRequests(user.id),
      repos.leave.getHolidayLists(),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(user.id),
      repos.leave.getConfirmations(user.id),
    ]).then(([reqs, hols, pols, ops, confs]) => {
      setExistingRequests(reqs);
      setHolidayLists(hols);
      setPolicyVersions(pols);
      setOpeningBalances(ops);
      setConfirmations(confs);
    });
  }, [applyLeaveState.open, applyLeaveState.initialDate, user.id, today, dataVersion]);

  const effectiveEnd = type === 'optional' || duration !== 'full' ? startDate : endDate;
  const rangeLabel = startDate ? formatDateRange(startDate, effectiveEnd) : 'selected dates';

  // Auto-populate template when type or dates change, unless user edited
  useEffect(() => {
    const cfg = getLeaveTypeConfig(leaveTypeConfigs, type);
    if (!subjectEdited) {
      setSubject(applyTemplate(cfg.letterSubjectTemplate, rangeLabel));
    }
    if (!bodyEdited) {
      setLetterBody(applyTemplate(cfg.letterBodyTemplate, rangeLabel));
    }
  }, [type, rangeLabel, leaveTypeConfigs, subjectEdited, bodyEdited]);

  const optionalChoices = useMemo(() => {
    const { mandatoryByDate, optionalByDate } = buildHolidayMaps(holidayLists);
    return Array.from(optionalByDate.values())
      .filter((h) => !mandatoryByDate.has(h.date))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }, [holidayLists]);

  const validation = useMemo(() => {
    if (!startDate || !effectiveEnd) return null;
    return validateLeaveRequest({
      employeeId: user.id,
      joiningDate: user.joiningDate,
      currentDate: today,
      type,
      duration: type === 'optional' ? 'full' : duration,
      startDate,
      endDate: effectiveEnd,
      existingRequests,
      holidayLists,
      policyVersions,
      openingBalances,
      confirmations,
    });
  }, [
    user.id,
    user.joiningDate,
    today,
    type,
    duration,
    startDate,
    effectiveEnd,
    existingRequests,
    holidayLists,
    policyVersions,
    openingBalances,
    confirmations,
  ]);

  const handleAttachment = (file: File | undefined) => {
    setAttachmentError('');
    if (!file) {
      setAttachmentFile(null);
      return;
    }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      setAttachmentError('Only PDF, JPG, or PNG files are allowed.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAttachmentError('Attachment must be 2 MB or smaller.');
      return;
    }
    setAttachmentFile(file);
  };

  const handleSubmit = async () => {
    if (!validation?.valid) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      let attachment: LeaveAttachmentMeta | undefined;
      if (attachmentFile) {
        const fileId = createId('att');
        await saveFileToIdb(fileId, attachmentFile);
        attachment = {
          id: fileId,
          fileName: attachmentFile.name,
          mimeType: attachmentFile.type,
          sizeBytes: attachmentFile.size,
        };
      }
      await submitLeaveRequest({
        actor: user,
        type,
        duration: type === 'optional' ? 'full' : duration,
        startDate,
        endDate: effectiveEnd,
        reason: subject.trim() || `${getLeaveTypeConfig(leaveTypeConfigs, type).label} leave`,
        letterSubject: subject.trim(),
        letterBody: letterBody.trim(),
        attachment,
      });
      bumpData();
      closeApplyLeave();
      showToast('Leave request sent for manager review.');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to send leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const cfg = getLeaveTypeConfig(leaveTypeConfigs, type);

  return (
    <Drawer
      open={applyLeaveState.open}
      title={step === 'preview' ? 'Preview leave request' : 'Apply for leave'}
      subtitle="Visible only to you and your manager."
      onClose={closeApplyLeave}
      footer={
        step === 'form' ? (
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" onClick={closeApplyLeave}>
              Cancel
            </Button>
            <Button
              onClick={() => setStep('preview')}
              disabled={!validation?.valid || Boolean(attachmentError)}
            >
              <Eye className="w-4 h-4" />
              Preview letter
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" onClick={() => setStep('form')} disabled={submitting}>
              Back to edit
            </Button>
            <Button onClick={handleSubmit} loading={submitting}>
              <Send className="w-4 h-4" />
              Send request
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-5">
        {submitError ? <AlertBox tone="error">{submitError}</AlertBox> : null}

        {step === 'form' ? (
          <>
            {/* Type cards */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-[#1B1530]">Leave type</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['casual', 'sick', 'paid', 'optional'] as LeaveType[]).map((t) => {
                  const tc = getLeaveTypeConfig(leaveTypeConfigs, t);
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setType(t);
                        setSubjectEdited(false);
                        setBodyEdited(false);
                        if (t === 'optional') {
                          setDuration('full');
                          if (optionalChoices.length > 0) {
                            setStartDate(optionalChoices[0].date);
                            setEndDate(optionalChoices[0].date);
                          }
                        }
                      }}
                      className={`px-3 py-2.5 rounded-[10px] border text-left portal-transition cursor-pointer ${
                        active
                          ? 'border-[#6D1ECC] bg-[#EDE9FE]/55 text-[#3C1B8A]'
                          : 'border-[#E8E5F0] bg-white text-[#1B1530] hover:border-[#CFC4E8]'
                      }`}
                    >
                      <span className="text-[13px] font-semibold block truncate">{tc.label}</span>
                      <span className="text-[11px] text-[#5F5875] block">
                        {tc.usesBalance ? 'Uses balance' : '2 / year'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {type === 'optional' ? (
              <Field label="Select optional holiday" htmlFor="opt-hol-select" required>
                <Select
                  id="opt-hol-select"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setEndDate(e.target.value);
                  }}
                >
                  {optionalChoices.map((h) => (
                    <option key={h.date} value={h.date}>
                      {formatShortDate(h.date)} — {h.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Field label="From" htmlFor="leave-start" required>
                    <Input
                      id="leave-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (duration !== 'full' || endDate < e.target.value) {
                          setEndDate(e.target.value);
                        }
                      }}
                    />
                  </Field>
                  <Field label="To" htmlFor="leave-end" required>
                    <Input
                      id="leave-end"
                      type="date"
                      min={startDate}
                      disabled={duration !== 'full'}
                      value={effectiveEnd}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Duration" htmlFor="leave-duration">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'full' as const, label: 'Full day' },
                      { id: 'first_half' as const, label: 'First half' },
                      { id: 'second_half' as const, label: 'Second half' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDuration(opt.id);
                          if (opt.id !== 'full') setEndDate(startDate);
                        }}
                        className={`h-9 px-2 rounded-[10px] border text-[13px] font-medium portal-transition cursor-pointer ${
                          duration === opt.id
                            ? 'border-[#6D1ECC] bg-[#EDE9FE]/55 text-[#3C1B8A]'
                            : 'border-[#E8E5F0] bg-white text-[#5F5875] hover:text-[#1B1530]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </Field>
              </>
            )}

            {/* Live Calculation Summary */}
            {validation ? (
              <div className="p-4 rounded-[12px] bg-[#F6F5FA] border border-[#E8E5F0] space-y-2.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-[#5F5875] flex items-center gap-1.5">
                    <CalendarDays className="w-4 h-4 text-[#6D1ECC]" />
                    Days counted
                  </span>
                  <span className="font-semibold text-[#1B1530] tabular-nums">
                    {type === 'optional' ? '1 optional holiday (0 from balance)' : formatDaysUnit(validation.countedDays)}
                  </span>
                </div>
                {type !== 'optional' ? (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#5F5875]">Balance after approval</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        validation.balanceAfterIfApproved < 0 ? 'text-[#991B1B]' : 'text-[#166534]'
                      }`}
                    >
                      {formatDaysUnit(Math.max(0, validation.balanceAfterIfApproved))}
                      {validation.overBalanceDays > 0
                        ? ` (${formatDaysUnit(validation.overBalanceDays)} over)`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#5F5875]">Optional holidays used</span>
                    <span className="font-semibold text-[#1B1530] tabular-nums">
                      {validation.optionalUsedThisYear} of {validation.optionalLimit}
                    </span>
                  </div>
                )}

                {validation.skippedDays.length > 0 ? (
                  <div className="pt-2 border-t border-[#E8E5F0] text-[12px] text-[#5F5875]">
                    <span className="font-medium text-[#1B1530]">Skipped ({validation.skippedDays.length}): </span>
                    {validation.skippedDays
                      .slice(0, 4)
                      .map((s) => `${formatShortDate(s.date)} (${s.reason})`)
                      .join(', ')}
                    {validation.skippedDays.length > 4 ? ` +${validation.skippedDays.length - 4} more` : ''}
                  </div>
                ) : null}
              </div>
            ) : null}

            {validation?.errors.map((err, i) => (
              <AlertBox key={i} tone="error">
                {err}
              </AlertBox>
            ))}
            {validation?.warnings.map((warn, i) => (
              <AlertBox key={i} tone="warning">
                {warn}
              </AlertBox>
            ))}

            {/* Editable Leave Letter */}
            <div className="pt-3 border-t border-[#E8E5F0] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-[#1B1530]">Leave letter</h3>
                <button
                  type="button"
                  onClick={() => {
                    setSubjectEdited(false);
                    setBodyEdited(false);
                    setSubject(applyTemplate(cfg.letterSubjectTemplate, rangeLabel));
                    setLetterBody(applyTemplate(cfg.letterBodyTemplate, rangeLabel));
                  }}
                  className="text-[12px] font-medium text-[#6D1ECC] hover:underline cursor-pointer"
                >
                  Reset template
                </button>
              </div>
              <Field label="Subject" htmlFor="letter-subject" required>
                <Input
                  id="letter-subject"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setSubjectEdited(true);
                  }}
                  placeholder="Leave request subject"
                />
              </Field>
              <Field label="Message" htmlFor="letter-body">
                <Textarea
                  id="letter-body"
                  rows={5}
                  value={letterBody}
                  onChange={(e) => {
                    setLetterBody(e.target.value);
                    setBodyEdited(true);
                  }}
                  placeholder="Write your leave note…"
                />
              </Field>
            </div>

            {/* Optional Attachment (IndexedDB) */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-[#1B1530]">
                Supporting document (optional)
              </label>
              <p className="text-[12px] text-[#5F5875]">
                PDF, JPG or PNG up to 2 MB. Files are saved on this device only.
              </p>
              {attachmentError ? <AlertBox tone="error">{attachmentError}</AlertBox> : null}
              {attachmentFile ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] bg-[#F6F5FA] border border-[#E8E5F0] text-[13px]">
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Paperclip className="w-4 h-4 text-[#6D1ECC] shrink-0" />
                    <span className="truncate font-medium text-[#1B1530]">{attachmentFile.name}</span>
                    <span className="text-[12px] text-[#5F5875] shrink-0">
                      ({formatBytes(attachmentFile.size)})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachmentFile(null)}
                    aria-label="Remove attachment"
                    className="text-[#5F5875] hover:text-[#991B1B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] border border-dashed border-[#CFC8E2] hover:border-[#6D1ECC] hover:bg-[#FAF9FD] cursor-pointer text-[13px] text-[#5F5875] portal-transition">
                  <FileUp className="w-4 h-4 text-[#6D1ECC]" />
                  <span>Attach medical certificate or PDF/image</span>
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    className="hidden"
                    onChange={(e) => handleAttachment(e.target.files?.[0])}
                  />
                </label>
              )}
            </div>
          </>
        ) : (
          /* Preview step before sending */
          <div className="space-y-4">
            <AlertBox tone="info">
              Review your leave details and letter below. Only you and your manager can read this letter and attachment.
            </AlertBox>

            <div className="portal-card p-5 space-y-4 bg-[#FAF9FD]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E5F0]">
                <div>
                  <p className="text-[12px] text-[#5F5875]">Leave type</p>
                  <p className="text-[14px] font-semibold text-[#1B1530]">{cfg.label}</p>
                </div>
                <div className="text-right">
                  <p className="text-[12px] text-[#5F5875]">Dates & duration</p>
                  <p className="text-[14px] font-semibold text-[#1B1530] tabular-nums">
                    {rangeLabel} ·{' '}
                    {type === 'optional'
                      ? 'Optional'
                      : formatDaysUnit(validation?.countedDays ?? 0)}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[12px] font-medium text-[#5F5875]">Subject</p>
                <p className="text-[15px] font-semibold text-[#1B1530] mt-0.5">{subject}</p>
              </div>

              <div>
                <p className="text-[12px] font-medium text-[#5F5875]">Message</p>
                <p className="text-[14px] text-[#1B1530] whitespace-pre-wrap leading-relaxed mt-1">
                  {letterBody || '—'}
                </p>
              </div>

              {attachmentFile ? (
                <div className="pt-3 border-t border-[#E8E5F0] flex items-center gap-2 text-[13px] text-[#1B1530]">
                  <Paperclip className="w-4 h-4 text-[#6D1ECC]" />
                  <span className="font-medium">{attachmentFile.name}</span>
                  <span className="text-[#5F5875]">({formatBytes(attachmentFile.size)})</span>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
