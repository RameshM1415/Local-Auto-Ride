import React from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  Navigation,
  X,
} from 'lucide-react';
import type { RideBooking } from '../services/rideBookingService';

interface RideHistoryModalProps {
  isOpen: boolean;
  bookings: RideBooking[];
  onClose: () => void;
  onOpenActiveRide: () => void;
  onBookNewRide: () => void;
}

export const RideHistoryModal: React.FC<RideHistoryModalProps> = ({
  isOpen,
  bookings,
  onClose,
  onOpenActiveRide,
  onBookNewRide,
}) => {
  if (!isOpen) return null;

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Ride History"
    >
      {/* Top Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                Ride History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Aapki recent Local Auto Ride bookings aur OTP records
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ride History"
            className="min-h-[38px] min-w-[38px] rounded-full bg-[#F4F7FB] hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-xl mx-auto space-y-3 pb-10">
          {bookings.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm p-8 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Clock className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                  Abhi Koi Ride History Nahi Hai
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  Jab aap kisi Auto ya E-Rickshaw ke liye OTP generate ya ride complete karenge,
                  woh yahan dikhai degi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBookNewRide();
                }}
                className="h-11 px-5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
              >
                <KeyRound className="w-4 h-4" />
                <span>Book Ride / Generate OTP</span>
              </button>
            </div>
          ) : (
            bookings.map((item) => {
              const isAccepted = item.status === 'accepted';
              const isPending = item.status === 'pending';

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-plate text-sm font-extrabold text-[#0F172A] dark:text-[#FACC15]">
                          OTP #{item.ride_pin}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isAccepted
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                              : isPending
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {isAccepted ? (
                            <>
                              <Navigation className="w-3 h-3" />
                              Active Ride
                            </>
                          ) : isPending ? (
                            <>
                              <Clock className="w-3 h-3" />
                              Pending OTP
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Completed / Expired
                            </>
                          )}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTimestamp(item.created_at)}
                      </p>
                    </div>

                    {(isAccepted || isPending) && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenActiveRide();
                        }}
                        className="h-9 px-3 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Track Live
                      </button>
                    )}
                  </div>

                  {(item.driver_name || item.driver_stand || item.driver_vehicle_number) && (
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
                      {item.driver_name && (
                        <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                          {item.driver_name}
                          {item.driver_vehicle_number ? (
                            <span className="ml-2 font-plate text-xs font-semibold text-slate-500 dark:text-slate-400">
                              ({item.driver_vehicle_number})
                            </span>
                          ) : null}
                        </p>
                      )}
                      {item.driver_stand && (
                        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{item.driver_stand}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
