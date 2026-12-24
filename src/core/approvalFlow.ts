import { getNowISTIso } from './dateUtils.ts';
import type { IApprovalRepository } from './repositories.ts';
import { createId } from './storage.ts';
import type { ApprovalHistoryEvent, ApprovalRecord, ApprovalStatus, Employee } from './types.ts';

/**
 * General reusable approval workflow service.
 * Any future module (expenses, travel, WFH) can submit, approve, reject,
 * withdraw, and undo decisions using this same flow.
 */
export class ApprovalFlowService {
  private readonly repo: IApprovalRepository;

  constructor(repo: IApprovalRepository) {
    this.repo = repo;
  }

  async submit(params: {
    module: string;
    entityType: string;
    entityId: string;
    requester: Employee;
    comment?: string;
  }): Promise<ApprovalRecord> {
    const now = getNowISTIso();
    const id = createId('apr');
    const event: ApprovalHistoryEvent = {
      id: createId('ev'),
      action: 'submitted',
      actorId: params.requester.id,
      actorName: params.requester.name,
      comment: params.comment,
      timestamp: now,
      nextStatus: 'pending',
    };
    const record: ApprovalRecord = {
      id,
      module: params.module,
      entityType: params.entityType,
      entityId: params.entityId,
      requesterId: params.requester.id,
      status: 'pending',
      history: [event],
      createdAt: now,
      updatedAt: now,
    };
    return this.repo.save(record);
  }

  async decide(params: {
    approvalId: string;
    actor: Employee;
    decision: 'approved' | 'rejected';
    comment?: string;
  }): Promise<ApprovalRecord> {
    const existing = await this.repo.getById(params.approvalId);
    if (!existing) throw new Error('Approval record not found.');
    if (existing.status !== 'pending') {
      throw new Error(`Only pending requests can be ${params.decision}.`);
    }
    const now = getNowISTIso();
    const event: ApprovalHistoryEvent = {
      id: createId('ev'),
      action: params.decision,
      actorId: params.actor.id,
      actorName: params.actor.name,
      comment: params.comment?.trim() || undefined,
      timestamp: now,
      previousStatus: existing.status,
      nextStatus: params.decision,
    };
    const updated: ApprovalRecord = {
      ...existing,
      status: params.decision,
      decidedById: params.actor.id,
      decidedAt: now,
      decisionComment: params.comment?.trim() || undefined,
      history: [...existing.history, event],
      updatedAt: now,
    };
    return this.repo.save(updated);
  }

  async withdraw(params: {
    approvalId: string;
    actor: Employee;
    comment?: string;
  }): Promise<ApprovalRecord> {
    const existing = await this.repo.getById(params.approvalId);
    if (!existing) throw new Error('Approval record not found.');
    if (existing.status !== 'pending') {
      throw new Error('Only pending requests can be withdrawn.');
    }
    const now = getNowISTIso();
    const event: ApprovalHistoryEvent = {
      id: createId('ev'),
      action: 'withdrawn',
      actorId: params.actor.id,
      actorName: params.actor.name,
      comment: params.comment?.trim() || undefined,
      timestamp: now,
      previousStatus: existing.status,
      nextStatus: 'withdrawn',
    };
    const updated: ApprovalRecord = {
      ...existing,
      status: 'withdrawn',
      history: [...existing.history, event],
      updatedAt: now,
    };
    return this.repo.save(updated);
  }

  async undo(params: {
    approvalId: string;
    actor: Employee;
    comment?: string;
    revertTo?: ApprovalStatus;
  }): Promise<ApprovalRecord> {
    const existing = await this.repo.getById(params.approvalId);
    if (!existing) throw new Error('Approval record not found.');
    if (existing.status !== 'approved' && existing.status !== 'rejected') {
      throw new Error('Only approved or rejected decisions can be undone.');
    }
    const targetStatus: ApprovalStatus = params.revertTo ?? 'pending';
    const now = getNowISTIso();
    const event: ApprovalHistoryEvent = {
      id: createId('ev'),
      action: 'undone',
      actorId: params.actor.id,
      actorName: params.actor.name,
      comment: params.comment?.trim() || `Reverted from ${existing.status} to ${targetStatus}.`,
      timestamp: now,
      previousStatus: existing.status,
      nextStatus: targetStatus,
    };
    const updated: ApprovalRecord = {
      ...existing,
      status: targetStatus,
      decidedById: targetStatus === 'pending' ? undefined : params.actor.id,
      decidedAt: targetStatus === 'pending' ? undefined : now,
      decisionComment: targetStatus === 'pending' ? undefined : params.comment?.trim(),
      history: [...existing.history, event],
      updatedAt: now,
    };
    return this.repo.save(updated);
  }
}
