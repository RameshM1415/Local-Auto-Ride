export type VehicleType = 'E-Rickshaw (Toto)' | 'Auto Rickshaw';

export type FilterOption = 'all' | 'E-Rickshaw (Toto)' | 'Auto Rickshaw' | 'available';

export interface Driver {
  id: string;
  driver_name: string;
  mobile_number: string;
  whatsapp_number?: string | null;
  driver_pin?: string | null;
  vehicle_type: VehicleType;
  vehicle_number: string;
  stand_area: string;
  seating_info: string;
  photo_url: string;
  photo_updated_at?: string | null;
  is_available: boolean;
  is_approved: boolean;
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
}

export interface DriverFormInput {
  driver_name: string;
  mobile_number: string;
  whatsapp_number?: string | null;
  driver_pin?: string | null;
  vehicle_type: VehicleType;
  vehicle_number: string;
  stand_area: string;
  seating_info: string;
  photo_url?: string;
  photo_updated_at?: string | null;
  is_available?: boolean;
  latitude?: number | null;
  longitude?: number | null;
}
