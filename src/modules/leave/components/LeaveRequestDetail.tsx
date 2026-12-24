import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Paperclip,
  Pencil,
  RotateCcw,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDateTimeIST,
  formatDaysUnit,
  formatShortDate,
} from '../../../core/dateUtils.ts';
import { formatBytes, getFileFromIdb } from '../../../core/indexedDb.ts';
import { repos } from '../../../core/localStorageRepos.ts';
import type { ApprovalRecord } from '../../../core/types.ts';
import {
  AlertBox,
  Button,
  Drawer,
  LeaveTypeText,
  OverBalanceFlag,
  StatusLabel,
} from '../../../ui/components.tsx';
import type { LeaveRequest } from '../types.ts';

function durationLabel(d: LeaveRequest['duration']): string {
  if (d === 'first_half') return 'First half';
  if (d === 'second_half') return 'Second half';
  return 'Full day';
}

export function LeaveRequestDetail({
  request,
  employeeName,
  onClose,
  onWithdraw,
  onEdit,
}: {
  request: LeaveRequest | null;
  employeeName?: string;
  onClose: () => void;
  onWithdraw?: (request: LeaveRequest) => void;
  onEdit?: (request: LeaveRequest) => void;
}) {
  const { leaveTypeConfigs } = useApp();
  const [approval, setApproval] = useState<ApprovalRecord | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!request) {
      setApproval(null);
      return;
    }
    let active = true;
    repos.approvals.getById(request.approvalId).then((rec) => {
      if (active) setApproval(rec);
    });
    return () => {
      active = false;
    };
  }, [request]);

  useEffect(() => {
    let url: string | null = null;
    if (!request?.attachment) {
      setAttachmentUrl(null);
      return;
    }
    let active = true;
    getFileFromIdb(request.attachment.id).then((stored) => {
      if (!active || !stored) return;
      url = URL.createObjectURL(stored.data);
      setAttachmentUrl(url);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [request?.attachment]);

  if (!request) return null;

  return (
    <Drawer
      open={Boolean(request)}
      title="Leave request details"
      subtitle={
        employeeName
          ? `${employeeName} · ${formatDateRange(request.startDate, request.endDate)}`
          : formatDateRange(request.startDate, request.endDate)
      }
      onClose={onClose}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <div className="flex items-center gap-2">
            {onEdit ? (
              <Button variant="secondary" onClick={() => onEdit(request)}>
                <Pencil className="w-4 h-4" />
                Edit
              </Button>
            ) : null}
            {request.status === 'pending' && onWithdraw ? (
              <Button variant="danger" onClick={() => onWithdraw(request)}>
                Withdraw request
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8E5F0]">
          <StatusLabel status={request.status} />
          <OverBalanceFlag days={request.overBalanceDays} />
        </div>

        <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
          <dt className="text-[#5F5875]">Type</dt>
          <dd className="text-right">
            <LeaveTypeText type={request.type} configs={leaveTypeConfigs} />
          </dd>
          <dt className="text-[#5F5875]">Dates</dt>
          <dd className="text-right font-medium text-[#1B1530] tabular-nums">
            {formatDateRange(request.startDate, request.endDate)}
          </dd>
          <dt className="text-[#5F5875]">Duration</dt>
          <dd className="text-right text-[#1B1530]">{durationLabel(request.duration)}</dd>
          <dt className="text-[#5F5875]">Working days</dt>
          <dd className="text-right font-semibold text-[#1B1530] tabular-nums">
            {request.type === 'optional' ? 'Optional (0 from balance)' : formatDaysUnit(request.days)}
          </dd>
          <dt className="text-[#5F5875]">Submitted</dt>
          <dd className="text-right text-[#1B1530] tabular-nums">{formatDateTimeIST(request.createdAt)}</dd>
        </dl>

        {/* Leave Letter */}
        <div className="p-4 rounded-[12px] bg-[#F6F5FA] border border-[#E8E5F0] space-y-2">
          <p className="text-[12px] font-semibold text-[#5F5875] uppercase tracking-wider">
            Leave letter
          </p>
          <p className="text-[14px] font-semibold text-[#1B1530]">
            {request.letterSubject || request.reason}
          </p>
          <p className="text-[13px] text-[#1B1530] whitespace-pre-wrap leading-relaxed">
            {request.letterBody || request.reason || 'No message provided.'}
          </p>

          {request.attachment ? (
            <div className="pt-2.5 mt-2.5 border-t border-[#E8E5F0] flex items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Paperclip className="w-4 h-4 text-[#6D1ECC] shrink-0" />
                <span className="truncate font-medium text-[#1B1530]">{request.attachment.fileName}</span>
                <span className="text-[12px] text-[#5F5875] shrink-0">
                  ({formatBytes(request.attachment.sizeBytes)})
                </span>
              </span>
              {attachmentUrl ? (
                <a
                  href={attachmentUrl}
                  download={request.attachment.fileName}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6D1ECC] hover:underline shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        {request.decisionComment ? (
          <AlertBox tone={request.status === 'rejected' ? 'error' : 'info'} title="Manager note">
            {request.decisionComment}
          </AlertBox>
        ) : null}

        {request.missingHolidayYears.length > 0 ? (
          <AlertBox tone="warning">
            No holiday list is published for {request.missingHolidayYears.join(', ')}. The day count may change once holidays are added.
          </AlertBox>
        ) : null}

        {request.skippedDays.length > 0 ? (
          <div className="pt-4 border-t border-[#E8E5F0]">
            <h3 className="text-[12px] font-semibold text-[#5F5875] mb-2">
              Skipped days ({request.skippedDays.length})
            </h3>
            <ul className="space-y-1.5 text-[13px]">
              {request.skippedDays.map((s) => (
                <li key={s.date} className="flex justify-between gap-2 text-[#4A4361]">
                  <span className="tabular-nums">{formatShortDate(s.date)}</span>
                  <span className="text-[#5F5875]">{s.reason}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Status Timeline */}
        <div className="pt-4 border-t border-[#E8E5F0]">
          <h3 className="text-[14px] font-semibold text-[#1B1530] mb-3">Status timeline</h3>
          <ol className="space-y-3.5">
            {(approval?.history ?? []).map((ev) => {
              const Icon =
                ev.action === 'approved'
                  ? CheckCircle2
                  : ev.action === 'rejected'
                    ? XCircle
                    : ev.action === 'withdrawn'
                      ? Undo2
                      : ev.action === 'undone'
                        ? RotateCcw
                        : Clock;
              const color =
                ev.action === 'approved'
                  ? 'text-[#166534]'
                  : ev.action === 'rejected'
                    ? 'text-[#991B1B]'
                    : ev.action === 'submitted'
                      ? 'text-[#6D1ECC]'
                      : 'text-[#92400E]';
              return (
                <li key={ev.id} className="flex gap-3 text-[13px]">
                  <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${color}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#1B1530] capitalize">
                      {ev.action} · <span className="font-normal text-[#5F5875]">{ev.actorName}</span>
                    </p>
                    <p className="text-[12px] text-[#5F5875] tabular-nums mt-0.5">
                      {formatDateTimeIST(ev.timestamp)}
                    </p>
                    {ev.comment ? (
                      <p className="text-[12px] text-[#4A4361] mt-1">{ev.comment}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Drawer>
  );
}
