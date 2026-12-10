import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  buildGoogleMapsNavigationUrl,
  findRideBookingByPin,
  sanitizeOtp,
  type RideBooking,
} from '../services/rideBookingService';
import type { Driver } from '../types/driver';

interface DriverRideOtpModalProps {
  isOpen: boolean;
  driver: Driver | null;
  onClose: () => void;
}

export const DriverRideOtpModal: React.FC<DriverRideOtpModalProps> = ({
  isOpen,
  driver,
  onClose,
}) => {
  const [otpInput, setOtpInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState('');
  const [matchedBooking, setMatchedBooking] = useState<RideBooking | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setOtpInput('');
      setError('');
      setMatchedBooking(null);
      setIsSearching(false);
    }
  }, [isOpen]);

  if (!isOpen || !driver) return null;

  const handleSubmitOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSearching(true);

    try {
      const { booking, error: lookupError } = await findRideBookingByPin(otpInput);
      if (!booking) {
        setError(lookupError);
        return;
      }
      setMatchedBooking(booking);
    } finally {
      setIsSearching(false);
    }
  };

  const handleReset = () => {
    setMatchedBooking(null);
    setOtpInput('');
    setError('');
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

  const navigationUrl = matchedBooking
    ? buildGoogleMapsNavigationUrl(matchedBooking.customer_lat, matchedBooking.customer_lng)
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={matchedBooking ? 'Customer Pickup Navigation' : 'Enter Customer Ride OTP'}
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
                matchedBooking
                  ? 'bg-emerald-500 text-[#090D16]'
                  : 'bg-[#FACC15] text-[#090D16]'
              }`}
            >
              {matchedBooking ? (
                <Navigation className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                {matchedBooking ? 'Customer Pickup Navigation' : 'Ride OTP'}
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
        {!matchedBooking ? (
          <form onSubmit={handleSubmitOtp} className="p-5 space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Customer se mila <strong>4-Digit Pickup OTP</strong> daalein taaki aap seedha unke
              pickup location ka Google Maps route khol sakein.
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
              disabled={isSearching || otpInput.length !== 4}
              className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying OTP...</span>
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
          /* Customer Pickup Navigation Screen */
          <div className="p-5 space-y-5">
            <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>OTP Verified · Pickup Ready</span>
                </span>
                <span className="font-plate text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#FACC15] text-[#090D16]">
                  OTP #{matchedBooking.ride_pin}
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
                    {matchedBooking.customer_lat.toFixed(6)}, {matchedBooking.customer_lng.toFixed(6)}
                  </p>
                  {matchedBooking.created_at && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      OTP Generated at {formatCreatedTime(matchedBooking.created_at)}
                    </p>
                  )}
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
                <span>Open in Google Maps / Start Navigation</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <button
                type="button"
                onClick={handleReset}
                className="w-full h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Enter Another OTP</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
