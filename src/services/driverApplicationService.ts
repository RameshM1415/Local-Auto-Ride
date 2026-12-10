import {
  DRIVER_APPLICATIONS_TABLE,
  DRIVERS_TABLE,
  isSupabaseConfigured,
  supabase,
  VERIFICATION_AGENTS_TABLE,
} from '../lib/supabase';
import type {
  Driver,
  DriverApplication,
  DriverApplicationInput,
  DriverApplicationStatus,
  VehicleType,
  VerificationAgent,
} from '../types/driver';
import {
  createDriver,
  formatVehicleNumber,
  recordLocalDriverApprover,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  updateDriver,
} from './driverService';

export const PENDING_DRIVER_APPLICATION_PHONE_KEY = 'pending_driver_application_phone';
const LOCAL_APPLICATIONS_KEY = 'local_auto_ride_driver_applications_v1';
const LOCAL_AGENTS_KEY = 'local_auto_ride_verification_agents_v1';
const OWNER_PORTAL_PIN_KEY = 'local_auto_ride_owner_portal_pin_v1';
const DEFAULT_OWNER_PORTAL_PIN = '9999';

export function getOwnerPortalPin(): string {
  try {
    const saved = window.localStorage.getItem(OWNER_PORTAL_PIN_KEY)?.trim();
    if (saved && /^\d{4,8}$/.test(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_OWNER_PORTAL_PIN;
}

export function setOwnerPortalPin(newPin: string): boolean {
  const clean = newPin.replace(/\D/g, '').trim();
  if (clean.length < 4 || clean.length > 8) {
    return false;
  }
  try {
    window.localStorage.setItem(OWNER_PORTAL_PIN_KEY, clean);
    return true;
  } catch {
    return false;
  }
}

export function getPendingApplicationPhone(): string {
  try {
    return sanitizeMobileNumber(window.localStorage.getItem(PENDING_DRIVER_APPLICATION_PHONE_KEY) || '');
  } catch {
    return '';
  }
}

export function setPendingApplicationPhone(phone: string): void {
  const clean = sanitizeMobileNumber(phone);
  if (!clean) return;
  try {
    window.localStorage.setItem(PENDING_DRIVER_APPLICATION_PHONE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingApplicationPhone(): void {
  try {
    window.localStorage.removeItem(PENDING_DRIVER_APPLICATION_PHONE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function normalizeStatus(raw: unknown): DriverApplicationStatus {
  if (raw === 'approved') return 'approved';
  if (raw === 'rejected') return 'rejected';
  return 'pending';
}

function normalizeApplicationRow(raw: Record<string, unknown>): DriverApplication {
  return {
    id: String(raw.id ?? `app-${Date.now()}`),
    first_name: String(raw.first_name ?? ''),
    last_name:
      raw.last_name !== undefined && raw.last_name !== null && String(raw.last_name).trim() !== ''
        ? String(raw.last_name)
        : null,
    dob: String(raw.dob ?? ''),
    mobile_number: sanitizeMobileNumber(String(raw.mobile_number ?? '')),
    email:
      raw.email !== undefined && raw.email !== null && String(raw.email).trim() !== ''
        ? String(raw.email)
        : null,
    vehicle_type:
      raw.vehicle_type === 'Auto Rickshaw' ? 'Auto Rickshaw' : 'E-Rickshaw (Toto)',
    vehicle_number: formatVehicleNumber(String(raw.vehicle_number ?? '')),
    stand_area: String(raw.stand_area ?? ''),
    self_photo_url: String(raw.self_photo_url ?? ''),
    vehicle_photo_url: String(raw.vehicle_photo_url ?? ''),
    status: normalizeStatus(raw.status),
    approved_by:
      raw.approved_by !== undefined && raw.approved_by !== null && String(raw.approved_by).trim() !== ''
        ? String(raw.approved_by)
        : null,
    assigned_pin:
      raw.assigned_pin !== undefined && raw.assigned_pin !== null && String(raw.assigned_pin).trim() !== ''
        ? sanitizeDriverPin(String(raw.assigned_pin))
        : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : null,
  };
}

function readLocalApplications(): DriverApplication[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_APPLICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeApplicationRow);
  } catch {
    return [];
  }
}

function writeLocalApplications(apps: DriverApplication[]): void {
  try {
    window.localStorage.setItem(LOCAL_APPLICATIONS_KEY, JSON.stringify(apps.slice(0, 100)));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalApplication(app: DriverApplication): void {
  const existing = readLocalApplications();
  const next = existing.some((item) => item.id === app.id)
    ? existing.map((item) => (item.id === app.id ? app : item))
    : [app, ...existing];
  writeLocalApplications(next);
}

export function getApplicationFullName(app: Pick<DriverApplication, 'first_name' | 'last_name'>): string {
  return [app.first_name.trim(), (app.last_name || '').trim()].filter(Boolean).join(' ');
}

export function getDefaultPinForMobile(mobile: string): string {
  const clean = sanitizeMobileNumber(mobile);
  if (clean.length >= 4) {
    return clean.slice(-4);
  }
  return '1234';
}

export function buildApplicantWhatsAppVerifyUrl(app: DriverApplication): string {
  const cleanPhone = sanitizeMobileNumber(app.mobile_number);
  const fullName = getApplicationFullName(app);
  const text = `Namaste ${fullName} ji, Local Auto Ride verification team se sampark kar rahe hain. Aapki New Driver Joining application (${app.vehicle_number}, ${app.stand_area}) ke live verification ke liye kripya WhatsApp Video Call receive karein.`;
  return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function getPermanentDriverIdFromPhone(mobileNumber: string): string {
  const cleanPhone = sanitizeMobileNumber(mobileNumber);
  const suffix = (cleanPhone.slice(-5) || '00000').padStart(5, '0');
  return `LAR-${suffix}`;
}

export function buildDriverWelcomeKitWhatsAppUrl(params: {
  driverName: string;
  mobileNumber: string;
  vehicleNumber: string;
  standArea: string;
  assignedPin: string;
  approvedBy: string;
}): string {
  const cleanPhone = sanitizeMobileNumber(params.mobileNumber);
  const permanentId = getPermanentDriverIdFromPhone(cleanPhone);
  const text = [
    `Namaste ${params.driverName} ji!`,
    `Badhai ho — aapka Local Auto Ride Driver Account verify aur LIVE approve ho gaya hai.`,
    ``,
    `Permanent Driver ID: ${permanentId}`,
    `Registered Mobile: +91 ${cleanPhone}`,
    `4-Digit Login PIN: ${params.assignedPin}`,
    `Vehicle Number: ${params.vehicleNumber}`,
    `Stand / Chauraha: ${params.standArea}`,
    `Verified By: ${params.approvedBy}`,
    ``,
    `Login kaise karein:`,
    `Local Auto Ride app kholein -> Settings / Profile -> "Driver Login" par click karein -> Mobile Number aur apna 4-Digit PIN daalein.`,
  ].join('\n');

  return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export async function submitDriverApplication(
  input: DriverApplicationInput,
): Promise<{ application: DriverApplication; savedToCloud: boolean; cloudWarning: string }> {
  const cleanPhone = sanitizeMobileNumber(input.mobile_number);
  const payload = {
    first_name: input.first_name.trim(),
    last_name: input.last_name?.trim() || null,
    dob: input.dob.trim(),
    mobile_number: cleanPhone,
    email: input.email?.trim() || null,
    vehicle_type: input.vehicle_type,
    vehicle_number: formatVehicleNumber(input.vehicle_number),
    stand_area: input.stand_area.trim(),
    self_photo_url: input.self_photo_url,
    vehicle_photo_url: input.vehicle_photo_url,
    status: 'pending' as const,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .insert([payload])
        .select()
        .single();

      if (!error && data) {
        const normalized = normalizeApplicationRow(data as Record<string, unknown>);
        upsertLocalApplication(normalized);
        setPendingApplicationPhone(cleanPhone);
        return { application: normalized, savedToCloud: true, cloudWarning: '' };
      }

      // Surface database error if table exists with RLS/validation issue, or fall back locally if table not created yet
      if (error && !/does not exist|relation|schema cache/i.test(error.message || '')) {
        throw new Error(`Application save karne mein Supabase error aaya: ${error.message}`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Supabase error')) {
        throw err;
      }
    }
  }

  const localApp: DriverApplication = {
    id: `local-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...payload,
    approved_by: null,
    assigned_pin: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  upsertLocalApplication(localApp);
  setPendingApplicationPhone(cleanPhone);
  return {
    application: localApp,
    savedToCloud: false,
    cloudWarning: isSupabaseConfigured
      ? 'Supabase driver_applications table abhi setup nahi hai — locally save kiya gaya hai.'
      : '',
  };
}

export async function fetchApplicationStatusByPhone(
  phoneInput: string,
): Promise<DriverApplication | null> {
  const cleanPhone = sanitizeMobileNumber(phoneInput);
  if (cleanPhone.length !== 10) return null;

  if (supabase && isSupabaseConfigured) {
    try {
      const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .select('*')
        .in('mobile_number', variants)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        const normalized = normalizeApplicationRow(data[0] as Record<string, unknown>);
        upsertLocalApplication(normalized);
        return normalized;
      }
    } catch {
      // Fallback to local storage below
    }
  }

  const localMatches = readLocalApplications()
    .filter((a) => sanitizeMobileNumber(a.mobile_number) === cleanPhone)
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

  return localMatches[0] ?? null;
}

export async function fetchAllDriverApplications(): Promise<DriverApplication[]> {
  let cloudApps: DriverApplication[] = [];

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        cloudApps = data.map((row) => normalizeApplicationRow(row as Record<string, unknown>));
      }
    } catch {
      // Ignore network errors and use local cache
    }
  }

  const localApps = readLocalApplications();
  const mergedMap = new Map<string, DriverApplication>();

  for (const item of cloudApps) {
    mergedMap.set(item.id, item);
  }
  for (const item of localApps) {
    if (!mergedMap.has(item.id) && item.id.startsWith('local-app-')) {
      mergedMap.set(item.id, item);
    } else if (!mergedMap.has(item.id) && cloudApps.length === 0) {
      mergedMap.set(item.id, item);
    }
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0),
  );
}

export async function approveDriverApplication(
  application: DriverApplication,
  approvedBy: string,
  customPin?: string,
  coords?: { latitude: number; longitude: number } | null,
): Promise<{ application: DriverApplication; driver: Driver; assignedPin: string }> {
  const assignedPin =
    customPin && sanitizeDriverPin(customPin).length === 4
      ? sanitizeDriverPin(customPin)
      : getDefaultPinForMobile(application.mobile_number);

  const fullName = getApplicationFullName(application);
  const cleanPhone = sanitizeMobileNumber(application.mobile_number);
  const nowIso = new Date().toISOString();

  recordLocalDriverApprover(cleanPhone, approvedBy);

  // 1. Update driver_applications status to 'approved'
  let updatedApplication: DriverApplication = {
    ...application,
    status: 'approved',
    approved_by: approvedBy,
    assigned_pin: assignedPin,
    updated_at: nowIso,
  };

  if (supabase && isSupabaseConfigured && !application.id.startsWith('local-app-')) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .update({
          status: 'approved',
          approved_by: approvedBy,
          assigned_pin: assignedPin,
          updated_at: nowIso,
        })
        .eq('id', application.id)
        .select();

      if (!error && Array.isArray(data) && data.length > 0) {
        updatedApplication = normalizeApplicationRow(data[0] as Record<string, unknown>);
      } else if (error && /assigned_pin|column/i.test(error.message || '')) {
        const { data: fallbackData, error: fallbackErr } = await supabase
          .from(DRIVER_APPLICATIONS_TABLE)
          .update({
            status: 'approved',
            approved_by: approvedBy,
            updated_at: nowIso,
          })
          .eq('id', application.id)
          .select();
        if (!fallbackErr && Array.isArray(fallbackData) && fallbackData.length > 0) {
          updatedApplication = {
            ...normalizeApplicationRow(fallbackData[0] as Record<string, unknown>),
            assigned_pin: assignedPin,
          };
        }
      }
    } catch {
      // Continue to local persistence & driver creation
    }
  }
  upsertLocalApplication(updatedApplication);

  // 2. Automatically create or activate driver in Supabase `drivers` table
  let activatedDriver: Driver | null = null;
  const hasCoords =
    coords &&
    typeof coords.latitude === 'number' &&
    Number.isFinite(coords.latitude) &&
    typeof coords.longitude === 'number' &&
    Number.isFinite(coords.longitude);

  if (supabase && isSupabaseConfigured) {
    try {
      const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
      const { data: existingRows } = await supabase
        .from(DRIVERS_TABLE)
        .select('*')
        .in('mobile_number', variants)
        .limit(1);

      if (Array.isArray(existingRows) && existingRows.length > 0) {
        const existingId = String((existingRows[0] as Record<string, unknown>).id);
        activatedDriver = await updateDriver(existingId, {
          driver_name: fullName,
          mobile_number: cleanPhone,
          whatsapp_number: cleanPhone,
          driver_pin: assignedPin,
          vehicle_type: application.vehicle_type,
          vehicle_number: application.vehicle_number,
          stand_area: application.stand_area,
          photo_url: application.vehicle_photo_url || '',
          self_photo_url: application.self_photo_url || null,
          photo_updated_at: application.vehicle_photo_url ? nowIso : null,
          approved_by: approvedBy,
          latitude: hasCoords ? coords!.latitude : undefined,
          longitude: hasCoords ? coords!.longitude : undefined,
          is_available: true,
          is_approved: true,
        });
      }
    } catch {
      // Fall through to createDriver
    }
  }

  if (!activatedDriver) {
    activatedDriver = await createDriver(
      {
        driver_name: fullName,
        mobile_number: cleanPhone,
        whatsapp_number: cleanPhone,
        driver_pin: assignedPin,
        vehicle_type: application.vehicle_type,
        vehicle_number: application.vehicle_number,
        stand_area: application.stand_area,
        seating_info:
          application.vehicle_type === 'E-Rickshaw (Toto)'
            ? '4 Seater • Reserve & Local'
            : '3 Seater • Reserve & Local',
        photo_url: application.vehicle_photo_url || '',
        self_photo_url: application.self_photo_url || null,
        photo_updated_at: application.vehicle_photo_url ? nowIso : null,
        approved_by: approvedBy,
        latitude: hasCoords ? coords!.latitude : null,
        longitude: hasCoords ? coords!.longitude : null,
        is_available: true,
      },
      { isApproved: true },
    );
  }

  return {
    application: updatedApplication,
    driver: {
      ...activatedDriver,
      approved_by: approvedBy,
      self_photo_url: application.self_photo_url || activatedDriver.self_photo_url || null,
    },
    assignedPin,
  };
}

export interface FastOnSpotKycInput {
  firstName: string;
  lastName?: string;
  mobileNumber: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  standArea: string;
  selfPhotoUrl: string;
  vehiclePhotoUrl: string;
  latitude?: number | null;
  longitude?: number | null;
  customPin?: string;
}

export async function fastOnSpotKycApprove(
  input: FastOnSpotKycInput,
  approvedBy: string,
): Promise<{ application: DriverApplication; driver: Driver; assignedPin: string }> {
  const cleanPhone = sanitizeMobileNumber(input.mobileNumber);
  const assignedPin =
    input.customPin && sanitizeDriverPin(input.customPin).length === 4
      ? sanitizeDriverPin(input.customPin)
      : getDefaultPinForMobile(cleanPhone);

  const nowIso = new Date().toISOString();
  const appPayload = {
    first_name: input.firstName.trim(),
    last_name: input.lastName?.trim() || null,
    dob: 'On-Spot KYC',
    mobile_number: cleanPhone,
    email: null,
    vehicle_type: input.vehicleType,
    vehicle_number: formatVehicleNumber(input.vehicleNumber),
    stand_area: input.standArea.trim(),
    self_photo_url: input.selfPhotoUrl,
    vehicle_photo_url: input.vehiclePhotoUrl,
    status: 'approved' as const,
    approved_by: approvedBy,
    assigned_pin: assignedPin,
  };

  let createdApp: DriverApplication = {
    id: `local-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...appPayload,
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .insert([appPayload])
        .select()
        .single();

      if (!error && data) {
        createdApp = normalizeApplicationRow(data as Record<string, unknown>);
      } else if (error && /assigned_pin|column/i.test(error.message || '')) {
        const { assigned_pin: _pin, ...withoutPin } = appPayload;
        const { data: fallbackData, error: fallbackError } = await supabase
          .from(DRIVER_APPLICATIONS_TABLE)
          .insert([withoutPin])
          .select()
          .single();
        if (!fallbackError && fallbackData) {
          createdApp = {
            ...normalizeApplicationRow(fallbackData as Record<string, unknown>),
            assigned_pin: assignedPin,
          };
        }
      }
    } catch {
      // Keep local audit record
    }
  }

  upsertLocalApplication(createdApp);

  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);

  return approveDriverApplication(
    createdApp,
    approvedBy,
    assignedPin,
    hasCoords ? { latitude: input.latitude!, longitude: input.longitude! } : null,
  );
}

export async function rejectDriverApplication(
  application: DriverApplication,
  rejectedBy: string,
): Promise<DriverApplication> {
  const nowIso = new Date().toISOString();
  let updated: DriverApplication = {
    ...application,
    status: 'rejected',
    approved_by: rejectedBy,
    updated_at: nowIso,
  };

  if (supabase && isSupabaseConfigured && !application.id.startsWith('local-app-')) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .update({
          status: 'rejected',
          approved_by: rejectedBy,
          updated_at: nowIso,
        })
        .eq('id', application.id)
        .select();

      if (!error && Array.isArray(data) && data.length > 0) {
        updated = normalizeApplicationRow(data[0] as Record<string, unknown>);
      }
    } catch {
      // Local fallback below
    }
  }

  upsertLocalApplication(updated);
  return updated;
}

// =========================================================================
// FIELD VERIFICATION AGENTS (Supabase `verification_agents` + Local Cache)
// =========================================================================

export const LOGGED_IN_AGENT_STORAGE_KEY = 'loggedInAgent';

export function sanitizeAgentSecret(input: string): string {
  return input.trim().slice(0, 24);
}

function normalizeAgentRow(raw: Record<string, unknown>): VerificationAgent {
  return {
    id: String(raw.id ?? `agent-${Date.now()}`),
    agent_name: String(raw.agent_name ?? ''),
    agent_phone: sanitizeMobileNumber(String(raw.agent_phone ?? '')),
    agent_pin: sanitizeAgentSecret(String(raw.agent_pin ?? '')),
    is_active: Boolean(raw.is_active ?? true),
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

export function getStoredLoggedInAgent(): VerificationAgent | null {
  try {
    const raw = window.localStorage.getItem(LOGGED_IN_AGENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || !parsed.agent_name || !parsed.agent_phone) {
      return null;
    }
    const normalized = normalizeAgentRow(parsed);
    return normalized.is_active ? normalized : null;
  } catch {
    return null;
  }
}

export function saveLoggedInAgent(agent: VerificationAgent): void {
  try {
    window.localStorage.setItem(LOGGED_IN_AGENT_STORAGE_KEY, JSON.stringify(agent));
  } catch {
    // Ignore storage errors
  }
}

export function clearLoggedInAgent(): void {
  try {
    window.localStorage.removeItem(LOGGED_IN_AGENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readLocalAgents(): VerificationAgent[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_AGENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeAgentRow);
  } catch {
    return [];
  }
}

function writeLocalAgents(agents: VerificationAgent[]): void {
  try {
    window.localStorage.setItem(LOCAL_AGENTS_KEY, JSON.stringify(agents));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchAllVerificationAgents(): Promise<VerificationAgent[]> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(VERIFICATION_AGENTS_TABLE)
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const normalized = data.map((row) => normalizeAgentRow(row as Record<string, unknown>));
        writeLocalAgents(normalized);
        return normalized;
      }
    } catch {
      // Fallback below
    }
  }

  return readLocalAgents();
}

export async function findVerificationAgentByPhone(
  phoneInput: string,
): Promise<VerificationAgent | null> {
  const cleanPhone = sanitizeMobileNumber(phoneInput);
  if (cleanPhone.length !== 10) return null;

  if (supabase && isSupabaseConfigured) {
    try {
      const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
      const { data, error } = await supabase
        .from(VERIFICATION_AGENTS_TABLE)
        .select('*')
        .in('agent_phone', variants)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        return normalizeAgentRow(data[0] as Record<string, unknown>);
      }
    } catch {
      // Fallback below
    }
  }

  const localAgents = readLocalAgents();
  return (
    localAgents.find((a) => sanitizeMobileNumber(a.agent_phone) === cleanPhone) ?? null
  );
}

export async function createVerificationAgent(input: {
  agent_name: string;
  agent_phone: string;
  agent_pin: string;
}): Promise<VerificationAgent> {
  const payload = {
    agent_name: input.agent_name.trim(),
    agent_phone: sanitizeMobileNumber(input.agent_phone),
    agent_pin: sanitizeAgentSecret(input.agent_pin),
    is_active: true,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(VERIFICATION_AGENTS_TABLE)
        .insert([payload])
        .select()
        .single();

      if (!error && data) {
        const created = normalizeAgentRow(data as Record<string, unknown>);
        const current = readLocalAgents();
        writeLocalAgents([created, ...current.filter((a) => a.id !== created.id)]);
        return created;
      }
    } catch {
      // Fallback below
    }
  }

  const localAgent: VerificationAgent = {
    id: `local-agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...payload,
    created_at: new Date().toISOString(),
  };
  const current = readLocalAgents();
  writeLocalAgents([localAgent, ...current]);
  return localAgent;
}

export async function toggleVerificationAgentActive(
  agent: VerificationAgent,
): Promise<VerificationAgent> {
  const nextActive = !agent.is_active;
  let updated: VerificationAgent = { ...agent, is_active: nextActive };

  if (supabase && isSupabaseConfigured && !agent.id.startsWith('local-agent-')) {
    try {
      const { data, error } = await supabase
        .from(VERIFICATION_AGENTS_TABLE)
        .update({ is_active: nextActive })
        .eq('id', agent.id)
        .select();

      if (!error && Array.isArray(data) && data.length > 0) {
        updated = normalizeAgentRow(data[0] as Record<string, unknown>);
      }
    } catch {
      // Fallback below
    }
  }

  const current = readLocalAgents();
  writeLocalAgents(current.map((a) => (a.id === agent.id ? updated : a)));
  return updated;
}

export async function deleteVerificationAgent(agentId: string): Promise<boolean> {
  if (supabase && isSupabaseConfigured && !agentId.startsWith('local-agent-')) {
    try {
      await supabase.from(VERIFICATION_AGENTS_TABLE).delete().eq('id', agentId);
    } catch {
      // Fallback below
    }
  }

  const current = readLocalAgents();
  writeLocalAgents(current.filter((a) => a.id !== agentId));
  return true;
}

export async function authenticateVerificationAgent(
  phoneInput: string,
  pinInput: string,
): Promise<{ agent: VerificationAgent | null; error: string }> {
  const cleanPhone = sanitizeMobileNumber(phoneInput);
  const cleanSecret = sanitizeAgentSecret(pinInput);

  if (cleanPhone.length !== 10) {
    return { agent: null, error: 'Kripya 10 digit ka Agent Mobile Number daalein.' };
  }
  if (cleanSecret.length < 4) {
    return { agent: null, error: 'Kripya kam se kam 4 character ka Password / PIN daalein.' };
  }

  // First try direct query in Supabase `verification_agents`
  let matched: VerificationAgent | null = null;
  if (supabase && isSupabaseConfigured) {
    try {
      const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
      const { data, error } = await supabase
        .from(VERIFICATION_AGENTS_TABLE)
        .select('*')
        .in('agent_phone', variants)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        const normalizedList = data.map((row) => normalizeAgentRow(row as Record<string, unknown>));
        matched =
          normalizedList.find(
            (a) => a.is_active && sanitizeAgentSecret(a.agent_pin) === cleanSecret,
          ) ?? normalizedList[0];
      }
    } catch {
      // Fallback to fetchAllVerificationAgents below
    }
  }

  if (!matched) {
    const agents = await fetchAllVerificationAgents();
    matched =
      agents.find(
        (a) =>
          sanitizeMobileNumber(a.agent_phone) === cleanPhone &&
          a.is_active &&
          sanitizeAgentSecret(a.agent_pin) === cleanSecret,
      ) ??
      agents.find((a) => sanitizeMobileNumber(a.agent_phone) === cleanPhone) ??
      null;
  }

  if (!matched) {
    return { agent: null, error: 'Yeh mobile number Verification Agent list mein nahi hai.' };
  }

  if (!matched.is_active) {
    return {
      agent: null,
      error: 'Aapka Field Agent account Owner dwara deactivate kar diya gaya hai.',
    };
  }

  if (sanitizeAgentSecret(matched.agent_pin) !== cleanSecret) {
    return { agent: null, error: 'Galat Agent Password / PIN! Kripya sahi PIN daalein.' };
  }

  return { agent: matched, error: '' };
}
