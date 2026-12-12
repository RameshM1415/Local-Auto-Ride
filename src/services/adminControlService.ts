import {
  ADMIN_ACTIVITY_LOGS_TABLE,
  APP_SETTINGS_TABLE,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';

export const APP_SETTINGS_LOCAL_KEY = 'local_auto_ride_app_settings_v1';
export const ACTIVITY_LOGS_LOCAL_KEY = 'local_auto_ride_activity_logs_v1';
export const APP_SETTINGS_UPDATED_EVENT = 'local-auto-ride:app-settings-updated';
export const ACTIVITY_LOGS_UPDATED_EVENT = 'local-auto-ride:activity-logs-updated';

const DEFAULT_FALLBACK_ADMIN_PASSWORD =
  (import.meta.env.VITE_ADMIN_PASSWORD as string | undefined)?.trim() || 'admin123';

export interface AppSettings {
  id: string;
  admin_password_hash: string | null;
  allow_driver_registration: boolean;
  ride_booking_enabled: boolean;
  maintenance_notice: string;
  support_email: string;
  emergency_number: string;
  helpdesk_note: string;
  updated_at: string;
}

export type ActivityActionType =
  | 'driver_approved'
  | 'driver_rejected'
  | 'driver_added'
  | 'driver_edited'
  | 'driver_blocked'
  | 'driver_unblocked'
  | 'driver_deleted'
  | 'driver_status'
  | 'ride_deleted'
  | 'ride_closed'
  | 'complaint_resolved'
  | 'complaint_reopened'
  | 'complaint_deleted'
  | 'complaint_submitted'
  | 'agent_created'
  | 'agent_toggled'
  | 'agent_deleted'
  | 'security_updated'
  | 'settings_updated'
  | 'admin_login';

export interface AdminActivityLog {
  id: string;
  action_type: ActivityActionType | string;
  actor: string;
  title: string;
  details: string;
  target_id: string | null;
  created_at: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'main',
  admin_password_hash: null,
  allow_driver_registration: true,
  ride_booking_enabled: true,
  maintenance_notice:
    'Live ride booking is temporarily paused for maintenance. Please try again shortly.',
  support_email: 'localautoride@zohomail.in',
  emergency_number: '112',
  helpdesk_note: 'Contact us for trip help, driver feedback, or support',
  updated_at: new Date().toISOString(),
};

function sanitizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_APP_SETTINGS.support_email;
  const trimmed = raw.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_APP_SETTINGS.support_email;
}

function sanitizeEmergencyNumber(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_APP_SETTINGS.emergency_number;
  const digits = raw.replace(/[^0-9+]/g, '').slice(0, 15);
  return digits.length >= 3 ? digits : DEFAULT_APP_SETTINGS.emergency_number;
}

function normalizeAppSettings(raw: Partial<Record<string, unknown>> | null | undefined): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APP_SETTINGS };
  }
  return {
    id: 'main',
    admin_password_hash:
      typeof raw.admin_password_hash === 'string' && raw.admin_password_hash.trim() !== ''
        ? raw.admin_password_hash.trim()
        : null,
    allow_driver_registration:
      typeof raw.allow_driver_registration === 'boolean'
        ? raw.allow_driver_registration
        : DEFAULT_APP_SETTINGS.allow_driver_registration,
    ride_booking_enabled:
      typeof raw.ride_booking_enabled === 'boolean'
        ? raw.ride_booking_enabled
        : DEFAULT_APP_SETTINGS.ride_booking_enabled,
    maintenance_notice:
      typeof raw.maintenance_notice === 'string' && raw.maintenance_notice.trim() !== ''
        ? raw.maintenance_notice.trim()
        : DEFAULT_APP_SETTINGS.maintenance_notice,
    support_email: sanitizeEmail(raw.support_email),
    emergency_number: sanitizeEmergencyNumber(raw.emergency_number),
    helpdesk_note:
      typeof raw.helpdesk_note === 'string' && raw.helpdesk_note.trim() !== ''
        ? raw.helpdesk_note.trim()
        : DEFAULT_APP_SETTINGS.helpdesk_note,
    updated_at:
      typeof raw.updated_at === 'string' && raw.updated_at.trim() !== ''
        ? raw.updated_at
        : new Date().toISOString(),
  };
}

export function readCachedAppSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(APP_SETTINGS_LOCAL_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return normalizeAppSettings(parsed);
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

function writeCachedAppSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(APP_SETTINGS_LOCAL_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(APP_SETTINGS_UPDATED_EVENT, { detail: settings }));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchAppSettings(): Promise<AppSettings> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(APP_SETTINGS_TABLE)
        .select('*')
        .eq('id', 'main')
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeAppSettings(data as Record<string, unknown>);
        writeCachedAppSettings(normalized);
        return normalized;
      }
    } catch {
      // Fall back to local cache
    }
  }
  return readCachedAppSettings();
}

export async function updateAppSettings(
  updates: Partial<Omit<AppSettings, 'id' | 'updated_at'>>,
): Promise<{ settings: AppSettings; syncedToCloud: boolean }> {
  const current = readCachedAppSettings();
  const next: AppSettings = normalizeAppSettings({
    ...current,
    ...updates,
    id: 'main',
    updated_at: new Date().toISOString(),
  });

  let syncedToCloud = false;

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(APP_SETTINGS_TABLE)
        .upsert(next, { onConflict: 'id' })
        .select()
        .single();

      if (!error && data) {
        const normalized = normalizeAppSettings(data as Record<string, unknown>);
        writeCachedAppSettings(normalized);
        syncedToCloud = true;
        return { settings: normalized, syncedToCloud };
      }
    } catch {
      // Fall back to local persistence below
    }
  }

  writeCachedAppSettings(next);
  return { settings: next, syncedToCloud };
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(input));
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash only if Web Crypto is unavailable in an insecure context
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

export async function hashAdminPassword(plainPassword: string): Promise<string> {
  const salt = generateSalt();
  const digest = await sha256Hex(`${salt}:${plainPassword}`);
  return `sha256:${salt}:${digest}`;
}

async function matchesStoredHash(plainPassword: string, storedHash: string): Promise<boolean> {
  if (!storedHash.startsWith('sha256:')) {
    return plainPassword === storedHash;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  const computedHex = await sha256Hex(`${salt}:${plainPassword}`);
  if (computedHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < computedHex.length; i += 1) {
    diff |= computedHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyAdminPassword(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const settings = await fetchAppSettings();
  if (settings.admin_password_hash) {
    return matchesStoredHash(trimmed, settings.admin_password_hash);
  }
  return trimmed === DEFAULT_FALLBACK_ADMIN_PASSWORD;
}

export async function changeAdminPassword(params: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; error?: string; syncedToCloud?: boolean }> {
  const current = params.currentPassword.trim();
  const next = params.newPassword.trim();
  const confirm = params.confirmPassword.trim();

  if (!current) {
    return { ok: false, error: 'Please enter your current Admin password.' };
  }
  if (next.length < 4) {
    return { ok: false, error: 'New password must be at least 4 characters long.' };
  }
  if (next.length > 64) {
    return { ok: false, error: 'New password must be 64 characters or fewer.' };
  }
  if (next !== confirm) {
    return { ok: false, error: 'New password and Confirm password do not match.' };
  }

  const isCurrentValid = await verifyAdminPassword(current);
  if (!isCurrentValid) {
    return { ok: false, error: 'Current password is incorrect. Please check and try again.' };
  }

  const hashed = await hashAdminPassword(next);
  const { syncedToCloud } = await updateAppSettings({
    admin_password_hash: hashed,
  });

  await logAdminActivity({
    action_type: 'security_updated',
    actor: 'Owner Admin',
    title: 'Owner Admin Password Updated',
    details: syncedToCloud
      ? 'Master Admin dashboard password changed and synced to backend database.'
      : 'Master Admin dashboard password changed (saved locally — run Supabase SQL to sync across devices).',
  });

  return { ok: true, syncedToCloud };
}

export function buildSupportMailtoHref(email: string, subject = 'Local Auto Ride Support'): string {
  const safeEmail = sanitizeEmail(email);
  return `mailto:${safeEmail}?subject=${encodeURIComponent(subject)}`;
}

// =========================================================================
// ACTIVITY & AUDIT LOGS
// =========================================================================

function normalizeActivityRow(raw: Record<string, unknown>): AdminActivityLog {
  return {
    id: String(raw.id ?? `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    action_type: String(raw.action_type ?? 'settings_updated'),
    actor: String(raw.actor ?? 'Owner Admin'),
    title: String(raw.title ?? 'Activity Recorded'),
    details: String(raw.details ?? ''),
    target_id: raw.target_id ? String(raw.target_id) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

function readLocalActivityLogs(): AdminActivityLog[] {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_LOGS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeActivityRow)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 150);
  } catch {
    return [];
  }
}

function writeLocalActivityLogs(logs: AdminActivityLog[]): void {
  try {
    window.localStorage.setItem(ACTIVITY_LOGS_LOCAL_KEY, JSON.stringify(logs.slice(0, 150)));
    window.dispatchEvent(new CustomEvent(ACTIVITY_LOGS_UPDATED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export async function logAdminActivity(entry: {
  action_type: ActivityActionType | string;
  actor?: string;
  title: string;
  details?: string;
  target_id?: string | null;
}): Promise<AdminActivityLog> {
  const payload = {
    action_type: entry.action_type,
    actor: entry.actor?.trim() || 'Owner Admin',
    title: entry.title.trim(),
    details: entry.details?.trim() || '',
    target_id: entry.target_id ?? null,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(ADMIN_ACTIVITY_LOGS_TABLE)
        .insert([payload])
        .select()
        .single();

      if (!error && data) {
        const created = normalizeActivityRow(data as Record<string, unknown>);
        const current = readLocalActivityLogs();
        writeLocalActivityLogs([created, ...current.filter((item) => item.id !== created.id)]);
        return created;
      }
    } catch {
      // Fall through to local cache
    }
  }

  const localEntry: AdminActivityLog = {
    id: `local-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...payload,
    created_at: new Date().toISOString(),
  };
  const current = readLocalActivityLogs();
  writeLocalActivityLogs([localEntry, ...current]);
  return localEntry;
}

export async function fetchAdminActivityLogs(limit = 100): Promise<AdminActivityLog[]> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(ADMIN_ACTIVITY_LOGS_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        const remoteLogs = data.map((row) => normalizeActivityRow(row as Record<string, unknown>));
        const localOnly = readLocalActivityLogs().filter((l) => l.id.startsWith('local-log-'));
        const merged = [...remoteLogs, ...localOnly]
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .slice(0, limit);
        return merged;
      }
    } catch {
      // Fall back to local cache
    }
  }

  return readLocalActivityLogs().slice(0, limit);
}

export function formatActivityTimestamp(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
