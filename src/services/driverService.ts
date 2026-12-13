import {
  DRIVERS_TABLE,
  isSupabaseConfigured,
  supabase,
  VEHICLE_PHOTOS_BUCKET,
} from '../lib/supabase';
import type { Driver, DriverFormInput } from '../types/driver';

const LOCAL_STORAGE_KEY = 'local_auto_ride_drivers_v1';
const LOCAL_DRIVER_APPROVERS_KEY = 'local_auto_ride_driver_approvers_v1';
export const PHOTO_LOCK_DAYS = 90;

function readLocalDriverApprovers(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_DRIVER_APPROVERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim()) {
        clean[key] = val.trim();
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function recordLocalDriverApprover(mobileNumber: string, approvedBy: string): void {
  const cleanPhone = sanitizeMobileNumber(mobileNumber);
  const label = approvedBy.trim();
  if (!cleanPhone || !label) return;
  try {
    const existing = readLocalDriverApprovers();
    existing[cleanPhone] = label;
    window.localStorage.setItem(LOCAL_DRIVER_APPROVERS_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeDriverRow(raw: Record<string, unknown>): Driver {
  const mobile = String(raw.mobile_number ?? raw.phone ?? '');
  const cleanPhone = sanitizeMobileNumber(mobile);
  const localApprovers = readLocalDriverApprovers();
  const rawApprovedBy =
    typeof raw.approved_by === 'string' && raw.approved_by.trim() !== ''
      ? raw.approved_by.trim()
      : null;

  return {
    id: String(raw.id ?? ''),
    driver_name: String(raw.driver_name ?? ''),
    mobile_number: mobile,
    whatsapp_number:
      raw.whatsapp_number !== undefined && raw.whatsapp_number !== null && String(raw.whatsapp_number).trim() !== ''
        ? String(raw.whatsapp_number)
        : null,
    driver_pin:
      raw.driver_pin !== undefined && raw.driver_pin !== null && String(raw.driver_pin).trim() !== ''
        ? String(raw.driver_pin)
        : null,
    vehicle_type:
      raw.vehicle_type === 'Auto Rickshaw' ? 'Auto Rickshaw' : 'E-Rickshaw (Toto)',
    vehicle_number: String(raw.vehicle_number ?? ''),
    stand_area: String(raw.stand_area ?? raw.route_area ?? ''),
    seating_info: String(raw.seating_info ?? '4 Seater • Reserve & Local'),
    photo_url: String(raw.photo_url ?? ''),
    self_photo:
      typeof raw.self_photo === 'string' && raw.self_photo.trim() !== ''
        ? raw.self_photo
        : null,
    self_photo_url:
      typeof raw.self_photo_url === 'string' && raw.self_photo_url.trim() !== ''
        ? raw.self_photo_url
        : null,
    photo_updated_at:
      typeof raw.photo_updated_at === 'string' && raw.photo_updated_at.trim() !== ''
        ? raw.photo_updated_at
        : null,
    approved_by: rawApprovedBy ?? (cleanPhone ? localApprovers[cleanPhone] ?? null : null),
    is_available: Boolean(raw.is_available ?? true),
    is_approved: Boolean(raw.is_approved ?? false),
    is_blocked: Boolean(raw.is_blocked ?? false) || !Boolean(raw.is_approved ?? false),
    latitude: typeof raw.latitude === 'number' && Number.isFinite(raw.latitude) ? raw.latitude : null,
    longitude:
      typeof raw.longitude === 'number' && Number.isFinite(raw.longitude) ? raw.longitude : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

function purgeLegacyDemoDriversCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed) || parsed.some((item) => String(item?.id ?? '').startsWith('sample-'))) {
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  } catch {
    try {
      window.localStorage.removeItem(LOCAL_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

function readLocalDrivers(): Driver[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    return parsed
      .filter((item) => !String(item?.id ?? '').startsWith('sample-'))
      .map(normalizeDriverRow);
  } catch {
    return [];
  }
}

function writeLocalDrivers(drivers: Driver[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(drivers));
  } catch {
    // Ignore storage quota errors on budget devices
  }
}

export async function clearLocalAppCache(): Promise<void> {
  try {
    window.localStorage.removeItem(LOCAL_STORAGE_KEY);
    window.sessionStorage.clear();
  } catch {
    // Ignore storage errors
  }

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    }
  } catch {
    // Ignore Cache API errors in restricted contexts
  }
}

export function sanitizeMobileNumber(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits.slice(0, 10);
}

export function sanitizeDriverPin(input: string): string {
  return input.replace(/\D/g, '').slice(0, 4);
}

export function formatVehicleNumber(input: string): string {
  return input.toUpperCase().replace(/\s+/g, ' ').trim();
}

export function buildWhatsAppUrl(mobileNumber: string): string {
  const clean = sanitizeMobileNumber(mobileNumber);
  const message =
    'Namaste, mujhe Local Auto Ride app se aapka number mila hai. Kya aap abhi ride/booking ke liye available hain?';
  return `https://wa.me/91${clean}?text=${encodeURIComponent(message)}`;
}

export function buildCallUrl(mobileNumber: string): string {
  const clean = sanitizeMobileNumber(mobileNumber);
  return `tel:+91${clean}`;
}

export interface PhotoLockStatus {
  isLocked: boolean;
  unlockDate: Date | null;
  unlockDateFormatted: string;
  daysRemaining: number;
}

export function getPhotoLockStatus(photoUpdatedAt?: string | null): PhotoLockStatus {
  if (!photoUpdatedAt) {
    return {
      isLocked: false,
      unlockDate: null,
      unlockDateFormatted: '',
      daysRemaining: 0,
    };
  }

  const updatedMs = new Date(photoUpdatedAt).getTime();
  if (!Number.isFinite(updatedMs)) {
    return {
      isLocked: false,
      unlockDate: null,
      unlockDateFormatted: '',
      daysRemaining: 0,
    };
  }

  const lockDurationMs = PHOTO_LOCK_DAYS * 24 * 60 * 60 * 1000;
  const unlockMs = updatedMs + lockDurationMs;
  const nowMs = Date.now();

  if (nowMs >= unlockMs) {
    return {
      isLocked: false,
      unlockDate: new Date(unlockMs),
      unlockDateFormatted: '',
      daysRemaining: 0,
    };
  }

  const unlockDate = new Date(unlockMs);
  const daysRemaining = Math.max(1, Math.ceil((unlockMs - nowMs) / (24 * 60 * 60 * 1000)));
  const unlockDateFormatted = unlockDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return {
    isLocked: true,
    unlockDate,
    unlockDateFormatted,
    daysRemaining,
  };
}

/**
 * Compresses an uploaded image file on-device so uploads are super fast on 3G/4G budget Android phones.
 */
async function compressImageFile(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Photo read karne me samasya aayi.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 960;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Image compression failed.'));
              return;
            }
            resolve({ blob, dataUrl });
          },
          'image/jpeg',
          0.78,
        );
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadVehiclePhoto(file: File): Promise<string> {
  const { blob, dataUrl } = await compressImageFile(file);

  if (supabase && isSupabaseConfigured) {
    try {
      const uniqueName = `vehicle-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from(VEHICLE_PHOTOS_BUCKET)
        .upload(uniqueName, blob, {
          contentType: 'image/jpeg',
          cacheControl: '3600',
          upsert: false,
        });

      if (!uploadError) {
        const { data } = supabase.storage
          .from(VEHICLE_PHOTOS_BUCKET)
          .getPublicUrl(uniqueName);
        if (data?.publicUrl) {
          return data.publicUrl;
        }
      }
    } catch {
      // Fall back to compressed data URL if bucket isn't ready yet
    }
  }

  return dataUrl;
}

export async function fetchAllDrivers(): Promise<{ drivers: Driver[]; usingFallback: boolean }> {
  purgeLegacyDemoDriversCache();

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .select('*')
        .order('is_available', { ascending: false })
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return {
          drivers: data
            .map((row) => normalizeDriverRow(row as Record<string, unknown>))
            .filter((d) => !d.id.startsWith('sample-')),
          usingFallback: false,
        };
      }
    } catch {
      // Never inject hardcoded/demo drivers on error
    }
  }

  return { drivers: [], usingFallback: false };
}

export async function findDriverByRegisteredPhone(
  phoneInput: string,
  fallbackDrivers: Driver[],
): Promise<{ driver: Driver | null; error: string }> {
  const cleanPhone = sanitizeMobileNumber(phoneInput);

  if (cleanPhone.length !== 10) {
    return {
      driver: null,
      error: 'Kripya 10 digit ka registered mobile number daalein.',
    };
  }

  if (supabase && isSupabaseConfigured) {
    try {
      const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .select('*')
        .in('mobile_number', variants)
        .limit(1);

      if (!error) {
        if (Array.isArray(data) && data.length > 0) {
          const matched = normalizeDriverRow(data[0] as Record<string, unknown>);
          if (matched.is_blocked || !matched.is_approved) {
            return {
              driver: null,
              error:
                'Aapka driver account abhi Admin dwara suspend/block ya pending verification mein hai. Kripya support se sampark karein.',
            };
          }
          return { driver: matched, error: '' };
        }
        return {
          driver: null,
          error: 'Yeh mobile number registered driver list mein nahi hai.',
        };
      }

      // Support tables where column is named `phone` instead of `mobile_number`
      if (/mobile_number|column/i.test(error.message || '')) {
        const { data: phoneData, error: phoneError } = await supabase
          .from(DRIVERS_TABLE)
          .select('*')
          .in('phone', variants)
          .limit(1);

        if (!phoneError) {
          if (Array.isArray(phoneData) && phoneData.length > 0) {
            const matched = normalizeDriverRow(phoneData[0] as Record<string, unknown>);
            if (matched.is_blocked || !matched.is_approved) {
              return {
                driver: null,
                error:
                  'Aapka driver account abhi Admin dwara suspend/block ya pending verification mein hai. Kripya support se sampark karein.',
              };
            }
            return { driver: matched, error: '' };
          }
          return {
            driver: null,
            error: 'Yeh mobile number registered driver list mein nahi hai.',
          };
        }
      }
    } catch {
      // Fall back to loaded drivers list on network failure
    }
  }

  const matchedLocal = fallbackDrivers.find(
    (d) => sanitizeMobileNumber(d.mobile_number) === cleanPhone,
  );

  if (!matchedLocal) {
    return {
      driver: null,
      error: 'Yeh mobile number registered driver list mein nahi hai.',
    };
  }

  if (matchedLocal.is_blocked || !matchedLocal.is_approved) {
    return {
      driver: null,
      error:
        'Aapka driver account abhi Admin dwara suspend/block ya pending verification mein hai. Kripya support se sampark karein.',
    };
  }

  return { driver: matchedLocal, error: '' };
}

export async function fetchDriverForVerification(
  identifierInput: string,
  fallbackDrivers: Driver[] = [],
): Promise<{ driver: Driver | null; error: string }> {
  const raw = identifierInput.trim();
  if (!raw) {
    return { driver: null, error: 'Invalid driver verification code.' };
  }

  const cleanPhone = sanitizeMobileNumber(raw);
  const normalizedUpper = raw.toUpperCase();
  const isLarId = /^LAR-\d{4,6}$/.test(normalizedUpper);
  const larSuffix = isLarId ? normalizedUpper.replace('LAR-', '') : '';

  const matchInList = (list: Driver[]): Driver | null => {
    const byId = list.find((d) => d.id === raw);
    if (byId) return byId;

    if (cleanPhone.length === 10) {
      const byPhone = list.find((d) => sanitizeMobileNumber(d.mobile_number) === cleanPhone);
      if (byPhone) return byPhone;
    }

    if (isLarId && larSuffix) {
      const byLar = list.find((d) => {
        const suffix = (sanitizeMobileNumber(d.mobile_number).slice(-5) || '00000').padStart(5, '0');
        return suffix === larSuffix;
      });
      if (byLar) return byLar;
    }

    return null;
  };

  if (supabase && isSupabaseConfigured) {
    try {
      // 1. Direct lookup by `id` (UUID or string primary key)
      const { data: idRows, error: idErr } = await supabase
        .from(DRIVERS_TABLE)
        .select('*')
        .eq('id', raw)
        .limit(1);

      if (!idErr && Array.isArray(idRows) && idRows.length > 0) {
        return {
          driver: normalizeDriverRow(idRows[0] as Record<string, unknown>),
          error: '',
        };
      }

      // 2. Lookup by 10-digit mobile number variants
      if (cleanPhone.length === 10) {
        const variants = [cleanPhone, `91${cleanPhone}`, `+91${cleanPhone}`];
        const { data: phoneRows, error: phoneErr } = await supabase
          .from(DRIVERS_TABLE)
          .select('*')
          .in('mobile_number', variants)
          .limit(1);

        if (!phoneErr && Array.isArray(phoneRows) && phoneRows.length > 0) {
          return {
            driver: normalizeDriverRow(phoneRows[0] as Record<string, unknown>),
            error: '',
          };
        }

        if (phoneErr && /mobile_number|column/i.test(phoneErr.message || '')) {
          const { data: altRows, error: altErr } = await supabase
            .from(DRIVERS_TABLE)
            .select('*')
            .in('phone', variants)
            .limit(1);

          if (!altErr && Array.isArray(altRows) && altRows.length > 0) {
            return {
              driver: normalizeDriverRow(altRows[0] as Record<string, unknown>),
              error: '',
            };
          }
        }
      }

      // 3. Fallback full-table match (supports LAR-xxxxx IDs or custom IDs)
      const { data: allRows, error: allErr } = await supabase.from(DRIVERS_TABLE).select('*');
      if (!allErr && Array.isArray(allRows)) {
        const normalizedAll = allRows.map((row) =>
          normalizeDriverRow(row as Record<string, unknown>),
        );
        const found = matchInList(normalizedAll);
        if (found) {
          return { driver: found, error: '' };
        }
      }
    } catch {
      // Fall through to local/in-memory fallback
    }
  }

  const fromFallback = matchInList(fallbackDrivers);
  if (fromFallback) {
    return { driver: fromFallback, error: '' };
  }

  return {
    driver: null,
    error: 'No registered driver found for this verification QR code.',
  };
}

export function verifyDriverPin(
  driver: Driver,
  pinInput: string,
): { valid: boolean; error: string } {
  const entered = pinInput.trim();
  const stored = (driver.driver_pin || '').trim();

  if (!entered) {
    return { valid: false, error: 'Kripya apna Driver Password / 4-Digit PIN daalein.' };
  }

  if (!stored) {
    return {
      valid: false,
      error: 'Aapke account ka Driver PIN abhi set nahi hai. Kripya Admin se PIN lein.',
    };
  }

  if (entered !== stored) {
    return {
      valid: false,
      error: 'Galat Driver Password / PIN! Kripya sahi PIN daalein.',
    };
  }

  return { valid: true, error: '' };
}

export function authenticateDriverFromList(
  drivers: Driver[],
  phoneInput: string,
  pinInput: string,
): { driver: Driver | null; error: string } {
  const cleanPhone = sanitizeMobileNumber(phoneInput);
  const cleanPin = sanitizeDriverPin(pinInput);

  if (cleanPhone.length !== 10) {
    return { driver: null, error: 'Kripya 10 digit ka registered mobile number daalein.' };
  }
  if (cleanPin.length !== 4) {
    return { driver: null, error: 'Kripya 4 digit ka Driver PIN daalein.' };
  }

  const matchedByPhone = drivers.find(
    (d) => sanitizeMobileNumber(d.mobile_number) === cleanPhone,
  );

  if (!matchedByPhone) {
    return {
      driver: null,
      error: 'Yeh mobile number registered driver list mein nahi hai.',
    };
  }

  if (!matchedByPhone.is_approved) {
    return {
      driver: null,
      error: 'Aapka account abhi Admin verification me pending hai.',
    };
  }

  const storedPin = sanitizeDriverPin(matchedByPhone.driver_pin || '');
  if (!storedPin) {
    return {
      driver: null,
      error: 'Aapke account ka Driver PIN abhi set nahi hai. Kripya Admin se PIN lein.',
    };
  }

  if (storedPin !== cleanPin) {
    return {
      driver: null,
      error: 'Galat Driver PIN! Kripya sahi 4-digit PIN daalein.',
    };
  }

  return { driver: matchedByPhone, error: '' };
}

export async function createDriver(
  input: DriverFormInput,
  options: { isApproved: boolean },
): Promise<Driver> {
  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);

  const cleanWhatsapp = input.whatsapp_number ? sanitizeMobileNumber(input.whatsapp_number) : '';
  const cleanPin = input.driver_pin ? sanitizeDriverPin(input.driver_pin) : '';
  const cleanMobile = sanitizeMobileNumber(input.mobile_number);
  const approvedByLabel = input.approved_by?.trim() || null;

  if (approvedByLabel && cleanMobile) {
    recordLocalDriverApprover(cleanMobile, approvedByLabel);
  }

  const basePayload = {
    driver_name: input.driver_name.trim(),
    mobile_number: cleanMobile,
    vehicle_type: input.vehicle_type,
    vehicle_number: formatVehicleNumber(input.vehicle_number),
    stand_area: input.stand_area.trim(),
    seating_info:
      input.seating_info.trim() ||
      (input.vehicle_type === 'E-Rickshaw (Toto)'
        ? '4 Seater • Reserve & Local'
        : '3 Seater • Reserve & Local'),
    photo_url: input.photo_url || '',
    is_available: input.is_available ?? true,
    is_approved: options.isApproved,
  };

  const standardExtendedPayload = {
    ...basePayload,
    whatsapp_number: cleanWhatsapp.length === 10 ? cleanWhatsapp : null,
    driver_pin: cleanPin.length === 4 ? cleanPin : null,
    photo_updated_at: input.photo_updated_at ?? null,
    latitude: hasCoords ? input.latitude! : null,
    longitude: hasCoords ? input.longitude! : null,
  };

  const fullPayload = {
    ...standardExtendedPayload,
    self_photo_url: input.self_photo_url || null,
    approved_by: approvedByLabel,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .insert([fullPayload])
        .select()
        .single();

      if (!error && data) {
        return normalizeDriverRow(data as Record<string, unknown>);
      }

      // Tier 2 retry: if newer audit/selfie columns don't exist yet, preserve pin/coords/whatsapp!
      if (error && /approved_by|self_photo_url|column|schema/i.test(error.message || '')) {
        const { data: tier2Data, error: tier2Error } = await supabase
          .from(DRIVERS_TABLE)
          .insert([standardExtendedPayload])
          .select()
          .single();

        if (!tier2Error && tier2Data) {
          const normalized = normalizeDriverRow(tier2Data as Record<string, unknown>);
          return {
            ...normalized,
            self_photo_url: input.self_photo_url || normalized.self_photo_url || null,
            approved_by: approvedByLabel || normalized.approved_by || null,
          };
        }

        // Tier 3 retry: base columns only
        const { data: fallbackData, error: fallbackError } = await supabase
          .from(DRIVERS_TABLE)
          .insert([basePayload])
          .select()
          .single();
        if (!fallbackError && fallbackData) {
          const normalized = normalizeDriverRow(fallbackData as Record<string, unknown>);
          return {
            ...normalized,
            driver_pin: standardExtendedPayload.driver_pin || normalized.driver_pin,
            self_photo_url: input.self_photo_url || normalized.self_photo_url || null,
            approved_by: approvedByLabel || normalized.approved_by || null,
          };
        }
      }
    } catch {
      // Fall back to local storage if Supabase write fails
    }
  }

  const newDriver: Driver = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...fullPayload,
    created_at: new Date().toISOString(),
  };
  const current = readLocalDrivers();
  writeLocalDrivers([newDriver, ...current]);
  return newDriver;
}

export async function updateDriver(
  id: string,
  updates: Partial<Omit<Driver, 'id' | 'created_at'>>,
): Promise<Driver | null> {
  const normalized: Partial<Omit<Driver, 'id' | 'created_at'>> = { ...updates };
  if (normalized.mobile_number !== undefined) {
    normalized.mobile_number = sanitizeMobileNumber(normalized.mobile_number);
  }
  if (normalized.whatsapp_number !== undefined) {
    const cleanWa = normalized.whatsapp_number ? sanitizeMobileNumber(normalized.whatsapp_number) : '';
    normalized.whatsapp_number = cleanWa.length === 10 ? cleanWa : null;
  }
  if (normalized.driver_pin !== undefined) {
    const cleanPin = normalized.driver_pin ? sanitizeDriverPin(normalized.driver_pin) : '';
    normalized.driver_pin = cleanPin.length === 4 ? cleanPin : null;
  }
  if (normalized.vehicle_number !== undefined) {
    normalized.vehicle_number = formatVehicleNumber(normalized.vehicle_number);
  }
  if (normalized.latitude !== undefined) {
    normalized.latitude =
      typeof normalized.latitude === 'number' && Number.isFinite(normalized.latitude)
        ? normalized.latitude
        : null;
  }
  if (normalized.longitude !== undefined) {
    normalized.longitude =
      typeof normalized.longitude === 'number' && Number.isFinite(normalized.longitude)
        ? normalized.longitude
        : null;
  }
  if (normalized.approved_by && normalized.mobile_number) {
    recordLocalDriverApprover(normalized.mobile_number, normalized.approved_by);
  }

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .update(normalized)
        .eq('id', id)
        .select()
        .single();

      if (!error && data) {
        return normalizeDriverRow(data as Record<string, unknown>);
      }

      if (error && /column|schema|approved_by|self_photo|is_blocked|latitude|longitude|driver_pin|whatsapp_number|photo_updated_at/i.test(error.message || '')) {
        // Tier 2: strip newer audit/selfie/is_blocked columns first so pin/coords/is_approved still persist
        const {
          approved_by: _approvedBy,
          self_photo: _selfPhoto,
          self_photo_url: _selfPhotoUrl,
          is_blocked: _isBlocked,
          ...withoutAuditFields
        } = normalized;

        if (Object.keys(withoutAuditFields).length > 0) {
          const { data: tier2Data, error: tier2Error } = await supabase
            .from(DRIVERS_TABLE)
            .update(withoutAuditFields)
            .eq('id', id)
            .select()
            .single();

          if (!tier2Error && tier2Data) {
            const mapped = normalizeDriverRow(tier2Data as Record<string, unknown>);
            return {
              ...mapped,
              self_photo_url: normalized.self_photo_url ?? mapped.self_photo_url ?? null,
              approved_by: normalized.approved_by ?? mapped.approved_by ?? null,
              is_blocked: normalized.is_blocked ?? !mapped.is_approved,
            };
          }
        }

        // Tier 3: base columns only
        const {
          latitude: _lat,
          longitude: _lng,
          whatsapp_number: _wa,
          driver_pin: _pin,
          photo_updated_at: _photoTs,
          ...baseUpdates
        } = withoutAuditFields;

        if (Object.keys(baseUpdates).length > 0) {
          const { data: fallbackData, error: fallbackError } = await supabase
            .from(DRIVERS_TABLE)
            .update(baseUpdates)
            .eq('id', id)
            .select()
            .single();
          if (!fallbackError && fallbackData) {
            const mapped = normalizeDriverRow(fallbackData as Record<string, unknown>);
            return {
              ...mapped,
              approved_by: normalized.approved_by ?? mapped.approved_by ?? null,
            };
          }
        }
      }
    } catch {
      // Fallback below
    }
  }

  const current = readLocalDrivers();
  let updatedItem: Driver | null = null;
  const next = current.map((driver) => {
    if (driver.id === id) {
      updatedItem = { ...driver, ...normalized };
      return updatedItem;
    }
    return driver;
  });
  writeLocalDrivers(next);
  return updatedItem;
}

export async function deleteDriver(id: string): Promise<boolean> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { error } = await supabase.from(DRIVERS_TABLE).delete().eq('id', id);
      if (!error) {
        return true;
      }
    } catch {
      // Fallback below
    }
  }

  const current = readLocalDrivers();
  writeLocalDrivers(current.filter((d) => d.id !== id));
  return true;
}
