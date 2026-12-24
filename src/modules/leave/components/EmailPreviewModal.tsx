import { Mail } from 'lucide-react';
import type { NotificationEmailPreview } from '../../../core/types.ts';
import { Button, Modal } from '../../../ui/components.tsx';

export function EmailPreviewModal({
  preview,
  onClose,
}: {
  preview: NotificationEmailPreview | null;
  onClose: () => void;
}) {
  if (!preview) return null;

  return (
    <Modal
      open={Boolean(preview)}
      title="Email notification preview"
      onClose={onClose}
      maxWidth="max-w-lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-medium text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
          <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Preview, not sent — production will deliver this email automatically.</span>
        </div>

        <dl className="grid grid-cols-[72px_1fr] gap-y-2 text-sm border-b border-[#E5E3EC] pb-4">
          <dt className="text-[#5A5568]">From</dt>
          <dd className="text-[#171520] break-all">{preview.from}</dd>
          <dt className="text-[#5A5568]">To</dt>
          <dd className="text-[#171520] break-all">
            {preview.toName} &lt;{preview.to}&gt;
          </dd>
          <dt className="text-[#5A5568]">Subject</dt>
          <dd className="font-semibold text-[#171520]">{preview.subject}</dd>
        </dl>

        <div className="whitespace-pre-line text-sm text-[#2D2938] leading-relaxed bg-[#FAF9FC] border border-[#E5E3EC] rounded-lg p-4">
          {preview.body}
        </div>
      </div>
    </Modal>
  );
}
