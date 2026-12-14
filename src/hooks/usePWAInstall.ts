import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallGuidePlatform = 'ios' | 'android_fallback' | 'desktop_fallback';
export type InstallPromptResult = 'accepted' | 'dismissed' | 'unavailable' | 'error';

declare global {
  interface Window {
    __twsilhDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __twsilhAppInstalled?: boolean;
  }
}

export function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const displayModes = [
    '(display-mode: standalone)',
    '(display-mode: fullscreen)',
    '(display-mode: minimal-ui)',
    '(display-mode: window-controls-overlay)',
  ];
  if (
    typeof window.matchMedia === 'function' &&
    displayModes.some((mq) => window.matchMedia(mq).matches)
  ) {
    return true;
  }
  if ((window.navigator as unknown as { standalone?: boolean }).standalone === true) {
    return true;
  }
  if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
    return true;
  }
  return Boolean(window.__twsilhAppInstalled);
}

function detectPlatformDetails(): {
  isIOS: boolean;
  isIOSSafari: boolean;
  isAndroid: boolean;
  guidePlatform: InstallGuidePlatform;
} {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isIOSSafari: false,
      isAndroid: false,
      guidePlatform: 'desktop_fallback',
    };
  }
  const ua = (window.navigator.userAgent || '').toLowerCase();
  const maxTouchPoints = window.navigator.maxTouchPoints ?? 0;
  const isIPadOS = ua.includes('macintosh') && maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isIOSSafari =
    isIOS && /safari/.test(ua) && !/crios|fxios|edgios|opios|duckduckgo/.test(ua);
  const isAndroid = /android/.test(ua);
  const guidePlatform: InstallGuidePlatform = isIOS
    ? 'ios'
    : isAndroid
    ? 'android_fallback'
    : 'desktop_fallback';

  return { isIOS, isIOSSafari, isAndroid, guidePlatform };
}

interface GlobalPWAState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;
const globalState: GlobalPWAState = {
  deferredPrompt:
    typeof window !== 'undefined' ? window.__twsilhDeferredInstallPrompt ?? null : null,
  isInstalled: detectStandaloneMode(),
};

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function setGlobalState(patch: Partial<GlobalPWAState>) {
  let changed = false;
  if ('deferredPrompt' in patch && patch.deferredPrompt !== globalState.deferredPrompt) {
    globalState.deferredPrompt = patch.deferredPrompt ?? null;
    changed = true;
  }
  if ('isInstalled' in patch && typeof patch.isInstalled === 'boolean') {
    if (patch.isInstalled !== globalState.isInstalled) {
      globalState.isInstalled = patch.isInstalled;
      changed = true;
    }
  }
  if (changed) notifyListeners();
}

function ensureGlobalListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (window.__twsilhDeferredInstallPrompt) {
    globalState.deferredPrompt = window.__twsilhDeferredInstallPrompt;
  }
  if (detectStandaloneMode()) {
    globalState.isInstalled = true;
  }

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    const bip = e as BeforeInstallPromptEvent;
    window.__twsilhDeferredInstallPrompt = bip;
    setGlobalState({ deferredPrompt: bip });
  };

  const handlePromptReadyFromHtml = () => {
    if (window.__twsilhDeferredInstallPrompt) {
      setGlobalState({ deferredPrompt: window.__twsilhDeferredInstallPrompt });
    }
  };

  const handleAppInstalled = () => {
    window.__twsilhDeferredInstallPrompt = null;
    window.__twsilhAppInstalled = true;
    setGlobalState({ isInstalled: true, deferredPrompt: null });
  };

  const syncStandalone = () => {
    if (detectStandaloneMode()) {
      setGlobalState({ isInstalled: true, deferredPrompt: null });
    }
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('twsilh-pwa-prompt-ready', handlePromptReadyFromHtml);
  window.addEventListener('appinstalled', handleAppInstalled);
  window.addEventListener('twsilh-pwa-installed', handleAppInstalled);

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncStandalone);
    } else if (typeof (mq as unknown as { addListener?: (cb: () => void) => void }).addListener === 'function') {
      (mq as unknown as { addListener: (cb: () => void) => void }).addListener(syncStandalone);
    }
  }
}

export function usePWAInstall() {
  ensureGlobalListeners();

  const [, setTick] = useState(0);
  const [platform] = useState(() => detectPlatformDetails());

  useEffect(() => {
    ensureGlobalListeners();
    const onChange = () => setTick((n) => n + 1);
    listeners.add(onChange);
    // Sync immediately in case global state updated between render & effect
    onChange();
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const install = async (): Promise<InstallPromptResult> => {
    const promptEvent =
      globalState.deferredPrompt ??
      (typeof window !== 'undefined' ? window.__twsilhDeferredInstallPrompt ?? null : null);

    if (!promptEvent) {
      return 'unavailable';
    }

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (typeof window !== 'undefined') {
        window.__twsilhDeferredInstallPrompt = null;
      }
      if (outcome === 'accepted') {
        if (typeof window !== 'undefined') {
          window.__twsilhAppInstalled = true;
        }
        setGlobalState({ isInstalled: true, deferredPrompt: null });
        return 'accepted';
      }
      setGlobalState({ deferredPrompt: null });
      return 'dismissed';
    } catch {
      if (typeof window !== 'undefined') {
        window.__twsilhDeferredInstallPrompt = null;
      }
      setGlobalState({ deferredPrompt: null });
      return 'error';
    }
  };

  return {
    isInstallable: Boolean(globalState.deferredPrompt),
    isInstalled: globalState.isInstalled,
    isIOS: platform.isIOS,
    isIOSSafari: platform.isIOSSafari,
    isAndroid: platform.isAndroid,
    guidePlatform: platform.guidePlatform,
    install,
  };
}
