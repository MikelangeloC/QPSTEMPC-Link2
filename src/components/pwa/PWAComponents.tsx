import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Smartphone, WifiOff } from 'lucide-react';
import { apiPatch, apiPost, apiPut } from '../../lib/api.ts';
import {
  clearLastDroppedOfflineLabels,
  flushOfflineQueue,
  getLastDroppedOfflineLabels,
  getOfflineQueue,
  hydrateOfflineQueue,
  subscribeOfflineQueue,
} from '../../lib/offlineQueue.ts';
import { useRealtimeSubscription } from '../../lib/realtimeClient.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true)
  );
  const [isIOS] = useState(() => {
    if (typeof navigator === 'undefined') return false;
    return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream;
  });

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
    return outcome === 'accepted';
  };

  return {
    canPromptInstall: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIosTip, setShowIosTip] = useState(false);

  if (isInstalled) return null;
  if (!canPromptInstall && !isIOS) return null;

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          if (canPromptInstall) {
            void promptInstall();
          } else if (isIOS) {
            setShowIosTip((s) => !s);
          }
        }}
        className={`inline-flex items-center gap-1.5 text-xs font-semibold border border-link-deep text-link-deep bg-link-tint hover:bg-link-tint transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-2.5 py-1.5 rounded-md' : 'min-h-[44px] px-3 py-2 rounded-xl'
        }`}
      >
        {isIOS ? <Smartphone className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        <span>{compact ? 'Install App' : 'Install Member App'}</span>
      </button>

      {showIosTip && (
        <div className="absolute right-0 top-12 z-50 w-64 p-3 rounded-xl bg-link-surface border border-link-border-strong shadow-lg text-xs text-link-text">
          <p className="font-semibold text-link-text-strong mb-1">Install on iPhone / iPad</p>
          <p>Tap Safari&apos;s Share icon, then choose <strong>Add to Home Screen</strong> to install QPSTEMPC LINK.</p>
          <button
            type="button"
            onClick={() => setShowIosTip(false)}
            className="mt-2 text-[11px] font-semibold text-link-deep"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

export function OfflineIndicator() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pendingCount, setPendingCount] = useState(() => getOfflineQueue().length);
  const [droppedLabels, setDroppedLabels] = useState<string[]>(() => getLastDroppedOfflineLabels());
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const onQueueChange = () => {
      setPendingCount(getOfflineQueue().length);
      setDroppedLabels([...getLastDroppedOfflineLabels()]);
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    const unsub = subscribeOfflineQueue(onQueueChange);
    void hydrateOfflineQueue();
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      unsub();
    };
  }, []);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await flushOfflineQueue(async (item) => {
        const headers = item.idempotencyKey ? { 'X-Idempotency-Key': item.idempotencyKey } : undefined;
        if (item.method === 'POST') {
          await apiPost(item.path, item.body, headers);
        } else if (item.method === 'PATCH') {
          await apiPatch(item.path, item.body, headers);
        } else if (item.method === 'PUT') {
          await apiPut(item.path, item.body, headers);
        }
      });
    } finally {
      setSyncing(false);
    }
  };

  if (online && pendingCount === 0 && droppedLabels.length === 0) return null;

  return (
    <div
      role="status"
      className="no-print bg-link-warning-bg border-b border-link-warning-border px-4 py-2 text-xs text-link-warning flex flex-wrap items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      {!online ? (
        <span>
          Offline mode — recently viewed records remain available
          {pendingCount > 0
            ? `, and ${pendingCount} queued update${pendingCount === 1 ? '' : 's'} will sync automatically once connected.`
            : '; new updates will queue automatically until reconnected.'}
        </span>
      ) : pendingCount > 0 ? (
        <>
          <span>
            Connection restored — {pendingCount} queued offline update{pendingCount === 1 ? '' : 's'} ready to sync.
          </span>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleManualSync()}
            className="inline-flex items-center gap-1 font-semibold text-link-deep hover:underline"
          >
            <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </>
      ) : (
        <>
          <span>
            {droppedLabels.length} queued offline update{droppedLabels.length === 1 ? '' : 's'} could not be synced ({droppedLabels.join(', ')}). Please re-apply if needed.
          </span>
          <button
            type="button"
            onClick={() => clearLastDroppedOfflineLabels()}
            className="font-semibold text-link-warning underline hover:text-link-warning"
          >
            Dismiss
          </button>
        </>
      )}
    </div>
  );
}

export function useWebSocketMessaging(
  scope: 'member' | 'staff',
  enabledOrToken: string | boolean | null,
  onEvent: (event: Record<string, unknown>) => void
) {
  useRealtimeSubscription(scope, Boolean(enabledOrToken), onEvent);
}
