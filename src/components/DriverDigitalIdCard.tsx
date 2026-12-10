import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CarFront,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react';
import { fetchApplicationStatusByPhone } from '../services/driverApplicationService';
import { sanitizeMobileNumber } from '../services/driverService';
import type { Driver } from '../types/driver';
import { AutoLogo } from './AutoLogo';

interface DriverDigitalIdCardProps {
  driver: Driver;
}

export function getPermanentDriverId(mobileNumber: string): string {
  const cleanPhone = sanitizeMobileNumber(mobileNumber);
  const suffix = (cleanPhone.slice(-5) || '00000').padStart(5, '0');
  return `LAR-${suffix}`;
}

function getDriverInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const DriverDigitalIdCard: React.FC<DriverDigitalIdCardProps> = ({ driver }) => {
  const directSelfPhoto = driver.self_photo || driver.self_photo_url || '';
  const [resolvedSelfPhoto, setResolvedSelfPhoto] = useState<string>(directSelfPhoto);
  const [photoFailed, setPhotoFailed] = useState(false);

  // Lookup approved/submitted driver_applications record so self_photo_url renders automatically
  useEffect(() => {
    let isCancelled = false;
    setPhotoFailed(false);

    if (directSelfPhoto) {
      setResolvedSelfPhoto(directSelfPhoto);
      return;
    }

    setResolvedSelfPhoto('');

    const loadSelfPhoto = async () => {
      try {
        const appRecord = await fetchApplicationStatusByPhone(driver.mobile_number);
        if (!isCancelled && appRecord?.self_photo_url) {
          setResolvedSelfPhoto(appRecord.self_photo_url);
        }
      } catch {
        // Graceful fallback to avatar badge
      }
    };

    void loadSelfPhoto();
    return () => {
      isCancelled = true;
    };
  }, [driver.id, driver.mobile_number, directSelfPhoto]);

  const cleanPhone = useMemo(
    () => sanitizeMobileNumber(driver.mobile_number),
    [driver.mobile_number],
  );
  const permanentDriverId = useMemo(
    () => getPermanentDriverId(driver.mobile_number),
    [driver.mobile_number],
  );
  const initials = useMemo(() => getDriverInitials(driver.driver_name), [driver.driver_name]);
  const isERickshaw = driver.vehicle_type === 'E-Rickshaw (Toto)';
  const showPortraitImage = Boolean(resolvedSelfPhoto) && !photoFailed;

  return (
    <section
      aria-label="Verified Digital Driver ID Card"
      className="relative group"
    >
      {/* 3D Layered Ambient Drop Depth */}
      <div
        aria-hidden="true"
        className="absolute -inset-0.5 rounded-[18px] bg-gradient-to-br from-[#FFD000] via-[#16A34A]/70 to-[#1D4ED8] opacity-70 blur-[3px]"
      />

      {/* Main 3D Glossy Smart ID Card Shell */}
      <div className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#162756] to-[#0B132B] text-white shadow-2xl border border-[#FFD000]/55 border-b-4 border-b-[#070B17] ring-1 ring-inset ring-white/15">
        {/* Glossy 3D Diagonal Specular Light Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-16 w-[140%] h-44 -rotate-12 bg-gradient-to-b from-white/18 via-white/6 to-transparent"
        />
        {/* Subtle Corner Radial Colour Accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-12 w-56 h-56 rounded-full bg-[#16A34A]/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-14 -left-12 w-44 h-44 rounded-full bg-[#FFD000]/12 blur-2xl"
        />

        {/* TOP HEADER STRIP: Vibrant Yellow Brand Banner + Official Partner Badge */}
        <div className="relative bg-gradient-to-r from-[#FFD000] via-[#FACC15] to-[#F59E0B] px-4 py-2.5 flex items-center justify-between gap-2 border-b-2 border-[#0F172A]/20 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#0F172A] p-0.5 shadow-md ring-1 ring-black/20 overflow-hidden shrink-0">
              <AutoLogo className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <p className="text-[12px] sm:text-[13px] font-black tracking-wide text-[#0F172A] leading-none truncate">
                LOCAL AUTO RIDE
              </p>
              <p className="text-[9.5px] sm:text-[10px] font-extrabold tracking-[0.12em] text-[#0F172A]/80 leading-tight mt-0.5 truncate">
                VERIFIED DRIVER ID CARD
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] text-[#FFD000] border border-[#0F172A]/40 shadow-sm px-2.5 py-1 text-[9.5px] sm:text-[10px] font-extrabold tracking-wider whitespace-nowrap shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
            <span>OFFICIAL PARTNER</span>
          </span>
        </div>

        {/* MIDDLE BODY: Left Portrait + Right Permanent ID & Driver Details */}
        <div className="relative px-4 pt-4 pb-3.5 flex items-start gap-3.5 sm:gap-4">
          {/* LEFT SIDE: Framed Driver Portrait + Holographic Verified Stamp */}
          <div className="relative shrink-0 pb-2.5">
            <div className="w-[92px] h-[110px] sm:w-[106px] sm:h-[124px] rounded-xl border-2 border-[#FFD000] shadow-lg shadow-black/40 overflow-hidden bg-gradient-to-br from-[#1E293B] via-[#1E3A8A] to-[#0F172A] relative ring-2 ring-[#FFD000]/25">
              {showPortraitImage ? (
                <img
                  src={resolvedSelfPhoto}
                  alt={`${driver.driver_name} Verified Driver Portrait`}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoFailed(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-[#1E3A8A]/80 via-[#0F172A] to-[#090D16] text-center px-2">
                  <div className="w-11 h-11 rounded-full bg-[#FFD000]/15 border border-[#FFD000]/45 flex items-center justify-center text-[#FFD000]">
                    <User className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-extrabold tracking-widest text-[#FFD000]">
                    {initials}
                  </span>
                </div>
              )}

              {/* Subtle glossy corner glare on portrait frame */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/20"
              />
            </div>

            {/* Overlapping Green ✓ VERIFIED Holographic Stamp */}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#15803D] via-[#16A34A] to-emerald-500 text-white border border-emerald-200/80 px-2.5 py-0.5 text-[9.5px] font-black tracking-wider shadow-lg shadow-emerald-950/60 whitespace-nowrap">
              <BadgeCheck className="w-3 h-3 text-white shrink-0 stroke-[2.6]" />
              <span>VERIFIED</span>
            </div>
          </div>

          {/* RIGHT SIDE: Permanent ID Pill, Driver Name, Mobile & Stand */}
          <div className="flex-1 min-w-0 space-y-2">
            {/* Permanent Driver ID Number Pill */}
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#070B17]/85 border border-[#FFD000]/75 px-3 py-1 shadow-inner max-w-full">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80 shrink-0">
                ID:
              </span>
              <span className="font-plate text-xs sm:text-[13px] font-extrabold tracking-widest text-[#FFD000] tabular-nums truncate">
                {permanentDriverId}
              </span>
            </div>

            {/* Driver Full Name */}
            <div className="min-w-0">
              <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-snug truncate">
                {driver.driver_name}
              </h3>
              <div className="h-[2px] w-14 mt-1 rounded-full bg-gradient-to-r from-[#FFD000] via-emerald-400 to-transparent" />
            </div>

            {/* Registered Mobile & Stand Details */}
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-amber-100/95">
                <span className="w-5 h-5 rounded-md bg-[#FFD000]/15 border border-[#FFD000]/30 text-[#FFD000] flex items-center justify-center shrink-0">
                  <Phone className="w-3 h-3" />
                </span>
                <span className="font-plate tabular-nums tracking-wide truncate">
                  +91 {cleanPhone || driver.mobile_number}
                </span>
              </div>

              <div className="flex items-start gap-2 text-xs text-slate-200">
                <span className="w-5 h-5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-3 h-3" />
                </span>
                <span className="font-semibold leading-snug line-clamp-2">
                  {driver.stand_area}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM VEHICLE STRIP: High-Contrast Indian Yellow Number Plate + Vehicle Type */}
        <div className="relative px-4 py-2.5 bg-[#070C1B]/85 border-t border-white/10 flex items-center justify-between gap-2.5 flex-wrap">
          {/* Commercial IND Yellow Number Plate */}
          <div className="inline-flex items-stretch rounded-lg overflow-hidden border-2 border-[#0F172A] ring-1 ring-[#FFD000]/70 shadow-md bg-[#FFD000] shrink-0">
            <span className="bg-[#1D4ED8] text-white px-1.5 flex flex-col items-center justify-center text-[8px] font-black tracking-tighter leading-none select-none">
              <span>IND</span>
            </span>
            <span className="px-2.5 py-1 font-plate text-xs sm:text-sm font-black tracking-[0.08em] text-[#0F172A] tabular-nums leading-none">
              {driver.vehicle_number}
            </span>
          </div>

          {/* Vehicle Type Badge */}
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-emerald-200 whitespace-nowrap shrink-0">
            {isERickshaw ? (
              <Zap className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
            ) : (
              <CarFront className="w-3.5 h-3.5 text-[#FFD000] shrink-0" />
            )}
            <span>{driver.vehicle_type}</span>
          </div>
        </div>
      </div>
    </section>
  );
};
