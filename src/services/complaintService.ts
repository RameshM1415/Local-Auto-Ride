import { isSupabaseConfigured, supabase, USER_COMPLAINTS_TABLE } from '../lib/supabase';
import { sanitizeMobileNumber } from './driverService';

export type UserComplaintStatus = 'Pending' | 'Resolved';

export interface UserComplaint {
  id: string;
  user_name: string;
  contact_number: string;
  complaint_message: string;
  status: UserComplaintStatus;
  created_at: string;
}

export interface SubmitComplaintInput {
  user_name: string;
  contact_number: string;
  complaint_message: string;
}

const LOCAL_COMPLAINTS_KEY = 'local_auto_ride_user_complaints_v1';
const COMPLAINTS_UPDATED_EVENT = 'local-auto-ride:complaints-updated';

function normalizeStatus(value: unknown): UserComplaintStatus {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === 'resolved' ? 'Resolved' : 'Pending';
}

function normalizeComplaintRow(row: Record<string, unknown>): UserComplaint {
  return {
    id: String(row.id ?? `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    user_name: String(row.user_name ?? '').trim(),
    contact_number: sanitizeMobileNumber(String(row.contact_number ?? '')),
    complaint_message: String(row.complaint_message ?? '').trim(),
    status: normalizeStatus(row.status),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function readLocalComplaints(): UserComplaint[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_COMPLAINTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeComplaintRow(item as Record<string, unknown>))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } catch {
    return [];
  }
}

function writeLocalComplaints(items: UserComplaint[]): void {
  try {
    const sorted = [...items].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    window.localStorage.setItem(LOCAL_COMPLAINTS_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

function notifyComplaintsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMPLAINTS_UPDATED_EVENT));
  }
}

export async function submitUserComplaint(
  input: SubmitComplaintInput,
): Promise<UserComplaint> {
  const cleanName = input.user_name.trim();
  const cleanPhone = sanitizeMobileNumber(input.contact_number);
  const cleanMessage = input.complaint_message.trim();

  if (!cleanName) {
    throw new Error('Kripya apna poora naam (Full Name) likhein.');
  }
  if (cleanPhone.length !== 10) {
    throw new Error('Kripya 10 digit ka sahi Indian mobile number daalein.');
  }
  if (!cleanMessage) {
    throw new Error('Kripya apni complaint ya samasya likhein.');
  }

  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from(USER_COMPLAINTS_TABLE)
      .insert([
        {
          user_name: cleanName,
          contact_number: cleanPhone,
          complaint_message: cleanMessage,
          status: 'Pending',
        },
      ])
      .select('id, user_name, contact_number, complaint_message, status, created_at')
      .single();

    if (!error && data) {
      const saved = normalizeComplaintRow(data as Record<string, unknown>);
      const existing = readLocalComplaints().filter((item) => item.id !== saved.id);
      writeLocalComplaints([saved, ...existing]);
      notifyComplaintsChanged();
      return saved;
    }

    if (error) {
      console.warn('Supabase user_complaints insert error, falling back to local sync:', error.message);
    }
  }

  const localRecord: UserComplaint = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    user_name: cleanName,
    contact_number: cleanPhone,
    complaint_message: cleanMessage,
    status: 'Pending',
    created_at: nowIso,
  };

  const existing = readLocalComplaints();
  writeLocalComplaints([localRecord, ...existing]);
  notifyComplaintsChanged();
  return localRecord;
}

export async function fetchUserComplaints(): Promise<UserComplaint[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from(USER_COMPLAINTS_TABLE)
      .select('id, user_name, contact_number, complaint_message, status, created_at')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const remoteRows = data.map((row) => normalizeComplaintRow(row as Record<string, unknown>));
      // Keep any unsynced local-only records (prefixed cmp-) alongside live Supabase rows
      const unsyncedLocal = readLocalComplaints().filter((item) => item.id.startsWith('cmp-'));
      const merged = [...remoteRows, ...unsyncedLocal].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      writeLocalComplaints(merged);
      return merged;
    }

    if (error) {
      console.warn('Supabase user_complaints fetch error, using local store:', error.message);
    }
  }

  return readLocalComplaints();
}

export async function updateUserComplaintStatus(
  id: string,
  status: UserComplaintStatus,
): Promise<UserComplaint | null> {
  if (isSupabaseConfigured && supabase && !id.startsWith('cmp-')) {
    const { data, error } = await supabase
      .from(USER_COMPLAINTS_TABLE)
      .update({ status })
      .eq('id', id)
      .select('id, user_name, contact_number, complaint_message, status, created_at')
      .single();

    if (!error && data) {
      const updated = normalizeComplaintRow(data as Record<string, unknown>);
      const nextList = readLocalComplaints().map((item) => (item.id === id ? updated : item));
      writeLocalComplaints(nextList);
      notifyComplaintsChanged();
      return updated;
    }

    if (error) {
      console.warn('Supabase user_complaints update error:', error.message);
    }
  }

  const localList = readLocalComplaints();
  let updatedItem: UserComplaint | null = null;
  const nextList = localList.map((item) => {
    if (item.id === id) {
      updatedItem = { ...item, status };
      return updatedItem;
    }
    return item;
  });
  writeLocalComplaints(nextList);
  notifyComplaintsChanged();
  return updatedItem;
}

export async function deleteUserComplaint(id: string): Promise<boolean> {
  if (isSupabaseConfigured && supabase && !id.startsWith('cmp-')) {
    const { error } = await supabase.from(USER_COMPLAINTS_TABLE).delete().eq('id', id);
    if (error) {
      console.warn('Supabase user_complaints delete error:', error.message);
    }
  }

  const nextList = readLocalComplaints().filter((item) => item.id !== id);
  writeLocalComplaints(nextList);
  notifyComplaintsChanged();
  return true;
}

export function subscribeToUserComplaints(
  onRefresh: (complaints: UserComplaint[]) => void,
): () => void {
  let active = true;

  const refresh = async () => {
    const list = await fetchUserComplaints();
    if (active) {
      onRefresh(list);
    }
  };

  const handleLocalUpdate = () => {
    void refresh();
  };

  const handleStorageEvent = (e: StorageEvent) => {
    if (e.key === LOCAL_COMPLAINTS_KEY) {
      void refresh();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(COMPLAINTS_UPDATED_EVENT, handleLocalUpdate);
    window.addEventListener('storage', handleStorageEvent);
  }

  let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  if (isSupabaseConfigured && supabase) {
    channel = supabase
      .channel(`user-complaints-live-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: USER_COMPLAINTS_TABLE },
        () => {
          void refresh();
        },
      )
      .subscribe();
  }

  const pollId = window.setInterval(() => {
    void refresh();
  }, 10000);

  return () => {
    active = false;
    window.clearInterval(pollId);
    if (typeof window !== 'undefined') {
      window.removeEventListener(COMPLAINTS_UPDATED_EVENT, handleLocalUpdate);
      window.removeEventListener('storage', handleStorageEvent);
    }
    if (channel && supabase) {
      void supabase.removeChannel(channel);
    }
  };
}

export function buildComplaintWhatsAppUrl(phone: string, userName: string): string {
  const cleanPhone = sanitizeMobileNumber(phone);
  const greeting = `Namaste ${userName || 'Sir/Madam'}, Local Auto Ride Support team se sampark kar rahe hain aapki complaint ke baare me.`;
  return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(greeting)}`;
}

export function formatComplaintDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}
