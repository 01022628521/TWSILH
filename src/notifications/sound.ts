import { Priority } from './types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function playNotificationChime(priority: Priority): void {
  if (priority === 'P3') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes =
      priority === 'P0'
        ? [880, 660, 880, 990]
        : priority === 'P1'
        ? [784, 1046]
        : [587.33, 880];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = priority === 'P0' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(
        priority === 'P0' ? 0.12 : 0.06,
        now + idx * 0.11 + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.15);
    });
  } catch {
    // Audio playback may be blocked until first user gesture
  }
}

export function canUseBrowserPush(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserPushPermission(): NotificationPermission | 'unsupported' {
  if (!canUseBrowserPush()) return 'unsupported';
  return window.Notification.permission;
}

export async function requestBrowserPushPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!canUseBrowserPush()) return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function triggerBrowserPushNotification(
  title: string,
  body: string,
  tag?: string
): void {
  if (!canUseBrowserPush()) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    new window.Notification(title, {
      body,
      tag,
      dir: 'rtl',
      lang: 'ar',
    });
  } catch {
    // Ignore restricted iframe notification context errors
  }
}
