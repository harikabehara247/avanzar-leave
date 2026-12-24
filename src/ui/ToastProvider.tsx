import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { createId } from '../core/storage.ts';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (
    message: string,
    toneOrOptions?: ToastTone | { tone?: ToastTone; action?: ToastAction },
  ) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      toneOrOptions?: ToastTone | { tone?: ToastTone; action?: ToastAction },
    ) => {
      const tone: ToastTone =
        typeof toneOrOptions === 'string'
          ? toneOrOptions
          : toneOrOptions?.tone ?? 'success';
      const action =
        typeof toneOrOptions === 'object' ? toneOrOptions.action : undefined;
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, tone, message, action }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6500 : 4500);
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="fixed top-20 right-4 md:right-6 z-[60] flex flex-col gap-2 max-w-[calc(100vw-2rem)] sm:max-w-sm pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((toast) => {
          const Icon =
            toast.tone === 'error'
              ? AlertCircle
              : toast.tone === 'info' || toast.tone === 'warning'
                ? Info
                : CheckCircle2;
          const colors =
            toast.tone === 'error'
              ? 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'
              : toast.tone === 'warning'
                ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                : toast.tone === 'info'
                  ? 'bg-[#DBEAFE] border-[#BFDBFE] text-[#1E40AF]'
                  : 'bg-[#DCFCE7] border-[#BBF7D0] text-[#166534]';
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-[12px] border shadow-lg text-[13px] ${colors}`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 leading-snug font-medium">{toast.message}</span>
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    dismiss(toast.id);
                  }}
                  className="px-2 py-1 rounded-[6px] bg-white/80 hover:bg-white text-[#1B1530] text-[12px] font-semibold cursor-pointer shrink-0"
                >
                  {toast.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
