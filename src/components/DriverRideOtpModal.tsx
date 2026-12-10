import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Flag,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  acceptRideBookingByPin,
  buildGoogleMapsNavigationUrl,
  calculateDistanceMeters,
  sanitizeOtp,
  type RideBooking,
} from '../services/rideBookingService';
import type { Driver } from '../types/driver';
import { hasValidCoordinates, type Coordinates } from '../utils/location';

interface DriverRideOtpModalProps {
  isOpen: boolean;
  driver: Driver | null;
  activeBooking: RideBooking | null;
  expiredMessage: string;
  onClose: () => void;
  onBookingAccepted: (booking: RideBooking) => void;
  onCompleteRide: () => Promise<void>;
  onClearExpiredNotice: () => void;
}

export const DriverRideOtpModal: React.FC<DriverRideOtpModalProps> = ({
  isOpen,
  driver,
  activeBooking,
  expiredMessage,
  onClose,
  onBookingAccepted,
  onCompleteRide,
  onClearExpiredNotice,
}) => {
  const [otpInput, setOtpInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !driver) return null;

  const isExpired = Boolean(expiredMessage);
  const hasActiveAccepted = activeBooking !== null && activeBooking.status === 'accepted' && !isExpired;

  const getDriverCurrentCoords = (): Promise<Coordinates | null> =>
    new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        resolve(null);
        return;
      }
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            resolve(hasValidCoordinates(latitude, longitude) ? { latitude, longitude } : null);
          },
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 },
        );
      } catch {
        resolve(null);
      }
    });

  const handleSubmitOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPin = otpInput.replace(/\D/g, '').trim();
    if (cleanPin.length !== 4) {
      setError('Kripya customer ka 4-digit numeric Pickup OTP daalein.');
      return;
    }
    setIsSubmitting(true);

    try {
      const driverCoords = await getDriverCurrentCoords();
      const { booking, error: acceptError } = await acceptRideBookingByPin(
        cleanPin,
        driver,
        driverCoords,
      );

      if (!booking) {
        setError(acceptError);
        return;
      }

      setOtpInput('');
      setError('');
      onBookingAccepted(booking);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteClick = async () => {
    setIsCompleting(true);
    try {
      await onCompleteRide();
    } finally {
      setIsCompleting(false);
    }
  };

  const handleResetToOtp = () => {
    setOtpInput('');
    setError('');
    onClearExpiredNotice();
  };

  const formatCreatedTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const distanceMeters =
    hasActiveAccepted &&
    hasValidCoordinates(activeBooking.driver_lat, activeBooking.driver_lng)
      ? Math.round(
          calculateDistanceMeters(
            activeBooking.driver_lat!,
            activeBooking.driver_lng!,
            activeBooking.customer_lat,
            activeBooking.customer_lng,
          ),
        )
      : null;

  const formattedDistance =
    distanceMeters !== null
      ? distanceMeters >= 1000
        ? `${(distanceMeters / 1000).toFixed(2)} km door`
        : `${distanceMeters} m door`
      : 'Live GPS sync active';

  const navigationUrl = hasActiveAccepted
    ? buildGoogleMapsNavigationUrl(activeBooking.customer_lat, activeBooking.customer_lng)
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={hasActiveAccepted ? 'Driver Pickup Navigation' : 'Enter Customer Ride OTP'}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                hasActiveAccepted
                  ? 'bg-emerald-500 text-[#090D16]'
                  : 'bg-[#FACC15] text-[#090D16]'
              }`}
            >
              {hasActiveAccepted ? (
                <Navigation className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                {hasActiveAccepted ? 'Driver Pickup Navigation' : 'Ride OTP'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {driver.driver_name} · {driver.vehicle_number}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ride OTP modal"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {isExpired ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300/70 dark:border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {expiredMessage}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Live GPS tracking band ho gayi hai aur purana OTP expire ho chuka hai.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleResetToOtp}
                className="h-11 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>New Ride OTP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearExpiredNotice();
                  onClose();
                }}
                className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : !hasActiveAccepted ? (
          <form onSubmit={handleSubmitOtp} className="p-5 space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Customer se mila <strong>4-Digit Pickup OTP</strong> daalein. Submit karte hi
              customer ke phone par Incoming Ride Alert jayega aur aapka Google Maps navigation
              shuru hoga.
            </p>

            {error && (
              <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Customer 4-Digit OTP *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={4}
                required
                autoFocus
                value={otpInput}
                onChange={(e) => {
                  setOtpInput(sanitizeOtp(e.target.value));
                  if (error) setError('');
                }}
                placeholder="e.g. 5834"
                className="w-full h-14 rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-center text-2xl font-plate font-extrabold tracking-[0.4em] text-slate-900 dark:text-[#FACC15] placeholder:text-base placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || otpInput.length !== 4}
              className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Accepting Ride...</span>
                </>
              ) : (
                <>
                  <Navigation className="w-4 h-4" />
                  <span>Submit</span>
                </>
              )}
            </button>
          </form>
        ) : (
          /* Driver Pickup Navigation Screen */
          <div className="p-5 space-y-5">
            <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <Radio className="w-4 h-4 animate-pulse" />
                  <span>Live GPS Active · {formattedDistance}</span>
                </span>
                <span className="font-plate text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#FACC15] text-[#090D16]">
                  OTP #{activeBooking.ride_pin}
                </span>
              </div>

              <div className="flex items-start gap-3 pt-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Customer Live Pickup Point
                  </p>
                  <p className="mt-0.5 text-xs font-plate text-slate-600 dark:text-slate-300">
                    {activeBooking.customer_lat.toFixed(6)}, {activeBooking.customer_lng.toFixed(6)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    OTP Time: {formatCreatedTime(activeBooking.created_at)} · 10m pahunchne par
                    auto-complete
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <a
                href={navigationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-13 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all shadow-md"
              >
                <Navigation className="w-4 h-4 stroke-[2.5]" />
                <span>Start Navigation in Google Maps</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <button
                type="button"
                disabled={isCompleting}
                onClick={handleCompleteClick}
                className="w-full h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isCompleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Completing Ride...</span>
                  </>
                ) : (
                  <>
                    <Flag className="w-4 h-4" />
                    <span>Complete Ride</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
