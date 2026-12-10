import { isSupabaseConfigured, RIDE_BOOKINGS_TABLE, supabase } from '../lib/supabase';
import type { Driver } from '../types/driver';
import { calculateDistanceKm, hasValidCoordinates, type Coordinates } from '../utils/location';

const LOCAL_BOOKINGS_KEY = 'local_auto_ride_bookings_v1';
export const ACTIVE_CUSTOMER_BOOKING_KEY = 'active_customer_booking_id';
export const ACTIVE_DRIVER_BOOKING_KEY = 'active_driver_booking_id';
export const AUTO_EXPIRE_DISTANCE_METERS = 10;

export type RideBookingStatus = 'pending' | 'accepted' | 'expired';

export interface RideBooking {
  id: string;
  ride_pin: string;
  status: RideBookingStatus;
  customer_lat: number;
  customer_lng: number;
  driver_id?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  driver_vehicle_photo?: string | null;
  driver_vehicle_number?: string | null;
  driver_stand?: string | null;
  driver_lat?: number | null;
  driver_lng?: number | null;
  created_at: string;
  updated_at?: string | null;
}

export function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function sanitizeOtp(input: string): string {
  return input.replace(/\D/g, '').slice(0, 4);
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  return calculateDistanceKm(lat1, lng1, lat2, lng2) * 1000;
}

export function buildGoogleMapsNavigationUrl(destLat: number, destLng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${destLat},${destLng}`,
  )}&travelmode=driving`;
}

export function buildCustomerTrackDriverMapUrl(
  driverLat: number | null | undefined,
  driverLng: number | null | undefined,
  customerLat: number,
  customerLng: number,
): string {
  if (hasValidCoordinates(driverLat, driverLng)) {
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      `${driverLat},${driverLng}`,
    )}&destination=${encodeURIComponent(`${customerLat},${customerLng}`)}&travelmode=driving`;
  }
  return buildGoogleMapsNavigationUrl(customerLat, customerLng);
}

export function getActiveCustomerBookingId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_CUSTOMER_BOOKING_KEY);
  } catch {
    return null;
  }
}

export function setActiveCustomerBookingId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_CUSTOMER_BOOKING_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveCustomerBookingId(): void {
  try {
    window.localStorage.removeItem(ACTIVE_CUSTOMER_BOOKING_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getActiveDriverBookingId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_DRIVER_BOOKING_KEY);
  } catch {
    return null;
  }
}

export function setActiveDriverBookingId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_DRIVER_BOOKING_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveDriverBookingId(): void {
  try {
    window.localStorage.removeItem(ACTIVE_DRIVER_BOOKING_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readLocalBookings(): RideBooking[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeBookingRow)
      .filter((item): item is RideBooking => item !== null);
  } catch {
    return [];
  }
}

function writeLocalBookings(bookings: RideBooking[]): void {
  try {
    window.localStorage.setItem(LOCAL_BOOKINGS_KEY, JSON.stringify(bookings.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalBooking(booking: RideBooking): void {
  const existing = readLocalBookings();
  const next = existing.some((b) => b.id === booking.id)
    ? existing.map((b) => (b.id === booking.id ? booking : b))
    : [booking, ...existing];
  writeLocalBookings(next);
}

function normalizeStatus(rawStatus: unknown): RideBookingStatus {
  if (rawStatus === 'accepted') return 'accepted';
  if (rawStatus === 'expired') return 'expired';
  return 'pending';
}

function normalizeBookingRow(raw: Record<string, unknown>): RideBooking | null {
  const lat = Number(raw.customer_lat);
  const lng = Number(raw.customer_lng);
  const pin = String(raw.ride_pin ?? '').trim();

  if (!pin || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const driverLatRaw = raw.driver_lat !== null && raw.driver_lat !== undefined ? Number(raw.driver_lat) : null;
  const driverLngRaw = raw.driver_lng !== null && raw.driver_lng !== undefined ? Number(raw.driver_lng) : null;

  return {
    id: String(raw.id ?? `booking-${Date.now()}`),
    ride_pin: pin,
    status: normalizeStatus(raw.status),
    customer_lat: lat,
    customer_lng: lng,
    driver_id: raw.driver_id ? String(raw.driver_id) : null,
    driver_name: raw.driver_name ? String(raw.driver_name) : null,
    driver_phone: raw.driver_phone ? String(raw.driver_phone) : null,
    driver_vehicle_photo: raw.driver_vehicle_photo ? String(raw.driver_vehicle_photo) : null,
    driver_vehicle_number: raw.driver_vehicle_number ? String(raw.driver_vehicle_number) : null,
    driver_stand: raw.driver_stand ? String(raw.driver_stand) : null,
    driver_lat: driverLatRaw !== null && Number.isFinite(driverLatRaw) ? driverLatRaw : null,
    driver_lng: driverLngRaw !== null && Number.isFinite(driverLngRaw) ? driverLngRaw : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : null,
  };
}

export async function createRideBooking(
  customerLat: number,
  customerLng: number,
): Promise<RideBooking> {
  const ridePin = generateFourDigitOtp();
  const basePayload = {
    ride_pin: ridePin,
    customer_lat: customerLat,
    customer_lng: customerLng,
  };
  const fullPayload = {
    ...basePayload,
    status: 'pending' as const,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .insert([fullPayload])
        .select()
        .single();

      if (!error && data) {
        const normalized = normalizeBookingRow(data as Record<string, unknown>);
        if (normalized) {
          upsertLocalBooking(normalized);
          setActiveCustomerBookingId(normalized.id);
          return normalized;
        }
      }

      if (error && /status|column|schema/i.test(error.message || '')) {
        const { data: fallbackData, error: fallbackErr } = await supabase
          .from(RIDE_BOOKINGS_TABLE)
          .insert([basePayload])
          .select()
          .single();
        if (!fallbackErr && fallbackData) {
          const normalized = normalizeBookingRow(fallbackData as Record<string, unknown>);
          if (normalized) {
            upsertLocalBooking(normalized);
            setActiveCustomerBookingId(normalized.id);
            return normalized;
          }
        }
      }
    } catch {
      // Fall back to local cache if offline or table not yet created
    }
  }

  const localBooking: RideBooking = {
    id: `local-booking-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ride_pin: ridePin,
    status: 'pending',
    customer_lat: customerLat,
    customer_lng: customerLng,
    created_at: new Date().toISOString(),
  };
  upsertLocalBooking(localBooking);
  setActiveCustomerBookingId(localBooking.id);
  return localBooking;
}

export async function fetchRideBookingById(bookingId: string): Promise<RideBooking | null> {
  if (!bookingId) return null;

  if (supabase && isSupabaseConfigured && !bookingId.startsWith('local-booking-')) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .select('*')
        .eq('id', bookingId)
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeBookingRow(data as Record<string, unknown>);
        if (normalized) {
          upsertLocalBooking(normalized);
          return normalized;
        }
      }
    } catch {
      // Fall back to local cache on temporary network error
    }
  }

  return readLocalBookings().find((b) => b.id === bookingId) ?? null;
}

export async function acceptRideBookingByPin(
  pinInput: string,
  driver: Driver,
  driverCoords: Coordinates | null,
): Promise<{ booking: RideBooking | null; error: string }> {
  const cleanPin = sanitizeOtp(pinInput);

  if (cleanPin.length !== 4) {
    return {
      booking: null,
      error: 'Kripya customer ka 4-digit numeric Pickup OTP daalein.',
    };
  }

  const resolvedDriverLat = driverCoords?.latitude ?? driver.latitude ?? null;
  const resolvedDriverLng = driverCoords?.longitude ?? driver.longitude ?? null;

  const acceptPatch = {
    status: 'accepted' as const,
    driver_id: driver.id,
    driver_name: driver.driver_name,
    driver_phone: driver.mobile_number,
    driver_vehicle_photo: driver.photo_url || '',
    driver_vehicle_number: driver.vehicle_number,
    driver_stand: driver.stand_area,
    driver_lat: resolvedDriverLat,
    driver_lng: resolvedDriverLng,
    updated_at: new Date().toISOString(),
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .select('*')
        .eq('ride_pin', cleanPin)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error) {
        if (!Array.isArray(data) || data.length === 0) {
          return {
            booking: null,
            error: 'Yeh 4-digit OTP valid nahi mila. Kripya customer se sahi OTP confirm karein.',
          };
        }

        const matched = normalizeBookingRow(data[0] as Record<string, unknown>);
        if (!matched) {
          return {
            booking: null,
            error: 'Is OTP ki pickup location invalid hai.',
          };
        }

        if (matched.status === 'expired') {
          return {
            booking: null,
            error: 'Yeh OTP expire ho chuka hai. Customer se naya Pickup OTP maangein.',
          };
        }

        if (matched.status === 'accepted' && matched.driver_id && matched.driver_id !== driver.id) {
          return {
            booking: null,
            error: 'Yeh ride OTP pehle hi kisi dusre driver ne accept kar liya hai.',
          };
        }

        const { data: updatedRow, error: updateError } = await supabase
          .from(RIDE_BOOKINGS_TABLE)
          .update(acceptPatch)
          .eq('id', matched.id)
          .select()
          .single();

        if (!updateError && updatedRow) {
          const updated = normalizeBookingRow(updatedRow as Record<string, unknown>);
          if (updated) {
            upsertLocalBooking(updated);
            setActiveDriverBookingId(updated.id);
            return { booking: updated, error: '' };
          }
        }

        // Graceful fallback if Supabase table hasn't added newer columns yet
        const mergedFallback: RideBooking = { ...matched, ...acceptPatch };
        upsertLocalBooking(mergedFallback);
        setActiveDriverBookingId(mergedFallback.id);
        return { booking: mergedFallback, error: '' };
      }
    } catch {
      // Fall back to local lookup if offline
    }
  }

  const localBookings = readLocalBookings();
  const matchedLocal = localBookings.find((b) => sanitizeOtp(b.ride_pin) === cleanPin);

  if (!matchedLocal) {
    return {
      booking: null,
      error: 'Yeh 4-digit OTP valid nahi mila. Kripya customer se sahi OTP confirm karein.',
    };
  }

  if (matchedLocal.status === 'expired') {
    return {
      booking: null,
      error: 'Yeh OTP expire ho chuka hai. Customer se naya Pickup OTP maangein.',
    };
  }

  if (
    matchedLocal.status === 'accepted' &&
    matchedLocal.driver_id &&
    matchedLocal.driver_id !== driver.id
  ) {
    return {
      booking: null,
      error: 'Yeh ride OTP pehle hi kisi dusre driver ne accept kar liya hai.',
    };
  }

  const updatedLocal: RideBooking = {
    ...matchedLocal,
    ...acceptPatch,
  };
  upsertLocalBooking(updatedLocal);
  setActiveDriverBookingId(updatedLocal.id);
  return { booking: updatedLocal, error: '' };
}

export async function updateDriverBookingLocation(
  bookingId: string,
  driverLat: number,
  driverLng: number,
): Promise<RideBooking | null> {
  if (!bookingId || !hasValidCoordinates(driverLat, driverLng)) return null;

  const patch = {
    driver_lat: driverLat,
    driver_lng: driverLng,
    updated_at: new Date().toISOString(),
  };

  if (supabase && isSupabaseConfigured && !bookingId.startsWith('local-booking-')) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .update(patch)
        .eq('id', bookingId)
        .eq('status', 'accepted')
        .select()
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeBookingRow(data as Record<string, unknown>);
        if (normalized) {
          upsertLocalBooking(normalized);
          return normalized;
        }
      }
    } catch {
      // Fallback below
    }
  }

  const existing = readLocalBookings().find((b) => b.id === bookingId);
  if (!existing || existing.status !== 'accepted') return existing ?? null;
  const updated: RideBooking = { ...existing, ...patch };
  upsertLocalBooking(updated);
  return updated;
}

export async function expireRideBooking(bookingId: string): Promise<RideBooking | null> {
  if (!bookingId) return null;

  const patch = {
    status: 'expired' as const,
    updated_at: new Date().toISOString(),
  };

  if (supabase && isSupabaseConfigured && !bookingId.startsWith('local-booking-')) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .update(patch)
        .eq('id', bookingId)
        .select()
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeBookingRow(data as Record<string, unknown>);
        if (normalized) {
          upsertLocalBooking(normalized);
          return normalized;
        }
      }
    } catch {
      // Fallback below
    }
  }

  const existing = readLocalBookings().find((b) => b.id === bookingId);
  if (!existing) return null;
  const updated: RideBooking = { ...existing, ...patch };
  upsertLocalBooking(updated);
  return updated;
}
