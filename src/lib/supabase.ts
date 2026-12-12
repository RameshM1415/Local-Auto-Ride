import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

const isPlaceholder =
  !supabaseUrl ||
  !supabaseAnonKey ||
  supabaseUrl.includes('your-project-id') ||
  supabaseAnonKey.includes('your-supabase-anon-key');

export const isSupabaseConfigured = !isPlaceholder && supabaseUrl.startsWith('http');

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
      },
    })
  : null;

export const VEHICLE_PHOTOS_BUCKET = 'vehicle-photos';
export const DRIVERS_TABLE = 'drivers';
export const RIDE_BOOKINGS_TABLE = 'ride_bookings';
export const DRIVER_APPLICATIONS_TABLE = 'driver_applications';
export const VERIFICATION_AGENTS_TABLE = 'verification_agents';
export const USER_COMPLAINTS_TABLE = 'user_complaints';

export const SUPABASE_SETUP_SQL = `-- Run in Supabase SQL Editor to create the drivers & ride_bookings tables and storage bucket:
create table if not exists public.drivers (
  id uuid default gen_random_uuid() primary key,
  driver_name text not null,
  mobile_number text not null,
  whatsapp_number text,
  driver_pin text,
  vehicle_type text not null check (vehicle_type in ('E-Rickshaw (Toto)', 'Auto Rickshaw')),
  vehicle_number text not null,
  stand_area text not null,
  seating_info text default '4 Seater • Reserve & Local',
  photo_url text default '',
  self_photo_url text default '',
  photo_updated_at timestamptz,
  approved_by text,
  is_available boolean default true,
  is_approved boolean default false,
  latitude double precision,
  longitude double precision,
  created_at timestamptz default now()
);

alter table public.drivers add column if not exists whatsapp_number text;
alter table public.drivers add column if not exists driver_pin text;
alter table public.drivers add column if not exists self_photo_url text;
alter table public.drivers add column if not exists photo_updated_at timestamptz;
alter table public.drivers add column if not exists approved_by text;
alter table public.drivers add column if not exists latitude double precision;
alter table public.drivers add column if not exists longitude double precision;

alter table public.drivers enable row level security;

create policy "Public read drivers" on public.drivers for select using (true);
create policy "Public register driver" on public.drivers for insert with check (true);
create policy "Admin update drivers" on public.drivers for update using (true);
create policy "Admin delete drivers" on public.drivers for delete using (true);

create table if not exists public.ride_bookings (
  id uuid default gen_random_uuid() primary key,
  ride_pin text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired')),
  customer_lat double precision not null,
  customer_lng double precision not null,
  driver_id text,
  driver_name text,
  driver_phone text,
  driver_vehicle_photo text,
  driver_vehicle_number text,
  driver_stand text,
  driver_lat double precision,
  driver_lng double precision,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.ride_bookings add column if not exists status text default 'pending';
alter table public.ride_bookings add column if not exists driver_id text;
alter table public.ride_bookings add column if not exists driver_name text;
alter table public.ride_bookings add column if not exists driver_phone text;
alter table public.ride_bookings add column if not exists driver_vehicle_photo text;
alter table public.ride_bookings add column if not exists driver_vehicle_number text;
alter table public.ride_bookings add column if not exists driver_stand text;
alter table public.ride_bookings add column if not exists driver_lat double precision;
alter table public.ride_bookings add column if not exists driver_lng double precision;
alter table public.ride_bookings add column if not exists updated_at timestamptz default now();

alter table public.ride_bookings enable row level security;

create policy "Public read ride bookings" on public.ride_bookings for select using (true);
create policy "Public create ride booking" on public.ride_bookings for insert with check (true);
create policy "Public update ride bookings" on public.ride_bookings for update using (true);
create policy "Admin delete ride bookings" on public.ride_bookings for delete using (true);

insert into storage.buckets (id, name, public)
values ('vehicle-photos', 'vehicle-photos', true)
on conflict (id) do nothing;

create policy "Public read vehicle photos" on storage.objects
for select using (bucket_id = 'vehicle-photos');

create policy "Public upload vehicle photos" on storage.objects
for insert with check (bucket_id = 'vehicle-photos');

create table if not exists public.driver_applications (
  id uuid default gen_random_uuid() primary key,
  first_name text not null,
  last_name text,
  full_name text not null,
  phone text not null,
  whatsapp_phone text,
  dob text not null,
  email text,
  vehicle_type text not null check (vehicle_type in ('E-Rickshaw (Toto)', 'Auto Rickshaw')),
  vehicle_number text not null,
  seating_capacity text default '4 Seater • Reserve & Local',
  stand_name text not null,
  lat double precision,
  lng double precision,
  self_photo text default '',
  vehicle_photo text default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by text,
  created_at timestamptz default now()
);

alter table public.driver_applications add column if not exists full_name text;
alter table public.driver_applications add column if not exists phone text;
alter table public.driver_applications add column if not exists whatsapp_phone text;
alter table public.driver_applications add column if not exists seating_capacity text;
alter table public.driver_applications add column if not exists stand_name text;
alter table public.driver_applications add column if not exists lat double precision;
alter table public.driver_applications add column if not exists lng double precision;
alter table public.driver_applications add column if not exists self_photo text;
alter table public.driver_applications add column if not exists vehicle_photo text;
alter table public.driver_applications add column if not exists approved_by text;

alter table public.driver_applications enable row level security;

create policy "Public read driver applications" on public.driver_applications for select using (true);
create policy "Public create driver application" on public.driver_applications for insert with check (true);
create policy "Public update driver applications" on public.driver_applications for update using (true);

create table if not exists public.verification_agents (
  id uuid default gen_random_uuid() primary key,
  agent_name text not null,
  agent_phone text not null,
  agent_pin text not null,
  is_active boolean default true,
  created_at timestamptz default now()
);

alter table public.verification_agents enable row level security;

create policy "Public read verification agents" on public.verification_agents for select using (true);
create policy "Owner insert verification agents" on public.verification_agents for insert with check (true);
create policy "Owner update verification agents" on public.verification_agents for update using (true);
create policy "Owner delete verification agents" on public.verification_agents for delete using (true);

create table if not exists public.user_complaints (
  id uuid default gen_random_uuid() primary key,
  user_name text not null,
  contact_number text not null,
  complaint_message text not null,
  status text not null default 'Pending' check (status in ('Pending', 'Resolved')),
  created_at timestamptz default now()
);

alter table public.user_complaints enable row level security;

create policy "Public create user complaints" on public.user_complaints for insert with check (true);
create policy "Admin read user complaints" on public.user_complaints for select using (true);
create policy "Admin update user complaints" on public.user_complaints for update using (true);
create policy "Admin delete user complaints" on public.user_complaints for delete using (true);

-- Enable Supabase Realtime live updates on all tables:
alter publication supabase_realtime add table public.drivers;
alter publication supabase_realtime add table public.driver_applications;
alter publication supabase_realtime add table public.ride_bookings;
alter publication supabase_realtime add table public.user_complaints;
alter publication supabase_realtime add table public.verification_agents;`;
