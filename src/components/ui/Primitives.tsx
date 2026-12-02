import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  CheckCircle2,
  Clock,
  Inbox,
  X,
  XCircle,
} from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between pb-4 border-b border-link-border">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-link-deep">
            {eyebrow}
          </p>
        )}
        <h1 className="text-xl sm:text-2xl font-semibold text-link-text-strong tracking-tight text-balance leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-[13px] text-link-text-muted leading-relaxed max-w-3xl">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  footer,
  noPadding = false,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  noPadding?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-link-surface border border-link-border rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden ${className}`}
    >
      {(title || action) && (
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-link-border-subtle bg-link-surface-alt">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-link-text-strong tracking-tight truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-link-text-muted mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
      {footer && (
        <div className="px-5 py-3 border-t border-link-border-subtle bg-link-surface-alt text-xs text-link-text-muted">
          {footer}
        </div>
      )}
    </section>
  );
}

export function StatusIndicator({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  let Icon = Clock;
  let textCls = 'text-link-text';
  let bgCls = 'bg-link-surface-alt border-link-border';

  if (
    [
      'active',
      'completed',
      'approved',
      'verified',
      'published',
      'operational',
      'good',
      'in_stock',
      'resolved',
      'closed',
      'healthy',
      'accepted',
      'sent',
      'delivered',
      'configured',
      'released',
      'confirmed',
      'checked_out',
    ].includes(s)
  ) {
    Icon = CheckCircle2;
    textCls = 'text-link-success';
    bgCls = 'bg-link-success-bg border-link-success-border';
  } else if (
    [
      'in_progress',
      'in_review',
      'under_review',
      'assigned',
      'data_collection',
      'analysis',
      'proposal',
      'planning',
      'configured_inactive',
      'scheduled',
      'pmes_scheduled',
      'for_release',
      'sending',
      'submitted',
      'open',
      'checked_in',
    ].includes(s)
  ) {
    Icon = Clock;
    textCls = 'text-link-info';
    bgCls = 'bg-link-info-bg border-link-info-border';
  } else if (
    [
      'pending',
      'pending_approval',
      'awaiting_comakers',
      'needs_documents',
      'clarification_needed',
      'returned',
      'low_stock',
      'needs_service',
      'on_hold',
      'delayed',
      'suspended',
      'draft',
      'unconfigured',
      'unavailable',
      'provider_unconfigured',
      'suppressed_opt_out',
    ].includes(s)
  ) {
    Icon = AlertTriangle;
    textCls = 'text-link-warning';
    bgCls = 'bg-link-warning-bg border-link-warning-border';
  } else if (
    [
      'blocked',
      'rejected',
      'declined',
      'critical',
      'urgent',
      'escalated',
      'overdue',
      'out_of_stock',
      'out_of_service',
      'deactivated',
      'degraded',
      'failed',
      'error',
      'expired',
      'cancelled',
    ].includes(s)
  ) {
    Icon = XCircle;
    textCls = 'text-link-danger';
    bgCls = 'bg-link-danger-bg border-link-danger-border';
  }

  const label = s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${textCls} ${bgCls}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{label || 'Unknown'}</span>
    </span>
  );
}

export function PriorityText({ priority }: { priority: string }) {
  const p = (priority || 'medium').toLowerCase();
  const cfg =
    p === 'critical' || p === 'urgent'
      ? { text: 'text-link-danger font-semibold', dot: 'bg-link-danger' }
      : p === 'high'
        ? { text: 'text-link-warning font-medium', dot: 'bg-link-warning' }
        : p === 'low'
          ? { text: 'text-link-text-muted', dot: 'bg-link-border-strong' }
          : { text: 'text-link-text font-medium', dot: 'bg-link-green' };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs capitalize whitespace-nowrap ${cfg.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />
      <span>{p}</span>
    </span>
  );
}

export function DeadlineLabel({
  date,
  status,
}: {
  date?: string | null;
  status?: string;
}) {
  if (!date) {
    return <span className="font-mono text-[12px] text-link-text-muted tabular-nums">—</span>;
  }

  const normalized = (status || '').toLowerCase();
  const isClosed = ['completed', 'closed', 'cancelled', 'archived', 'resolved', 'approved'].includes(normalized);
  const dueTime = new Date(date.includes('T') ? date : `${date}T23:59:59`).getTime();
  const now = Date.now();
  const diffDays = Number.isNaN(dueTime) ? null : Math.ceil((dueTime - now) / 86400_000);

  const isOverdue = !isClosed && diffDays !== null && diffDays < 0;
  const isDueSoon = !isClosed && diffDays !== null && diffDays >= 0 && diffDays <= 2;

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono text-[12px] tabular-nums whitespace-nowrap ${
        isOverdue
          ? 'text-link-danger font-semibold'
          : isDueSoon
            ? 'text-link-warning font-medium'
            : 'text-link-text'
      }`}
    >
      {(isOverdue || isDueSoon) && <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{formatDate(date)}</span>
      {isOverdue && (
        <span className="font-sans text-[11px] font-semibold text-link-danger">
          (Overdue)
        </span>
      )}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: CustomIcon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const Icon = CustomIcon || Inbox;
  return (
    <div className="flex flex-col items-center justify-center py-9 px-6 text-center border border-link-border rounded-lg bg-link-surface-alt">
      <div className="w-9 h-9 rounded-md bg-link-surface border border-link-border flex items-center justify-center mb-2.5">
        <Icon className="w-4 h-4 text-link-text-muted" aria-hidden="true" />
      </div>
      <p className="text-[13px] font-semibold text-link-text-strong">{title}</p>
      <p className="text-[12px] text-link-text-muted mt-1 max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
}

export function LoadingRows({
  rows = 5,
  variant = 'list',
}: {
  rows?: number;
  variant?: 'list' | 'cards' | 'dashboard';
}) {
  if (variant === 'dashboard') {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading workspace">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-link-border">
          <div className="space-y-1.5">
            <div className="h-6 w-52 rounded qp-skeleton" />
            <div className="h-3.5 w-72 max-w-full rounded qp-skeleton" />
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-24 rounded-md qp-skeleton" />
            <div className="h-8 w-24 rounded-md qp-skeleton" />
          </div>
        </div>
        <div className="bg-link-surface border border-link-border rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-link-border">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="p-3.5 space-y-2">
              <div className="h-3 w-24 rounded qp-skeleton" />
              <div className="h-6 w-14 rounded qp-skeleton" />
            </div>
          ))}
        </div>
        <div className="bg-link-surface border border-link-border rounded-md grid grid-cols-1 lg:grid-cols-[minmax(0,1.85fr)_minmax(300px,1fr)] divide-y lg:divide-y-0 lg:divide-x divide-link-border">
          <div className="p-4 space-y-2.5">
            <div className="h-8 w-72 rounded qp-skeleton" />
            <div className="h-10 w-full rounded qp-skeleton" />
            <div className="h-10 w-full rounded qp-skeleton" />
            <div className="h-10 w-full rounded qp-skeleton" />
            <div className="h-10 w-full rounded qp-skeleton" />
          </div>
          <div className="p-4 space-y-3 bg-link-surface-alt">
            <div className="h-4 w-36 rounded qp-skeleton" />
            <div className="h-11 w-full rounded qp-skeleton" />
            <div className="h-11 w-full rounded qp-skeleton" />
            <div className="h-11 w-full rounded qp-skeleton" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true" aria-label="Loading cards">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="bg-link-surface border border-link-border rounded-xl p-5 space-y-3">
            <div className="flex justify-between gap-3">
              <div className="h-4 w-16 rounded qp-skeleton" />
              <div className="h-5 w-20 rounded qp-skeleton" />
            </div>
            <div className="h-5 w-3/4 rounded qp-skeleton" />
            <div className="h-3 w-full rounded qp-skeleton" />
            <div className="h-3 w-2/3 rounded qp-skeleton" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-11 rounded-lg border border-link-border qp-skeleton"
        />
      ))}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-link-danger-bg border border-link-danger-border text-sm text-link-danger"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span className="leading-snug">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium rounded-md border border-link-danger-border bg-link-surface hover:bg-link-danger-bg transition-colors whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-xl',
  isDirty = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
  isDirty?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const isDirtyRef = useRef(isDirty);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  onCloseRef.current = onClose;
  isDirtyRef.current = isDirty;

  useEffect(() => {
    if (!open) {
      setConfirmDiscard(false);
    }
  }, [open]);

  const requestClose = () => {
    if (isDirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    onCloseRef.current();
  };

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const getFocusables = (container: HTMLElement) =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const focusables = getFocusables(container);
      const firstInput = focusables.find(
        (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
      );
      (firstInput || focusables[0] || closeBtnRef.current || container).focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isDirtyRef.current) {
          setConfirmDiscard(true);
        } else {
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = getFocusables(container);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-[1px] p-3 sm:p-4 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`qp-modal-enter w-full ${maxWidth} bg-link-surface border border-link-border-strong rounded-xl shadow-xl overflow-visible my-3 sm:my-4 focus:outline-none`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-link-border-subtle bg-link-surface-alt rounded-t-xl">
          <h3 id={titleId} className="text-base font-semibold text-link-text-strong tracking-tight">
            {title}
          </h3>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={requestClose}
            aria-label="Close modal"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {confirmDiscard && (
          <div
            role="alert"
            className="px-5 py-3 bg-link-warning-bg border-b border-link-warning-border flex flex-wrap items-center justify-between gap-2 text-xs text-link-warning"
          >
            <span className="font-medium">
              You have unsaved changes in this form. Discard them?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2.5 py-1 rounded-md border border-link-warning-border bg-link-surface text-link-warning font-medium hover:bg-link-warning-bg transition-colors"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-md bg-[#B91C1C] text-white font-medium hover:bg-[#991B1B] transition-colors"
              >
                Discard Changes
              </button>
            </div>
          </div>
        )}
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export function FormField({
  label,
  required = false,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: (props: {
    id: string;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
  }) => React.ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
        {required && (
          <span className="text-link-danger ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error) || undefined,
        'aria-describedby': describedBy,
      })}
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-xs text-link-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1 text-[11px] text-link-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function SortableHeader<K extends string>({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
  className = '',
}: {
  label: string;
  sortKey: K;
  activeKey: K;
  direction: 'asc' | 'desc';
  onSort: (key: K) => void;
  className?: string;
}) {
  const isActive = activeKey === sortKey;
  return (
    <th
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 font-medium text-left hover:text-link-text-strong transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep rounded ${
          isActive ? 'text-link-text-strong' : ''
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          direction === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-link-deep shrink-0" aria-hidden="true" />
          ) : (
            <ArrowDown className="w-3 h-3 text-link-deep shrink-0" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-link-text-muted opacity-60 shrink-0" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[QPSTEMPC LINK] Unhandled UI error:', error, info.componentStack);
    const msg = error instanceof Error ? error.message : String(error || '');
    const isStaleBundleMismatch =
      /reading 'use(State|Effect|Context|Ref|Memo|Callback|Reducer)'/i.test(msg) ||
      /Invalid hook call/i.test(msg) ||
      /Failed to fetch dynamically imported module/i.test(msg) ||
      /Importing a module script failed/i.test(msg);
    if (isStaleBundleMismatch) {
      try {
        const key = 'qpstempc_chunk_reload_at';
        const last = Number(window.sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 10_000) {
          window.sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-link-canvas flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-link-surface border border-link-border rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 text-link-danger">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-semibold text-link-text-strong">
                Something went wrong in this screen
              </h1>
            </div>
            <p className="text-sm text-link-text leading-relaxed">
              QPSTEMPC LINK encountered an unexpected interface error. Your saved records remain intact on the server.
            </p>
            {this.state.message && (
              <p className="text-xs font-mono bg-link-surface-alt border border-link-border-subtle rounded p-2.5 text-link-text-muted break-words">
                {this.state.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={primaryBtnClass}
              >
                Reload Workspace
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/';
                }}
                className={secondaryBtnClass}
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md bg-link-accent-bg text-white hover:bg-link-accent-hover active:scale-[0.99] transition-[background-color,transform] duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep disabled:opacity-50 disabled:pointer-events-none';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover hover:text-link-text-strong active:scale-[0.99] transition-[background-color,border-color,color,transform] duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep disabled:opacity-50 disabled:pointer-events-none';

export const inputClass =
  'w-full px-3 py-2 text-[13px] bg-link-surface border border-link-border-strong rounded-md text-link-text-strong placeholder:text-link-text-muted hover:border-link-text-muted focus:outline-none focus:border-link-deep focus:ring-2 focus:ring-link-deep/20 transition-[border-color,box-shadow] duration-150';

export const labelClass = 'block text-[12px] font-medium text-link-text mb-1.5';

/* ============================================================================
 * QPSTEMPC LINK Design System — Phase 0 Additive Institutional Primitives
 * (Backwards-compatible alongside Panel / PageHeader / StatusIndicator)
 * ============================================================================ */

export interface MetricLedgerItem {
  id: string;
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  active?: boolean;
  onClick?: () => void;
}

/**
 * Unified horizontal hairline-divided operational metric strip.
 * Replaces scattered floating KPI card grids with up to 5 quiet, tabular figures.
 */
export function MetricLedger({
  items,
  ariaLabel = 'Operational metrics',
  className = '',
}: {
  items: MetricLedgerItem[];
  ariaLabel?: string;
  className?: string;
}) {
  if (items.length === 0) return null;

  const colClass =
    items.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : items.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : items.length === 4
          ? 'grid-cols-2 lg:grid-cols-4'
          : 'grid-cols-2 lg:grid-cols-5';

  const toneText = (tone?: MetricLedgerItem['tone']) => {
    if (tone === 'danger') return 'text-link-danger';
    if (tone === 'warning') return 'text-link-warning';
    if (tone === 'accent') return 'text-link-deep';
    return 'text-link-text-strong';
  };

  return (
    <section
      aria-label={ariaLabel}
      className={`bg-link-surface border border-link-border rounded-md overflow-hidden grid ${colClass} divide-y lg:divide-y-0 lg:divide-x divide-link-border ${className}`}
    >
      {items.map((item, idx) => {
        const interactive = typeof item.onClick === 'function';
        const spanClass =
          items.length === 5 && idx === 4 ? 'col-span-2 lg:col-span-1' : '';
        const borderRightTablet =
          idx % 2 === 0 && !(items.length === 5 && idx === 4)
            ? 'border-r border-link-border lg:border-r-0'
            : '';
        const content = (
          <>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[12px] font-medium text-link-text-muted truncate">{item.label}</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className={`link-metric-figure ${toneText(item.tone)}`}>{item.value}</span>
              {item.hint && (
                <span className="text-[12px] text-link-text-muted truncate">{item.hint}</span>
              )}
            </div>
          </>
        );

        if (interactive) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-pressed={item.active}
              className={`relative text-left px-4 py-3 transition-colors focus-visible:z-10 ${spanClass} ${borderRightTablet} ${
                item.active
                  ? 'bg-link-tint before:content-[""] before:absolute before:inset-x-0 before:bottom-0 before:h-[2px] before:bg-link-deep'
                  : 'bg-link-surface hover:bg-link-surface-hover'
              }`}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={item.id} className={`px-4 py-3 bg-link-surface ${spanClass} ${borderRightTablet}`}>
            {content}
          </div>
        );
      })}
    </section>
  );
}

export interface UnderlineTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  tone?: 'default' | 'danger' | 'warning';
}

/**
 * Crisp bottom-underlined horizontal navigation tabs.
 * Replaces grey segmented pill tracks with clean 2px theme-accent active indicators.
 */
export function UnderlineTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Section views',
  rightSlot,
  className = '',
}: {
  tabs: UnderlineTabItem<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  rightSlot?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-link-border ${className}`}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex items-center gap-1 overflow-x-auto -mb-px"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          const countTone =
            tab.tone === 'danger' && (tab.count ?? 0) > 0
              ? 'text-link-danger font-semibold'
              : tab.tone === 'warning' && (tab.count ?? 0) > 0
                ? 'text-link-warning font-semibold'
                : isActive
                  ? 'text-link-deep font-semibold'
                  : 'text-link-text-muted';

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                isActive
                  ? 'border-link-deep text-link-text-strong font-semibold'
                  : 'border-transparent text-link-text-muted font-medium hover:text-link-text-strong hover:border-link-border-strong'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className={`font-mono text-[12px] tabular-nums ${countTone}`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="pb-1.5 shrink-0">{rightSlot}</div>}
    </div>
  );
}

/**
 * Quiet semantic status dot + plain 12px text for ordinary operational rows.
 * Reserves subtle tonal framing strictly for genuine exception states when `highlightExceptions` is true.
 */
export function StatusDot({
  status,
  labelOverride,
  highlightExceptions = true,
}: {
  status: string;
  labelOverride?: string;
  highlightExceptions?: boolean;
}) {
  const s = (status || '').toLowerCase();
  let dotCls = 'bg-link-text-muted';
  let textCls = 'text-link-text';
  let isException = false;

  if (
    [
      'active',
      'completed',
      'approved',
      'verified',
      'verified_member',
      'published',
      'operational',
      'good',
      'in_stock',
      'resolved',
      'closed',
      'healthy',
      'accepted',
      'sent',
      'delivered',
      'confirmed',
    ].includes(s)
  ) {
    dotCls = 'bg-link-green';
    textCls = 'text-link-success';
  } else if (
    [
      'in_progress',
      'in_review',
      'under_review',
      'assigned',
      'open',
      'submitted',
      'scheduled',
      'planning',
      'todo',
    ].includes(s)
  ) {
    dotCls = 'bg-link-deep';
    textCls = 'text-link-text-strong';
  } else if (
    [
      'pending',
      'pending_approval',
      'pending_assignment',
      'waiting_for_member',
      'waiting_for_department',
      'low_stock',
      'needs_service',
      'on_hold',
      'delayed',
      'returned',
      'clarification_needed',
      'reopened',
    ].includes(s)
  ) {
    dotCls = 'bg-link-warning';
    textCls = 'text-link-warning';
  } else if (
    [
      'blocked',
      'rejected',
      'declined',
      'critical',
      'urgent',
      'escalated',
      'overdue',
      'out_of_stock',
      'out_of_service',
      'degraded',
      'failed',
      'error',
      'expired',
      'cancelled',
    ].includes(s)
  ) {
    dotCls = 'bg-link-danger';
    textCls = 'text-link-danger font-semibold';
    isException = true;
  }

  const label =
    labelOverride || s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Unknown';

  if (highlightExceptions && isException) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-link-danger-border bg-link-danger-bg text-[12px] font-semibold text-link-danger whitespace-nowrap shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-link-danger shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap shrink-0 ${textCls}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/**
 * Architectural hairline-divided split workbench surface.
 * Replaces stacked floating cards with an asymmetric primary workbench + contextual side rail.
 */
export function SplitWorkspace({
  primary,
  secondary,
  ratio = '65-35',
  className = '',
}: {
  primary: React.ReactNode;
  secondary: React.ReactNode;
  ratio?: '65-35' | '70-30';
  className?: string;
}) {
  const gridCols =
    ratio === '70-30'
      ? 'lg:grid-cols-[minmax(0,2.25fr)_minmax(290px,1fr)]'
      : 'lg:grid-cols-[minmax(0,1.85fr)_minmax(300px,1fr)]';

  return (
    <div
      className={`bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 ${gridCols} divide-y lg:divide-y-0 lg:divide-x divide-link-border ${className}`}
    >
      <div className="min-w-0 bg-link-surface">{primary}</div>
      <aside className="min-w-0 bg-link-surface-alt">{secondary}</aside>
    </div>
  );
}

/**
 * Keyboard-accessible slide-over detail inspector for examining records without leaving a queue.
 */
export function SlideOverInspector({
  open,
  onClose,
  title,
  code,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  code?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const headingId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (prev && document.contains(prev)) prev.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex justify-end"
    >
      <div
        className="flex-1 bg-black/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="w-full max-w-[420px] h-full bg-link-surface border-l border-link-border shadow-[0_8px_28px_rgba(0,0,0,0.2)] flex flex-col">
        <div className="shrink-0 px-5 py-3.5 border-b border-link-border flex items-start justify-between gap-3">
          <div className="min-w-0">
            {code && <p className="link-code text-link-deep font-semibold">{code}</p>}
            <h2 id={headingId} className="link-section-title mt-0.5 truncate">
              {title}
            </h2>
            {subtitle && <p className="link-meta mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close detail inspector"
            className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="shrink-0 px-5 py-3 border-t border-link-border bg-link-surface-alt flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
