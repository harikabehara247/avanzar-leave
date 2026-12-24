import { ApprovalFlowService } from '../../../core/approvalFlow.ts';
import {
  formatDateRange,
  formatDaysUnit,
  formatMonthLabel,
  getNowISTIso,
  getTodayIST,
  toMonthKey,
} from '../../../core/dateUtils.ts';
import { repos } from '../../../core/localStorageRepos.ts';
import { assertPermission } from '../../../core/permissions.ts';
import { createId } from '../../../core/storage.ts';
import type { Employee } from '../../../core/types.ts';
import {
  computeEmployeeLeaveSummary,
  getAffectedPastMonths,
  projectRequest,
} from '../rules/balanceEngine.ts';
import { canApproveOptionalHoliday, validateLeaveRequest } from '../rules/validation.ts';
import { evaluateDateRange } from '../rules/workingDays.ts';
import type {
  EmployeeLeaveSummary,
  HolidayItem,
  HolidayListYear,
  LeaveAttachmentMeta,
  LeaveDuration,
  LeavePolicyVersion,
  LeaveRequest,
  LeaveType,
  LeaveTypeConfig,
  OpeningBalanceEntry,
} from '../types.ts';

const approvalFlow = new ApprovalFlowService(repos.approvals);

export function getLeaveTypeConfig(configs: LeaveTypeConfig[], type: LeaveType): LeaveTypeConfig {
  return (
    configs.find((c) => c.id === type) ?? {
      id: type,
      label: type === 'optional' ? 'Optional holiday' : type.charAt(0).toUpperCase() + type.slice(1),
      bgColor: type === 'optional' ? '#DBEAFE' : '#EDE9FE',
      textColor: type === 'optional' ? '#1E40AF' : '#5B21B6',
      usesBalance: type !== 'optional',
      letterSubjectTemplate: 'Leave request for {{dates}}',
      letterBodyTemplate: 'Hi,\n\nI would like to request leave for {{dates}}.\n\nThank you.',
    }
  );
}

function durationLabel(duration: LeaveDuration): string {
  if (duration === 'first_half') return 'First half';
  if (duration === 'second_half') return 'Second half';
  return 'Full day';
}

export async function getManagerRecipients(excludeId?: string): Promise<Array<Pick<Employee, 'id' | 'name' | 'email'>>> {
  const managers = await repos.employees.getManagerDirectory();
  return managers.filter((e) => e.id !== excludeId);
}

export async function getManagerRecipient(): Promise<Pick<Employee, 'id' | 'name' | 'email'> | undefined> {
  const managers = await repos.employees.getManagerDirectory();
  return managers[0];
}

export async function submitLeaveRequest(params: {
  actor: Employee;
  type: LeaveType;
  duration: LeaveDuration;
  startDate: string;
  endDate: string;
  reason: string;
  letterSubject?: string;
  letterBody?: string;
  attachment?: LeaveAttachmentMeta;
}): Promise<LeaveRequest> {
  const roles = await repos.roles.getAll();
  assertPermission(roles, params.actor, 'leave.apply');

  const today = getTodayIST();
  const [existingRequests, holidayLists, policyVersions, openingBalances, confirmations, typeConfigs] =
    await Promise.all([
      repos.leave.getRequests(params.actor.id),
      repos.leave.getHolidayLists(),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(params.actor.id),
      repos.leave.getConfirmations(params.actor.id),
      repos.leave.getLeaveTypeConfigs(),
    ]);

  const validation = validateLeaveRequest({
    employeeId: params.actor.id,
    joiningDate: params.actor.joiningDate,
    currentDate: today,
    type: params.type,
    duration: params.duration,
    startDate: params.startDate,
    endDate: params.endDate,
    existingRequests,
    holidayLists,
    policyVersions,
    openingBalances,
    confirmations,
  });

  if (!validation.valid) {
    throw new Error(validation.errors[0]);
  }

  const reqId = createId('req');
  const approval = await approvalFlow.submit({
    module: 'leave',
    entityType: 'leave_request',
    entityId: reqId,
    requester: params.actor,
    comment: params.reason.trim() || params.letterSubject?.trim() || undefined,
  });

  const now = getNowISTIso();
  const cfg = getLeaveTypeConfig(typeConfigs, params.type);
  const range = formatDateRange(params.startDate, params.endDate);
  const request: LeaveRequest = {
    id: reqId,
    approvalId: approval.id,
    employeeId: params.actor.id,
    type: params.type,
    duration: params.type === 'optional' ? 'full' : params.duration,
    startDate: params.startDate,
    endDate: params.endDate,
    days: validation.countedDays,
    daysByMonth: validation.daysByMonth,
    skippedDays: validation.skippedDays,
    missingHolidayYears: validation.missingHolidayYears,
    reason: params.reason.trim() || params.letterSubject?.trim() || `${cfg.label} leave`,
    letterSubject: params.letterSubject?.trim() || `${cfg.label} leave request for ${range}`,
    letterBody: params.letterBody?.trim() || params.reason.trim(),
    attachment: params.attachment,
    status: 'pending',
    overBalanceDays: validation.overBalanceDays,
    createdAt: now,
    updatedAt: now,
  };

  await repos.leave.saveRequest(request);

  // Notify all active managers except the requester (supports dual managers + manager applying for leave)
  const recipients = await getManagerRecipients(params.actor.id);
  for (const mgr of recipients) {
    await repos.notifications.create({
      id: createId('notif'),
      module: 'leave',
      recipientId: mgr.id,
      title: `New leave request from ${params.actor.name}`,
      message: `${cfg.label} leave for ${range} (${formatDaysUnit(request.days)}).`,
      category: 'request',
      linkTo: '/manager/requests',
      read: false,
      createdAt: now,
      emailPreview: {
        to: mgr.email,
        toName: mgr.name,
        from: 'leave-notifications@avanzarhealth.example.com',
        subject: `Leave request awaiting review: ${params.actor.name} (${range})`,
        body: `Hi ${mgr.name.split(' ')[0]},\n\n${params.actor.name} submitted a ${cfg.label.toLowerCase()} leave request for ${range} (${durationLabel(request.duration)}, ${formatDaysUnit(request.days)}).\n\nSubject: ${request.letterSubject}\n${request.letterBody}\n\nPlease review it in Avanzar Leave.`,
      },
    });
  }

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'leave.submitted',
    entityType: 'leave_request',
    entityId: request.id,
    summary: `${params.actor.name} applied for ${cfg.label.toLowerCase()} leave (${range}).`,
    oldValue: null,
    newValue: {
      type: request.type,
      duration: request.duration,
      dates: range,
      days: request.days,
      overBalanceDays: request.overBalanceDays,
    },
    timestamp: now,
  });

  return request;
}

export async function withdrawLeaveRequest(params: {
  actor: Employee;
  requestId: string;
}): Promise<LeaveRequest> {
  const roles = await repos.roles.getAll();
  assertPermission(roles, params.actor, 'leave.withdraw.own');

  const existing = await repos.leave.getRequestById(params.actor.id, params.requestId);
  if (!existing) throw new Error('Leave request not found.');
  if (existing.employeeId !== params.actor.id) {
    throw new Error('You can only withdraw your own leave requests.');
  }
  if (existing.status !== 'pending') {
    throw new Error('Only pending requests can be withdrawn.');
  }

  await approvalFlow.withdraw({ approvalId: existing.approvalId, actor: params.actor });
  const now = getNowISTIso();
  const updated: LeaveRequest = { ...existing, status: 'withdrawn', updatedAt: now };
  await repos.leave.saveRequest(updated);

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'leave.withdrawn',
    entityType: 'leave_request',
    entityId: existing.id,
    summary: `${params.actor.name} withdrew request for ${formatDateRange(existing.startDate, existing.endDate)}.`,
    oldValue: { status: 'pending' },
    newValue: { status: 'withdrawn' },
    timestamp: now,
  });
  return updated;
}

export async function decideLeaveRequest(params: {
  actor: Employee;
  requestId: string;
  decision: 'approved' | 'rejected';
  comment?: string;
}): Promise<{ request: LeaveRequest; clearedMonths: string[] }> {
  const roles = await repos.roles.getAll();
  assertPermission(roles, params.actor, 'leave.approve');

  if (params.decision === 'rejected' && !params.comment?.trim()) {
    throw new Error('Please provide a short reason when rejecting a leave request.');
  }

  const today = getTodayIST();
  const allRequests = await repos.leave.getRequests(params.actor.id);
  const existing = allRequests.find((r) => r.id === params.requestId);
  if (!existing) throw new Error('Leave request not found.');
  if (existing.employeeId === params.actor.id) {
    throw new Error('You cannot approve or reject your own leave request. The other manager must decide it.');
  }
  if (existing.status !== 'pending') {
    throw new Error('Only pending requests can be approved or rejected.');
  }

  const [policyVersions, openingBalances, confirmations, employee, typeConfigs] = await Promise.all([
    repos.leave.getPolicyVersions(),
    repos.leave.getOpeningBalances(params.actor.id),
    repos.leave.getConfirmations(params.actor.id),
    repos.employees.getById(params.actor.id, existing.employeeId),
    repos.leave.getLeaveTypeConfigs(),
  ]);

  if (!employee) throw new Error('Employee record not found.');

  if (params.decision === 'approved' && existing.type === 'optional') {
    const check = canApproveOptionalHoliday({ request: existing, allRequests, policyVersions });
    if (!check.allowed) throw new Error(check.reason);
  }

  let overBalanceDays = 0;
  if (params.decision === 'approved' && existing.type !== 'optional') {
    ({ overBalanceDays } = projectRequest({
      employeeId: employee.id,
      joiningDate: employee.joiningDate,
      currentDate: today,
      request: existing,
      requests: allRequests,
      policyVersions,
      openingBalances,
    }));
  }

  await approvalFlow.decide({
    approvalId: existing.approvalId,
    actor: params.actor,
    decision: params.decision,
    comment: params.comment,
  });

  const now = getNowISTIso();
  const updated: LeaveRequest = {
    ...existing,
    status: params.decision,
    overBalanceDays,
    decisionComment: params.comment?.trim() || undefined,
    decidedById: params.actor.id,
    decidedByName: params.actor.name,
    decidedAt: now,
    updatedAt: now,
  };
  await repos.leave.saveRequest(updated);

  let clearedMonths: string[] = [];
  if (params.decision === 'approved') {
    clearedMonths = getAffectedPastMonths(updated, today);
    if (clearedMonths.length > 0) {
      await repos.leave.deleteConfirmationsForMonths(employee.id, clearedMonths);
    }
  }

  const cfg = getLeaveTypeConfig(typeConfigs, updated.type);
  const range = formatDateRange(updated.startDate, updated.endDate);
  const verb = params.decision === 'approved' ? 'approved' : 'rejected';

  await repos.notifications.create({
    id: createId('notif'),
    module: 'leave',
    recipientId: employee.id,
    title: `${cfg.label} leave ${verb} (${range})`,
    message: updated.decisionComment
      ? `${params.actor.name}: ${updated.decisionComment}`
      : `${params.actor.name} ${verb} your request for ${formatDaysUnit(updated.days)}.`,
    category: 'decision',
    linkTo: '/employee/my-leave',
    read: false,
    createdAt: now,
    emailPreview: {
      to: employee.email,
      toName: employee.name,
      from: 'leave-notifications@avanzarhealth.example.com',
      subject: `Leave ${verb}: ${range}`,
      body: `Hi ${employee.name.split(' ')[0]},\n\nYour ${cfg.label.toLowerCase()} leave request for ${range} (${formatDaysUnit(updated.days)}) has been ${verb} by ${params.actor.name}.${updated.decisionComment ? `\nNote: ${updated.decisionComment}` : ''}${clearedMonths.length > 0 ? `\nPlease re-confirm: ${clearedMonths.map(formatMonthLabel).join(', ')}.` : ''}\n\nView details in Avanzar Leave.`,
    },
  });

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: `leave.${verb}`,
    entityType: 'leave_request',
    entityId: updated.id,
    summary: `${params.actor.name} ${verb} ${employee.name}’s leave (${range}, ${formatDaysUnit(updated.days)}).`,
    oldValue: { status: existing.status },
    newValue: {
      status: updated.status,
      comment: updated.decisionComment ?? null,
      overBalanceDays: updated.overBalanceDays,
      clearedConfirmations: clearedMonths.length > 0 ? clearedMonths : undefined,
    },
    timestamp: now,
  });

  return { request: updated, clearedMonths };
}

export async function undoLeaveDecision(params: {
  actor: Employee;
  requestId: string;
  comment?: string;
}): Promise<LeaveRequest> {
  const roles = await repos.roles.getAll();
  assertPermission(roles, params.actor, 'leave.approve');

  const allRequests = await repos.leave.getRequests(params.actor.id);
  const existing = allRequests.find((r) => r.id === params.requestId);
  if (!existing) throw new Error('Leave request not found.');
  if (existing.employeeId === params.actor.id) {
    throw new Error('You cannot undo a decision on your own leave request. Ask the other manager.');
  }
  if (existing.status !== 'approved' && existing.status !== 'rejected') {
    throw new Error('Only approved or rejected decisions can be undone.');
  }

  const today = getTodayIST();
  const [policyVersions, employee] = await Promise.all([
    repos.leave.getPolicyVersions(),
    repos.employees.getById(params.actor.id, existing.employeeId),
  ]);

  if (existing.status === 'rejected' && existing.type === 'optional') {
    const check = canApproveOptionalHoliday({ request: existing, allRequests, policyVersions });
    if (!check.allowed) {
      throw new Error(
        `Cannot undo rejection: ${employee?.name ?? 'employee'} has already used the optional holiday limit for ${existing.startDate.slice(0, 4)}.`,
      );
    }
  }

  await approvalFlow.undo({
    approvalId: existing.approvalId,
    actor: params.actor,
    comment: params.comment,
    revertTo: 'pending',
  });

  const now = getNowISTIso();
  const updated: LeaveRequest = {
    ...existing,
    status: 'pending',
    decisionComment: undefined,
    decidedById: undefined,
    decidedAt: undefined,
    updatedAt: now,
  };
  await repos.leave.saveRequest(updated);

  if (existing.status === 'approved' && employee) {
    const clearedMonths = getAffectedPastMonths(existing, today);
    if (clearedMonths.length > 0) {
      await repos.leave.deleteConfirmationsForMonths(employee.id, clearedMonths);
    }
  }

  if (employee) {
    const range = formatDateRange(updated.startDate, updated.endDate);
    await repos.notifications.create({
      id: createId('notif'),
      module: 'leave',
      recipientId: employee.id,
      title: `Decision reopened (${range})`,
      message: `${params.actor.name} moved your request back to pending review.`,
      category: 'decision',
      linkTo: '/employee/my-leave',
      read: false,
      createdAt: now,
      emailPreview: {
        to: employee.email,
        toName: employee.name,
        from: 'leave-notifications@avanzarhealth.example.com',
        subject: `Leave decision reopened: ${range}`,
        body: `Hi ${employee.name.split(' ')[0]},\n\n${params.actor.name} undid the previous decision (${existing.status}) for your request on ${range}. It is now pending review.`,
      },
    });
  }

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'leave.decision_undone',
    entityType: 'leave_request',
    entityId: updated.id,
    summary: `${params.actor.name} undid the ${existing.status} decision for ${employee?.name ?? 'employee'} (${formatDateRange(updated.startDate, updated.endDate)}).`,
    oldValue: { status: existing.status },
    newValue: { status: 'pending' },
    timestamp: now,
  });

  return updated;
}

/** Manager can edit any leave request (type, dates, duration, reason, status) with reason & audit. */
export async function editLeaveRequestByManager(params: {
  actor: Employee;
  requestId: string;
  type: LeaveType;
  duration: LeaveDuration;
  startDate: string;
  endDate: string;
  status: LeaveRequest['status'];
  reason: string;
  editReason: string;
}): Promise<LeaveRequest> {
  const roles = await repos.roles.getAll();
  assertPermission(roles, params.actor, 'leave.edit.all');

  if (!params.editReason.trim()) {
    throw new Error('Provide a short reason for editing this leave record.');
  }

  const today = getTodayIST();
  const [allRequests, holidayLists, policyVersions, openingBalances, confirmations] = await Promise.all([
    repos.leave.getRequests(params.actor.id),
    repos.leave.getHolidayLists(),
    repos.leave.getPolicyVersions(),
    repos.leave.getOpeningBalances(params.actor.id),
    repos.leave.getConfirmations(params.actor.id),
  ]);

  const existing = allRequests.find((r) => r.id === params.requestId);
  if (!existing) throw new Error('Leave request not found.');
  if (existing.employeeId === params.actor.id && params.status !== existing.status) {
    throw new Error('You cannot change the approval status of your own leave request.');
  }
  const employee = await repos.employees.getById(params.actor.id, existing.employeeId);
  if (!employee) throw new Error('Employee not found.');

  const effectiveDuration = params.type === 'optional' ? 'full' : params.duration;
  const effectiveEnd = params.type === 'optional' || effectiveDuration !== 'full' ? params.startDate : params.endDate;

  if (effectiveEnd < params.startDate) {
    throw new Error('End date cannot be before start date.');
  }

  const evalRes = evaluateDateRange({
    startDate: params.startDate,
    endDate: effectiveEnd,
    duration: effectiveDuration,
    joiningDate: employee.joiningDate,
    holidayLists,
  });

  if (evalRes.countedDays === 0 && params.type !== 'optional') {
    throw new Error('Selected dates have no working days.');
  }

  // Enforce optional holiday limit if edited to approved optional
  if (params.type === 'optional' && params.status === 'approved') {
    const check = canApproveOptionalHoliday({
      request: { ...existing, type: 'optional', startDate: params.startDate },
      allRequests,
      policyVersions,
    });
    if (!check.allowed) throw new Error(check.reason);
  }

  let overBalanceDays = 0;
  if (params.status === 'approved' && params.type !== 'optional') {
    ({ overBalanceDays } = projectRequest({
      employeeId: employee.id,
      joiningDate: employee.joiningDate,
      currentDate: today,
      request: { id: existing.id, type: params.type, startDate: params.startDate, endDate: effectiveEnd, daysByMonth: evalRes.daysByMonth },
      requests: allRequests,
      policyVersions,
      openingBalances,
    }));
  }

  const now = getNowISTIso();
  const updated: LeaveRequest = {
    ...existing,
    type: params.type,
    duration: effectiveDuration,
    startDate: params.startDate,
    endDate: effectiveEnd,
    days: evalRes.countedDays,
    daysByMonth: evalRes.daysByMonth,
    skippedDays: evalRes.skippedDays,
    missingHolidayYears: evalRes.missingHolidayYears,
    reason: params.reason.trim() || existing.reason,
    status: params.status,
    overBalanceDays,
    updatedAt: now,
  };
  await repos.leave.saveRequest(updated);

  // Clear affected past confirmations when changed
  const clearedMonths = new Set([
    ...getAffectedPastMonths(existing, today),
    ...getAffectedPastMonths(updated, today),
  ]);
  if (clearedMonths.size > 0) {
    await repos.leave.deleteConfirmationsForMonths(employee.id, Array.from(clearedMonths));
  }

  await repos.notifications.create({
    id: createId('notif'),
    module: 'leave',
    recipientId: employee.id,
    title: `Leave record updated (${formatDateRange(updated.startDate, updated.endDate)})`,
    message: `${params.actor.name} updated your request. Note: ${params.editReason.trim()}`,
    category: 'system',
    linkTo: '/employee/my-leave',
    read: false,
    createdAt: now,
    emailPreview: {
      to: employee.email,
      toName: employee.name,
      from: 'leave-notifications@avanzarhealth.example.com',
      subject: `Leave record updated: ${formatDateRange(updated.startDate, updated.endDate)}`,
      body: `Hi ${employee.name.split(' ')[0]},\n\n${params.actor.name} updated your leave record (${formatDateRange(existing.startDate, existing.endDate)} → ${formatDateRange(updated.startDate, updated.endDate)}, ${updated.type}, ${updated.status}).\nReason: ${params.editReason.trim()}`,
    },
  });

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'leave.edited',
    entityType: 'leave_request',
    entityId: updated.id,
    summary: `${params.actor.name} edited ${employee.name}’s leave (${params.editReason.trim()}).`,
    oldValue: {
      type: existing.type,
      duration: existing.duration,
      dates: `${existing.startDate}..${existing.endDate}`,
      days: existing.days,
      status: existing.status,
    },
    newValue: {
      type: updated.type,
      duration: updated.duration,
      dates: `${updated.startDate}..${updated.endDate}`,
      days: updated.days,
      status: updated.status,
      reason: params.editReason.trim(),
    },
    timestamp: now,
  });

  return updated;
}

export async function confirmEmployeeMonth(actor: Employee, monthKey: string): Promise<void> {
  const currentMonth = toMonthKey(getTodayIST());
  if (monthKey >= currentMonth) {
    throw new Error('You can only confirm a month after it has ended.');
  }
  const now = getNowISTIso();
  await repos.leave.saveConfirmation(actor.id, {
    id: `${actor.id}:${monthKey}`,
    employeeId: actor.id,
    monthKey,
    confirmedAt: now,
  });
  await repos.audit.append({
    id: createId('aud'),
    actorId: actor.id,
    actorName: actor.name,
    action: 'leave.month_confirmed',
    entityType: 'month_confirmation',
    entityId: `${actor.id}:${monthKey}`,
    summary: `${actor.name} confirmed monthly leave log for ${formatMonthLabel(monthKey)}.`,
    oldValue: { confirmed: false },
    newValue: { confirmed: true },
    timestamp: now,
  });
}

export async function adjustOpeningBalance(params: {
  actor: Employee;
  employee: Employee;
  effectiveMonth: string;
  balance: number;
  reason: string;
}): Promise<OpeningBalanceEntry> {
  if (!params.reason.trim()) {
    throw new Error('A reason is required for every opening balance correction.');
  }
  if (!Number.isFinite(params.balance) || params.balance < 0) {
    throw new Error('Balance must be 0 or greater.');
  }

  const existingList = await repos.leave.getOpeningBalances(params.actor.id);
  const previous = existingList.find(
    (o) => o.employeeId === params.employee.id && o.effectiveMonth === params.effectiveMonth,
  );
  const now = getNowISTIso();
  const entry: OpeningBalanceEntry = {
    id: previous?.id ?? createId('ob'),
    employeeId: params.employee.id,
    effectiveMonth: params.effectiveMonth,
    balance: Math.round(params.balance * 100) / 100,
    reason: params.reason.trim(),
    source: 'manual',
    updatedAt: now,
    updatedById: params.actor.id,
  };
  await repos.leave.saveOpeningBalance(params.actor.id, entry);

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'balance.opening_adjusted',
    entityType: 'opening_balance',
    entityId: params.employee.id,
    summary: `${params.actor.name} updated ${params.employee.name}’s ${formatMonthLabel(params.effectiveMonth)} opening balance.`,
    oldValue: previous ? { balance: previous.balance, reason: previous.reason } : null,
    newValue: { balance: entry.balance, reason: entry.reason },
    timestamp: now,
  });

  return entry;
}

export async function savePolicyFromCurrentMonth(params: {
  actor: Employee;
  monthlyCredit: number;
  carryForwardLimit: number;
  joiningCutoffFull: number;
  joiningCutoffHalf: number;
  optionalHolidayLimit: number;
}): Promise<LeavePolicyVersion> {
  const currentMonth = toMonthKey(getTodayIST());
  const existingVersions = await repos.leave.getPolicyVersions();
  const previous = existingVersions
    .filter((v) => v.effectiveMonth <= currentMonth)
    .sort((a, b) => (a.effectiveMonth < b.effectiveMonth ? 1 : -1))[0];

  if (params.joiningCutoffFull < 1 || params.joiningCutoffFull > 28) {
    throw new Error('Full-credit cut-off day must be between 1 and 28.');
  }
  if (params.joiningCutoffHalf <= params.joiningCutoffFull || params.joiningCutoffHalf > 31) {
    throw new Error('Half-credit cut-off day must be greater than the full-credit cut-off day.');
  }
  if (params.carryForwardLimit < 1) {
    throw new Error('Carry-forward limit must be at least 1.');
  }

  const now = getNowISTIso();
  const next: LeavePolicyVersion = {
    effectiveMonth: currentMonth,
    monthlyCredit: params.monthlyCredit,
    carryForwardLimit: params.carryForwardLimit,
    joiningCutoffFull: params.joiningCutoffFull,
    joiningCutoffHalf: params.joiningCutoffHalf,
    optionalHolidayLimit: params.optionalHolidayLimit,
    updatedAt: now,
    updatedById: params.actor.id,
  };
  await repos.leave.savePolicyVersion(params.actor.id, next);

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'policy.updated',
    entityType: 'leave_policy',
    entityId: currentMonth,
    summary: `${params.actor.name} updated leave policy starting ${formatMonthLabel(currentMonth)}.`,
    oldValue: previous ? { carryForwardLimit: previous.carryForwardLimit, monthlyCredit: previous.monthlyCredit } : null,
    newValue: { carryForwardLimit: next.carryForwardLimit, monthlyCredit: next.monthlyCredit },
    timestamp: now,
  });

  return next;
}

export async function saveHolidayYearPreservingPast(params: {
  actor: Employee;
  year: number;
  holidays: HolidayItem[];
}): Promise<HolidayListYear> {
  const currentMonthStart = `${toMonthKey(getTodayIST())}-01`;
  const existingLists = await repos.leave.getHolidayLists();
  const existingYear = existingLists.find((h) => h.year === params.year);
  const lockedPast = existingYear ? existingYear.holidays.filter((h) => h.date < currentMonthStart) : [];
  const incomingFuture = params.holidays.filter((h) => h.date >= currentMonthStart);

  const merged: HolidayListYear = {
    year: params.year,
    holidays: [...lockedPast, ...incomingFuture].sort((a, b) => (a.date < b.date ? -1 : 1)),
    updatedAt: getNowISTIso(),
  };
  await repos.leave.saveHolidayList(params.actor.id, merged);

  await repos.audit.append({
    id: createId('aud'),
    actorId: params.actor.id,
    actorName: params.actor.name,
    action: 'holidays.updated',
    entityType: 'holiday_list',
    entityId: String(params.year),
    summary: `${params.actor.name} updated the ${params.year} holiday list (${merged.holidays.length} entries).`,
    oldValue: existingYear ? { count: existingYear.holidays.length } : null,
    newValue: { count: merged.holidays.length },
    timestamp: merged.updatedAt,
  });
  return merged;
}

export async function getSummariesForTeam(actorId: string): Promise<{
  employees: Employee[];
  summariesById: Map<string, EmployeeLeaveSummary>;
  requests: LeaveRequest[];
  holidayLists: HolidayListYear[];
  policyVersions: LeavePolicyVersion[];
  leaveTypeConfigs: LeaveTypeConfig[];
  /** For each pending request: the balance after it, and any days over balance. */
  projections: Map<string, { balanceAfter: number; overBalanceDays: number }>;
}> {
  const today = getTodayIST();
  const [employees, requests, holidayLists, policyVersions, openingBalances, confirmations, leaveTypeConfigs] =
    await Promise.all([
      repos.employees.getAll(actorId),
      repos.leave.getRequests(actorId),
      repos.leave.getHolidayLists(),
      repos.leave.getPolicyVersions(),
      repos.leave.getOpeningBalances(actorId),
      repos.leave.getConfirmations(actorId),
      repos.leave.getLeaveTypeConfigs(),
    ]);

  const summariesById = new Map<string, EmployeeLeaveSummary>();
  for (const emp of employees) {
    // Exclude accounts whose setup (joining date + balance) is not complete
    if (emp.setupComplete === false || !emp.joiningDate) continue;
    summariesById.set(
      emp.id,
      computeEmployeeLeaveSummary({
        employeeId: emp.id,
        joiningDate: emp.joiningDate,
        currentDate: today,
        requests,
        policyVersions,
        openingBalances,
        confirmations,
      }),
    );
  }
  const projections = new Map<string, { balanceAfter: number; overBalanceDays: number }>();
  for (const request of requests) {
    const emp = employees.find((e) => e.id === request.employeeId);
    if (request.status !== 'pending' || request.type === 'optional' || !emp || !summariesById.has(emp.id)) continue;
    projections.set(
      request.id,
      projectRequest({ employeeId: emp.id, joiningDate: emp.joiningDate, currentDate: today, request, requests, policyVersions, openingBalances }),
    );
  }
  return { employees, summariesById, requests, holidayLists, policyVersions, leaveTypeConfigs, projections };
}
