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
  self_photo?: string | null;
  self_photo_url?: string | null;
  photo_updated_at?: string | null;
  approved_by?: string | null;
  is_available: boolean;
  is_approved: boolean;
  is_blocked?: boolean;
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
  self_photo_url?: string | null;
  photo_updated_at?: string | null;
  approved_by?: string | null;
  is_available?: boolean;
  is_blocked?: boolean;
  latitude?: number | null;
  longitude?: number | null;
}

export type DriverApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface DriverApplication {
  id: string;
  first_name: string;
  last_name?: string | null;
  full_name: string;
  name?: string | null;
  driver_name?: string | null;
  phone: string;
  mobile?: string | null;
  whatsapp_phone?: string | null;
  mobile_number: string;
  dob: string;
  email?: string | null;
  vehicle_type: VehicleType;
  vehicle_number: string;
  plate_number?: string | null;
  seating_capacity?: string | null;
  stand_name: string;
  stand_area: string;
  stand?: string | null;
  route?: string | null;
  lat?: number | null;
  lng?: number | null;
  self_photo: string;
  vehicle_photo: string;
  self_photo_url: string;
  vehicle_photo_url: string;
  status: DriverApplicationStatus;
  approved_by?: string | null;
  assigned_pin?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface DriverApplicationInput {
  first_name: string;
  last_name?: string;
  dob: string;
  mobile_number: string;
  whatsapp_phone?: string;
  email?: string;
  vehicle_type: VehicleType;
  vehicle_number: string;
  seating_capacity?: string;
  stand_area: string;
  lat?: number | null;
  lng?: number | null;
  self_photo_url: string;
  vehicle_photo_url: string;
}

export interface VerificationAgent {
  id: string;
  agent_name: string;
  agent_phone: string;
  agent_pin: string;
  is_active: boolean;
  created_at: string;
}
