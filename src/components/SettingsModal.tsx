import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  authenticateDriverFromList,
  getPhotoLockStatus,
  PHOTO_LOCK_DAYS,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  updateDriver,
  uploadVehiclePhoto,
} from '../services/driverService';
import type { Driver } from '../types/driver';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';

const DRIVER_SESSION_STORAGE_KEY = 'local_auto_ride_driver_session_id';

// Replace with your real 12-digit support number (including 91 country code)
const SUPPORT_PHONE = '91XXXXXXXXXX';

interface SettingsModalProps {
  isOpen: boolean;
  drivers: Driver[];
  onClose: () => void;
  onDriverUpdated: (updated: Driver) => void;
  onClearCacheAndReload: () => Promise<void>;
  onOpenFullPrivacy?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  drivers,
  onClose,
  onDriverUpdated,
  onClearCacheAndReload,
  onOpenFullPrivacy,
}) => {
  // Driver Portal login state
  const [loggedInDriverId, setLoggedInDriverId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(DRIVER_SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Logged-in driver profile editor state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editStand, setEditStand] = useState('');
  const [editAvailable, setEditAvailable] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Vehicle photo update state (with strict 90-day lock)
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoSuccess, setPhotoSuccess] = useState('');

  // App Info & Support state
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [cacheMessage, setCacheMessage] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [isPrivacyExpanded, setIsPrivacyExpanded] = useState(false);

  const activeDriver = loggedInDriverId
    ? drivers.find((d) => d.id === loggedInDriverId && d.is_approved) ?? null
    : null;

  // Sync editor fields when logged-in driver changes or modal opens
  useEffect(() => {
    if (!activeDriver) return;
    setEditName(activeDriver.driver_name);
    setEditPhone(activeDriver.mobile_number);
    setEditWhatsapp(activeDriver.whatsapp_number || '');
    setEditStand(activeDriver.stand_area);
    setEditAvailable(activeDriver.is_available);
  }, [activeDriver, isOpen]);

  // Clear stale session if driver was deleted or unapproved
  useEffect(() => {
    if (loggedInDriverId && drivers.length > 0 && !activeDriver) {
      setLoggedInDriverId(null);
      try {
        window.localStorage.removeItem(DRIVER_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }, [loggedInDriverId, drivers, activeDriver]);

  if (!isOpen) return null;

  const photoLock = activeDriver
    ? getPhotoLockStatus(activeDriver.photo_updated_at)
    : getPhotoLockStatus(null);

  const handleDriverLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setProfileSuccess('');
    setPhotoSuccess('');

    const { driver, error } = authenticateDriverFromList(drivers, loginPhone, loginPin);
    if (!driver) {
      setLoginError(error);
      return;
    }

    setLoggedInDriverId(driver.id);
    try {
      window.localStorage.setItem(DRIVER_SESSION_STORAGE_KEY, driver.id);
    } catch {
      // Ignore storage errors
    }
    setLoginPin('');
  };

  const handleDriverLogout = () => {
    setLoggedInDriverId(null);
    setSelectedPhotoFile(null);
    setSelectedPhotoPreview('');
    setProfileError('');
    setProfileSuccess('');
    setPhotoError('');
    setPhotoSuccess('');
    try {
      window.localStorage.removeItem(DRIVER_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleQuickToggleAvailability = async () => {
    if (!activeDriver || isTogglingStatus) return;
    setIsTogglingStatus(true);
    setProfileError('');
    setProfileSuccess('');
    const nextStatus = !editAvailable;
    setEditAvailable(nextStatus);

    try {
      const updated = await updateDriver(activeDriver.id, { is_available: nextStatus });
      if (updated) {
        onDriverUpdated(updated);
        setProfileSuccess(
          nextStatus
            ? 'Aapka status ab "Available" live ho gaya hai!'
            : 'Aapka status ab "Busy" set ho gaya hai.',
        );
      } else {
        setEditAvailable(!nextStatus);
        setProfileError('Status update karne me dikkat aayi. Dubara try karein.');
      }
    } catch {
      setEditAvailable(!nextStatus);
      setProfileError('Status update karne me dikkat aayi. Dubara try karein.');
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDriver) return;
    setProfileError('');
    setProfileSuccess('');

    const cleanName = editName.trim();
    const cleanPhone = sanitizeMobileNumber(editPhone);
    const cleanWa = editWhatsapp.trim() ? sanitizeMobileNumber(editWhatsapp) : '';
    const cleanStand = editStand.trim();

    if (cleanName.length < 2) {
      setProfileError('Kripya driver ka sahi naam daalein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setProfileError('Calling Phone Number 10 digit ka hona chahiye.');
      return;
    }
    if (editWhatsapp.trim() !== '' && cleanWa.length !== 10) {
      setProfileError('WhatsApp Number 10 digit ka daalein, ya khali chhodein (Calling number use hoga).');
      return;
    }
    if (cleanStand.length < 3) {
      setProfileError('Kripya apna Nazdiki Chauraha / Stand & Gaon naam daalein.');
      return;
    }

    setIsSavingProfile(true);
    try {
      const updated = await updateDriver(activeDriver.id, {
        driver_name: cleanName,
        mobile_number: cleanPhone,
        whatsapp_number: cleanWa.length === 10 ? cleanWa : null,
        stand_area: cleanStand,
        is_available: editAvailable,
      });

      if (updated) {
        onDriverUpdated(updated);
        setProfileSuccess('Aapki profile details safaltapoorvak update ho gayi hain!');
      } else {
        setProfileError('Details save nahi ho payi. Kripya dubara koshish karein.');
      }
    } catch {
      setProfileError('Details save nahi ho payi. Internet check karke dubara try karein.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError('');
    setPhotoSuccess('');
    if (photoLock.isLocked) return;

    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Kripya sirf photo file (JPG/PNG) chunein.');
      return;
    }
    setSelectedPhotoFile(file);
    setSelectedPhotoPreview(URL.createObjectURL(file));
  };

  const handleSaveVehiclePhoto = async () => {
    if (!activeDriver || !selectedPhotoFile || photoLock.isLocked) return;
    setPhotoError('');
    setPhotoSuccess('');
    setIsUploadingPhoto(true);

    try {
      const uploadedUrl = await uploadVehiclePhoto(selectedPhotoFile);
      const updatedTimestamp = new Date().toISOString();
      const updated = await updateDriver(activeDriver.id, {
        photo_url: uploadedUrl,
        photo_updated_at: updatedTimestamp,
      });

      if (updated) {
        onDriverUpdated(updated);
        setSelectedPhotoFile(null);
        setSelectedPhotoPreview('');
        const nextLock = getPhotoLockStatus(updatedTimestamp);
        setPhotoSuccess(
          `Vehicle photo update ho gayi! Anti-fraud security ke liye ab agla photo change ${nextLock.unlockDateFormatted} ko unlock hoga.`,
        );
      } else {
        setPhotoError('Photo save karne me samasya aayi. Dubara koshish karein.');
      }
    } catch {
      setPhotoError('Photo upload fail ho gaya. Kripya internet check karein.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleClearCache = async () => {
    setIsClearingCache(true);
    setCacheMessage('');
    try {
      await onClearCacheAndReload();
      setCacheMessage('App cache clear ho gaya aur fresh driver list reload ho gayi!');
    } catch {
      setCacheMessage('Cache clear karne me dikkat aayi. Dubara try karein.');
    } finally {
      setIsClearingCache(false);
    }
  };

  const shareText =
    'Local Auto Ride — Apne area ke E-Rickshaw (Toto) aur Auto Rickshaw drivers ko direct Call ya WhatsApp karein, bina road par wait kiye!';
  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const whatsappShareHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
  const supportWhatsAppHref = `https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(
    'Namaste Local Auto Ride Support, mujhe app ke baare me madad chahiye.',
  )}`;

  const handleShareApp = async () => {
    setShareMessage('');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Local Auto Ride',
          text: shareText,
          url: shareUrl,
        });
        setShareMessage('App link share karne ke liye dhanyavaad!');
        return;
      } catch {
        // User cancelled share sheet or browser blocked native share
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
      setShareMessage('App link copy ho gaya! Ab WhatsApp par paste karke share karein.');
    } catch {
      setShareMessage('Neeche diye WhatsApp Share button se seedha doston ko bhejein.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Settings & Driver Portal"
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                Settings &amp; Driver Portal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Driver Login, Profile Update, Support &amp; Safety
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-3xl mx-auto space-y-6 pb-12">
          {/* ===================================================== */}
          {/* SECTION 1: AUTO / E-RICKSHAW DRIVER PORTAL            */}
          {/* ===================================================== */}
          <section
            aria-label="Driver Portal"
            className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-300/70 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                    Auto / E-Rickshaw Driver Portal
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {activeDriver
                      ? 'Apni details, chauraha, WhatsApp aur live status update karein'
                      : 'Verified drivers apna Phone Number aur 4-Digit PIN daalkar login karein'}
                  </p>
                </div>
              </div>

              {activeDriver && (
                <button
                  type="button"
                  onClick={handleDriverLogout}
                  className="min-h-[38px] px-3 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              )}
            </div>

            {!activeDriver ? (
              /* Driver Login Form */
              <form onSubmit={handleDriverLogin} className="p-5 space-y-4">
                {loginError && (
                  <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Registered Mobile Number *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500 dark:text-slate-400 select-none">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={loginPhone}
                        onChange={(e) => setLoginPhone(sanitizeMobileNumber(e.target.value))}
                        placeholder="98XXXXXXXX"
                        className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-12 pr-4 text-sm font-plate text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      4-Digit Driver PIN *
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={loginPin}
                        onChange={(e) => setLoginPin(sanitizeDriverPin(e.target.value))}
                        placeholder="••••"
                        className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 pr-11 text-sm font-plate tracking-[0.25em] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Driver Login Karein</span>
                </button>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Note: Agar aapko apna 4-digit Driver PIN nahi pata hai, toh neeche App Support
                  se Admin se sampark karein.
                </p>
              </form>
            ) : (
              /* Logged-In Driver Profile Editor */
              <div className="p-5 space-y-6">
                {/* Verified Driver Identity & 1-Tap Availability Bar */}
                <div className="rounded-2xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-plate text-xs font-extrabold px-2.5 py-0.5 rounded bg-[#FACC15] text-[#090D16]">
                        {activeDriver.vehicle_number}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {activeDriver.vehicle_type}
                      </span>
                    </div>
                    <p className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {activeDriver.driver_name}
                    </p>
                  </div>

                  {/* Live Availability Toggle */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Live Status:
                    </span>
                    <button
                      type="button"
                      disabled={isTogglingStatus}
                      onClick={handleQuickToggleAvailability}
                      className={`min-h-[42px] px-4 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                        editAvailable
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-[#090D16]'
                          : 'bg-red-500 hover:bg-red-400 text-white'
                      }`}
                    >
                      {isTogglingStatus ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            editAvailable ? 'bg-[#090D16]' : 'bg-white'
                          }`}
                        />
                      )}
                      <span>{editAvailable ? 'Available Now' : 'Busy / Off Duty'}</span>
                    </button>
                  </div>
                </div>

                {/* Editable Profile Fields (NEVER LOCKED) */}
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Driver Profile Details (Kabhi Bhi Update Karein)
                    </h4>
                  </div>

                  {profileError && (
                    <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{profileError}</span>
                    </div>
                  )}

                  {profileSuccess && (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{profileSuccess}</span>
                    </div>
                  )}

                  {/* Driver Name */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Driver Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Apna poora naam likhein"
                        className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-10 pr-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  {/* Calling Phone & WhatsApp Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Calling Phone Number *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500 dark:text-slate-400 select-none">
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          required
                          value={editPhone}
                          onChange={(e) => setEditPhone(sanitizeMobileNumber(e.target.value))}
                          placeholder="10 digit calling number"
                          className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-12 pr-4 text-sm font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        WhatsApp Number (Optional)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500 dark:text-slate-400 select-none">
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={editWhatsapp}
                          onChange={(e) => setEditWhatsapp(sanitizeMobileNumber(e.target.value))}
                          placeholder="Khali = Calling number"
                          className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-12 pr-4 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Agar alag WhatsApp number hai toh daalein, warna Calling number use hoga.
                      </p>
                    </div>
                  </div>

                  {/* Nazdiki Chauraha / Stand & Gaon Name */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nazdiki Chauraha / Stand &amp; Gaon Name *
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-amber-600 dark:text-[#FACC15] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={editStand}
                        onChange={(e) => setEditStand(e.target.value)}
                        placeholder="e.g. Station Chauraha · Bus Stand & Rampur Gaon"
                        className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-10 pr-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                  >
                    {isSavingProfile ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save Profile Changes</span>
                      </>
                    )}
                  </button>
                </form>

                {/* =================================================== */}
                {/* VEHICLE PHOTO UPDATE WITH STRICT 90-DAY LOCK        */}
                {/* =================================================== */}
                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <Camera className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                        <span>Auto / E-Rickshaw Photo</span>
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Anti-fraud safety rule: Vehicle photo har {PHOTO_LOCK_DAYS} din (3 mahine) me ek baar badal sakte hain.
                      </p>
                    </div>

                    {photoLock.isLocked ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-300 dark:border-[#FACC15]/35 text-amber-800 dark:text-[#FACC15] text-xs font-bold">
                        <Lock className="w-3.5 h-3.5" />
                        Locked ({photoLock.daysRemaining}d left)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                        <Check className="w-3.5 h-3.5" />
                        Update Unlocked
                      </span>
                    )}
                  </div>

                  {photoError && (
                    <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{photoError}</span>
                    </div>
                  )}

                  {photoSuccess && (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{photoSuccess}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800">
                      <VehicleImage
                        src={selectedPhotoPreview || activeDriver.photo_url}
                        alt={activeDriver.driver_name}
                        vehicleType={activeDriver.vehicle_type}
                      />
                    </div>

                    {photoLock.isLocked ? (
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-amber-800 dark:text-[#FACC15]">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span className="text-sm font-extrabold">
                            Photo Update Locked (90-Day Rule)
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          Aapki vehicle photo haal hi me update hui hai. Agli baar aap photo{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {photoLock.unlockDateFormatted}
                          </strong>{' '}
                          ko change kar sakenge ({photoLock.daysRemaining} din baaki hain).
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Aap apna Naam, Phone, WhatsApp, Chauraha/Stand aur Live Status upar se
                          kabhi bhi badal sakte hain.
                        </p>
                        <button
                          type="button"
                          disabled
                          className="w-full h-11 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                        >
                          <Lock className="w-4 h-4" />
                          <span>Photo Locked till {photoLock.unlockDateFormatted}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] hover:border-amber-500 dark:hover:border-[#FACC15]/60 p-4 text-center cursor-pointer transition-colors">
                          <Camera className="w-6 h-6 text-amber-600 dark:text-[#FACC15]" />
                          <span className="mt-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                            {selectedPhotoFile ? 'Change Selected Photo' : 'Nayi Auto / Toto Photo Chunein'}
                          </span>
                          <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Saaf photo upload karein (Number plate dikhna chahiye)
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoFileChange}
                            className="sr-only"
                          />
                        </label>

                        <button
                          type="button"
                          disabled={!selectedPhotoFile || isUploadingPhoto}
                          onClick={handleSaveVehiclePhoto}
                          className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-[#090D16] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          {isUploadingPhoto ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Uploading Photo...</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-4 h-4" />
                              <span>Update Vehicle Photo</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ===================================================== */}
          {/* SECTION 2: APP INFORMATION & SUPPORT                  */}
          {/* ===================================================== */}
          <section aria-label="App Information and Support" className="space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              App Information &amp; Support
            </h3>

            {/* 1. App Support Card */}
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Headphones className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    App Support &amp; Helpdesk
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Driver registration, PIN help, ya kisi bhi complaint ke liye seedha humse Call
                    ya WhatsApp par sampark karein.
                  </p>
                  <p className="mt-1.5 text-xs font-plate font-bold text-slate-700 dark:text-slate-300">
                    Helpline: +{SUPPORT_PHONE}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href={`tel:+${SUPPORT_PHONE}`}
                  className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#090D16] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all"
                >
                  <Phone className="w-4 h-4 stroke-[2.4]" />
                  <span>Call Support</span>
                </a>
                <a
                  href={supportWhatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-11 rounded-xl bg-[#064E3B] hover:bg-[#065F46] active:scale-[0.98] border border-emerald-700/60 text-emerald-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all"
                >
                  <WhatsAppIcon className="w-4 h-4 text-emerald-300" />
                  <span>WhatsApp Help</span>
                </a>
              </div>
            </div>

            {/* 2. Share App & Clear Cache Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Share App */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                    <Share2 className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                    <span>Share Local Auto Ride</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Apne gaon, shahar aur parivar ke saath app share karein.
                  </p>
                </div>

                {shareMessage && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {shareMessage}
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleShareApp}
                    className="flex-1 h-11 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share App</span>
                  </button>
                  <a
                    href={whatsappShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Share on WhatsApp"
                    title="Share on WhatsApp"
                    className="h-11 px-3.5 rounded-xl bg-[#064E3B] hover:bg-[#065F46] text-emerald-100 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <WhatsAppIcon className="w-4 h-4 text-emerald-300" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Clear App Data / Cache */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                    <Trash2 className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                    <span>Clear App Data / Cache</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Purana cached data saaf karein aur taaza driver list reload karein.
                  </p>
                </div>

                {cacheMessage && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {cacheMessage}
                  </p>
                )}

                <button
                  type="button"
                  disabled={isClearingCache}
                  onClick={handleClearCache}
                  className="w-full h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {isClearingCache ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Clearing &amp; Reloading...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      <span>Clear Cache &amp; Reload</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 3. Expandable Privacy Policy & Anti-Fraud Safety Rules */}
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none overflow-hidden">
              <button
                type="button"
                onClick={() => setIsPrivacyExpanded((prev) => !prev)}
                aria-expanded={isPrivacyExpanded}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Privacy Policy &amp; Anti-Fraud Safety Rules
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      100% Free Usage · Driver Verification · Passenger Safety Tips
                    </p>
                  </div>
                </div>
                {isPrivacyExpanded ? (
                  <ChevronUp className="w-5 h-5 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-slate-500 shrink-0" />
                )}
              </button>

              {isPrivacyExpanded && (
                <div className="px-5 pb-5 pt-1 border-t border-slate-200 dark:border-slate-800 space-y-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <div>
                    <h5 className="font-bold text-slate-900 dark:text-white mb-1">
                      1. 100% Free &amp; Zero Commission
                    </h5>
                    <p>
                      Local Auto Ride passengers aur drivers dono ke liye bilkul muft hai. Hum koi
                      booking fee, advance payment ya online commission nahi lete. Kiraya (fare)
                      yatri aur driver aapas me seedha tay karein.
                    </p>
                  </div>

                  <div>
                    <h5 className="font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                      <span>2. Driver Verification &amp; 90-Day Anti-Fraud Photo Lock</span>
                    </h5>
                    <p>
                      Har naye Auto / E-Rickshaw driver ko Admin dwara verify karke live kiya jata
                      hai. Fake profiles rokne ke liye vehicle photo update par 90 din (3 mahine) ka
                      strict lock rehta hai. Galat number ya nakli photo upload karne par profile
                      hamesha ke liye block kar di jayegi.
                    </p>
                  </div>

                  <div>
                    <h5 className="font-bold text-slate-900 dark:text-white mb-1">
                      3. Passenger Safety Tips (Yatri Suraksha)
                    </h5>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>Ride me baithne se pehle gaadi ka Number Plate aur driver ka naam zaroor milayein.</li>
                      <li>Yatra shuru karne se pehle kiraya (fare) aur destination saaf tay kar lein.</li>
                      <li>Kabhi bhi kisi ko ride se pehle online advance ya OTP na bhejein.</li>
                      <li>Raat ke safar me gaadi number apne parivar ke saath share karein; emergency me 112 dial karein.</li>
                    </ul>
                  </div>

                  {onOpenFullPrivacy && (
                    <button
                      type="button"
                      onClick={onOpenFullPrivacy}
                      className="text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline cursor-pointer"
                    >
                      Poori Privacy Policy Padhein →
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 4. App Version Footer */}
            <div className="pt-2 text-center">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Version 1.0.0 • Local Auto Ride
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
