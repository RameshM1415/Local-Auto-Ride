import { isSupabaseConfigured, RIDE_BOOKINGS_TABLE, supabase } from '../lib/supabase';

const LOCAL_BOOKINGS_KEY = 'local_auto_ride_bookings_v1';

export interface RideBooking {
  id: string;
  ride_pin: string;
  customer_lat: number;
  customer_lng: number;
  created_at: string;
}

export function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function sanitizeOtp(input: string): string {
  return input.replace(/\D/g, '').slice(0, 4);
}

export function buildGoogleMapsNavigationUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${lat},${lng}`,
  )}&travelmode=driving`;
}

function readLocalBookings(): RideBooking[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RideBooking[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalBooking(booking: RideBooking): void {
  try {
    const existing = readLocalBookings();
    const next = [booking, ...existing].slice(0, 50);
    window.localStorage.setItem(LOCAL_BOOKINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeBookingRow(raw: Record<string, unknown>): RideBooking | null {
  const lat = Number(raw.customer_lat);
  const lng = Number(raw.customer_lng);
  const pin = String(raw.ride_pin ?? '').trim();

  if (!pin || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  return {
    id: String(raw.id ?? `booking-${Date.now()}`),
    ride_pin: pin,
    customer_lat: lat,
    customer_lng: lng,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

export async function createRideBooking(
  customerLat: number,
  customerLng: number,
): Promise<RideBooking> {
  const ridePin = generateFourDigitOtp();
  const payload = {
    ride_pin: ridePin,
    customer_lat: customerLat,
    customer_lng: customerLng,
  };

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .insert([payload])
        .select()
        .single();

      if (!error && data) {
        const normalized = normalizeBookingRow(data as Record<string, unknown>);
        if (normalized) {
          saveLocalBooking(normalized);
          return normalized;
        }
      }
    } catch {
      // Fall back to local cache if offline or table not yet created
    }
  }

  const localBooking: RideBooking = {
    id: `local-booking-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ride_pin: ridePin,
    customer_lat: customerLat,
    customer_lng: customerLng,
    created_at: new Date().toISOString(),
  };
  saveLocalBooking(localBooking);
  return localBooking;
}

export async function findRideBookingByPin(
  pinInput: string,
): Promise<{ booking: RideBooking | null; error: string }> {
  const cleanPin = sanitizeOtp(pinInput);

  if (cleanPin.length !== 4) {
    return {
      booking: null,
      error: 'Kripya customer ka 4-digit numeric Pickup OTP daalein.',
    };
  }

  if (supabase && isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from(RIDE_BOOKINGS_TABLE)
        .select('*')
        .eq('ride_pin', cleanPin)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error) {
        if (Array.isArray(data) && data.length > 0) {
          const normalized = normalizeBookingRow(data[0] as Record<string, unknown>);
          if (normalized) {
            return { booking: normalized, error: '' };
          }
        }
        return {
          booking: null,
          error: 'Yeh 4-digit OTP valid nahi mila. Kripya customer se sahi OTP confirm karein.',
        };
      }
    } catch {
      // Fall back to local storage lookup if network/table unavailable
    }
  }

  const localBookings = readLocalBookings();
  const matched = localBookings.find((b) => sanitizeOtp(b.ride_pin) === cleanPin);

  if (!matched) {
    return {
      booking: null,
      error: 'Yeh 4-digit OTP valid nahi mila. Kripya customer se sahi OTP confirm karein.',
    };
  }

  return { booking: matched, error: '' };
}
