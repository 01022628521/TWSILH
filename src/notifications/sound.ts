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

export async function unlockNotificationAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function playIncomingRideRingtone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const pulses = [
      { offset: 0.0, freq: 880, dur: 0.14 },
      { offset: 0.14, freq: 1174.66, dur: 0.14 },
      { offset: 0.28, freq: 1318.51, dur: 0.18 },
      { offset: 0.56, freq: 880, dur: 0.14 },
      { offset: 0.7, freq: 1174.66, dur: 0.14 },
      { offset: 0.84, freq: 1567.98, dur: 0.24 },
    ];

    for (const p of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(p.freq, now + p.offset);

      gain.gain.setValueAtTime(0.001, now + p.offset);
      gain.gain.exponentialRampToValueAtTime(0.24, now + p.offset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.offset + p.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + p.offset);
      osc.stop(now + p.offset + p.dur + 0.01);
    }
  } catch {
    // Audio playback may be blocked until first user gesture
  }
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
