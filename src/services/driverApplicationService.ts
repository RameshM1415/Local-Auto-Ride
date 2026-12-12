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

const DRIVER_APPLICATION_SELECT_COLUMNS =
  'id, first_name, last_name, full_name, phone, whatsapp_phone, dob, email, vehicle_type, vehicle_number, seating_capacity, stand_name, lat, lng, self_photo, vehicle_photo, status, approved_by, created_at';

function normalizeStatus(raw: unknown): DriverApplicationStatus {
  if (raw === 'approved') return 'approved';
  if (raw === 'rejected') return 'rejected';
  return 'pending';
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function defaultSeatingForVehicle(vehicleType: VehicleType): string {
  return vehicleType === 'Auto Rickshaw'
    ? '3 Seater • Reserve & Local'
    : '4 Seater • Reserve & Local';
}

function normalizeApplicationRow(raw: Record<string, unknown>): DriverApplication {
  const firstName = String(raw.first_name ?? '').trim();
  const lastName =
    raw.last_name !== undefined && raw.last_name !== null && String(raw.last_name).trim() !== ''
      ? String(raw.last_name).trim()
      : null;
  const fullNameRaw =
    raw.full_name !== undefined && raw.full_name !== null && String(raw.full_name).trim() !== ''
      ? String(raw.full_name).trim()
      : [firstName, lastName || ''].filter(Boolean).join(' ');
  const phone = sanitizeMobileNumber(String(raw.phone ?? raw.mobile_number ?? ''));
  const whatsappPhone =
    raw.whatsapp_phone !== undefined &&
    raw.whatsapp_phone !== null &&
    String(raw.whatsapp_phone).trim() !== ''
      ? sanitizeMobileNumber(String(raw.whatsapp_phone))
      : phone || null;
  const vehicleType: VehicleType =
    raw.vehicle_type === 'Auto Rickshaw' ? 'Auto Rickshaw' : 'E-Rickshaw (Toto)';
  const standName = String(raw.stand_name ?? raw.stand_area ?? '').trim();
  const selfPhoto = String(raw.self_photo ?? raw.self_photo_url ?? '');
  const vehiclePhoto = String(raw.vehicle_photo ?? raw.vehicle_photo_url ?? '');
  const seatingCapacity =
    raw.seating_capacity !== undefined &&
    raw.seating_capacity !== null &&
    String(raw.seating_capacity).trim() !== ''
      ? String(raw.seating_capacity).trim()
      : defaultSeatingForVehicle(vehicleType);

  return {
    id: String(raw.id ?? `app-${Date.now()}`),
    first_name: firstName || fullNameRaw,
    last_name: lastName,
    full_name: fullNameRaw || firstName,
    phone,
    whatsapp_phone: whatsappPhone,
    mobile_number: phone,
    dob: String(raw.dob ?? ''),
    email:
      raw.email !== undefined && raw.email !== null && String(raw.email).trim() !== ''
        ? String(raw.email).trim()
        : null,
    vehicle_type: vehicleType,
    vehicle_number: formatVehicleNumber(String(raw.vehicle_number ?? '')),
    seating_capacity: seatingCapacity,
    stand_name: standName,
    stand_area: standName,
    lat: toFiniteNumber(raw.lat),
    lng: toFiniteNumber(raw.lng),
    self_photo: selfPhoto,
    vehicle_photo: vehiclePhoto,
    self_photo_url: selfPhoto,
    vehicle_photo_url: vehiclePhoto,
    status: normalizeStatus(raw.status),
    approved_by:
      raw.approved_by !== undefined && raw.approved_by !== null && String(raw.approved_by).trim() !== ''
        ? String(raw.approved_by).trim()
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

export function getApplicationFullName(
  app: Pick<DriverApplication, 'first_name' | 'last_name'> & { full_name?: string },
): string {
  if (app.full_name && app.full_name.trim()) {
    return app.full_name.trim();
  }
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
  const cleanWhatsapp =
    sanitizeMobileNumber(input.whatsapp_phone || cleanPhone) || cleanPhone;
  const firstName = input.first_name.trim();
  const lastName = input.last_name?.trim() || null;
  const fullName = [firstName, lastName || ''].filter(Boolean).join(' ');
  const seatingCapacity =
    input.seating_capacity?.trim() || defaultSeatingForVehicle(input.vehicle_type);
  const standName = input.stand_area.trim();
  const lat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : null;
  const lng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : null;

  const exactPayload = {
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    phone: cleanPhone,
    whatsapp_phone: cleanWhatsapp,
    dob: input.dob.trim(),
    email: input.email?.trim() || null,
    vehicle_type: input.vehicle_type,
    vehicle_number: formatVehicleNumber(input.vehicle_number),
    seating_capacity: seatingCapacity,
    stand_name: standName,
    lat,
    lng,
    self_photo: input.self_photo_url || '',
    vehicle_photo: input.vehicle_photo_url || '',
    status: 'pending' as const,
    approved_by: null,
  };

  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from(DRIVER_APPLICATIONS_TABLE)
      .insert([exactPayload])
      .select(DRIVER_APPLICATION_SELECT_COLUMNS)
      .single();

    if (!error && data) {
      const normalized = normalizeApplicationRow(data as Record<string, unknown>);
      upsertLocalApplication(normalized);
      setPendingApplicationPhone(cleanPhone);
      return { application: normalized, savedToCloud: true, cloudWarning: '' };
    }

    throw new Error(
      `Failed to submit application to Supabase: ${error?.message || 'Unknown database error'}`,
    );
  }

  const localApp = normalizeApplicationRow({
    id: `local-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...exactPayload,
    created_at: new Date().toISOString(),
  });
  upsertLocalApplication(localApp);
  setPendingApplicationPhone(cleanPhone);
  return {
    application: localApp,
    savedToCloud: false,
    cloudWarning: 'Supabase is not configured — saved locally on this device only.',
  };
}

async function lookupDriverPinFromDriversTable(cleanPhone: string): Promise<string | null> {
  if (!supabase || !isSupabaseConfigured || cleanPhone.length !== 10) return null;
  try {
    const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
    const { data, error } = await supabase
      .from(DRIVERS_TABLE)
      .select('driver_pin')
      .in('mobile_number', variants)
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0) {
      const pin = sanitizeDriverPin(String((data[0] as Record<string, unknown>).driver_pin ?? ''));
      if (pin.length === 4) return pin;
    }
  } catch {
    // Ignore secondary lookup errors
  }
  return null;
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
        .select(DRIVER_APPLICATION_SELECT_COLUMNS)
        .in('phone', variants)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        const normalized = normalizeApplicationRow(data[0] as Record<string, unknown>);
        if (normalized.status === 'approved' && !normalized.assigned_pin) {
          const pin = await lookupDriverPinFromDriversTable(cleanPhone);
          if (pin) {
            normalized.assigned_pin = pin;
          }
        }
        upsertLocalApplication(normalized);
        return normalized;
      }

      if (!error) {
        return null;
      }
    } catch {
      // Fall back to local cache only on offline/network error
    }
  }

  const localMatches = readLocalApplications()
    .filter((a) => sanitizeMobileNumber(a.phone || a.mobile_number) === cleanPhone)
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

  return localMatches[0] ?? null;
}

/**
 * Fetches live pending rows directly from Supabase `driver_applications`
 * where `status = 'pending'` ordered by `created_at DESC`.
 * Never injects hardcoded demo records.
 */
export async function fetchPendingDriverApplications(): Promise<DriverApplication[]> {
  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from(DRIVER_APPLICATIONS_TABLE)
      .select(DRIVER_APPLICATION_SELECT_COLUMNS)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Unable to fetch pending applications: ${error.message}`);
    }

    return Array.isArray(data)
      ? data.map((row) => normalizeApplicationRow(row as Record<string, unknown>))
      : [];
  }

  return readLocalApplications()
    .filter((a) => a.status === 'pending')
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
}

export async function fetchAllDriverApplications(): Promise<DriverApplication[]> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .select(DRIVER_APPLICATION_SELECT_COLUMNS)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data.map((row) => normalizeApplicationRow(row as Record<string, unknown>));
      }
    } catch {
      // Fall back to local cache only if network fails
    }
  }

  return readLocalApplications().sort(
    (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0),
  );
}

export async function approveDriverApplication(
  application: DriverApplication,
  approvedBy: string,
  customPin?: string,
  coords?: { latitude: number; longitude: number } | null,
): Promise<{ application: DriverApplication; driver: Driver; assignedPin: string }> {
  const cleanPhone = sanitizeMobileNumber(application.phone || application.mobile_number);
  const cleanWhatsapp =
    sanitizeMobileNumber(application.whatsapp_phone || cleanPhone) || cleanPhone;
  const assignedPin =
    customPin && sanitizeDriverPin(customPin).length === 4
      ? sanitizeDriverPin(customPin)
      : getDefaultPinForMobile(cleanPhone);

  const fullName = getApplicationFullName(application);
  const standName = (application.stand_name || application.stand_area || '').trim();
  const selfPhoto = application.self_photo || application.self_photo_url || '';
  const vehiclePhoto = application.vehicle_photo || application.vehicle_photo_url || '';
  const seatingCapacity =
    application.seating_capacity?.trim() || defaultSeatingForVehicle(application.vehicle_type);
  const nowIso = new Date().toISOString();

  recordLocalDriverApprover(cleanPhone, approvedBy);

  const resolvedLat =
    coords && typeof coords.latitude === 'number' && Number.isFinite(coords.latitude)
      ? coords.latitude
      : typeof application.lat === 'number' && Number.isFinite(application.lat)
        ? application.lat
        : null;
  const resolvedLng =
    coords && typeof coords.longitude === 'number' && Number.isFinite(coords.longitude)
      ? coords.longitude
      : typeof application.lng === 'number' && Number.isFinite(application.lng)
        ? application.lng
        : null;
  const hasCoords = resolvedLat !== null && resolvedLng !== null;

  // 1. Insert or activate driver in Supabase `drivers` table
  let activatedDriver: Driver | null = null;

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
          whatsapp_number: cleanWhatsapp,
          driver_pin: assignedPin,
          vehicle_type: application.vehicle_type,
          vehicle_number: application.vehicle_number,
          stand_area: standName,
          seating_info: seatingCapacity,
          photo_url: vehiclePhoto,
          self_photo_url: selfPhoto || null,
          photo_updated_at: vehiclePhoto ? nowIso : null,
          approved_by: approvedBy,
          latitude: hasCoords ? resolvedLat : undefined,
          longitude: hasCoords ? resolvedLng : undefined,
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
        whatsapp_number: cleanWhatsapp,
        driver_pin: assignedPin,
        vehicle_type: application.vehicle_type,
        vehicle_number: application.vehicle_number,
        stand_area: standName,
        seating_info: seatingCapacity,
        photo_url: vehiclePhoto,
        self_photo_url: selfPhoto || null,
        photo_updated_at: vehiclePhoto ? nowIso : null,
        approved_by: approvedBy,
        latitude: hasCoords ? resolvedLat : null,
        longitude: hasCoords ? resolvedLng : null,
        is_available: true,
      },
      { isApproved: true },
    );
  }

  // 2. Update `driver_applications` row status = 'approved' & approved_by
  let updatedApplication: DriverApplication = {
    ...application,
    status: 'approved',
    approved_by: approvedBy,
    assigned_pin: assignedPin,
  };

  if (supabase && isSupabaseConfigured && !application.id.startsWith('local-app-')) {
    const { data, error } = await supabase
      .from(DRIVER_APPLICATIONS_TABLE)
      .update({
        status: 'approved',
        approved_by: approvedBy,
      })
      .eq('id', application.id)
      .select(DRIVER_APPLICATION_SELECT_COLUMNS);

    if (error) {
      throw new Error(`Driver created, but failed to update application status: ${error.message}`);
    }

    if (Array.isArray(data) && data.length > 0) {
      updatedApplication = {
        ...normalizeApplicationRow(data[0] as Record<string, unknown>),
        assigned_pin: assignedPin,
      };
    }
  }
  upsertLocalApplication(updatedApplication);

  return {
    application: updatedApplication,
    driver: {
      ...activatedDriver,
      approved_by: approvedBy,
      self_photo_url: selfPhoto || activatedDriver.self_photo_url || null,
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

  const firstName = input.firstName.trim();
  const lastName = input.lastName?.trim() || null;
  const fullName = [firstName, lastName || ''].filter(Boolean).join(' ');
  const seatingCapacity = defaultSeatingForVehicle(input.vehicleType);
  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);

  const nowIso = new Date().toISOString();
  const exactPayload = {
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    phone: cleanPhone,
    whatsapp_phone: cleanPhone,
    dob: 'On-Spot KYC',
    email: null,
    vehicle_type: input.vehicleType,
    vehicle_number: formatVehicleNumber(input.vehicleNumber),
    seating_capacity: seatingCapacity,
    stand_name: input.standArea.trim(),
    lat: hasCoords ? input.latitude! : null,
    lng: hasCoords ? input.longitude! : null,
    self_photo: input.selfPhotoUrl || '',
    vehicle_photo: input.vehiclePhotoUrl || '',
    status: 'approved' as const,
    approved_by: approvedBy,
  };

  let createdApp: DriverApplication = normalizeApplicationRow({
    id: `local-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...exactPayload,
    assigned_pin: assignedPin,
    created_at: nowIso,
  });

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVER_APPLICATIONS_TABLE)
        .insert([exactPayload])
        .select(DRIVER_APPLICATION_SELECT_COLUMNS)
        .single();

      if (!error && data) {
        createdApp = {
          ...normalizeApplicationRow(data as Record<string, unknown>),
          assigned_pin: assignedPin,
        };
      }
    } catch {
      // Keep local audit record on transient failure
    }
  }

  upsertLocalApplication(createdApp);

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
  let updated: DriverApplication = {
    ...application,
    status: 'rejected',
    approved_by: rejectedBy,
  };

  if (supabase && isSupabaseConfigured && !application.id.startsWith('local-app-')) {
    const { data, error } = await supabase
      .from(DRIVER_APPLICATIONS_TABLE)
      .update({
        status: 'rejected',
        approved_by: rejectedBy,
      })
      .eq('id', application.id)
      .select(DRIVER_APPLICATION_SELECT_COLUMNS);

    if (error) {
      throw new Error(`Failed to reject application: ${error.message}`);
    }

    if (Array.isArray(data) && data.length > 0) {
      updated = normalizeApplicationRow(data[0] as Record<string, unknown>);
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
