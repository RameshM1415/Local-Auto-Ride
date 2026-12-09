import React from 'react';
import type { VehicleType } from '../types/driver';

export const AutoLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="16" fill="#FACC15" />
    <rect x="3" y="3" width="58" height="58" rx="13" fill="#090D16" fillOpacity="0.92" />
    {/* Canopy */}
    <path d="M16 23C17 16.5 22 14 32 14C42 14 47 16.5 48 23H16Z" fill="#FACC15" />
    {/* Windshield Frame */}
    <rect x="17" y="22" width="30" height="12" rx="3" fill="#1F2937" stroke="#FACC15" strokeWidth="2" />
    <rect x="20" y="24.5" width="24" height="7" rx="1.5" fill="#090D16" />
    {/* Mirrors */}
    <rect x="12" y="25" width="3.5" height="5" rx="1.5" fill="#FACC15" />
    <rect x="48.5" y="25" width="3.5" height="5" rx="1.5" fill="#FACC15" />
    {/* Lower Body */}
    <path d="M15.5 34H48.5L50 43.5C50 45.5 48.4 47 46.5 47H17.5C15.6 47 14 45.5 14 43.5L15.5 34Z" fill="#FACC15" />
    <rect x="15.5" y="40" width="33" height="3.5" rx="1" fill="#10B981" />
    {/* Headlights */}
    <circle cx="21" cy="37.2" r="2.5" fill="#090D16" />
    <circle cx="21" cy="37.2" r="1.3" fill="#FEF9C3" />
    <circle cx="43" cy="37.2" r="2.5" fill="#090D16" />
    <circle cx="43" cy="37.2" r="1.3" fill="#FEF9C3" />
    {/* Plate */}
    <rect x="27" y="35.8" width="10" height="3" rx="1" fill="#090D16" />
    {/* Wheels */}
    <rect x="17" y="47" width="6" height="5.5" rx="2" fill="#334155" />
    <rect x="41" y="47" width="6" height="5.5" rx="2" fill="#334155" />
    <rect x="29" y="45.5" width="6" height="7.5" rx="2.5" fill="#090D16" stroke="#FACC15" strokeWidth="1.4" />
  </svg>
);

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.98 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67ZM8.53 7.33C8.37 7.33 8.1 7.39 7.87 7.64C7.65 7.89 7 8.5 7 9.71C7 10.93 7.89 12.1 8.01 12.27C8.14 12.44 9.77 14.94 12.25 16.01C12.84 16.27 13.3 16.42 13.66 16.53C14.25 16.72 14.79 16.69 15.22 16.63C15.7 16.56 16.68 16.03 16.89 15.45C17.1 14.87 17.1 14.38 17.04 14.27C16.97 14.17 16.81 14.11 16.56 13.98C16.31 13.86 15.09 13.26 14.87 13.18C14.64 13.1 14.48 13.06 14.31 13.3C14.15 13.55 13.67 14.11 13.53 14.27C13.38 14.44 13.24 14.46 13 14.34C12.74 14.21 11.94 13.95 11 13.11C10.26 12.45 9.77 11.64 9.62 11.39C9.48 11.15 9.61 11.01 9.73 10.89C9.84 10.78 9.98 10.6 10.1 10.45C10.23 10.31 10.27 10.2 10.35 10.04C10.43 9.87 10.39 9.73 10.33 9.61C10.27 9.5 9.77 8.26 9.56 7.77C9.36 7.29 9.16 7.35 9 7.34C8.86 7.34 8.7 7.33 8.53 7.33Z" />
  </svg>
);

export const VehicleFallbackIllustration: React.FC<{ vehicleType: VehicleType }> = ({
  vehicleType,
}) => {
  const isToto = vehicleType === 'E-Rickshaw (Toto)';

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200/80 dark:from-[#131B2E] dark:via-[#0F172A] dark:to-[#090D16] p-6 select-none">
      <svg
        viewBox="0 0 240 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-44 h-28 drop-shadow-md"
        aria-hidden="true"
      >
        {/* Ground shadow */}
        <ellipse cx="120" cy="122" rx="84" ry="8" fill="#020617" fillOpacity="0.28" />
        {isToto ? (
          <>
            {/* E-Rickshaw (Toto) Side Profile */}
            <path d="M44 30H186C192 30 197 34 198 40L202 46H38L44 30Z" fill="#FACC15" />
            <rect x="48" y="46" width="6" height="44" fill="#94A3B8" />
            <rect x="116" y="46" width="6" height="44" fill="#94A3B8" />
            <path d="M178 46L194 88" stroke="#FACC15" strokeWidth="6" strokeLinecap="round" />
            {/* Windshield */}
            <path d="M180 49L193 84H176V49H180Z" fill="#38BDF8" fillOpacity="0.22" />
            {/* Passenger seats */}
            <rect x="54" y="68" width="22" height="18" rx="3" fill="#1E293B" stroke="#475569" strokeWidth="2" />
            <rect x="130" y="68" width="22" height="18" rx="3" fill="#1E293B" stroke="#475569" strokeWidth="2" />
            {/* Lower chassis */}
            <path d="M40 86H198C204 86 208 90 208 96V104H40V86Z" fill="#10B981" />
            <rect x="44" y="92" width="150" height="6" rx="3" fill="#FACC15" />
            {/* Headlight */}
            <circle cx="206" cy="91" r="6" fill="#FEF9C3" />
            {/* Wheels */}
            <circle cx="70" cy="108" r="16" fill="#0F172A" stroke="#64748B" strokeWidth="5" />
            <circle cx="70" cy="108" r="5" fill="#FACC15" />
            <circle cx="182" cy="108" r="16" fill="#0F172A" stroke="#64748B" strokeWidth="5" />
            <circle cx="182" cy="108" r="5" fill="#FACC15" />
          </>
        ) : (
          <>
            {/* Classic Indian Auto Rickshaw Side Profile */}
            <path d="M52 34C60 26 84 24 148 26C166 27 178 36 184 52H44L52 34Z" fill="#FACC15" />
            <path d="M44 52H118V92H44V52Z" fill="#111827" stroke="#FACC15" strokeWidth="3" />
            <rect x="54" y="60" width="38" height="22" rx="4" fill="#1E293B" />
            {/* Front windshield */}
            <path d="M168 48L188 86H164V48H168Z" fill="#38BDF8" fillOpacity="0.22" />
            {/* Green & yellow lower body */}
            <path d="M40 86H196C202 86 206 91 206 98V106H40V86Z" fill="#10B981" />
            <path d="M144 52H184L198 86H144V52Z" fill="#FACC15" />
            <rect x="44" y="94" width="154" height="5" rx="2.5" fill="#FACC15" />
            {/* Headlight */}
            <circle cx="204" cy="91" r="6" fill="#FEF9C3" />
            {/* Wheels */}
            <circle cx="74" cy="108" r="16" fill="#0F172A" stroke="#64748B" strokeWidth="5" />
            <circle cx="74" cy="108" r="5" fill="#FACC15" />
            <circle cx="180" cy="108" r="16" fill="#0F172A" stroke="#64748B" strokeWidth="5" />
            <circle cx="180" cy="108" r="5" fill="#FACC15" />
          </>
        )}
      </svg>
      <span className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
        {isToto ? 'E-Rickshaw (Toto) Photo' : 'Auto Rickshaw Photo'}
      </span>
    </div>
  );
};
