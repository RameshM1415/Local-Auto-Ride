/**
 * Offline-ready Web Audio dual-tone phone ringtone, vibration, Screen WakeLock,
 * and System Notification utilities designed for Android WebView/APK & PWA.
 */

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

let audioCtx: AudioContext | null = null;
let ringtoneIntervalId: number | null = null;
let activeOscillators: OscillatorNode[] = [];
let wakeLockSentinel: WakeLockSentinelLike | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;

  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new AudioContextCtor();
  }
  return audioCtx;
}

/**
 * Call inside a user click gesture (e.g. "Generate OTP") to unlock Web Audio on mobile browsers/APK.
 */
export function primeAudioContext(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Graceful fallback if audio context is unavailable
  }
}

function playSingleRingBurst(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    // Pleasant dual-tone phone chime (two short harmonic rings: 0.0-0.42s & 0.56-0.98s)
    const bursts = [
      { start: now + 0.02, end: now + 0.44 },
      { start: now + 0.58, end: now + 1.0 },
    ];
    const frequencies = [523.25, 659.25]; // Pleasant C5 + E5 dual-tone chime

    for (const burst of bursts) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, burst.start);
      gain.gain.exponentialRampToValueAtTime(0.16, burst.start + 0.04);
      gain.gain.setValueAtTime(0.16, burst.end - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, burst.end);
      gain.connect(ctx.destination);

      for (const freq of frequencies) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, burst.start);
        osc.connect(gain);
        osc.start(burst.start);
        osc.stop(burst.end + 0.02);
        activeOscillators.push(osc);
        osc.onended = () => {
          activeOscillators = activeOscillators.filter((item) => item !== osc);
        };
      }
    }
  } catch {
    // Graceful fallback if audio playback is blocked
  }

  // Trigger phone vibration pattern alongside every ring burst
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([500, 300, 500, 300]);
    }
  } catch {
    // Ignore vibration errors on unsupported devices
  }
}

export function startIncomingRingtone(): void {
  stopIncomingRingtone();
  playSingleRingBurst();
  ringtoneIntervalId = window.setInterval(() => {
    playSingleRingBurst();
  }, 2200);
}

export function stopIncomingRingtone(): void {
  if (ringtoneIntervalId !== null) {
    window.clearInterval(ringtoneIntervalId);
    ringtoneIntervalId = null;
  }

  for (const osc of activeOscillators) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // Already stopped
    }
  }
  activeOscillators = [];

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // Ignore
  }
}

export async function acquireScreenWakeLock(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    const wakeLockApi = navigator.wakeLock as
      | { request?: (type: 'screen') => Promise<WakeLockSentinelLike> }
      | undefined;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;
    if (wakeLockSentinel && !wakeLockSentinel.released) return;
    wakeLockSentinel = await wakeLockApi.request('screen');
  } catch {
    // Graceful fallback if battery saver / browser denies wakeLock
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  try {
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      await wakeLockSentinel.release();
    }
  } catch {
    // Ignore release errors
  } finally {
    wakeLockSentinel = null;
  }
}

export async function requestRideNotificationPermission(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  } catch {
    // Graceful fallback inside restricted WebViews
  }
}

export function showIncomingRideNotification(driverName: string, vehicleNumber: string): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const title = 'Incoming Ride Accepted • Local Auto Ride';
    const options: NotificationOptions = {
      body: `${driverName} (${vehicleNumber}) aapki ride accept kar chuke hain! Tap karke Accept karein.`,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      requireInteraction: true,
      tag: 'local-auto-ride-incoming',
    };

    try {
      new Notification(title, options);
    } catch {
      // Android Chrome PWA requires ServiceWorkerRegistration.showNotification
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker.ready.then((reg) => {
          if (typeof reg.showNotification === 'function') {
            return reg.showNotification(title, options);
          }
          return undefined;
        });
      }
    }
  } catch {
    // Ignore notification errors in restricted environments
  }
}
