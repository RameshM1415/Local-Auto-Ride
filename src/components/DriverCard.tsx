import React from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  Check,
  Clock,
  MapPin,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { buildWhatsAppUrl } from '../services/driverService';
import type { Driver } from '../types/driver';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';

interface DriverCardProps {
  driver: Driver;
  onCustomerContact?: (driver: Driver, channel: 'call' | 'whatsapp' | 'book') => void;
}

function formatSeatingSubtitle(seatingInfo: string): string {
  const cleaned = seatingInfo.trim();
  if (!cleaned) {
    return '4 Seater • Reserve & Local';
  }
  const lower = cleaned.toLowerCase();
  if (lower.includes('reserve') || lower.includes('local')) {
    return cleaned.replace(/\s*\(([^)]+)\)\s*/g, ' • $1');
  }
  return `${cleaned} • Reserve & Local`;
}

export const DriverCard: React.FC<DriverCardProps> = ({ driver, onCustomerContact }) => {
  const seatingDisplay = formatSeatingSubtitle(driver.seating_info);
  const isDriverOnline = Boolean(driver.is_available) && !driver.is_blocked;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm hover:shadow-md dark:shadow-none transition-all duration-200">
      {/* Top Vehicle Photo (16:10) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-[#0D1322]">
        <VehicleImage
          src={driver.photo_url}
          alt={`${driver.driver_name} - ${driver.vehicle_type} (${driver.vehicle_number})`}
          vehicleType={driver.vehicle_type}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Subtle contrast scrim for crisp overlay pills */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60"
          aria-hidden="true"
        />

        {/* Top-left Availability Pill */}
        <div className="absolute top-3 left-3 flex items-center gap-2">
          {driver.is_available ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#16A34A] px-3 py-1 text-xs font-bold text-white shadow-sm whitespace-nowrap">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" />
              Available Now
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white shadow-sm whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
              Busy
            </span>
          )}
        </div>

        {/* Bottom-left Vehicle Plate & Bottom-right Vehicle Type Tag */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#FACC15] px-2.5 py-1 text-[#0F172A] shadow-sm border border-yellow-200/80">
            <span className="text-[9px] font-extrabold leading-none text-blue-900 select-none">
              IND
            </span>
            <span className="font-plate text-xs font-bold tracking-wider">
              {driver.vehicle_number}
            </span>
          </div>

          <span className="inline-flex items-center rounded-full bg-slate-900/75 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap">
            {driver.vehicle_type}
          </span>
        </div>
      </div>

      {/* Card Content */}
      <div className="flex flex-1 flex-col p-4">
        {/* Driver Name + Blue Checkmark | Green Verified Pill */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="text-[17px] font-extrabold text-[#0F172A] dark:text-white leading-snug tracking-tight truncate">
              {driver.driver_name}
            </h2>
            <BadgeCheck
              className="w-4.5 h-4.5 text-blue-600 dark:text-blue-400 shrink-0"
              aria-label="Verified Driver"
            />
          </div>

          <span
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap"
            title="Verified Local Driver"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified
          </span>
        </div>

        {/* Static Stand / Chauraha Name + Seating Info (Never displays live GPS or distances) */}
        <div className="mt-2.5 space-y-1.5 text-sm">
          <div className="flex items-start gap-2 text-[#0F172A] dark:text-slate-200">
            <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span className="font-medium leading-snug">{driver.stand_area}</span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Users className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>{seatingDisplay}</span>
          </div>
        </div>

        {/* 3-Column Feature Strip */}
        <div className="mt-3.5 rounded-xl bg-[#F4F7FB] dark:bg-[#0D1322] border border-slate-200/70 dark:border-slate-800/90 px-2 py-2.5 grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800">
          <div className="flex flex-col items-center justify-center gap-1 px-1 text-center">
            <Navigation className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              Live Track
            </span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 px-1 text-center">
            <Zap className="w-3.5 h-3.5 text-amber-500 dark:text-[#FACC15]" />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              Fast Service
            </span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 px-1 text-center">
            <Clock className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400" />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              On Time
            </span>
          </div>
        </div>

        {/* 3 Equal-Height Bottom Action Buttons: Call | WhatsApp | Book Ride */}
        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-3 gap-2">
          {isDriverOnline ? (
            <>
              <button
                type="button"
                onClick={() => onCustomerContact?.(driver, 'call')}
                className="h-11 rounded-xl bg-white hover:bg-blue-50 dark:bg-[#111827] dark:hover:bg-blue-950/40 active:scale-[0.98] border-[1.5px] border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-semibold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Call</span>
              </button>

              <a
                href={buildWhatsAppUrl(driver.whatsapp_number || driver.mobile_number)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onCustomerContact?.(driver, 'whatsapp')}
                className="h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white font-semibold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-xs"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-white shrink-0" />
                <span>WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => onCustomerContact?.(driver, 'book')}
                className="h-11 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.98] text-[#0F172A] font-bold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-xs cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Book Ride</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-disabled="true"
                onClick={() => onCustomerContact?.(driver, 'call')}
                className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 text-slate-400 dark:text-slate-500 font-semibold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 opacity-75 whitespace-nowrap cursor-not-allowed transition-opacity"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Call</span>
              </button>

              <button
                type="button"
                aria-disabled="true"
                onClick={() => onCustomerContact?.(driver, 'whatsapp')}
                className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 text-slate-400 dark:text-slate-500 font-semibold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 opacity-75 whitespace-nowrap cursor-not-allowed transition-opacity"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                aria-disabled="true"
                onClick={() => onCustomerContact?.(driver, 'book')}
                className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 text-slate-400 dark:text-slate-500 font-bold text-xs sm:text-[13px] flex items-center justify-center gap-1.5 opacity-75 whitespace-nowrap cursor-not-allowed transition-opacity"
              >
                <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Book Ride</span>
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
