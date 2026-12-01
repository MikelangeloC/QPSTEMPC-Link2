const SOUND_PREF_KEY = 'qpstempc_messenger_sound_enabled';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export function isSoundAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(SOUND_PREF_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setSoundAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function playIncomingMessageChime(): void {
  if (!isSoundAlertsEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Gentle two-tone chime (C6 -> E6)
    const tones = [
      { freq: 880, start: now, duration: 0.09, peak: 0.06 },
      { freq: 1174.66, start: now + 0.085, duration: 0.14, peak: 0.05 },
    ];

    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.freq, t.start);
      gain.gain.setValueAtTime(0.0001, t.start);
      gain.gain.exponentialRampToValueAtTime(t.peak, t.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t.start + t.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t.start);
      osc.stop(t.start + t.duration + 0.02);
    }
  } catch {
    // Audio playback blocked before user gesture; fail silently
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showDesktopMessageAlert(title: string, body: string, onClickPath?: string): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;

  try {
    const notif = new Notification(title, {
      body: body.slice(0, 140),
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: onClickPath || 'qpstempc-msg',
    });
    notif.onclick = () => {
      window.focus();
      if (onClickPath && window.location.pathname !== onClickPath) {
        window.history.pushState({}, '', onClickPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
      notif.close();
    };
  } catch {
    // ignore if browser blocks notification construction
  }
}
