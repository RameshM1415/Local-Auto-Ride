import React from 'react';
import { MapPin, PhoneIncoming, PhoneOff, ShieldCheck } from 'lucide-react';
import type { RideBooking } from '../services/rideBookingService';
import { VehicleImage } from './VehicleImage';

interface IncomingRideCallOverlayProps {
  booking: RideBooking | null;
  onAccept: () => void;
  onDecline: () => void;
  isProcessing?: boolean;
}

export const IncomingRideCallOverlay: React.FC<IncomingRideCallOverlayProps> = ({
  booking,
  onAccept,
  onDecline,
  isProcessing = false,
}) => {
  if (!booking) return null;

  const driverName = booking.driver_name || 'Local Auto Driver';
  const vehicleNumber = booking.driver_vehicle_number || 'VERIFIED';
  const standArea = booking.driver_stand || 'Local Auto Stand';
  const vehiclePhoto = booking.driver_vehicle_photo || '';

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col justify-between bg-[#090D16] text-white overflow-y-auto select-none"
      role="alertdialog"
      aria-modal="true"
      aria-label="Incoming Ride Accepted"
    >
      {/* Subtle Ambient Phone-Call Background Glow */}
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.22),transparent_55%),radial-gradient(circle_at_50%_85%,rgba(250,204,21,0.12),transparent_50%)]"
        aria-hidden="true"
      />

      {/* Top Pulsing Badge */}
      <div className="relative z-10 pt-10 sm:pt-12 px-5 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs sm:text-sm font-extrabold tracking-wide shadow-lg">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
          </span>
          <span>Incoming Ride Accepted • Local Auto Ride</span>
        </div>

        <p className="mt-3 text-xs text-slate-400 font-semibold">
          Pickup OTP <span className="font-plate text-[#FACC15] font-bold">#{booking.ride_pin}</span> Verified
        </p>
      </div>

      {/* Center Caller Card: Driver Vehicle Photo, Name, Plate & Stand */}
      <div className="relative z-10 px-5 py-6 flex flex-col items-center text-center max-w-sm mx-auto w-full">
        {/* Pulsing Vehicle Avatar Frame */}
        <div className="relative w-full max-w-[260px]">
          <div
            className="absolute -inset-2 rounded-[28px] bg-emerald-500/20 blur-md animate-pulse"
            aria-hidden="true"
          />
          <div className="relative aspect-[4/3] w-full rounded-3xl overflow-hidden border-2 border-emerald-400/70 shadow-2xl bg-[#111827]">
            <VehicleImage
              src={vehiclePhoto}
              alt={`${driverName} - ${vehicleNumber}`}
              vehicleType="Auto Rickshaw"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
              aria-hidden="true"
            />
            <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-[#FACC15] px-2.5 py-1 text-[#090D16] shadow-md border border-yellow-200/70">
              <span className="text-[9px] font-extrabold leading-none text-blue-900">IND</span>
              <span className="font-plate text-xs font-extrabold tracking-wider">
                {vehicleNumber}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-2 w-full">
          <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Verified Driver Aa Rahe Hain</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {driverName}
          </h1>

          <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/15 font-plate text-xs sm:text-sm font-bold text-[#FACC15]">
            {vehicleNumber}
          </div>

          <div className="pt-1 flex items-center justify-center gap-1.5 text-sm text-slate-300">
            <MapPin className="w-4 h-4 text-[#FACC15] shrink-0" />
            <span className="line-clamp-2">{standArea}</span>
          </div>
        </div>
      </div>

      {/* Bottom Phone-Call Style Circular Buttons */}
      <div className="relative z-10 pb-12 sm:pb-14 pt-4 px-8 max-w-sm mx-auto w-full">
        <div className="flex items-center justify-between gap-8">
          {/* Red Circular Cancel Button */}
          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              disabled={isProcessing}
              onClick={onDecline}
              aria-label="Cancel incoming ride"
              className="w-20 h-20 rounded-full bg-red-600 hover:bg-red-500 active:scale-95 disabled:opacity-60 text-white shadow-xl shadow-red-600/35 flex items-center justify-center transition-all cursor-pointer border-2 border-red-400/50"
            >
              <PhoneOff className="w-8 h-8 stroke-[2.2]" />
            </button>
            <span className="text-xs sm:text-sm font-bold text-red-300">Cancel</span>
          </div>

          {/* Green Pulsing Circular Accept Button */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="relative flex items-center justify-center">
              <span
                className="animate-ping absolute inline-flex h-20 w-20 rounded-full bg-emerald-400 opacity-45"
                aria-hidden="true"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={onAccept}
                aria-label="Accept incoming ride"
                className="relative w-20 h-20 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-60 text-[#090D16] shadow-xl shadow-emerald-500/40 flex items-center justify-center transition-all cursor-pointer border-2 border-emerald-200/70"
              >
                <PhoneIncoming className="w-8 h-8 stroke-[2.4]" />
              </button>
            </div>
            <span className="text-xs sm:text-sm font-extrabold text-emerald-300">Accept</span>
          </div>
        </div>
      </div>
    </div>
  );
};
