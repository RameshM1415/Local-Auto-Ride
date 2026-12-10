import React from 'react';
import { MapPin, PhoneCall, ShieldCheck, Users } from 'lucide-react';
import { buildCallUrl, buildWhatsAppUrl } from '../services/driverService';
import type { Driver } from '../types/driver';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';

interface DriverCardProps {
  driver: Driver;
  onCustomerContact?: (driver: Driver, channel: 'call' | 'whatsapp') => void;
}

export const DriverCard: React.FC<DriverCardProps> = ({ driver, onCustomerContact }) => {
  const isToto = driver.vehicle_type === 'E-Rickshaw (Toto)';

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm dark:shadow-none transition-colors">
      {/* Large, clear 4:3 vehicle photograph */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-[#0D1322]">
        <VehicleImage
          src={driver.photo_url}
          alt={`${driver.driver_name} - ${driver.vehicle_type} (${driver.vehicle_number})`}
          vehicleType={driver.vehicle_type}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Measured scrim for legible overlay controls */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75"
          aria-hidden="true"
        />

        {/* Top Row: Vehicle Type & Live Availability */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold backdrop-blur-md border whitespace-nowrap ${
              isToto
                ? 'bg-[#090D16]/85 text-[#FACC15] border-[#FACC15]/35'
                : 'bg-[#090D16]/85 text-white border-white/20'
            }`}
          >
            {driver.vehicle_type}
          </span>

          {driver.is_available ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/95 px-2.5 py-1 text-xs font-bold text-[#090D16] shadow-sm whitespace-nowrap">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#090D16] opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#090D16]" />
              </span>
              Available
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/95 px-2.5 py-1 text-xs font-bold text-white shadow-sm whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />
              Busy
            </span>
          )}
        </div>

        {/* Bottom Left on Photo: Authentic Yellow Indian Commercial Number Plate */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#FACC15] px-2.5 py-1 text-[#090D16] shadow-md border border-yellow-200/70">
            <span className="text-[9px] font-extrabold leading-none text-blue-900 select-none">
              IND
            </span>
            <span className="font-plate text-xs sm:text-[13px] font-bold tracking-wider">
              {driver.vehicle_number}
            </span>
          </div>
        </div>
      </div>

      {/* Driver Details */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-snug tracking-tight">
            {driver.driver_name}
          </h2>
          <span
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
            title="Verified Local Driver"
          >
            <ShieldCheck className="w-4 h-4" />
            Verified
          </span>
        </div>

        <div className="mt-2.5 space-y-2 text-sm">
          <div className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
            <MapPin className="w-4 h-4 text-amber-600 dark:text-[#FACC15] shrink-0 mt-0.5" />
            <span className="leading-snug">{driver.stand_area}</span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Users className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>{driver.seating_info}</span>
          </div>

          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400/90 pt-0.5">
            Bina Puchhe Extra Kiraya Nahi • Local &amp; Reserve
          </p>
        </div>

        {/* Prominent Full-Width Side-by-Side Action Buttons */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-2.5">
          <a
            href={buildCallUrl(driver.mobile_number)}
            onClick={() => onCustomerContact?.(driver, 'call')}
            className="h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#090D16] font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap shadow-sm"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            Call Now
          </a>

          <a
            href={buildWhatsAppUrl(driver.whatsapp_number || driver.mobile_number)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onCustomerContact?.(driver, 'whatsapp')}
            className="h-12 rounded-xl bg-[#065F46] hover:bg-[#047857] dark:bg-[#064E3B] dark:hover:bg-[#065F46] active:scale-[0.98] text-white dark:text-emerald-50 border border-emerald-700/20 dark:border-emerald-500/35 font-semibold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
          >
            <WhatsAppIcon className="w-4 h-4 text-emerald-200 dark:text-emerald-300 shrink-0" />
            WhatsApp
          </a>
        </div>
      </div>
    </article>
  );
};
