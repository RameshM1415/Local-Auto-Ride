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

export const SUPABASE_SETUP_SQL = `-- Run in Supabase SQL Editor to create the drivers table & storage bucket:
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
  photo_updated_at timestamptz,
  is_available boolean default true,
  is_approved boolean default false,
  latitude double precision,
  longitude double precision,
  created_at timestamptz default now()
);

alter table public.drivers add column if not exists whatsapp_number text;
alter table public.drivers add column if not exists driver_pin text;
alter table public.drivers add column if not exists photo_updated_at timestamptz;
alter table public.drivers add column if not exists latitude double precision;
alter table public.drivers add column if not exists longitude double precision;

alter table public.drivers enable row level security;

create policy "Public read drivers" on public.drivers for select using (true);
create policy "Public register driver" on public.drivers for insert with check (true);
create policy "Admin update drivers" on public.drivers for update using (true);
create policy "Admin delete drivers" on public.drivers for delete using (true);

insert into storage.buckets (id, name, public)
values ('vehicle-photos', 'vehicle-photos', true)
on conflict (id) do nothing;

create policy "Public read vehicle photos" on storage.objects
for select using (bucket_id = 'vehicle-photos');

create policy "Public upload vehicle photos" on storage.objects
for insert with check (bucket_id = 'vehicle-photos');`;
