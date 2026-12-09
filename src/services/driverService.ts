import { SAMPLE_DRIVERS } from '../data/sampleDrivers';
import {
  DRIVERS_TABLE,
  isSupabaseConfigured,
  supabase,
  VEHICLE_PHOTOS_BUCKET,
} from '../lib/supabase';
import type { Driver, DriverFormInput } from '../types/driver';

const LOCAL_STORAGE_KEY = 'local_auto_ride_drivers_v1';

function readLocalDrivers(): Driver[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(SAMPLE_DRIVERS));
      return [...SAMPLE_DRIVERS];
    }
    const parsed = JSON.parse(raw) as Driver[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(SAMPLE_DRIVERS));
      return [...SAMPLE_DRIVERS];
    }
    return parsed;
  } catch {
    return [...SAMPLE_DRIVERS];
  }
}

function writeLocalDrivers(drivers: Driver[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(drivers));
  } catch {
    // Ignore storage quota errors on budget devices
  }
}

export function sanitizeMobileNumber(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits.slice(0, 10);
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
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .select('*')
        .order('is_available', { ascending: false })
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return { drivers: data as Driver[], usingFallback: false };
      }
    } catch {
      // Gracefully fall back to local cache / sample drivers
    }
  }

  return { drivers: readLocalDrivers(), usingFallback: true };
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

  const basePayload = {
    driver_name: input.driver_name.trim(),
    mobile_number: sanitizeMobileNumber(input.mobile_number),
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

  const payloadWithCoords = {
    ...basePayload,
    latitude: hasCoords ? input.latitude! : null,
    longitude: hasCoords ? input.longitude! : null,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .insert([payloadWithCoords])
        .select()
        .single();

      if (!error && data) {
        return data as Driver;
      }

      // Graceful retry without coordinate columns if existing Supabase table hasn't added them yet
      if (error && /latitude|longitude|column/i.test(error.message || '')) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from(DRIVERS_TABLE)
          .insert([basePayload])
          .select()
          .single();
        if (!fallbackError && fallbackData) {
          return fallbackData as Driver;
        }
      }
    } catch {
      // Fall back to local storage if Supabase write fails
    }
  }

  const newDriver: Driver = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...payloadWithCoords,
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

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(DRIVERS_TABLE)
        .update(normalized)
        .eq('id', id)
        .select()
        .single();

      if (!error && data) {
        return data as Driver;
      }

      if (error && /latitude|longitude|column/i.test(error.message || '')) {
        const { latitude: _lat, longitude: _lng, ...withoutCoords } = normalized;
        if (Object.keys(withoutCoords).length > 0) {
          const { data: fallbackData, error: fallbackError } = await supabase
            .from(DRIVERS_TABLE)
            .update(withoutCoords)
            .eq('id', id)
            .select()
            .single();
          if (!fallbackError && fallbackData) {
            return fallbackData as Driver;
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
