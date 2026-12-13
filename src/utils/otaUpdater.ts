const LAST_RELOADED_BUILD_KEY = 'lar_ota_last_reloaded_build_v1';
const LAST_RELOAD_TS_KEY = 'lar_ota_last_reload_ts_v1';
const RELOAD_COOLDOWN_MS = 10_000;
const MIN_CHECK_INTERVAL_MS = 3_000;
const PERIODIC_CHECK_INTERVAL_MS = 5 * 60 * 1000;

let initialized = false;
let isChecking = false;
let isReloading = false;
let lastCheckAt = 0;
let swRegistrationRef: ServiceWorkerRegistration | null = null;
let swScriptUrl = '/sw.js';

function getCurrentBuildId(): string {
  try {
    return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'dev';
  } catch {
    return 'dev';
  }
}

function readSessionValue(key: string): string {
  try {
    return window.sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage restriction errors in sandboxed WebViews
  }
}

function canSafelyReload(targetBuildId: string): boolean {
  if (isReloading) return false;

  const lastReloadAt = Number(readSessionValue(LAST_RELOAD_TS_KEY) || '0');
  if (Number.isFinite(lastReloadAt) && Date.now() - lastReloadAt < RELOAD_COOLDOWN_MS) {
    return false;
  }

  if (targetBuildId && targetBuildId !== 'sw-controller') {
    const lastBuild = readSessionValue(LAST_RELOADED_BUILD_KEY);
    if (lastBuild === targetBuildId) {
      return false;
    }
  }

  return true;
}

async function flushStaleAppCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cacheNames = await window.caches.keys();
    await Promise.all(
      cacheNames.map((name) => {
        // Keep Google Fonts cache warm; flush HTML/JS/CSS and Workbox app caches
        if (name.includes('fonts')) {
          return Promise.resolve(false);
        }
        return window.caches.delete(name);
      }),
    );
  } catch {
    // Non-fatal in restricted WebViews
  }
}

async function performSilentReload(targetBuildId: string, clearCaches: boolean): Promise<void> {
  if (!canSafelyReload(targetBuildId)) return;
  isReloading = true;

  writeSessionValue(LAST_RELOAD_TS_KEY, String(Date.now()));
  if (targetBuildId && targetBuildId !== 'sw-controller') {
    writeSessionValue(LAST_RELOADED_BUILD_KEY, targetBuildId);
  }

  if (clearCaches) {
    await flushStaleAppCaches();
  }

  // Reload silently so the browser / Android WebView boots the latest build
  window.location.reload();
}

async function fetchLatestServerBuildId(): Promise<string | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { buildId?: unknown };
    if (typeof payload?.buildId === 'string' && payload.buildId.trim().length > 0) {
      return payload.buildId.trim();
    }
  } catch {
    // Offline or transient network error — keep running current build smoothly
  }
  return null;
}

function activateWaitingWorker(registration: ServiceWorkerRegistration | null): void {
  if (!registration?.waiting) return;
  try {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    // Ignore postMessage failure
  }
}

export async function checkForAppUpdate(
  trigger: 'startup' | 'visibilitychange' | 'pageshow' | 'focus' | 'online' | 'periodic',
): Promise<void> {
  if (typeof window === 'undefined' || isReloading || isChecking) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const now = Date.now();
  if (trigger !== 'startup' && now - lastCheckAt < MIN_CHECK_INTERVAL_MS) {
    return;
  }

  isChecking = true;
  lastCheckAt = now;

  try {
    // 1. Check lightweight server build fingerprint (works in both Android WebView & mobile browsers)
    const currentBuildId = getCurrentBuildId();
    const serverBuildId = await fetchLatestServerBuildId();

    if (
      serverBuildId &&
      serverBuildId !== 'dev' &&
      currentBuildId !== 'dev' &&
      serverBuildId !== currentBuildId
    ) {
      if (swRegistrationRef) {
        try {
          await swRegistrationRef.update();
          activateWaitingWorker(swRegistrationRef);
        } catch {
          // Proceed with cache flush & silent reload even if SW update throws
        }
      }
      await performSilentReload(serverBuildId, true);
      return;
    }

    // 2. Check Service Worker script directly with no-store to bypass WebView HTTP caches
    if (swRegistrationRef) {
      try {
        const swResponse = await fetch(`${swScriptUrl}?t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (swResponse.status === 200) {
          await swRegistrationRef.update();
          activateWaitingWorker(swRegistrationRef);
        }
      } catch {
        // Fallback to standard registration update check
        try {
          await swRegistrationRef.update();
          activateWaitingWorker(swRegistrationRef);
        } catch {
          // Non-fatal while offline
        }
      }
    }
  } finally {
    isChecking = false;
  }
}

export function initOtaUpdater(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  const supportsSW = 'serviceWorker' in navigator;
  const hadControllerOnBoot = supportsSW ? Boolean(navigator.serviceWorker.controller) : false;

  if (supportsSW) {
    // When a newly installed SW takes over via skipWaiting() + clients.claim(), silently reload once
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadControllerOnBoot) return;
      void performSilentReload('sw-controller', false);
    });

    const registerServiceWorker = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          swScriptUrl = '/sw.js';
          swRegistrationRef = registration;

          // If a new worker is already waiting, promote it immediately
          activateWaitingWorker(registration);

          // Listen for newly downloaded workers and immediately ask them to skipWaiting
          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                activateWaitingWorker(registration);
              }
            });
          });

          void checkForAppUpdate('startup');
        })
        .catch(() => {
          // Still run server build-manifest OTA check in WebViews where SW is restricted
          void checkForAppUpdate('startup');
        });
    };

    if (document.readyState === 'complete') {
      registerServiceWorker();
    } else {
      window.addEventListener('load', registerServiceWorker, { once: true });
    }
  } else {
    // WebView without Service Worker support — still check version.json for instant OTA updates
    void checkForAppUpdate('startup');
  }

  // Check whenever user returns to the app from background (Android WebView / PWA / mobile browser)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate('visibilitychange');
    }
  });

  // Handle bfcache / Android WebView activity resume
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      void checkForAppUpdate('pageshow');
    }
  });

  window.addEventListener('focus', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate('focus');
    }
  });

  window.addEventListener('online', () => {
    void checkForAppUpdate('online');
  });

  // Periodic background check while app stays open in the foreground
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdate('periodic');
    }
  }, PERIODIC_CHECK_INTERVAL_MS);
}
