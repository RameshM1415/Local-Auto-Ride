import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Flag,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  PhoneCall,
  Radio,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { buildCallUrl } from '../services/driverService';
import {
  buildCustomerTrackDriverMapUrl,
  calculateDistanceMeters,
  type RideBooking,
} from '../services/rideBookingService';
import { hasValidCoordinates } from '../utils/location';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';

interface CustomerActiveRideModalProps {
  isOpen: boolean;
  booking: RideBooking | null;
  expiredMessage: string;
  onClose: () => void;
  onCancelRide: () => Promise<void>;
}

export const CustomerActiveRideModal: React.FC<CustomerActiveRideModalProps> = ({
  isOpen,
  booking,
  expiredMessage,
  onClose,
  onCancelRide,
}) => {
  const [isCancelling, setIsCancelling] = useState(false);

  if (!isOpen) return null;

  const isExpired = Boolean(expiredMessage) || booking?.status === 'expired';
  const isAccepted = booking?.status === 'accepted' && !isExpired;
  const isPending = booking?.status === 'pending' && !isExpired;

  const driverName = booking?.driver_name || 'Local Auto Driver';
  const driverPhone = booking?.driver_phone || '';
  const vehicleNumber = booking?.driver_vehicle_number || 'VERIFIED';
  const driverStand = booking?.driver_stand || 'Local Auto Stand';
  const vehiclePhoto = booking?.driver_vehicle_photo || '';

  const hasDriverCoords =
    booking !== null && hasValidCoordinates(booking.driver_lat, booking.driver_lng);

  const liveDistanceMeters =
    booking && hasDriverCoords
      ? Math.round(
          calculateDistanceMeters(
            booking.driver_lat!,
            booking.driver_lng!,
            booking.customer_lat,
            booking.customer_lng,
          ),
        )
      : null;

  const formattedDistance =
    liveDistanceMeters !== null
      ? liveDistanceMeters >= 1000
        ? `${(liveDistanceMeters / 1000).toFixed(2)} km door`
        : `${liveDistanceMeters} m door`
      : 'Driver GPS sync ho raha hai...';

  const trackMapUrl = booking
    ? buildCustomerTrackDriverMapUrl(
        booking.driver_lat,
        booking.driver_lng,
        booking.customer_lat,
        booking.customer_lng,
      )
    : '';

  const shareRideMessage = `Namaste! Main Local Auto Ride se safar kar raha/rahi hoon.\nDriver: ${driverName}\nVehicle No.: ${vehicleNumber}\nStand / Chauraha: ${driverStand}${
    driverPhone ? `\nDriver Mobile: +91 ${driverPhone}` : ''
  }`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareRideMessage)}`;

  const handleCancelClick = async () => {
    setIsCancelling(true);
    try {
      await onCancelRide();
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Active Ride and Live Tracking"
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isAccepted
                  ? 'bg-emerald-500 text-[#090D16]'
                  : 'bg-[#FACC15] text-[#090D16]'
              }`}
            >
              <Navigation className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                Active Ride · Live Tracking
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isAccepted
                  ? 'Driver aapke pickup location ki taraf aa rahe hain'
                  : isPending
                    ? 'Driver dwara OTP verify hone ka intezaar hai'
                    : 'Local Auto Ride Trip Status'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close active ride screen"
            className="min-h-[38px] min-w-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-xl mx-auto space-y-4 pb-10">
          {/* CASE 1: EXPIRED / COMPLETED / ARRIVED WITHIN 10M */}
          {isExpired ? (
            <div className="rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-7 text-center space-y-4 shadow-sm">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300/70 dark:border-emerald-500/30 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  {expiredMessage || 'Ride Shuru / OTP Expire Ho Gaya'}
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Purana OTP suraksha ke liye expire kar diya gaya hai aur dobara use nahi ho
                  sakta. Shubh yatra!
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-sm transition-colors cursor-pointer"
              >
                Home Screen Par Jayein
              </button>
            </div>
          ) : !booking ? (
            /* CASE 2: NO ACTIVE RIDE */
            <div className="rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-7 text-center space-y-3 shadow-sm">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <Navigation className="w-6 h-6 text-slate-500 dark:text-slate-400" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Abhi Koi Active Ride Nahi Hai
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Nayi ride ke liye home screen par kisi bhi driver card par &quot;Book Ride&quot;,
                Call ya WhatsApp click karein.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 h-11 px-5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-sm cursor-pointer"
              >
                Drivers Dekhein
              </button>
            </div>
          ) : isPending ? (
            /* CASE 3: PENDING OTP WAITING FOR DRIVER TO ACCEPT */
            <div className="rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FACC15] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FACC15]" />
                  </span>
                  Waiting for Driver to Enter OTP...
                </span>
                <KeyRound className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-5 text-center space-y-3">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Your Active 4-Digit Pickup OTP
                </p>
                <div className="flex items-center justify-center gap-2.5">
                  {booking.ride_pin.split('').map((digit, i) => (
                    <span
                      key={i}
                      className="w-13 h-15 rounded-2xl bg-white dark:bg-[#111827] border-2 border-[#FACC15] text-slate-900 dark:text-[#FACC15] font-plate text-3xl font-extrabold flex items-center justify-center"
                    >
                      {digit}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Jaise hi driver yeh OTP dalega, aapke phone par full-screen Incoming Ride Call
                  Alert bajega. Yeh unused OTP 30 minute tak valid rahega.
                </p>
              </div>

              <button
                type="button"
                disabled={isCancelling}
                onClick={handleCancelClick}
                className="w-full h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {isCancelling ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4" />
                )}
                <span>Cancel Ride</span>
              </button>
            </div>
          ) : (
            /* CASE 4: ACCEPTED ACTIVE RIDE SCREEN */
            <>
              {/* Driver & Vehicle Card */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs dark:shadow-none">
                <div className="relative aspect-[16/10] w-full bg-slate-100 dark:bg-[#090D16]">
                  <VehicleImage
                    src={vehiclePhoto}
                    alt={`${driverName} - ${vehicleNumber}`}
                    vehicleType="Auto Rickshaw"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75"
                    aria-hidden="true"
                  />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-extrabold text-[#090D16] shadow-sm">
                      <Radio className="w-3.5 h-3.5 animate-pulse" />
                      Ride Accepted · Live
                    </span>
                    <span className="font-plate text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#090D16]/85 text-[#FACC15] border border-[#FACC15]/40">
                      OTP #{booking.ride_pin}
                    </span>
                  </div>

                  <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-[#FACC15] px-2.5 py-1 text-[#090D16] shadow-md border border-yellow-200/70">
                    <span className="text-[9px] font-extrabold leading-none text-blue-900">IND</span>
                    <span className="font-plate text-xs sm:text-sm font-extrabold tracking-wider">
                      {vehicleNumber}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white truncate">
                        {driverName}
                      </h3>
                      <div className="mt-1 flex items-start gap-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                        <MapPin className="w-4 h-4 text-amber-600 dark:text-[#FACC15] shrink-0 mt-0.5" />
                        <span>{driverStand}</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                      Verified
                    </span>
                  </div>

                  {/* Driver Mobile Number in Bright Active Live Green Button */}
                  {driverPhone && (
                    <a
                      href={buildCallUrl(driverPhone)}
                      className="w-full h-13 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-[#090D16] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-md shadow-emerald-500/25 transition-all"
                    >
                      <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#090D16] opacity-60" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#090D16]" />
                      </span>
                      <PhoneCall className="w-4 h-4 stroke-[2.5]" />
                      <span className="font-plate">+91 {driverPhone}</span>
                      <span className="text-xs font-extrabold opacity-80">• Call Now</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Compact Live Map Preview Card */}
              <a
                href={trackMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/50 overflow-hidden shadow-xs dark:shadow-none transition-colors group"
              >
                {/* Compact Stylized Live Route Visual */}
                <div className="relative px-4 py-4 bg-slate-900 dark:bg-[#0B1220] text-white overflow-hidden">
                  <div
                    className="pointer-events-none absolute inset-0 opacity-20 bg-[radial-gradient(#34D399_1px,transparent_1px)] [background-size:16px_16px]"
                    aria-hidden="true"
                  />
                  <div className="relative flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0 shadow-sm">
                        <Navigation className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          Live Driver Location
                        </p>
                        <p className="text-sm font-extrabold text-white truncate mt-0.5">
                          {formattedDistance}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-[#090D16] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                      <span>Track on Map</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  {/* Visual Route Line Preview */}
                  <div className="relative mt-4 flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="px-2 py-0.5 rounded bg-white/10 font-semibold whitespace-nowrap">
                      Driver Auto
                    </span>
                    <div className="flex-1 border-t-2 border-dashed border-emerald-400/70" />
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold whitespace-nowrap">
                      Your Pickup
                    </span>
                  </div>
                </div>
              </a>

              {/* Safety, Share & Manual Ride Complete / Cancel Controls */}
              <div className="space-y-2.5 pt-1">
                {/* Manual Ride Start / Complete Button */}
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={handleCancelClick}
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {isCancelling ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Flag className="w-4 h-4 stroke-[2.4]" />
                  )}
                  <span>Ride Shuru / Complete Ride</span>
                </button>

                {/* Share Ride on WhatsApp */}
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-12 rounded-xl bg-[#065F46] hover:bg-[#047857] dark:bg-[#064E3B] dark:hover:bg-[#065F46] text-white dark:text-emerald-50 border border-emerald-700/30 dark:border-emerald-500/35 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <WhatsAppIcon className="w-4 h-4 text-emerald-200 dark:text-emerald-300" />
                  <span>WhatsApp Par Ride Share Karein</span>
                </a>

                {/* Red 112 SOS + Cancel Ride side-by-side */}
                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href="tel:112"
                    className="h-12 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
                  >
                    <AlertTriangle className="w-4 h-4 stroke-[2.4]" />
                    <span>112 SOS</span>
                  </a>

                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={handleCancelClick}
                    className="h-12 rounded-xl bg-white hover:bg-red-50 dark:bg-[#111827] dark:hover:bg-red-500/15 border border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isCancelling ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>Cancel Ride</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
