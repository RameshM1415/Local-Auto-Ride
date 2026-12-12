import { isSupabaseConfigured, RIDE_BOOKINGS_TABLE, supabase } from '../lib/supabase';
import type { Driver } from '../types/driver';
import { calculateDistanceKm, hasValidCoordinates, type Coordinates } from '../utils/location';

const LOCAL_BOOKINGS_KEY = 'local_auto_ride_bookings_v1';
const ACCEPTED_AT_MAP_KEY = 'local_auto_ride_accepted_at_v1';
export const ACTIVE_CUSTOMER_BOOKING_KEY = 'active_customer_booking_id';
export const ACTIVE_DRIVER_BOOKING_KEY = 'active_driver_booking_id';
export const AUTO_EXPIRE_DISTANCE_METERS = 10;
export const MIN_ACCEPTED_PROTECTION_MS = 5 * 60 * 1000; // 5 minutes (300,000 ms)
export const MAX_AUTO_EXPIRE_GPS_ACCURACY_METERS = 25;
export const PENDING_OTP_VALIDITY_MS = 30 * 60 * 1000; // 30 minutes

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

function readAcceptedAtMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(ACCEPTED_AT_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = Number(v);
      if (Number.isFinite(ts) && ts > 0) {
        result[k] = ts;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeAcceptedAtMap(map: Record<string, number>): void {
  try {
    // Keep only the 30 most recent entries to prevent unbounded storage growth
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30);
    window.localStorage.setItem(ACCEPTED_AT_MAP_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage errors
  }
}

export function setRideAcceptedAt(bookingId: string, timestamp: number = Date.now()): number {
  if (!bookingId) return timestamp;
  const map = readAcceptedAtMap();
  map[bookingId] = timestamp;
  writeAcceptedAtMap(map);
  return timestamp;
}

export function ensureRideAcceptedAt(bookingId: string): number {
  if (!bookingId) return Date.now();
  const map = readAcceptedAtMap();
  if (typeof map[bookingId] === 'number' && Number.isFinite(map[bookingId])) {
    return map[bookingId];
  }
  const now = Date.now();
  map[bookingId] = now;
  writeAcceptedAtMap(map);
  return now;
}

export function clearRideAcceptedAt(bookingId: string): void {
  if (!bookingId) return;
  const map = readAcceptedAtMap();
  if (bookingId in map) {
    delete map[bookingId];
    writeAcceptedAtMap(map);
  }
}

export function hasPassedAcceptedProtectionWindow(
  acceptedAt: number,
  now: number = Date.now(),
): boolean {
  return Number.isFinite(acceptedAt) && now - acceptedAt >= MIN_ACCEPTED_PROTECTION_MS;
}

export function isPendingBookingExpired(
  booking: Pick<RideBooking, 'status' | 'created_at'>,
  now: number = Date.now(),
): boolean {
  if (booking.status !== 'pending') return false;
  const createdMs = Date.parse(booking.created_at);
  if (!Number.isFinite(createdMs)) return false;
  return now - createdMs > PENDING_OTP_VALIDITY_MS;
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

export function getRecentRideHistory(): RideBooking[] {
  return readLocalBookings().sort((a, b) => {
    const tA = Date.parse(a.created_at) || 0;
    const tB = Date.parse(b.created_at) || 0;
    return tB - tA;
  });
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
  const ridePin = String(generateFourDigitOtp());
  const payload = {
    ride_pin: ridePin,
    customer_lat: customerLat,
    customer_lng: customerLng,
    status: 'pending' as const,
  };

  if (supabase && isSupabaseConfigured) {
    const { data, error } = await supabase
      .from(RIDE_BOOKINGS_TABLE)
      .insert([payload])
      .select()
      .single();

    if (error) {
      throw new Error(
        `OTP save nahi ho paya (Supabase error): ${error.message}${
          error.details ? ` — ${error.details}` : ''
        }`,
      );
    }

    if (!data) {
      throw new Error(
        'OTP Supabase ride_bookings table mein save nahi hua. Kripya ride_bookings ke INSERT aur SELECT RLS policies check karein.',
      );
    }

    const normalized = normalizeBookingRow(data as Record<string, unknown>);
    if (!normalized) {
      throw new Error('Supabase se invalid ride booking data mila.');
    }

    upsertLocalBooking(normalized);
    setActiveCustomerBookingId(normalized.id);
    return normalized;
  }

  // Only used when Supabase environment keys are not configured (offline demo mode)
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
  const cleanPin = pinInput.replace(/\D/g, '').trim();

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
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) {
        return {
          booking: null,
          error: `OTP verify karne mein database error aaya: ${error.message}`,
        };
      }

      if (!Array.isArray(data) || data.length === 0) {
        return {
          booking: null,
          error:
            'Yeh 4-digit OTP valid nahi mila ya pehle expire/accept ho chuka hai. Kripya customer se sahi OTP confirm karein.',
        };
      }

      const matched = normalizeBookingRow(data[0] as Record<string, unknown>);
      if (!matched) {
        return {
          booking: null,
          error: 'Is OTP ki pickup location invalid hai.',
        };
      }

      if (isPendingBookingExpired(matched)) {
        void expireRideBooking(matched.id);
        return {
          booking: null,
          error:
            'Yeh OTP 30 minute purana ho kar expire ho chuka hai. Kripya customer se naya OTP banwayein.',
        };
      }

      const { data: updatedRows, error: updateError } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .update(acceptPatch)
        .eq('id', matched.id)
        .select();

      if (updateError) {
        return {
          booking: null,
          error: `Ride accept update failed (Supabase error): ${updateError.message}`,
        };
      }

      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        return {
          booking: null,
          error:
            'Ride accept Supabase mein update nahi hui. Kripya ride_bookings table par UPDATE RLS policy enable karein.',
        };
      }

      const updated = normalizeBookingRow(updatedRows[0] as Record<string, unknown>);
      if (!updated) {
        return {
          booking: null,
          error: 'Updated ride data read nahi ho paya.',
        };
      }

      setRideAcceptedAt(updated.id, Date.now());
      upsertLocalBooking(updated);
      setActiveDriverBookingId(updated.id);
      return { booking: updated, error: '' };
    } catch (err) {
      return {
        booking: null,
        error:
          err instanceof Error
            ? `Network/Supabase error: ${err.message}`
            : 'OTP verify karne mein network error aaya. Dubara try karein.',
      };
    }
  }

  // Local fallback only when Supabase is not configured
  const localBookings = readLocalBookings();
  const matchedLocal = localBookings.find(
    (b) => b.ride_pin.replace(/\D/g, '').trim() === cleanPin && b.status === 'pending',
  );

  if (!matchedLocal) {
    return {
      booking: null,
      error: 'Yeh 4-digit OTP valid nahi mila. Kripya customer se sahi OTP confirm karein.',
    };
  }

  if (isPendingBookingExpired(matchedLocal)) {
    void expireRideBooking(matchedLocal.id);
    return {
      booking: null,
      error:
        'Yeh OTP 30 minute purana ho kar expire ho chuka hai. Kripya customer se naya OTP banwayein.',
    };
  }

  const updatedLocal: RideBooking = {
    ...matchedLocal,
    ...acceptPatch,
  };
  setRideAcceptedAt(updatedLocal.id, Date.now());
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
  clearRideAcceptedAt(bookingId);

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

export async function fetchAllRideBookings(limit = 40): Promise<RideBooking[]> {
  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        const normalized = data
          .map((row) => normalizeBookingRow(row as Record<string, unknown>))
          .filter((item): item is RideBooking => item !== null);
        return normalized;
      }
    } catch {
      // Fall back to local bookings below
    }
  }

  return readLocalBookings()
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

export async function deleteRideBookingsBulk(bookingIds: string[]): Promise<boolean> {
  const uniqueIds = Array.from(new Set(bookingIds.filter(Boolean)));
  if (uniqueIds.length === 0) return true;

  const remoteIds = uniqueIds.filter((id) => !id.startsWith('local-booking-'));

  if (supabase && isSupabaseConfigured && remoteIds.length > 0) {
    const { error } = await supabase
      .from(RIDE_BOOKINGS_TABLE)
      .delete()
      .in('id', remoteIds);

    if (error) {
      throw new Error(
        `Unable to delete ride booking(s) from Supabase: ${error.message}`,
      );
    }
  }

  const deletedSet = new Set(uniqueIds);
  for (const id of uniqueIds) {
    clearRideAcceptedAt(id);
  }
  const remainingLocal = readLocalBookings().filter((b) => !deletedSet.has(b.id));
  writeLocalBookings(remainingLocal);
  return true;
}

export async function deleteRideBooking(bookingId: string): Promise<boolean> {
  if (!bookingId) return false;
  return deleteRideBookingsBulk([bookingId]);
}
