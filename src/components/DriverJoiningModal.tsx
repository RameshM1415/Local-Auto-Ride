import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  CarFront,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { DRIVER_APPLICATIONS_TABLE, DRIVERS_TABLE } from '../lib/supabase';
import {
  clearPendingApplicationPhone,
  fetchApplicationStatusByPhone,
  getApplicationFullName,
  getDefaultPinForMobile,
  getPendingApplicationPhone,
  setPendingApplicationPhone,
  submitDriverApplication,
} from '../services/driverApplicationService';
import {
  formatVehicleNumber,
  sanitizeMobileNumber,
  uploadVehiclePhoto,
} from '../services/driverService';
import { subscribeToRealtimeTables } from '../services/realtimeSyncService';
import type { DriverApplication, VehicleType } from '../types/driver';

interface DriverJoiningModalProps {
  isOpen: boolean;
  allowRegistration?: boolean;
  onClose: () => void;
  onGoToDriverLogin: (prefillPhone?: string) => void;
}

type JoiningTab = 'apply' | 'status';

export const DriverJoiningModal: React.FC<DriverJoiningModalProps> = ({
  isOpen,
  allowRegistration = true,
  onClose,
  onGoToDriverLogin,
}) => {
  const [activeTab, setActiveTab] = useState<JoiningTab>('apply');

  // Application form fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('E-Rickshaw (Toto)');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [standArea, setStandArea] = useState('');
  const [selfPhotoFile, setSelfPhotoFile] = useState<File | null>(null);
  const [selfPhotoPreview, setSelfPhotoPreview] = useState('');
  const [vehiclePhotoFile, setVehiclePhotoFile] = useState<File | null>(null);
  const [vehiclePhotoPreview, setVehiclePhotoPreview] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [cloudNotice, setCloudNotice] = useState('');

  // Status check & locked Request Wait state
  const [statusLookupPhone, setStatusLookupPhone] = useState('');
  const [currentApplication, setCurrentApplication] = useState<DriverApplication | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');

  // Auto-load saved pending application when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    setStatusError('');
    setCloudNotice('');

    const savedPhone = getPendingApplicationPhone();
    if (!savedPhone) {
      setCurrentApplication(null);
      setActiveTab('apply');
      return;
    }

    setStatusLookupPhone(savedPhone);
    let cancelled = false;
    setIsCheckingStatus(true);

    fetchApplicationStatusByPhone(savedPhone)
      .then((app) => {
        if (cancelled) return;
        if (app) {
          setCurrentApplication(app);
          setActiveTab('status');
        } else {
          setCurrentApplication(null);
          setActiveTab('apply');
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Real-time live approval sync: immediately unlocks Approved status + PIN when Admin/Agent approves
  useEffect(() => {
    if (!isOpen) return;
    const trackedPhone = sanitizeMobileNumber(
      currentApplication?.phone || currentApplication?.mobile_number || statusLookupPhone,
    );
    if (trackedPhone.length !== 10) return;

    let active = true;
    const refreshStatus = async () => {
      try {
        const latest = await fetchApplicationStatusByPhone(trackedPhone);
        if (active && latest) {
          setCurrentApplication(latest);
        }
      } catch {
        // Keep current status on transient error
      }
    };

    const unsubscribe = subscribeToRealtimeTables({
      channelName: `lar-driver-approval-${trackedPhone}`,
      tables: [DRIVER_APPLICATIONS_TABLE, DRIVERS_TABLE],
      onTableChange: () => {
        void refreshStatus();
      },
      onFallbackPoll: () => {
        void refreshStatus();
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [isOpen, statusLookupPhone, currentApplication?.phone, currentApplication?.mobile_number]);

  if (!isOpen) return null;

  const handlePhotoChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'self' | 'vehicle',
  ) => {
    setFormError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Kripya sirf valid photo file (JPG/PNG) chunein.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    if (kind === 'self') {
      setSelfPhotoFile(file);
      setSelfPhotoPreview(previewUrl);
    } else {
      setVehiclePhotoFile(file);
      setVehiclePhotoPreview(previewUrl);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCloudNotice('');

    if (!allowRegistration) {
      setFormError(
        'New driver self-registration is currently paused by the Owner Admin. Please check back later or contact a local Field Agent.',
      );
      return;
    }

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanPhone = sanitizeMobileNumber(mobileNumber);
    const cleanPlate = formatVehicleNumber(vehicleNumber);
    const cleanStand = standArea.trim();
    const cleanEmail = email.trim();

    if (cleanFirst.length < 2) {
      setFormError('Kripya apna First Name daalein.');
      return;
    }
    if (!dob) {
      setFormError('Kripya apni Date of Birth chunein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setFormError('Kripya 10 digit ka Registered Mobile Number daalein.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Kripya sahi Gmail / Email ID daalein ya khali chhodein.');
      return;
    }
    if (cleanPlate.length < 4) {
      setFormError('Kripya apni gaadi ka sahi Vehicle Number daalein (jaise UP 65 CT 4821).');
      return;
    }
    if (cleanStand.length < 3) {
      setFormError('Kripya apna Nazdiki Chauraha / Stand naam daalein.');
      return;
    }
    if (!selfPhotoFile) {
      setFormError('Fraud protection ke liye aapka Self Photo (Selfie) upload karna zaroori hai.');
      return;
    }
    if (!vehiclePhotoFile) {
      setFormError('Kripya apni Gaadi (Auto / E-Rickshaw) ka saaf photo upload karein.');
      return;
    }

    setIsSubmitting(true);
    try {
      const [selfPhotoUrl, vehiclePhotoUrl] = await Promise.all([
        uploadVehiclePhoto(selfPhotoFile),
        uploadVehiclePhoto(vehiclePhotoFile),
      ]);

      let capturedLat: number | null = null;
      let capturedLng: number | null = null;
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        await new Promise<void>((resolve) => {
          try {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                if (
                  Number.isFinite(pos.coords.latitude) &&
                  Number.isFinite(pos.coords.longitude)
                ) {
                  capturedLat = pos.coords.latitude;
                  capturedLng = pos.coords.longitude;
                }
                resolve();
              },
              () => resolve(),
              { enableHighAccuracy: false, timeout: 2500, maximumAge: 60000 },
            );
          } catch {
            resolve();
          }
        });
      }

      const { application, cloudWarning } = await submitDriverApplication({
        first_name: cleanFirst,
        last_name: cleanLast || undefined,
        dob,
        mobile_number: cleanPhone,
        whatsapp_phone: cleanPhone,
        email: cleanEmail || undefined,
        vehicle_type: vehicleType,
        vehicle_number: cleanPlate,
        seating_capacity:
          vehicleType === 'Auto Rickshaw'
            ? '3 Seater • Reserve & Local'
            : '4 Seater • Reserve & Local',
        stand_area: cleanStand,
        lat: capturedLat,
        lng: capturedLng,
        self_photo_url: selfPhotoUrl,
        vehicle_photo_url: vehiclePhotoUrl,
      });

      if (cloudWarning) {
        setCloudNotice(cloudWarning);
      }

      setCurrentApplication(application);
      setStatusLookupPhone(cleanPhone);
      setActiveTab('status');

      // Reset form inputs cleanly
      setFirstName('');
      setLastName('');
      setDob('');
      setMobileNumber('');
      setEmail('');
      setVehicleNumber('');
      setStandArea('');
      setSelfPhotoFile(null);
      setSelfPhotoPreview('');
      setVehiclePhotoFile(null);
      setVehiclePhotoPreview('');
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Application submit karne mein dikkat aayi. Kripya dubara koshish karein.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckStatus = async (e?: React.FormEvent, explicitPhone?: string) => {
    if (e) e.preventDefault();
    setStatusError('');
    const targetPhone = sanitizeMobileNumber(explicitPhone ?? statusLookupPhone);

    if (targetPhone.length !== 10) {
      setStatusError('Kripya 10 digit ka Registered Mobile Number daalein.');
      return;
    }

    setIsCheckingStatus(true);
    try {
      const found = await fetchApplicationStatusByPhone(targetPhone);
      if (!found) {
        setCurrentApplication(null);
        setStatusError(
          'Is mobile number se koi Driver Joining application nahi mili. Nayi application bharne ke liye Apply tab par jayein.',
        );
        return;
      }
      setPendingApplicationPhone(targetPhone);
      setCurrentApplication(found);
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleStartFreshApplication = () => {
    clearPendingApplicationPhone();
    setCurrentApplication(null);
    setStatusError('');
    setActiveTab('apply');
  };

  const formatDob = (rawDob: string) => {
    if (!rawDob) return '';
    try {
      const parsed = new Date(rawDob);
      if (Number.isNaN(parsed.getTime())) return rawDob;
      return parsed.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return rawDob;
    }
  };

  const isLockedPending = currentApplication?.status === 'pending';
  const isApproved = currentApplication?.status === 'approved';
  const isRejected = currentApplication?.status === 'rejected';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="New Driver Joining Application"
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-[#FFD000] text-[#0F172A] shadow-sm px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to Settings"
              className="w-9 h-9 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.4]" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A] truncate">
                New Driver Joining
              </h2>
              <p className="text-xs font-semibold text-[#0F172A]/80 truncate">
                Verified Auto &amp; E-Rickshaw Driver Registration
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration screen"
            className="w-9 h-9 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[2.4]" />
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-xl mx-auto space-y-4 pb-12">
          {/* 2-Tab Switcher: Apply Form vs Check Approval Status */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab('apply')}
              className={`h-10 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'apply'
                  ? 'bg-[#FACC15] text-[#0F172A] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>{isLockedPending ? 'My Request' : 'Apply Now'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('status')}
              className={`h-10 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'status'
                  ? 'bg-[#FACC15] text-[#0F172A] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Check Status</span>
            </button>
          </div>

          {cloudNotice && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              {cloudNotice}
            </div>
          )}

          {/* ================================================================ */}
          {/* STATUS LOOKUP BAR (Shown in Check Status tab)                    */}
          {/* ================================================================ */}
          {activeTab === 'status' && (
            <form
              onSubmit={(e) => {
                void handleCheckStatus(e);
              }}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-4 space-y-3"
            >
              <label className="block text-xs font-bold text-[#0F172A] dark:text-white">
                Enter Registered Mobile Number to Check Approval Status
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={statusLookupPhone}
                    onChange={(e) => {
                      setStatusLookupPhone(sanitizeMobileNumber(e.target.value));
                      if (statusError) setStatusError('');
                    }}
                    placeholder="10 digit mobile number"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-11 pr-3 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isCheckingStatus}
                  className="h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                >
                  {isCheckingStatus ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Check</span>
                </button>
              </div>
              {statusError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusError}</span>
                </div>
              )}
            </form>
          )}

          {/* ================================================================ */}
          {/* LOCKED REQUEST WAIT / APPROVED / REJECTED STATUS CARD            */}
          {/* ================================================================ */}
          {currentApplication && (activeTab === 'status' || isLockedPending) ? (
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm overflow-hidden">
              {/* Top Status Banner */}
              <div
                className={`px-5 py-4 flex items-center justify-between gap-3 ${
                  isApproved
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-b border-emerald-200 dark:border-emerald-500/30'
                    : isRejected
                      ? 'bg-red-50 dark:bg-red-500/15 border-b border-red-200 dark:border-red-500/30'
                      : 'bg-amber-50 dark:bg-amber-500/15 border-b border-amber-200 dark:border-amber-500/30'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                      isApproved
                        ? 'bg-[#16A34A] text-white'
                        : isRejected
                          ? 'bg-red-600 text-white'
                          : 'bg-[#FACC15] text-[#0F172A]'
                    }`}
                  >
                    {isApproved ? (
                      <CheckCircle2 className="w-6 h-6" />
                    ) : isRejected ? (
                      <XCircle className="w-6 h-6" />
                    ) : (
                      <Clock className="w-6 h-6" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3
                      className={`text-sm sm:text-base font-extrabold leading-snug ${
                        isApproved
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : isRejected
                            ? 'text-red-900 dark:text-red-200'
                            : 'text-amber-950 dark:text-amber-200'
                      }`}
                    >
                      {isApproved
                        ? 'Approved — Ready for Driver Login'
                        : isRejected
                          ? 'Application Rejected'
                          : 'Request Wait (Approval Pending)'}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {isApproved
                        ? 'Your verification is complete and your profile is now live.'
                        : isRejected
                          ? 'Your request was rejected during verification. Please re-apply with clear photos.'
                          : 'Our Admin or Field Agent will verify via call or WhatsApp video call to approve.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Submitted Details */}
              <div className="p-5 space-y-4">
                {/* Side-by-side Submitted Photos */}
                {(currentApplication.self_photo_url || currentApplication.vehicle_photo_url) && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Self Photo (Selfie)
                      </span>
                      <div className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800">
                        {currentApplication.self_photo_url ? (
                          <img
                            src={currentApplication.self_photo_url}
                            alt="Applicant Selfie"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                            No Photo
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Gaadi (Vehicle) Photo
                      </span>
                      <div className="aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800">
                        {currentApplication.vehicle_photo_url ? (
                          <img
                            src={currentApplication.vehicle_photo_url}
                            alt="Applicant Vehicle"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                            No Photo
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Applicant Metadata Summary */}
                <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Driver Name</span>
                    <span className="font-bold text-[#0F172A] dark:text-white text-right">
                      {getApplicationFullName(currentApplication)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Mobile Number</span>
                    <span className="font-plate font-bold text-[#0F172A] dark:text-white">
                      +91 {currentApplication.mobile_number}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Date of Birth</span>
                    <span className="font-semibold text-[#0F172A] dark:text-slate-200">
                      {formatDob(currentApplication.dob)}
                    </span>
                  </div>
                  {currentApplication.email && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Email</span>
                      <span className="font-semibold text-[#0F172A] dark:text-slate-200 truncate max-w-[60%]">
                        {currentApplication.email}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Vehicle</span>
                    <span className="font-bold text-[#0F172A] dark:text-white text-right">
                      {currentApplication.vehicle_type} ·{' '}
                      <span className="font-plate">{currentApplication.vehicle_number}</span>
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Chauraha / Stand</span>
                    <span className="font-semibold text-[#0F172A] dark:text-slate-200 text-right">
                      {currentApplication.stand_area}
                    </span>
                  </div>
                </div>

                {/* Locked Button / Next Action */}
                {isApproved ? (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <KeyRound className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          Your 4-Digit Driver Login PIN:
                        </span>
                      </div>
                      <span className="font-plate text-base font-extrabold tracking-widest px-3 py-1 rounded-lg bg-white dark:bg-[#090D16] text-[#16A34A] dark:text-[#FACC15] border border-emerald-200 dark:border-emerald-500/30">
                        {currentApplication.assigned_pin ||
                          getDefaultPinForMobile(currentApplication.mobile_number)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onGoToDriverLogin(currentApplication.mobile_number)}
                      className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                    >
                      <LogIn className="w-4 h-4 stroke-[2.4]" />
                      <span>Driver Login</span>
                    </button>
                  </div>
                ) : isLockedPending ? (
                  <div className="space-y-2.5">
                    <div
                      aria-disabled="true"
                      className="w-full h-12 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-200 font-extrabold text-sm flex items-center justify-center gap-2 select-none"
                    >
                      <span>Request Wait (Approval Pending)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isCheckingStatus}
                        onClick={() => {
                          void handleCheckStatus(undefined, currentApplication.mobile_number);
                        }}
                        className="h-10 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 text-[#0F172A] dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                        <span>Refresh Status</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStartFreshApplication}
                        className="h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Apply Another</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartFreshApplication}
                    className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 stroke-[2.4]" />
                    <span>Apply Again</span>
                  </button>
                )}
              </div>
            </div>
          ) : activeTab === 'apply' ? (
            !allowRegistration ? (
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-amber-300 dark:border-amber-500/40 shadow-sm p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-[#FACC15] mx-auto flex items-center justify-center">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                  New Driver Registration Paused
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                  Self-registration for new drivers is temporarily turned off by the Owner Admin.
                  If you have already applied, you can still track your approval status below.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('status')}
                  className="h-11 px-5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Check Existing Application Status</span>
                </button>
              </div>
            ) : (
            /* ================================================================ */
            /* NEW DRIVER JOINING REGISTRATION FORM                             */
            /* ================================================================ */
            <form
              onSubmit={handleSubmitApplication}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-5 space-y-4"
            >
              <div className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                    Driver Joining Form (100% Free)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Apni sahi jankari, Selfie aur Gaadi ki photo upload karein. Live verification
                    ke baad aapka account turant chalu ho jayega.
                  </p>
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* First Name (Required) + Last Name (Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    First Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Jaise: Ramesh"
                      className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-3 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Last Name <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Jaise: Yadav"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>

              {/* Date of Birth (Required) + Registered Mobile Number (Required) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Date of Birth *
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      required
                      max={new Date().toISOString().split('T')[0]}
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-3 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Registered Mobile Number *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(sanitizeMobileNumber(e.target.value))}
                      placeholder="10 digit phone"
                      className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-3 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>
              </div>

              {/* Gmail / Email ID (Optional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Gmail / Email ID <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-3 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>

              {/* Vehicle Type Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Vehicle Type *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['E-Rickshaw (Toto)', 'Auto Rickshaw'] as VehicleType[]).map((type) => {
                    const selected = vehicleType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setVehicleType(type)}
                        className={`h-11 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#FACC15] border-[#FACC15] text-[#0F172A] shadow-xs'
                            : 'bg-[#F4F7FB] dark:bg-[#090D16] border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <CarFront className="w-4 h-4 shrink-0" />
                        <span className="truncate">{type}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Vehicle Number + Nazdiki Chauraha / Stand */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Vehicle Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="UP 65 CT 4821"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate uppercase text-[#0F172A] dark:text-white placeholder:font-sans placeholder:normal-case focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nazdiki Chauraha / Stand *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={standArea}
                      onChange={(e) => setStandArea(e.target.value)}
                      placeholder="Station Chauraha / Gaon"
                      className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-3 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>
              </div>

              {/* Dual Fraud-Proof Photo Uploads: Self Photo (Selfie) + Gaadi Photo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {/* Self Photo (Selfie) */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Self Photo (Selfie) *
                  </label>
                  <label className="block relative aspect-[4/3] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-[#FACC15] bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden cursor-pointer transition-colors">
                    {selfPhotoPreview ? (
                      <>
                        <img
                          src={selfPhotoPreview}
                          alt="Selfie Preview"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-bold">
                          Change Selfie
                        </span>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center gap-1.5">
                        <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                          <Camera className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                          Upload Self Photo
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Face must be clearly visible
                        </span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handlePhotoChange(e, 'self')}
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* Vehicle Photo */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Vehicle Photo *
                  </label>
                  <label className="block relative aspect-[4/3] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-[#FACC15] bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden cursor-pointer transition-colors">
                    {vehiclePhotoPreview ? (
                      <>
                        <img
                          src={vehiclePhotoPreview}
                          alt="Vehicle Preview"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-bold">
                          Change Photo
                        </span>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center gap-1.5">
                        <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-[#FACC15]/15 text-amber-600 dark:text-[#FACC15] flex items-center justify-center">
                          <CarFront className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                          Upload Vehicle Photo
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Number plate must be clearly visible
                        </span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handlePhotoChange(e, 'vehicle')}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {/* Apply Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-13 rounded-2xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 active:scale-[0.99] text-[#0F172A] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Uploading Photos &amp; Applying...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-5 h-5 stroke-[2.3]" />
                    <span>Apply</span>
                  </>
                )}
              </button>
            </form>
            )
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-6 text-center space-y-2">
              <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                Apna 10-digit Registered Mobile Number daalein
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upar diye gaye box mein number daal kar Check par click karein aur apni application
                ka live status dekhein.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
