import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  MapPin,
  PhoneCall,
  RefreshCw,
  X,
} from 'lucide-react';
import { buildCallUrl, sanitizeMobileNumber } from '../services/driverService';
import type { RideBooking } from '../services/rideBookingService';
import type { Driver } from '../types/driver';
import { WhatsAppIcon } from './AutoLogo';

interface CustomerOtpModalProps {
  isOpen: boolean;
  isGenerating: boolean;
  booking: RideBooking | null;
  error: string;
  contactedDriver: Driver | null;
  onClose: () => void;
  onGenerateNewOtp: () => void;
}

export const CustomerOtpModal: React.FC<CustomerOtpModalProps> = ({
  isOpen,
  isGenerating,
  booking,
  error,
  contactedDriver,
  onClose,
  onGenerateNewOtp,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setCopied(false);
    onClose();
  };

  const handleGenerateNewClick = () => {
    setCopied(false);
    onGenerateNewOtp();
  };

  const handleCopyOtp = async () => {
    if (!booking) return;
    try {
      await navigator.clipboard.writeText(booking.ride_pin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const driverWhatsAppWithOtpHref =
    booking && contactedDriver
      ? `https://wa.me/91${sanitizeMobileNumber(
          contactedDriver.whatsapp_number || contactedDriver.mobile_number,
        )}?text=${encodeURIComponent(
          `Namaste ${contactedDriver.driver_name} ji, mera Local Auto Ride Pickup OTP hai: ${booking.ride_pin}. Kripya is OTP se mere location par aa jayein.`,
        )}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="4-Digit Pickup OTP"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                4-Digit Pickup OTP
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {contactedDriver
                  ? `For ${contactedDriver.driver_name} (${contactedDriver.vehicle_number})`
                  : 'Apne live pickup location ka OTP'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close OTP popup"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {isGenerating ? (
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-300/70 dark:border-[#FACC15]/30 flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-amber-700 dark:text-[#FACC15]" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Aapka Pickup OTP ban raha hai...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  GPS location capture karke safe 4-digit OTP generate kiya ja raha hai.
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 p-4 text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={handleGenerateNewClick}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Location &amp; Generate OTP</span>
              </button>
            </div>
          ) : booking ? (
            <>
              {/* Big Static 4-Digit Pickup OTP Tiles */}
              <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-5 text-center space-y-4">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Pickup Location Saved</span>
                </div>

                <div
                  className="flex items-center justify-center gap-2.5 sm:gap-3"
                  aria-label={`Pickup OTP ${booking.ride_pin}`}
                >
                  {booking.ride_pin.split('').map((digit, index) => (
                    <span
                      key={index}
                      className="w-14 h-16 rounded-2xl bg-white dark:bg-[#111827] border-2 border-[#FACC15] text-slate-900 dark:text-[#FACC15] font-plate text-3xl font-extrabold flex items-center justify-center shadow-xs"
                    >
                      {digit}
                    </span>
                  ))}
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  Apne driver ko call ya WhatsApp par yeh 4-digit OTP batayein taaki woh seedha
                  aapke location par pahunch sake
                </p>
              </div>

              {/* Copy OTP Button */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyOtp}
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.6]" />
                      <span>OTP Copied ({booking.ride_pin})</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy 4-Digit OTP</span>
                    </>
                  )}
                </button>

                {/* If triggered by clicking Call/WhatsApp on a specific driver card */}
                {contactedDriver && driverWhatsAppWithOtpHref && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <a
                      href={buildCallUrl(contactedDriver.mobile_number)}
                      className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D16] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <PhoneCall className="w-4 h-4" />
                      <span>Call Driver</span>
                    </a>
                    <a
                      href={driverWhatsAppWithOtpHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 rounded-xl bg-[#065F46] hover:bg-[#047857] dark:bg-[#064E3B] dark:hover:bg-[#065F46] text-white dark:text-emerald-50 border border-emerald-700/20 dark:border-emerald-500/35 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <WhatsAppIcon className="w-4 h-4 text-emerald-200 dark:text-emerald-300" />
                      <span>Send OTP</span>
                    </a>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGenerateNewClick}
                  className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Generate New OTP</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
