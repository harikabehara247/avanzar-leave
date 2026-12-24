import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  MinusCircle,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ApprovalStatus, AttendanceStatus } from '../core/types.ts';
import { getInitials } from '../core/dateUtils.ts';
import type { LeaveType, LeaveTypeConfig } from '../modules/leave/types.ts';
import { DEFAULT_LEAVE_TYPE_CONFIGS } from '../modules/leave/types.ts';

export const AVANZAR_LOGO_SRC = `${import.meta.env?.BASE_URL ?? '/'}assets/avanzar-logo.png`;

/** Exact semantic palette specified for calendars, badges, and charts. */
export const STATUS_COLORS = {
  present: { bg: '#DCFCE7', text: '#166534', dot: '#16A34A', label: 'Present', letter: 'P' },
  absent: { bg: '#D92D20', text: '#FFFFFF', dot: '#D92D20', label: 'Absent', letter: 'A' },
  late: { bg: '#FEF3C7', text: '#92400E', dot: '#D97706', label: 'Late', letter: 'L' },
  half_day: { bg: '#CCFBF1', text: '#115E59', dot: '#0D9488', label: 'Half day', letter: 'H' },
  on_leave: { bg: '#EDE9FE', text: '#5B21B6', dot: '#6D1ECC', label: 'On leave', letter: 'V' },
  holiday: { bg: '#DBEAFE', text: '#1E40AF', dot: '#2563EB', label: 'Holiday', letter: 'F' },
  day_off: { bg: '#FEE4E2', text: '#B42318', dot: '#F97066', label: 'Weekly off', letter: 'O' },
  pending: { bg: '#FFFFFF', text: '#5B21B6', dot: '#6D1ECC', label: 'Pending', letter: '?', dashed: true },
  needs_correction: { bg: '#FEF3C7', text: '#92400E', dot: '#D97706', label: 'Needs correction', letter: '!' },
  not_signed_in: { bg: '#F1F5F9', text: '#475569', dot: '#94A3B8', label: 'Not signed in yet', letter: '–' },
  worked_on_day_off: { bg: '#DCFCE7', text: '#166534', dot: '#16A34A', label: 'Worked on day off', letter: 'W' },
  not_tracked: { bg: '#F8F7FB', text: '#5F5875', dot: '#CBD5E1', label: 'Not tracked', letter: '·' },
} as const;

const AVATAR_TONES = [
  { bg: '#EDE9FE', text: '#4C1D95' },
  { bg: '#DBEAFE', text: '#1E40AF' },
  { bg: '#DCFCE7', text: '#166534' },
  { bg: '#CCFBF1', text: '#115E59' },
  { bg: '#FEF3C7', text: '#92400E' },
  { bg: '#FCE7F3', text: '#9D174D' },
  { bg: '#E0E7FF', text: '#3730A3' },
  { bg: '#FFEDD5', text: '#9A3412' },
];

function getAvatarTone(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function BrandLogo({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src={AVANZAR_LOGO_SRC}
      alt="Avanzar logo"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`shrink-0 rounded-[10px] object-contain select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'md' | 'sm';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-[10px] portal-transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D1ECC]';
  const heights = size === 'sm' ? 'h-8.5 px-3 text-[13px]' : 'h-10 px-4 text-[14px]';
  const styles: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#6D1ECC] text-white hover:bg-[#5B18AD] active:bg-[#3C1B8A]',
    secondary: 'bg-white text-[#1B1530] border border-[#E8E5F0] hover:bg-[#F6F5FA] hover:border-[#D4CEE5]',
    danger: 'bg-[#DC2626] text-white hover:bg-[#B91C1C]',
    success: 'bg-[#166534] text-white hover:bg-[#14532D]',
    ghost: 'bg-transparent text-[#5F5875] hover:text-[#1B1530] hover:bg-[#F0EDF7]',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${base} ${heights} ${styles[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <span
          className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </button>
  );
}

interface FieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function Field({ label, htmlFor, error, hint, required, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-[#1B1530]">
        {label}
        {required ? <span className="text-[#991B1B] ml-0.5">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-[12px] text-[#991B1B] flex items-center gap-1" role="alert">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="text-[12px] text-[#5F5875]">{hint}</p>
      ) : null}
    </div>
  );
}

const inputBase =
  'w-full h-10 px-3 text-[14px] text-[#1B1530] bg-white border border-[#E8E5F0] rounded-[10px] placeholder:text-[#8E87A3] hover:border-[#CFC8E2] focus:border-[#6D1ECC] focus:outline-none focus:ring-2 focus:ring-[#6D1ECC]/15 disabled:bg-[#F6F5FA] disabled:text-[#7E7792] portal-transition';

export function Input({ className = '', ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${inputBase} ${className}`} {...rest} />;
}

export function Select({ className = '', children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${inputBase} pr-8 ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className = '', ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full px-3 py-2.5 text-[14px] text-[#1B1530] bg-white border border-[#E8E5F0] rounded-[10px] placeholder:text-[#8E87A3] hover:border-[#CFC8E2] focus:border-[#6D1ECC] focus:outline-none focus:ring-2 focus:ring-[#6D1ECC]/15 disabled:bg-[#F6F5FA] portal-transition ${className}`}
      {...rest}
    />
  );
}

export function Card({
  children,
  className = '',
  padding = true,
}: {
  children: React.ReactNode;
  className?: string;
  padding?: boolean;
}) {
  return (
    <section
      className={`portal-card ${padding ? 'p-5' : ''} ${className}`}
    >
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div className="min-w-0">
        <h1 className="text-[24px] leading-[1.25] font-semibold tracking-tight text-[#1B1530] text-balance">
          {title}
        </h1>
        {subtitle ? <p className="mt-0.5 text-[14px] text-[#5F5875]">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2.5 shrink-0">{action}</div> : null}
    </div>
  );
}

export function SectionTitle({
  children,
  subtitle,
  action,
}: {
  children: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 mb-4">
      <div className="min-w-0">
        <h2 className="text-[15px] leading-[1.35] font-semibold text-[#1B1530]">{children}</h2>
        {subtitle ? <p className="text-[12px] text-[#5F5875] mt-0.5">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0 -mt-1.5 -mr-2">{action}</div> : null}
    </div>
  );
}

/** Greeting banner — one of the ONLY two places allowed to use the purple brand gradient. Max 120px high on desktop. */
export function GreetingBanner({
  greeting,
  name,
  avatarUrl,
  dateLine,
  summaryLine,
  rightContent,
}: {
  greeting: string;
  name: string;
  avatarUrl?: string;
  dateLine: string;
  summaryLine: string;
  rightContent?: React.ReactNode;
}) {
  return (
    <section
      className="brand-gradient text-white rounded-[14px] px-5 py-4 md:px-6 md:py-5 md:max-h-[120px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-[0_4px_20px_rgba(60,27,138,0.16)]"
    >
      <div className="flex items-center gap-4 min-w-0">
        <div className="ring-2 ring-white/30 rounded-full shrink-0">
          <Avatar name={name} avatarUrl={avatarUrl} size="lg" />
        </div>
        <div className="min-w-0">
          <h1 className="text-[20px] md:text-[24px] leading-[1.2] font-semibold tracking-tight truncate">
            {greeting}, {name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-[13px] md:text-[14px] text-white/85 line-clamp-2">
            {dateLine} · {summaryLine}
          </p>
        </div>
      </div>
      {rightContent ? <div className="shrink-0 flex items-center gap-2.5">{rightContent}</div> : null}
    </section>
  );
}

/** Clickable KPI card matching 20px padding, 14px radius, 30px bold tabular number. */
export function KpiCard({
  label,
  value,
  subtext,
  icon,
  tone = 'brand',
  onClick,
  active = false,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  tone?: 'brand' | 'green' | 'amber' | 'red' | 'teal' | 'blue' | 'pink' | 'slate';
  onClick?: () => void;
  active?: boolean;
}) {
  const tones: Record<typeof tone, string> = {
    brand: 'bg-[#F1ECFE] text-[#6D1ECC]',
    green: 'bg-[#E6F8EE] text-[#067647]',
    amber: 'bg-[#FFF4E0] text-[#B54708]',
    red: 'bg-[#FEECEB] text-[#B42318]',
    teal: 'bg-[#E3F8F5] text-[#0F766E]',
    blue: 'bg-[#EAF1FF] text-[#1D4ED8]',
    pink: 'bg-[#FDEBF4] text-[#BE185D]',
    slate: 'bg-[#F1F5F9] text-[#475569]',
  };
  const body = (
    <>
      <span
        className={`w-10 h-10 sm:w-[52px] sm:h-[52px] rounded-[12px] sm:rounded-[16px] flex items-center justify-center shrink-0 [&_svg]:!w-5 [&_svg]:!h-5 sm:[&_svg]:!w-[22px] sm:[&_svg]:!h-[22px] ${tones[tone]}`}
      >
        {icon}
      </span>
      <span className="block min-w-0">
        <span className="block text-[13px] sm:text-[14px] leading-snug text-[#5F5875]">{label}</span>
        <span className="block mt-0.5 text-[22px] sm:text-[26px] leading-[1.2] font-bold tracking-tight text-[#1B1530] tabular-nums">
          {value}
        </span>
        {subtext ? <span className="block mt-0.5 text-[12px] sm:text-[13px] leading-snug text-[#6F6886]">{subtext}</span> : null}
      </span>
    </>
  );
  const shell =
    'w-full h-full flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 p-4 sm:px-5 sm:py-[18px] text-left rounded-[18px] border bg-gradient-to-br from-white to-[#FBFAFF] shadow-[0_1px_2px_rgba(27,21,48,0.03)]';
  const border = active ? 'border-[#6D1ECC] ring-1 ring-[#6D1ECC]/25' : 'border-[#E8E5F0]';

  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${shell} ${border} portal-transition cursor-pointer hover:border-[#C9BBEA] hover:shadow-[0_10px_24px_rgba(60,27,138,0.09)] hover:-translate-y-0.5`}
    >
      {body}
    </button>
  ) : (
    <div className={`${shell} ${border}`}>{body}</div>
  );
}

/** Semantic status badge with icon + text (never color alone). */
export function StatusLabel({ status }: { status: ApprovalStatus }) {
  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] text-[12px] font-medium whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Approved
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white border border-dashed border-[#6D1ECC] text-[#5B21B6] text-[12px] font-medium whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Pending
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] text-[12px] font-medium whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Rejected
        </span>
      );
    case 'withdrawn':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569] text-[12px] font-medium whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Withdrawn
        </span>
      );
  }
}

export function AttendanceStatusBadge({ status, label }: { status: AttendanceStatus; label?: string }) {
  const c = STATUS_COLORS[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[12px] font-medium whitespace-nowrap"
      style={{ backgroundColor: c.bg, color: c.text }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: c.dot }} aria-hidden="true" />
      {label ?? c.label}
    </span>
  );
}

export function OverBalanceFlag({ days }: { days: number }) {
  if (days <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] text-[12px] font-medium whitespace-nowrap">
      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
      {days % 1 === 0 ? days : days.toFixed(1)} {days === 1 ? 'day' : 'days'} over balance
    </span>
  );
}

export function HolidayTag({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#DBEAFE] text-[#1E40AF] text-[12px] font-medium whitespace-nowrap">
      <CalendarDays className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

export function LeaveTypeText({
  type,
  configs,
}: {
  type: LeaveType;
  configs?: LeaveTypeConfig[];
}) {
  const cfg = (configs ?? DEFAULT_LEAVE_TYPE_CONFIGS).find((c) => c.id === type);
  const label =
    cfg?.label ??
    (type === 'casual'
      ? 'Casual'
      : type === 'sick'
        ? 'Sick'
        : type === 'paid'
          ? 'Paid'
          : 'Optional holiday');
  const bg = cfg?.bgColor ?? (type === 'optional' ? '#DBEAFE' : '#EDE9FE');
  const fg = cfg?.textColor ?? (type === 'optional' ? '#1E40AF' : '#5B21B6');
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[12px] font-medium whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: fg }} aria-hidden="true" />
      {label}
    </span>
  );
}

export function Avatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const dims =
    size === 'xs'
      ? 'w-7 h-7 text-[11px]'
      : size === 'sm'
        ? 'w-8 h-8 text-[12px]'
        : size === 'lg'
          ? 'w-12 h-12 text-[15px]'
          : size === 'xl'
            ? 'w-16 h-16 text-[20px]'
            : 'w-9 h-9 text-[13px]';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${dims} rounded-full object-cover shrink-0 bg-[#EDE9FE] border border-[#E8E5F0]`}
      />
    );
  }

  const tone = getAvatarTone(name);
  return (
    <div
      className={`${dims} rounded-full font-semibold flex items-center justify-center shrink-0 select-none`}
      style={{ backgroundColor: tone.bg, color: tone.text }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}

/** Backward-compatible alias for existing screens. */
export function InitialsAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  return <Avatar name={name} avatarUrl={avatarUrl} size={size} />;
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent portal-transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D1ECC] disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[#6D1ECC]' : 'bg-[#D5D0E2]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm portal-transition ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 border-b border-[#E8E5F0] overflow-x-auto no-scrollbar">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-[14px] font-medium whitespace-nowrap portal-transition cursor-pointer border-b-2 -mb-px ${
              isActive
                ? 'text-[#6D1ECC] border-[#6D1ECC]'
                : 'text-[#5F5875] border-transparent hover:text-[#1B1530]'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.badge === 'number' && tab.badge > 0 ? (
              <span
                className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md tabular-nums ${
                  isActive ? 'bg-[#EDE9FE] text-[#5B21B6]' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                {tab.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function AlertBox({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning' | 'error' | 'success';
  title?: string;
  children: React.ReactNode;
}) {
  const styles = {
    info: 'bg-[#DBEAFE]/55 border-[#BFDBFE] text-[#1E40AF]',
    warning: 'bg-[#FEF3C7]/75 border-[#FDE68A] text-[#92400E]',
    error: 'bg-[#FEE2E2]/75 border-[#FECACA] text-[#991B1B]',
    success: 'bg-[#DCFCE7]/75 border-[#BBF7D0] text-[#166534]',
  }[tone];

  const Icon = tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : AlertTriangle;

  return (
    <div
      className={`flex gap-3 p-3.5 rounded-[10px] border text-[13px] ${styles}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      {icon ? <div className="text-[#9E97B3] mb-2.5">{icon}</div> : null}
      <h3 className="text-[15px] font-semibold text-[#1B1530]">{title}</h3>
      <p className="mt-1 text-[13px] text-[#5F5875] max-w-md">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 bg-[#ECEAF3] rounded-[10px] animate-pulse" />
      ))}
    </div>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidth = 'md:max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="fixed inset-0 bg-[#1B1530]/40 backdrop-blur-[1px] portal-transition"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidth} h-full bg-white flex flex-col border-l border-[#E8E5F0] shadow-2xl portal-transition`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E8E5F0]">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold text-[#1B1530] truncate">{title}</h2>
            {subtitle ? <p className="text-[12px] text-[#5F5875] mt-0.5 truncate">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="w-9 h-9 -mr-1.5 flex items-center justify-center rounded-[10px] text-[#5F5875] hover:text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer portal-transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <div className="px-5 py-3.5 border-t border-[#E8E5F0] bg-[#FAF9FD]">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0 bg-[#1B1530]/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidth} max-h-[92vh] bg-white rounded-t-[18px] sm:rounded-[14px] border border-[#E8E5F0] shadow-2xl flex flex-col`}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#E8E5F0]">
          <h2 className="text-[16px] font-semibold text-[#1B1530]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 -mr-1 flex items-center justify-center rounded-[8px] text-[#5F5875] hover:text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="px-5 py-3.5 border-t border-[#E8E5F0] bg-[#FAF9FD] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[14px] text-[#4A4361] leading-relaxed">{message}</p>
    </Modal>
  );
}

/**
 * User photo upload with square crop & zoom, resized to 256x256 JPEG data URL.
 */
export function PhotoUploadCropModal({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (dataUrl: string) => Promise<void> | void;
}) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const draggingRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!open) {
      setImageSrc(null);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setError('');
    }
  }, [open]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageSrc(String(reader.result));
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!imgRef.current || !imageSrc) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create image canvas.');

      const img = imgRef.current;
      const baseScale = Math.max(256 / img.naturalWidth, 256 / img.naturalHeight);
      const scale = baseScale * zoom;
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const drawX = (256 - drawW) / 2 + offsetX;
      const drawY = (256 - drawH) / 2 + offsetY;

      ctx.fillStyle = '#F6F5FA';
      ctx.fillRect(0, 0, 256, 256);
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      await onSave(dataUrl);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save photo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Upload profile photo"
      onClose={onClose}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!imageSrc} loading={saving}>
            Save photo
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-[#5F5875]">
          Your photo will be cropped to a square and resized to 256×256 px in browser storage.
        </p>

        {error ? <AlertBox tone="error">{error}</AlertBox> : null}

        {!imageSrc ? (
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#D8D2E8] rounded-[14px] py-10 px-4 cursor-pointer hover:border-[#6D1ECC] hover:bg-[#FAF9FD] portal-transition">
            <Upload className="w-7 h-7 text-[#6D1ECC] mb-2" />
            <span className="text-[14px] font-medium text-[#1B1530]">Click to choose an image</span>
            <span className="text-[12px] text-[#5F5875] mt-0.5">JPG, PNG, or WebP up to 5 MB</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
        ) : (
          <div className="space-y-3">
            <div
              className="relative mx-auto w-64 h-64 rounded-full overflow-hidden border-2 border-[#6D1ECC]/40 bg-[#F6F5FA] cursor-move select-none"
              onPointerDown={(e) => {
                draggingRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                setOffsetX(draggingRef.current.ox + (e.clientX - draggingRef.current.x));
                setOffsetY(draggingRef.current.oy + (e.clientY - draggingRef.current.y));
              }}
              onPointerUp={() => {
                draggingRef.current = null;
              }}
            >
              <img
                ref={imgRef}
                src={imageSrc}
                alt="Crop preview"
                draggable={false}
                className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
                style={{
                  transform: `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px)) scale(${zoom})`,
                  minWidth: '100%',
                  minHeight: '100%',
                  objectFit: 'cover',
                }}
              />
            </div>

            <div className="flex items-center gap-3 px-2">
              <ZoomOut className="w-4 h-4 text-[#5F5875]" />
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-[#6D1ECC]"
                aria-label="Zoom"
              />
              <ZoomIn className="w-4 h-4 text-[#5F5875]" />
            </div>

            <div className="flex justify-center">
              <label className="text-[13px] font-medium text-[#6D1ECC] hover:underline cursor-pointer">
                Choose a different image
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
