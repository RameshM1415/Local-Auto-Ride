import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CalendarCheck,
  CarFront,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  MapPin,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { fetchApplicationStatusByPhone } from '../services/driverApplicationService';
import {
  buildCallUrl,
  buildWhatsAppUrl,
  sanitizeMobileNumber,
} from '../services/driverService';
import type { Driver, DriverApplication } from '../types/driver';
import { AutoLogo, WhatsAppIcon } from './AutoLogo';
import { getPermanentDriverId } from './DriverDigitalIdCard';
import { VehicleImage } from './VehicleImage';

interface VerifiedDriverProfileModalProps {
  isOpen: boolean;
  isLoading: boolean;
  driver: Driver | null;
  errorMessage: string;
  isDetailsExpanded: boolean;
  onToggleDetails: () => void;
  onClose: () => void;
  onBookRide: (driver: Driver) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function splitFullName(
  fullName: string,
  appFirstName?: string | null,
  appLastName?: string | null,
): { firstName: string; lastName: string } {
  const cleanAppFirst = (appFirstName || '').trim();
  const cleanAppLast = (appLastName || '').trim();
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  // Use explicit application first/last name when it is a true first name (not full name fallback)
  if (cleanAppFirst && cleanAppLast) {
    return { firstName: cleanAppFirst, lastName: cleanAppLast };
  }
  if (cleanAppFirst && parts.length <= 1) {
    return { firstName: cleanAppFirst, lastName: '—' };
  }
  if (parts.length === 0) {
    return { firstName: '—', lastName: '—' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '—' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function formatJoiningDate(rawDate?: string | null): string {
  if (!rawDate) return 'Not Available';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const VerifiedDriverProfileModal: React.FC<VerifiedDriverProfileModalProps> = ({
  isOpen,
  isLoading,
  driver,
  errorMessage,
  isDetailsExpanded,
  onToggleDetails,
  onClose,
  onBookRide,
}) => {
  const driverId = driver?.id || '';
  const driverMobile = driver?.mobile_number || '';
  const directSelfPhoto = driver?.self_photo || driver?.self_photo_url || '';
  const [applicationRecord, setApplicationRecord] = useState<DriverApplication | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [resolvedSelfPhoto, setResolvedSelfPhoto] = useState<string>(directSelfPhoto);
  const [selfPhotoFailed, setSelfPhotoFailed] = useState(false);
  const [zoomedPhoto, setZoomedPhoto] = useState<{ url: string; title: string } | null>(null);

  // Sync direct self photo when driver ID or photo URL changes without touching Details toggle state
  useEffect(() => {
    if (directSelfPhoto) {
      setResolvedSelfPhoto(directSelfPhoto);
      setSelfPhotoFailed(false);
    }
  }, [driverId, directSelfPhoto]);

  // Fetch matching `driver_applications` record strictly once per opened driver ID
  useEffect(() => {
    if (!isOpen || !driverId || !driverMobile) {
      setApplicationRecord(null);
      return;
    }

    let cancelled = false;
    setSelfPhotoFailed(false);
    setIsLoadingDetails(true);

    fetchApplicationStatusByPhone(driverMobile)
      .then((app) => {
        if (cancelled) return;
        setApplicationRecord(app);
        const appSelfPhoto = app?.self_photo || app?.self_photo_url || '';
        if (appSelfPhoto) {
          setResolvedSelfPhoto((prev) => prev || appSelfPhoto);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApplicationRecord(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDetails(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, driverId, driverMobile]);

  const cleanPhone = useMemo(
    () => (driver ? sanitizeMobileNumber(driver.mobile_number) : ''),
    [driver],
  );
  const cleanWhatsapp = useMemo(() => {
    if (!driver) return '';
    return (
      sanitizeMobileNumber(
        driver.whatsapp_number || applicationRecord?.whatsapp_phone || driver.mobile_number,
      ) || cleanPhone
    );
  }, [driver, applicationRecord, cleanPhone]);
  const permanentId = useMemo(
    () => (driver ? getPermanentDriverId(driver.mobile_number) : ''),
    [driver],
  );

  if (!isOpen) return null;

  const isOfficiallyVerified = Boolean(driver && driver.is_approved && !driver.is_blocked);
  const isERickshaw = driver?.vehicle_type === 'E-Rickshaw (Toto)';
  const showSelfPhoto = Boolean(resolvedSelfPhoto) && !selfPhotoFailed;
  const resolvedVehiclePhoto =
    driver?.photo_url || applicationRecord?.vehicle_photo || applicationRecord?.vehicle_photo_url || '';

  const fullName = driver?.driver_name || applicationRecord?.full_name || 'Verified Driver';
  const { firstName, lastName } = splitFullName(
    fullName,
    applicationRecord?.first_name,
    applicationRecord?.last_name,
  );
  const dobDisplay = applicationRecord?.dob?.trim() || 'Not Provided';
  const fullAddressStand =
    driver?.stand_area ||
    applicationRecord?.stand_name ||
    applicationRecord?.stand_area ||
    'Not Provided';
  const seatingCapacity =
    driver?.seating_info ||
    applicationRecord?.seating_capacity ||
    (isERickshaw ? '4 Seater • Reserve & Local' : '3 Seater • Reserve & Local');
  const approvedBy =
    driver?.approved_by?.trim() || applicationRecord?.approved_by?.trim() || 'Owner Admin';
  const joiningDate = formatJoiningDate(applicationRecord?.created_at || driver?.created_at);

  return (
    <div
      className="fixed inset-0 z-[65] bg-[#F4F7FB] dark:bg-[#090D16] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Official Verified Driver Profile"
    >
      {/* Top Brand Navigation Bar */}
      <header className="shrink-0 bg-[#0F172A] text-white px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to Local Auto Ride"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4.5 h-4.5" />
          </button>
          <div className="w-8 h-8 rounded-xl bg-[#FFD000] p-0.5 overflow-hidden shrink-0">
            <AutoLogo className="w-full h-full" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold leading-tight truncate">
              Official Verified Driver Profile
            </h1>
            <p className="text-[11px] text-amber-200/85 font-medium truncate">
              Local Auto Ride · Live QR Verification
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Verified Driver Profile"
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4.5 h-4.5" />
        </button>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5 pb-28">
        <div className="max-w-lg mx-auto space-y-4">
          {isLoading ? (
            <div className="rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-10 text-center shadow-sm space-y-3 mt-6">
              <Loader2 className="w-9 h-9 animate-spin text-[#16A34A] mx-auto" />
              <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                Verifying Driver Credentials...
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fetching live verified driver profile from Local Auto Ride registry.
              </p>
            </div>
          ) : !driver ? (
            <div className="rounded-3xl bg-white dark:bg-[#111827] border border-red-200 dark:border-red-500/35 p-8 text-center shadow-sm space-y-4 mt-6">
              <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
                  Driver Not Found
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {errorMessage ||
                    'We could not match this QR code to an active Local Auto Ride driver.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-xl bg-[#FFD000] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-sm cursor-pointer transition-colors"
              >
                Browse Verified Drivers
              </button>
            </div>
          ) : (
            <>
              {/* Prominent Green OFFICIALLY VERIFIED DRIVER Header Badge */}
              {isOfficiallyVerified ? (
                <div className="rounded-2xl bg-gradient-to-r from-[#15803D] via-[#16A34A] to-emerald-600 text-white px-4 py-3.5 shadow-lg shadow-emerald-900/20 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-6 h-6 text-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-black tracking-wider uppercase leading-tight">
                        OFFICIALLY VERIFIED DRIVER
                      </p>
                      <p className="text-[11px] text-emerald-100 font-medium mt-0.5 truncate">
                        Verified by Local Auto Ride · Safe Local Travel
                      </p>
                    </div>
                  </div>

                  {driver.is_available ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white text-[#15803D] px-2.5 py-1 text-[11px] font-extrabold shrink-0 whitespace-nowrap shadow-xs">
                      <Check className="w-3 h-3 stroke-[3]" />
                      Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-600 text-white px-2.5 py-1 text-[11px] font-extrabold shrink-0 whitespace-nowrap">
                      Busy
                    </span>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-red-600 text-white px-4 py-3.5 shadow-md flex items-center gap-3">
                  <AlertTriangle className="w-6 h-6 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-black tracking-wider uppercase">
                      VERIFICATION NOT ACTIVE
                    </p>
                    <p className="text-[11px] text-red-100 mt-0.5">
                      This driver account is currently suspended or pending approval.
                    </p>
                  </div>
                </div>
              )}

              {/* Side-by-Side Driver Self Photo & Vehicle Photo */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Driver Photo
                    </span>
                    <button
                      type="button"
                      disabled={!showSelfPhoto}
                      onClick={() =>
                        showSelfPhoto &&
                        setZoomedPhoto({
                          url: resolvedSelfPhoto,
                          title: `${fullName} — Official Driver Photo`,
                        })
                      }
                      className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 relative cursor-pointer"
                    >
                      {showSelfPhoto ? (
                        <img
                          src={resolvedSelfPhoto}
                          alt={`${fullName} Self Photo`}
                          referrerPolicy="no-referrer"
                          onError={() => setSelfPhotoFailed(true)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-slate-800 to-slate-900 text-[#FFD000]">
                          <User className="w-7 h-7" />
                          <span className="text-xs font-extrabold tracking-widest">
                            {getInitials(fullName)}
                          </span>
                        </div>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Vehicle Photo
                    </span>
                    <button
                      type="button"
                      disabled={!resolvedVehiclePhoto}
                      onClick={() =>
                        resolvedVehiclePhoto &&
                        setZoomedPhoto({
                          url: resolvedVehiclePhoto,
                          title: `${fullName} — ${driver.vehicle_number}`,
                        })
                      }
                      className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 relative cursor-pointer"
                    >
                      <VehicleImage
                        src={resolvedVehiclePhoto}
                        alt={`${fullName} ${driver.vehicle_type}`}
                        vehicleType={driver.vehicle_type}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Driver Identity, Vehicle Number, Type, Seating & Stand Details */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
                {/* Name + ID Badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-xl font-extrabold text-[#0F172A] dark:text-white tracking-tight truncate">
                        {fullName}
                      </h2>
                      <BadgeCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    </div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                      Registered Mobile:{' '}
                      <span className="font-plate font-bold text-slate-800 dark:text-slate-200">
                        +91 {cleanPhone || driver.mobile_number}
                      </span>
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 rounded-full bg-[#0F172A] text-[#FFD000] border border-[#FFD000]/60 px-3 py-1 shrink-0 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-amber-200/80">ID:</span>
                    <span className="font-plate text-xs font-extrabold tracking-wider">
                      {permanentId}
                    </span>
                  </div>
                </div>

                {/* High-Contrast IND Plate + Vehicle Type */}
                <div className="flex items-center justify-between gap-2.5 flex-wrap rounded-xl bg-slate-50 dark:bg-[#0D1322] border border-slate-200/80 dark:border-slate-800 p-3">
                  <div className="inline-flex items-stretch rounded-lg overflow-hidden border-2 border-[#0F172A] shadow-xs bg-[#FFD000]">
                    <span className="bg-[#1D4ED8] text-white px-1.5 flex items-center justify-center text-[9px] font-black leading-none select-none">
                      IND
                    </span>
                    <span className="px-2.5 py-1 font-plate text-sm font-black tracking-wider text-[#0F172A] tabular-nums">
                      {driver.vehicle_number}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {isERickshaw ? (
                      <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <CarFront className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span>{driver.vehicle_type}</span>
                  </span>
                </div>

                {/* Seating Capacity & Stand Name */}
                <div className="space-y-2.5 pt-0.5 text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Stand / Chauraha
                      </p>
                      <p className="text-sm font-bold text-[#0F172A] dark:text-white leading-snug">
                        {fullAddressStand}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-[#FFD000] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Seating Capacity
                      </p>
                      <p className="text-sm font-bold text-[#0F172A] dark:text-white leading-snug">
                        {seatingCapacity}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right-Aligned "Details" Toggle Button (Directly Above "Book Ride (Get OTP)") */}
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={onToggleDetails}
                  aria-expanded={isDetailsExpanded}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#0F172A] dark:text-white font-extrabold text-xs shadow-xs active:scale-[0.97] transition-all cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-[#FFD000] shrink-0" />
                  <span>{isDetailsExpanded ? 'Hide Details' : 'Details'}</span>
                  {isDetailsExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  )}
                </button>
              </div>

              {/* Expandable A-to-Z Official / Police Verification Record Sheet */}
              {isDetailsExpanded && (
                <section
                  aria-label="Complete Official Driver Verification Details"
                  className="rounded-2xl bg-white dark:bg-[#111827] border-2 border-[#0F172A]/15 dark:border-[#FFD000]/30 shadow-md overflow-hidden"
                >
                  {/* Top Banner */}
                  <div className="bg-gradient-to-r from-[#0F172A] via-[#162756] to-[#0F172A] px-4 py-3 flex items-center justify-between gap-2 text-white">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="w-4.5 h-4.5 text-[#FFD000] shrink-0" />
                      <h3 className="text-xs sm:text-sm font-extrabold tracking-wide uppercase truncate">
                        Complete Verification Record
                      </h3>
                    </div>
                    {isLoadingDetails && (
                      <Loader2 className="w-4 h-4 animate-spin text-[#FFD000] shrink-0" />
                    )}
                  </div>

                  <div className="p-4 space-y-4">
                    {/* TOP: Large Driver Self Photo + OFFICIALLY VERIFIED KYC Badge */}
                    <div className="flex flex-col items-center text-center space-y-2.5">
                      <div className="relative">
                        <button
                          type="button"
                          disabled={!showSelfPhoto}
                          onClick={() =>
                            showSelfPhoto &&
                            setZoomedPhoto({
                              url: resolvedSelfPhoto,
                              title: `${fullName} — Verified KYC Self Photo`,
                            })
                          }
                          className="w-36 h-44 sm:w-40 sm:h-48 rounded-2xl overflow-hidden border-2 border-emerald-500 shadow-md bg-slate-100 dark:bg-[#090D16] block cursor-pointer"
                        >
                          {showSelfPhoto ? (
                            <img
                              src={resolvedSelfPhoto}
                              alt={`${fullName} Verified KYC Self Photo`}
                              referrerPolicy="no-referrer"
                              onError={() => setSelfPhotoFailed(true)}
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-slate-800 to-slate-900 text-[#FFD000]">
                              <User className="w-10 h-10" />
                              <span className="text-sm font-extrabold tracking-widest">
                                {getInitials(fullName)}
                              </span>
                            </div>
                          )}
                        </button>
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3.5 py-1 text-[11px] font-black tracking-wider uppercase shadow-sm">
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />
                        <span>OFFICIALLY VERIFIED KYC</span>
                      </span>
                    </div>

                    {/* FULL STRUCTURED A-TO-Z VERIFICATION LIST */}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden bg-slate-50/60 dark:bg-[#0D1322]">
                      <div className="grid grid-cols-2 divide-x divide-slate-200/80 dark:divide-slate-800/80">
                        <div className="px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            First Name
                          </p>
                          <p className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white mt-0.5 break-words">
                            {firstName}
                          </p>
                        </div>
                        <div className="px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Last Name
                          </p>
                          <p className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white mt-0.5 break-words">
                            {lastName}
                          </p>
                        </div>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Full Name
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right">
                          {fullName}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Registered Mobile
                        </span>
                        <span className="font-plate text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right tabular-nums">
                          +91 {cleanPhone || driver.mobile_number}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          WhatsApp Number
                        </span>
                        <span className="font-plate text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 text-right tabular-nums">
                          +91 {cleanWhatsapp || driver.mobile_number}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Date of Birth (DOB)
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right">
                          {dobDisplay}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 space-y-0.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Full Address / Village &amp; Stand Name
                        </p>
                        <p className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white leading-snug">
                          {fullAddressStand}
                        </p>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Vehicle Number
                        </span>
                        <span className="inline-flex items-stretch rounded-md overflow-hidden border border-[#0F172A] bg-[#FFD000]">
                          <span className="bg-[#1D4ED8] text-white px-1 flex items-center text-[8px] font-black leading-none">
                            IND
                          </span>
                          <span className="px-2 py-0.5 font-plate text-xs font-black tracking-wider text-[#0F172A]">
                            {driver.vehicle_number}
                          </span>
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Vehicle Type
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right">
                          {driver.vehicle_type}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Seating Capacity
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right">
                          {seatingCapacity}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Driver Partner ID
                        </span>
                        <span className="font-plate text-xs sm:text-sm font-black text-blue-700 dark:text-[#FFD000] text-right">
                          {permanentId}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Approved By
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 text-right">
                          {approvedBy}
                        </span>
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                          Registration / Joining Date
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0F172A] dark:text-white text-right">
                          {joiningDate}
                        </span>
                      </div>
                    </div>

                    {/* BOTTOM: Full-Width Vehicle (Gaadi) Photo for On-Spot Visual Match */}
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Verified Vehicle (Gaadi) Photo
                      </p>
                      <button
                        type="button"
                        disabled={!resolvedVehiclePhoto}
                        onClick={() =>
                          resolvedVehiclePhoto &&
                          setZoomedPhoto({
                            url: resolvedVehiclePhoto,
                            title: `${fullName} — Verified Vehicle (${driver.vehicle_number})`,
                          })
                        }
                        className="w-full aspect-[16/10] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 relative cursor-pointer block"
                      >
                        <VehicleImage
                          src={resolvedVehiclePhoto}
                          alt={`${fullName} Verified Vehicle (${driver.vehicle_number})`}
                          vehicleType={driver.vehicle_type}
                        />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* Direct Action Buttons: Book Ride (Get OTP) | Call Driver | WhatsApp */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onBookRide(driver)}
                  className="w-full h-12 rounded-2xl bg-[#FFD000] hover:bg-yellow-300 active:scale-[0.98] text-[#0F172A] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                >
                  <CalendarCheck className="w-5 h-5 shrink-0" />
                  <span>Book Ride (Get OTP)</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={buildCallUrl(driver.mobile_number)}
                    className="h-12 rounded-2xl bg-white hover:bg-blue-50 dark:bg-[#111827] dark:hover:bg-blue-950/40 active:scale-[0.98] border-2 border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-extrabold text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <PhoneCall className="w-4 h-4 shrink-0" />
                    <span>Call Driver</span>
                  </a>

                  <a
                    href={buildWhatsAppUrl(driver.whatsapp_number || driver.mobile_number)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-12 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
                  >
                    <WhatsAppIcon className="w-4 h-4 text-white shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Tap-to-Zoom Photo Lightbox */}
      {zoomedPhoto && (
        <div
          className="fixed inset-0 z-[80] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setZoomedPhoto(null)}
        >
          <div className="w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <p className="text-sm font-bold truncate pr-4">{zoomedPhoto.title}</p>
              <button
                type="button"
                onClick={() => setZoomedPhoto(null)}
                aria-label="Close photo preview"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomedPhoto.url}
              alt={zoomedPhoto.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[78vh] object-contain rounded-2xl bg-slate-900"
            />
          </div>
        </div>
      )}
    </div>
  );
};
