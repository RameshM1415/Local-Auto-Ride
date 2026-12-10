import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  CarFront,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Unlock,
  User,
  Users,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  fetchApplicationStatusByPhone,
  getPermanentDriverIdFromPhone,
} from '../services/driverApplicationService';
import {
  buildCallUrl,
  buildWhatsAppUrl,
  getPhotoLockStatus,
  sanitizeMobileNumber,
} from '../services/driverService';
import type { Driver, DriverApplication } from '../types/driver';
import { hasValidCoordinates } from '../utils/location';
import { VehicleImage } from './VehicleImage';

interface AdminDriverDetailsModalProps {
  driver: Driver | null;
  initialApplication?: DriverApplication | null;
  fallbackApprover?: string;
  onClose: () => void;
}

function formatDateDisplay(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'Not Provided';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split('-').map(Number);
    const dt = new Date(year, month - 1, day);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return trimmed;
}

function formatDateTimeDisplay(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'Not Available';
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return raw;
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminDriverDetailsModal: React.FC<AdminDriverDetailsModalProps> = ({
  driver,
  initialApplication,
  fallbackApprover,
  onClose,
}) => {
  const [matchedApp, setMatchedApp] = useState<DriverApplication | null>(
    initialApplication ?? null,
  );
  const [lightboxImage, setLightboxImage] = useState<{ url: string; label: string } | null>(null);

  useEffect(() => {
    setMatchedApp(initialApplication ?? null);
    setLightboxImage(null);
    if (!driver) return;

    let cancelled = false;
    const cleanPhone = sanitizeMobileNumber(driver.mobile_number);
    if (cleanPhone.length !== 10) return;

    // Fetch latest application record from Supabase / local cache to cross-reference DOB, Email, Self Photo
    void fetchApplicationStatusByPhone(cleanPhone)
      .then((app) => {
        if (!cancelled && app) {
          setMatchedApp(app);
        }
      })
      .catch(() => {
        // Keep initialApplication if available
      });

    return () => {
      cancelled = true;
    };
  }, [driver, initialApplication]);

  useBackHandler(
    'admin-driver-details-lightbox',
    driver !== null && lightboxImage !== null,
    () => setLightboxImage(null),
  );

  if (!driver) return null;

  const cleanPhone = sanitizeMobileNumber(driver.mobile_number);
  const cleanWhatsapp = sanitizeMobileNumber(driver.whatsapp_number || driver.mobile_number);
  const permanentId = getPermanentDriverIdFromPhone(driver.mobile_number);
  const selfPhotoUrl =
    driver.self_photo_url || driver.self_photo || matchedApp?.self_photo_url || '';
  const vehiclePhotoUrl = driver.photo_url || matchedApp?.vehicle_photo_url || '';
  const hasGps = hasValidCoordinates(driver.latitude, driver.longitude);
  const photoLock = getPhotoLockStatus(driver.photo_updated_at);
  const resolvedPin = driver.driver_pin || matchedApp?.assigned_pin || 'Not Set';
  const resolvedApprover =
    driver.approved_by || matchedApp?.approved_by || fallbackApprover || 'Owner Admin';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/65 dark:bg-black/80 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="complete-driver-details-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="shrink-0 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0B1120] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="complete-driver-details-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate"
            >
              Complete Driver Details (A to Z)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {driver.driver_name} · {driver.vehicle_number}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close driver details"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Top Visuals: Self Photo + Vehicle Photo + Permanent ID & Duty Status */}
          <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0F172A] dark:bg-[#FACC15] text-[#FACC15] dark:text-[#0F172A] font-plate text-xs font-extrabold tracking-wider shadow-xs">
                <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                <span>ID: {permanentId}</span>
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                  driver.is_available
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                    : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/35'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    driver.is_available ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                <span>Duty Status: {driver.is_available ? 'Available' : 'Busy'}</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Driver Self Photo */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Driver Self Photo
                </p>
                {selfPhotoUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: selfPhotoUrl,
                        label: `${driver.driver_name} — Self Photo`,
                      })
                    }
                    className="w-full aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-200 dark:bg-slate-900 cursor-pointer group relative"
                  >
                    <img
                      src={selfPhotoUrl}
                      alt={`${driver.driver_name} Self Photo`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  </button>
                ) : (
                  <div className="w-full aspect-[4/3] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 p-2 text-center">
                    <User className="w-8 h-8 mb-1 opacity-70" />
                    <span className="text-[11px] font-semibold">No Self Photo</span>
                  </div>
                )}
              </div>

              {/* Vehicle Photo */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Vehicle Photo
                </p>
                {vehiclePhotoUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: vehiclePhotoUrl,
                        label: `${driver.driver_name} — ${driver.vehicle_number}`,
                      })
                    }
                    className="w-full aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-200 dark:bg-slate-900 cursor-pointer group relative"
                  >
                    <VehicleImage
                      src={vehiclePhotoUrl}
                      alt={`${driver.driver_name} Vehicle`}
                      vehicleType={driver.vehicle_type}
                    />
                  </button>
                ) : (
                  <div className="w-full aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827]">
                    <VehicleImage
                      src=""
                      alt={`${driver.driver_name} Vehicle`}
                      vehicleType={driver.vehicle_type}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 1: Personal & Contact Details */}
          <div className="rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <User className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Personal &amp; Contact Details
              </h4>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Full Name
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {driver.driver_name}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  <span>Date of Birth (DOB)</span>
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatDateDisplay(matchedApp?.dob)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  <span>Registered Calling Number</span>
                </p>
                <p className="font-plate font-bold text-slate-900 dark:text-white mt-0.5">
                  +91 {cleanPhone || driver.mobile_number}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <MessageCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>WhatsApp Number</span>
                </p>
                <p className="font-plate font-bold text-slate-900 dark:text-white mt-0.5">
                  +91 {cleanWhatsapp || driver.mobile_number}
                  {!driver.whatsapp_number && (
                    <span className="ml-1.5 font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      (Same as Calling)
                    </span>
                  )}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Mail className="w-3 h-3" />
                  <span>Email / Gmail ID</span>
                </p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-all">
                  {matchedApp?.email ? matchedApp.email : 'Not Provided'}
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Vehicle & Stand Details */}
          <div className="rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <CarFront className="w-4 h-4 text-amber-600 dark:text-[#FACC15] shrink-0" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Vehicle &amp; Stand Details
              </h4>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Vehicle Type
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {driver.vehicle_type}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Vehicle Plate Number
                </p>
                <span className="inline-block mt-1 font-plate text-xs font-extrabold px-2.5 py-1 rounded-md bg-[#FACC15] text-[#090D16]">
                  {driver.vehicle_number}
                </span>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  <span>Seating Capacity</span>
                </p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {driver.seating_info || 'Not Specified'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-red-500" />
                  <span>Nazdiki Chauraha / Stand Name</span>
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {driver.stand_area}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Saved Stand GPS (Latitude, Longitude)
                </p>
                {hasGps ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-plate text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                      {driver.latitude!.toFixed(6)}, {driver.longitude!.toFixed(6)}
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${driver.latitude},${driver.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <span>Open in Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                    Not Set
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section 3: Account, Security & Audit Info */}
          <div className="rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Account, Security &amp; Audit Info
              </h4>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15]" />
                  <span>4-Digit Login PIN</span>
                </p>
                <p className="font-plate text-base font-extrabold tracking-widest text-slate-900 dark:text-white mt-0.5">
                  {resolvedPin}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Approval Audit
                </p>
                <span className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 text-xs font-bold">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Approved by: {resolvedApprover}</span>
                </span>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Vehicle Photo Lock Status (90-Day Timer)
                </p>
                {photoLock.isLocked ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Locked · {photoLock.daysRemaining} days left (Unlocks{' '}
                      {photoLock.unlockDateFormatted})
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>Unlocked (Can update photo anytime)</span>
                  </p>
                )}
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>Account Created Date</span>
                </p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5 text-xs sm:text-sm">
                  {formatDateTimeDisplay(driver.created_at)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Quick Actions */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] grid grid-cols-3 gap-2.5">
          <a
            href={buildCallUrl(driver.mobile_number)}
            className="h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Phone className="w-4 h-4 shrink-0" />
            <span>Call Driver</span>
          </a>
          <a
            href={buildWhatsAppUrl(driver.whatsapp_number || driver.mobile_number)}
            target="_blank"
            rel="noopener noreferrer"
            className="h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-bold flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>

      {/* Photo Zoom Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[80] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
        >
          <div className="w-full max-w-2xl flex items-center justify-between text-white mb-3">
            <span className="text-sm font-bold truncate">{lightboxImage.label}</span>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.label}
            className="max-w-full max-h-[80vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
