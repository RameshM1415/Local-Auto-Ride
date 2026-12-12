import {
  ADMIN_ACTIVITY_LOGS_TABLE,
  APP_SETTINGS_TABLE,
  DRIVER_APPLICATIONS_TABLE,
  DRIVERS_TABLE,
  isSupabaseConfigured,
  RIDE_BOOKINGS_TABLE,
  supabase,
  USER_COMPLAINTS_TABLE,
  VERIFICATION_AGENTS_TABLE,
} from '../lib/supabase';

const ADMIN_SESSION_KEY = 'lar_admin_session';
const ADMIN_SESSION_TS_KEY = 'lar_admin_session_ts';
export const FALLBACK_POLL_INTERVAL_MS = 3000;

export function hasStoredAdminSession(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAdminSession(): void {
  try {
    window.localStorage.setItem(ADMIN_SESSION_KEY, 'true');
    window.localStorage.setItem(ADMIN_SESSION_TS_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

export function clearAdminSession(): void {
  try {
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
    window.localStorage.removeItem(ADMIN_SESSION_TS_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Plays a gentle, non-intrusive two-tone notification chime for live Admin events.
 */
export function playAdminNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(784, 0, 0.14, 0.09); // G5
    playTone(1046.5, 0.12, 0.2, 0.08); // C6

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore audio restrictions if user hasn't interacted yet
  }
}

export type RealtimeTableName =
  | typeof DRIVERS_TABLE
  | typeof DRIVER_APPLICATIONS_TABLE
  | typeof USER_COMPLAINTS_TABLE
  | typeof RIDE_BOOKINGS_TABLE
  | typeof VERIFICATION_AGENTS_TABLE
  | typeof APP_SETTINGS_TABLE
  | typeof ADMIN_ACTIVITY_LOGS_TABLE;

export interface SubscribeTablesOptions {
  channelName: string;
  tables: RealtimeTableName[];
  onTableChange: (table: RealtimeTableName) => void;
  onFallbackPoll: () => void;
  /** Optional local storage keys that should trigger an immediate refresh on cross-tab changes */
  storageKeys?: string[];
  /** Optional custom window event names that should trigger an immediate refresh */
  windowEvents?: string[];
  fallbackIntervalMs?: number;
}

/**
 * Subscribes to Supabase Realtime `postgres_changes` across one or more tables
 * with an automatic 3-second polling fallback whenever the realtime socket drops,
 * errors, or Supabase is in local mode.
 */
export function subscribeToRealtimeTables({
  channelName,
  tables,
  onTableChange,
  onFallbackPoll,
  storageKeys = [],
  windowEvents = [],
  fallbackIntervalMs = FALLBACK_POLL_INTERVAL_MS,
}: SubscribeTablesOptions): () => void {
  let active = true;
  let isSocketSubscribed = false;
  let pollTimer: number | null = null;
  let reconnectSafetyTimer: number | null = null;

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (!active || pollTimer !== null) return;
    pollTimer = window.setInterval(() => {
      if (!active || document.visibilityState === 'hidden') return;
      onFallbackPoll();
    }, fallbackIntervalMs);
  };

  // Trigger an immediate sync when tab/WebView regains focus or network returns
  const handleVisibilityOrFocus = () => {
    if (!active) return;
    if (document.visibilityState === 'visible') {
      onFallbackPoll();
    }
  };

  const handleStorage = (e: StorageEvent) => {
    if (!active) return;
    if (storageKeys.length === 0 || (e.key && storageKeys.includes(e.key))) {
      onFallbackPoll();
    }
  };

  const handleCustomEvent = () => {
    if (!active) return;
    onFallbackPoll();
  };

  window.addEventListener('focus', handleVisibilityOrFocus);
  window.addEventListener('online', handleVisibilityOrFocus);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  if (storageKeys.length > 0) {
    window.addEventListener('storage', handleStorage);
  }
  for (const evt of windowEvents) {
    window.addEventListener(evt, handleCustomEvent);
  }

  let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

  if (isSupabaseConfigured && supabase) {
    // Start 3-second fallback immediately until socket confirms SUBSCRIBED
    startPolling();

    const uniqueChannel = `${channelName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let builder = supabase.channel(uniqueChannel);

    for (const table of tables) {
      builder = builder.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          if (!active) return;
          onTableChange(table);
        },
      );
    }

    channel = builder.subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        isSocketSubscribed = true;
        stopPolling();
        if (reconnectSafetyTimer !== null) {
          window.clearInterval(reconnectSafetyTimer);
          reconnectSafetyTimer = null;
        }
        reconnectSafetyTimer = window.setInterval(() => {
          if (!active || document.visibilityState === 'hidden') return;
          onFallbackPoll();
        }, 4000);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        isSocketSubscribed = false;
        if (reconnectSafetyTimer !== null) {
          window.clearInterval(reconnectSafetyTimer);
          reconnectSafetyTimer = null;
        }
        startPolling();
      }
    });

    // If socket hasn't reached SUBSCRIBED within 3s, ensure fallback polling stays running
    window.setTimeout(() => {
      if (active && !isSocketSubscribed) {
        startPolling();
      }
    }, fallbackIntervalMs);
  } else {
    // Local mode: poll every 3 seconds + storage/custom events
    startPolling();
  }

  return () => {
    active = false;
    stopPolling();
    if (reconnectSafetyTimer !== null) {
      window.clearInterval(reconnectSafetyTimer);
      reconnectSafetyTimer = null;
    }
    window.removeEventListener('focus', handleVisibilityOrFocus);
    window.removeEventListener('online', handleVisibilityOrFocus);
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    if (storageKeys.length > 0) {
      window.removeEventListener('storage', handleStorage);
    }
    for (const evt of windowEvents) {
      window.removeEventListener(evt, handleCustomEvent);
    }
    if (channel && supabase) {
      void supabase.removeChannel(channel);
    }
  };
}
