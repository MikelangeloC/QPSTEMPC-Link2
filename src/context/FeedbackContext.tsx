import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { Modal, primaryBtnClass, secondaryBtnClass } from '../components/ui/Primitives.tsx';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

interface FeedbackContextValue {
  notify: (message: string, tone?: ToastTone) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  warning: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const confirmResolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, tone === 'error' ? 6500 : 4200);
    },
    [dismissToast]
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      if (confirmResolverRef.current) {
        confirmResolverRef.current(false);
      }
      confirmResolverRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const settleConfirm = useCallback((accepted: boolean) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) resolver(accepted);
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({
      notify,
      success: (msg: string) => notify(msg, 'success'),
      error: (msg: string) => notify(msg, 'error'),
      info: (msg: string) => notify(msg, 'info'),
      warning: (msg: string) => notify(msg, 'warning'),
      confirm,
    }),
    [notify, confirm]
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Accessible Global Confirmation Modal */}
      <Modal
        open={Boolean(confirmState)}
        onClose={() => settleConfirm(false)}
        title={confirmState?.title || 'Confirm Action'}
        maxWidth="max-w-md"
      >
        {confirmState && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              {confirmState.tone === 'danger' ? (
                <AlertTriangle className="w-5 h-5 text-link-danger shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Info className="w-5 h-5 text-link-deep shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <p className="text-sm text-link-text leading-relaxed">{confirmState.message}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-link-border-subtle">
              <button
                type="button"
                onClick={() => settleConfirm(false)}
                className={secondaryBtnClass}
              >
                {confirmState.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => settleConfirm(true)}
                className={
                  confirmState.tone === 'danger'
                    ? 'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-[#B91C1C] text-white hover:bg-[#991B1B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]'
                    : primaryBtnClass
                }
              >
                {confirmState.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Accessible Global Toast Live Region */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-16 lg:bottom-5 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none no-print"
      >
        {toasts.map((t) => {
          const styles =
            t.tone === 'success'
              ? 'bg-link-success-bg border-link-success-border text-link-success'
              : t.tone === 'error'
                ? 'bg-link-danger-bg border-link-danger-border text-link-danger'
                : t.tone === 'warning'
                  ? 'bg-link-warning-bg border-link-warning-border text-link-warning'
                  : 'bg-link-surface border-link-border-strong text-link-text-strong';
          const Icon =
            t.tone === 'success'
              ? CheckCircle2
              : t.tone === 'error'
                ? AlertCircle
                : t.tone === 'warning'
                  ? AlertTriangle
                  : Info;
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={`qp-toast-enter pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm ${styles}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-snug break-words font-medium">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-md opacity-70 hover:opacity-100 hover:bg-black/10 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
}
