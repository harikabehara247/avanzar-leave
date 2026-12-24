import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Mail } from 'lucide-react';
import { formatDateTimeIST } from '../core/dateUtils.ts';
import { repos } from '../core/localStorageRepos.ts';
import type { AppNotification, NotificationEmailPreview } from '../core/types.ts';
import { EmailPreviewModal } from '../modules/leave/components/EmailPreviewModal.tsx';

export function NotificationBell({
  userId,
  refreshKey,
  onNavigate,
}: {
  userId: string;
  refreshKey: number;
  onNavigate: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [preview, setPreview] = useState<NotificationEmailPreview | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = items.filter((n) => !n.read).length;

  useEffect(() => {
    let active = true;
    repos.notifications.getForRecipient(userId).then((list) => {
      if (active) setItems(list);
    });
    return () => {
      active = false;
    };
  }, [userId, refreshKey, open]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleMarkAllRead = async () => {
    await repos.notifications.markAllRead(userId);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleItemClick = async (notif: AppNotification) => {
    if (!notif.read) {
      await repos.notifications.markRead(userId, notif.id);
      setItems((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
    }
    setOpen(false);
    onNavigate(notif.linkTo);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        className="relative w-10 h-10 flex items-center justify-center rounded-lg text-[#5A5568] hover:text-[#171520] hover:bg-[#F1EFF6] transition-colors cursor-pointer"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 ? (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#6D1ECC] text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className="fixed sm:absolute right-4 sm:right-0 left-4 sm:left-auto top-16 sm:top-12 sm:w-96 bg-white border border-[#E5E3EC] rounded-xl shadow-lg z-50 flex flex-col max-h-[75vh]"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E3EC]">
            <h3 className="text-sm font-semibold text-[#171520]">Notifications</h3>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#6D1ECC] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="overflow-y-auto divide-y divide-[#F0EEF5]">
            {items.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-[#5A5568]">
                No notifications yet.
              </div>
            ) : (
              items.map((notif) => (
                <div
                  key={notif.id}
                  className={`px-4 py-3.5 ${notif.read ? 'bg-white' : 'bg-[#F8F5FD]'}`}
                >
                  <button
                    type="button"
                    onClick={() => handleItemClick(notif)}
                    className="w-full text-left cursor-pointer group"
                  >
                    <p className="text-sm font-medium text-[#171520] group-hover:text-[#6D1ECC]">
                      {notif.title}
                      {!notif.read ? (
                        <span className="ml-2 text-[11px] font-semibold text-[#6D1ECC]">New</span>
                      ) : null}
                    </p>
                    <p className="text-xs text-[#5A5568] mt-1 leading-relaxed">{notif.message}</p>
                    <p className="text-[11px] text-[#7A748A] mt-1.5 tabular-nums">
                      {formatDateTimeIST(notif.createdAt)}
                    </p>
                  </button>
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreview(notif.emailPreview);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D1ECC] hover:underline cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Preview email
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      <EmailPreviewModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
