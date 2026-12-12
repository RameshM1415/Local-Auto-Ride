import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Headphones,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Save,
  Send,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  authenticateVerificationAgent,
  findVerificationAgentByPhone,
} from '../services/driverApplicationService';
import {
  findDriverByRegisteredPhone,
  getPhotoLockStatus,
  PHOTO_LOCK_DAYS,
  sanitizeMobileNumber,
  updateDriver,
  uploadVehiclePhoto,
  verifyDriverPin,
} from '../services/driverService';
import {
  buildSupportMailtoHref,
  DEFAULT_APP_SETTINGS,
  logAdminActivity,
  type AppSettings,
} from '../services/adminControlService';
import type { Driver, VerificationAgent } from '../types/driver';
import { WhatsAppIcon } from './AutoLogo';
import { DriverDigitalIdCard } from './DriverDigitalIdCard';
import { VehicleImage } from './VehicleImage';

// Replace with your real 12-digit support number (including 91 country code)
const SUPPORT_PHONE = '91XXXXXXXXXX';

type SettingsView = 'general' | 'driver-login-phone' | 'driver-login-pin' | 'driver-dashboard';

interface SettingsModalProps {
  isOpen: boolean;
  drivers: Driver[];
  loggedInDriverId: string | null;
  loggedInAgent: VerificationAgent | null;
  appSettings?: AppSettings;
  hasActiveRide: boolean;
  activeRideSubtitle: string;
  initialDriverLoginPhone?: string;
  onConsumePrefillPhone?: () => void;
  onClose: () => void;
  onOpenActiveRide: () => void;
  onOpenDriverJoining: () => void;
  onOpenVerificationPortal: () => void;
  onOpenAgentDashboard: () => void;
  onDriverLogin: (driver: Driver) => void;
  onDriverLogout: () => void;
  onAgentLogin: (agent: VerificationAgent) => void;
  onDriverUpdated: (updated: Driver) => void;
  onClearCacheAndReload: () => Promise<void>;
  onOpenFullPrivacy?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  drivers,
  loggedInDriverId,
  loggedInAgent,
  appSettings,
  hasActiveRide,
  activeRideSubtitle,
  initialDriverLoginPhone,
  onConsumePrefillPhone,
  onClose,
  onOpenActiveRide,
  onOpenDriverJoining,
  onOpenVerificationPortal,
  onOpenAgentDashboard,
  onDriverLogin,
  onDriverLogout,
  onAgentLogin,
  onDriverUpdated,
  onClearCacheAndReload,
  onOpenFullPrivacy,
}) => {
  // Navigation view inside Settings
  const [view, setView] = useState<SettingsView>('general');

  // General Settings state
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [cacheMessage, setCacheMessage] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [isSupportExpanded, setIsSupportExpanded] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [copyToastMessage, setCopyToastMessage] = useState('');
  const copyToastTimerRef = useRef<number | null>(null);

  // 2-Step Smart Auto-Detect Login form state (Agent or Driver)
  const [loginPhone, setLoginPhone] = useState('');
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [verifiedDriverForStep2, setVerifiedDriverForStep2] = useState<Driver | null>(null);
  const [verifiedAgentForStep2, setVerifiedAgentForStep2] = useState<VerificationAgent | null>(null);
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Logged-in driver profile editor state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editStand, setEditStand] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Vehicle photo update state (with strict 90-day lock)
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoSuccess, setPhotoSuccess] = useState('');

  const supportEmail = appSettings?.support_email || DEFAULT_APP_SETTINGS.support_email;
  const supportEmailMailto = buildSupportMailtoHref(supportEmail, 'Local Auto Ride Support');
  const emergencyNumber = appSettings?.emergency_number || DEFAULT_APP_SETTINGS.emergency_number;
  const allowDriverRegistration = appSettings?.allow_driver_registration ?? true;

  const activeDriver = loggedInDriverId
    ? drivers.find((d) => d.id === loggedInDriverId && d.is_approved && !d.is_blocked) ?? null
    : null;

  const resetTransientForms = () => {
    setVerifiedDriverForStep2(null);
    setVerifiedAgentForStep2(null);
    setLoginPhone('');
    setLoginPin('');
    setShowPin(false);
    setLoginError('');
    setIsVerifyingPin(false);
    setSelectedPhotoFile(null);
    setSelectedPhotoPreview('');
    setProfileError('');
    setProfileSuccess('');
    setPhotoError('');
    setPhotoSuccess('');
  };

  // Concealed 5-tap trigger on "App Version v1.0.0" to unlock Owner Admin & Agent Verification Portal
  const versionTapsRef = useRef<number[]>([]);

  const handleSecretVersionTap = () => {
    const now = Date.now();
    const recent = versionTapsRef.current.filter((ts) => now - ts <= 3000);
    recent.push(now);
    versionTapsRef.current = recent;

    if (recent.length >= 5) {
      versionTapsRef.current = [];
      onOpenVerificationPortal();
    }
  };

  // Always open on the clean General Settings screen (or jump to Driver Login if prefilled after approval)
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setCacheMessage('');
      setShareMessage('');
      setEmailCopied(false);
      setCopyToastMessage('');
      resetTransientForms();
      versionTapsRef.current = [];

      const prefill = sanitizeMobileNumber(initialDriverLoginPhone || '');
      if (prefill && !activeDriver) {
        setLoginPhone(prefill);
        setView('driver-login-phone');
        onConsumePrefillPhone?.();
      } else {
        setView('general');
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDriverLoginPhone, activeDriver, onConsumePrefillPhone]);

  useEffect(() => {
    return () => {
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
    };
  }, []);

  // Sync editor fields when active driver updates
  useEffect(() => {
    if (!activeDriver) return;
    setEditName(activeDriver.driver_name);
    setEditPhone(activeDriver.mobile_number);
    setEditWhatsapp(activeDriver.whatsapp_number || '');
    setEditStand(activeDriver.stand_area);
  }, [activeDriver, view]);

  // Hardware Back / side-swipe support for nested views inside Settings
  useBackHandler(
    'settings-subview-phone',
    isOpen && (view === 'driver-login-phone' || view === 'driver-login-pin'),
    () => {
      resetTransientForms();
      setView('general');
    },
  );
  useBackHandler('settings-subview-pin', isOpen && view === 'driver-login-pin', () => {
    setVerifiedDriverForStep2(null);
    setVerifiedAgentForStep2(null);
    setLoginPin('');
    setShowPin(false);
    setLoginError('');
    setView('driver-login-phone');
  });
  useBackHandler('settings-subview-dashboard', isOpen && view === 'driver-dashboard', () => {
    resetTransientForms();
    setView('general');
  });

  if (!isOpen) return null;

  const photoLock = activeDriver
    ? getPhotoLockStatus(activeDriver.photo_updated_at)
    : getPhotoLockStatus(null);

  // Open Driver Dashboard or Agent Dashboard if already logged in; otherwise start Step 1 login
  const handleOpenDriverPortal = () => {
    resetTransientForms();
    if (activeDriver) {
      setView('driver-dashboard');
      return;
    }
    if (loggedInAgent) {
      onOpenAgentDashboard();
      return;
    }
    setView('driver-login-phone');
  };

  // STEP 1: Auto-detect Mobile Number in Supabase `verification_agents` first, then `drivers`
  const handleStep1Next = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const cleanPhone = sanitizeMobileNumber(loginPhone);
    if (cleanPhone.length !== 10) {
      setLoginError('Kripya 10 digit ka registered mobile number daalein.');
      return;
    }

    setIsCheckingPhone(true);
    try {
      const [matchedAgent, driverResult] = await Promise.all([
        findVerificationAgentByPhone(cleanPhone),
        findDriverByRegisteredPhone(cleanPhone, drivers),
      ]);

      const activeMatchedAgent = matchedAgent && matchedAgent.is_active ? matchedAgent : null;

      if (activeMatchedAgent || driverResult.driver) {
        setVerifiedAgentForStep2(activeMatchedAgent);
        setVerifiedDriverForStep2(driverResult.driver);
        setLoginPin('');
        setLoginError('');
        setView('driver-login-pin');
        return;
      }

      if (matchedAgent && !matchedAgent.is_active) {
        setLoginError('Aapka Field Agent account Owner dwara deactivate kar diya gaya hai.');
        return;
      }

      setLoginError(
        driverResult.error || 'Yeh mobile number registered Driver ya Agent list mein nahi hai.',
      );
    } finally {
      setIsCheckingPhone(false);
    }
  };

  // STEP 2: Auto-detect Agent (`verification_agents` first) or Driver (`drivers`) on Password/PIN submit
  const handleStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!verifiedAgentForStep2 && !verifiedDriverForStep2) {
      setView('driver-login-phone');
      return;
    }

    setIsVerifyingPin(true);
    try {
      // STEP A: Check Supabase `verification_agents` first (agent_phone + agent_pin + is_active = true)
      const agentAuth = await authenticateVerificationAgent(loginPhone, loginPin);
      if (agentAuth.agent) {
        resetTransientForms();
        setView('general');
        onAgentLogin(agentAuth.agent);
        return;
      }

      // STEP B: Otherwise check Supabase `drivers` table as usual
      if (verifiedDriverForStep2) {
        const { valid, error } = verifyDriverPin(verifiedDriverForStep2, loginPin);
        if (!valid) {
          setLoginError(error);
          return;
        }

        // Persist driver session in App state + localStorage until explicit Logout
        onDriverUpdated(verifiedDriverForStep2);
        onDriverLogin(verifiedDriverForStep2);

        setEditName(verifiedDriverForStep2.driver_name);
        setEditPhone(verifiedDriverForStep2.mobile_number);
        setEditWhatsapp(verifiedDriverForStep2.whatsapp_number || '');
        setEditStand(verifiedDriverForStep2.stand_area);

        setLoginPin('');
        setLoginError('');
        setView('driver-dashboard');
        return;
      }

      setLoginError(agentAuth.error || 'Galat Password / PIN! Kripya sahi PIN daalein.');
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const handleDriverLogout = () => {
    resetTransientForms();
    onDriverLogout();
    setView('general');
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
        is_available: activeDriver.is_available,
      });

      if (updated) {
        onDriverUpdated(updated);
        setProfileSuccess('Aapki profile details safaltapoorvak update ho gayi hain!');
        void logAdminActivity({
          action_type: 'driver_edited',
          actor: `Driver: ${updated.driver_name}`,
          title: `Driver Updated Own Profile: ${updated.driver_name}`,
          details: `Mobile: +91 ${updated.mobile_number} · Stand: ${updated.stand_area}`,
          target_id: updated.id,
        });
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
          `Vehicle photo update ho gayi! Ab agla photo change ${nextLock.unlockDateFormatted} ko unlock hoga.`,
        );
        void logAdminActivity({
          action_type: 'driver_edited',
          actor: `Driver: ${updated.driver_name}`,
          title: `Vehicle Photo Updated: ${updated.driver_name}`,
          details: `Vehicle: ${updated.vehicle_number} · Locked for ${PHOTO_LOCK_DAYS} days`,
          target_id: updated.id,
        });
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
      setCacheMessage('Cache cleared & latest driver list refreshed.');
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
        setShareMessage('Shared successfully!');
        return;
      } catch {
        // Fallback to clipboard copy if user dismissed native share or blocked in iframe
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
      setShareMessage('App link copied! Paste in WhatsApp to share.');
    } catch {
      setShareMessage('Copy failed — use Support section or browser share.');
    }
  };

  const handleCopySupportEmail = async () => {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(supportEmail);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const tempInput = document.createElement('textarea');
        tempInput.value = supportEmail;
        tempInput.setAttribute('readonly', '');
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        copied = true;
      } catch {
        copied = false;
      }
    }

    setEmailCopied(true);
    setCopyToastMessage('Support email copied!');
    if (copyToastTimerRef.current !== null) {
      window.clearTimeout(copyToastTimerRef.current);
    }
    copyToastTimerRef.current = window.setTimeout(() => {
      setEmailCopied(false);
      setCopyToastMessage('');
    }, 2600);
  };

  const handleBackNavigation = () => {
    if (view === 'driver-login-pin') {
      setVerifiedDriverForStep2(null);
      setVerifiedAgentForStep2(null);
      setLoginPin('');
      setShowPin(false);
      setLoginError('');
      setView('driver-login-phone');
      return;
    }
    // Keep persistent driver session intact when navigating back to General Settings
    resetTransientForms();
    setView('general');
  };

  const handleCloseModal = () => {
    resetTransientForms();
    setView('general');
    onClose();
  };

  const headerTitle =
    view === 'general'
      ? 'Settings'
      : view === 'driver-dashboard'
        ? 'Driver Dashboard'
        : 'Driver Login';

  const headerSubtitle =
    view === 'general'
      ? 'Local Auto Ride Preferences & Info'
      : view === 'driver-login-phone'
        ? 'Step 1 of 2 · Mobile Number Verification'
        : view === 'driver-login-pin'
          ? 'Step 2 of 2 · Driver Password / PIN'
          : 'Manage Your Vehicle Profile & Availability';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {view !== 'general' ? (
              <button
                type="button"
                onClick={handleBackNavigation}
                aria-label="Go back"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0">
                <Settings className="w-5 h-5" />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                {headerTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {headerSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {view === 'driver-dashboard' && activeDriver && (
              <button
                type="button"
                onClick={handleDriverLogout}
                className="min-h-[38px] px-3 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Close settings"
              className="min-h-[38px] min-w-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-xl mx-auto pb-10">
          {/* ===================================================== */}
          {/* VIEW 1: CLEAN MINIMAL GENERAL SETTINGS                */}
          {/* ===================================================== */}
          {view === 'general' && (
            <div className="space-y-6">
              {/* Prominent Active Ride / Live Tracking Menu Item */}
              <button
                type="button"
                onClick={onOpenActiveRide}
                className={`w-full rounded-2xl p-4 flex items-center justify-between gap-3 text-left border transition-all cursor-pointer shadow-xs dark:shadow-none ${
                  hasActiveRide
                    ? 'bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/20 border-emerald-300 dark:border-emerald-500/40'
                    : 'bg-white hover:bg-slate-50 dark:bg-[#111827] dark:hover:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      hasActiveRide
                        ? 'bg-emerald-500 text-[#090D16]'
                        : 'bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15]'
                    }`}
                  >
                    <Navigation className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        Active Ride / Live Tracking
                      </p>
                      {hasActiveRide && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500 text-[#090D16] text-[10px] font-extrabold uppercase tracking-wide shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#090D16] animate-pulse" />
                          Live
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {activeRideSubtitle}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
              </button>

              {/* Section Heading */}
              <div className="space-y-2.5">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  General
                </h3>

                {/* Grouped Mobile Settings Card */}
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                  {/* Row 1: App Version (5-tap concealed Owner/Agent Verification Portal trigger) */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={handleSecretVersionTap}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSecretVersionTap();
                      }
                    }}
                    className="px-4 py-4 flex items-center justify-between gap-3 select-none cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <Info className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          App Version
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          v1.0.0 • Installed standalone PWA
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Clear Cache */}
                  <div className="px-4 py-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                          <Trash2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            Clear Cache
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Clear local data &amp; reload fresh drivers
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isClearingCache}
                        onClick={handleClearCache}
                        className="min-h-[36px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isClearingCache ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>{isClearingCache ? 'Clearing...' : 'Clear'}</span>
                      </button>
                    </div>
                    {cacheMessage && (
                      <p className="pl-12 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {cacheMessage}
                      </p>
                    )}
                  </div>

                  {/* Row 3: Share App */}
                  <div className="px-4 py-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                          <Share2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            Share App
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Share with friends &amp; family
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleShareApp}
                        className="min-h-[36px] px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </button>
                    </div>
                    {shareMessage && (
                      <div className="pl-12 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {shareMessage}
                        </p>
                        <a
                          href={whatsappShareHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-emerald-700 dark:text-emerald-400 underline"
                        >
                          Open WhatsApp
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Row 4: App Support & Policy (Expandable) */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setIsSupportExpanded((prev) => !prev)}
                      aria-expanded={isSupportExpanded}
                      className="w-full px-4 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Headphones className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            App Support &amp; Policy
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Helpline, WhatsApp contact &amp; safety policy
                          </p>
                        </div>
                      </div>

                      <div className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                        {isSupportExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </button>

                    {isSupportExpanded && (
                      <div className="px-4 pb-5 pt-2 bg-slate-50/70 dark:bg-[#090D16]/60 border-t border-slate-200 dark:border-slate-800 space-y-4">
                        {/* Helpline & WhatsApp Support */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              Support Helpline
                            </span>
                            <span className="text-xs font-plate font-bold text-slate-600 dark:text-slate-300">
                              +{SUPPORT_PHONE}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2.5">
                            <a
                              href={`tel:+${SUPPORT_PHONE}`}
                              className="h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D16] font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Phone className="w-3.5 h-3.5 stroke-[2.4]" />
                              <span>Call Support</span>
                            </a>
                            <a
                              href={supportWhatsAppHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-10 rounded-xl bg-[#064E3B] hover:bg-[#065F46] border border-emerald-700/60 text-emerald-100 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-300" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        </div>

                        {/* Privacy & Safety Policy */}
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Privacy &amp; Anti-Fraud Safety Policy</span>
                          </div>
                          <p>
                            Local Auto Ride 100% muft aur zero-commission directory hai. Har driver
                            Admin verify karta hai aur fake profile rokne ke liye vehicle photo par
                            90-day lock lagu hota hai.
                          </p>
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                            <li>Ride se pehle gaadi ka number plate aur kiraya zaroor confirm karein.</li>
                            <li>Kisi ko bhi ride se pehle online advance ya OTP na bhejein.</li>
                            <li>Emergency mein turant {emergencyNumber} par call karein.</li>
                          </ul>
                          {onOpenFullPrivacy && (
                            <button
                              type="button"
                              onClick={onOpenFullPrivacy}
                              className="pt-1 text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline cursor-pointer"
                            >
                              View Full Privacy Policy →
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Help & Support Official Email Card */}
              <div className="space-y-2.5">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Help &amp; Support
                </h3>

                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-4 space-y-3.5">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-200/80 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                        Official Support &amp; Contact
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 min-w-0">
                        <a
                          href={supportEmailMailto}
                          className="text-sm font-extrabold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-[#FACC15] hover:underline truncate transition-colors"
                        >
                          {supportEmail}
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopySupportEmail();
                          }}
                          aria-label="Copy support email"
                          title="Copy support email"
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            emailCopied
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {emailCopied ? (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                      For ride help, driver support, or feedback
                    </p>
                    <a
                      href={supportEmailMailto}
                      className="min-h-[38px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs transition-all whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Email</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Bottom Buttons: Driver Login / Driver or Agent Dashboard (+ New Driver Joining only when logged out) */}
              <div className="pt-2 space-y-3">
                <button
                  type="button"
                  onClick={handleOpenDriverPortal}
                  className="w-full h-13 rounded-2xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                >
                  <LogIn className="w-4 h-4 stroke-[2.4]" />
                  <span>
                    {activeDriver
                      ? `Driver Dashboard (${activeDriver.driver_name})`
                      : loggedInAgent
                        ? `Agent Dashboard (${loggedInAgent.agent_name})`
                        : 'Driver Login'}
                  </span>
                </button>

                {!activeDriver && !loggedInDriverId && !loggedInAgent && (
                  <button
                    type="button"
                    onClick={onOpenDriverJoining}
                    className="w-full h-13 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 active:scale-[0.99] text-white dark:text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm border border-slate-800 dark:border-slate-200"
                  >
                    <UserPlus className="w-4 h-4 stroke-[2.4]" />
                    <span>
                      {allowDriverRegistration
                        ? 'Joining / Apply'
                        : 'Joining / Check Status (Paused)'}
                    </span>
                  </button>
                )}
              </div>

              {/* Clean Profile & Settings Footer */}
              <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 text-center space-y-1.5">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Local Auto Ride
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Support:{' '}
                  <a
                    href={supportEmailMailto}
                    className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {supportEmail}
                  </a>
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Made in India
                </p>
              </footer>
            </div>
          )}

          {/* ===================================================== */}
          {/* VIEW 2: STEP 1 — REGISTERED MOBILE NUMBER CHECK       */}
          {/* ===================================================== */}
          {view === 'driver-login-phone' && (
            <form
              onSubmit={handleStep1Next}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-[#FACC15]/15 border border-amber-300/70 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <Phone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Driver Mobile Verification
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Apna registered mobile number daalein. Sirf verified drivers login kar sakte hain.
                  </p>
                </div>
              </div>

              {loginError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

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
                    autoFocus
                    value={loginPhone}
                    onChange={(e) => {
                      setLoginPhone(sanitizeMobileNumber(e.target.value));
                      if (loginError) setLoginError('');
                    }}
                    placeholder="10 digit mobile number"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-12 pr-4 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isCheckingPhone}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
              >
                {isCheckingPhone ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Number...</span>
                  </>
                ) : (
                  <>
                    <span>Next</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.4]" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* ===================================================== */}
          {/* VIEW 3: STEP 2 — PASSWORD / PIN (AUTO-DETECT ROLE)    */}
          {/* ===================================================== */}
          {view === 'driver-login-pin' && (verifiedAgentForStep2 || verifiedDriverForStep2) && (
            <form
              onSubmit={(e) => {
                void handleStep2Submit(e);
              }}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                    Namaste, {verifiedAgentForStep2?.agent_name || verifiedDriverForStep2?.driver_name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {verifiedAgentForStep2
                      ? `+91 ${verifiedAgentForStep2.agent_phone} · Verified Agent`
                      : `+91 ${verifiedDriverForStep2?.mobile_number} · ${verifiedDriverForStep2?.vehicle_number}`}
                  </p>
                </div>
              </div>

              {loginError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password / PIN *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginError('');
                      setView('driver-login-phone');
                    }}
                    className="text-xs font-semibold text-amber-700 dark:text-[#FACC15] hover:underline cursor-pointer"
                  >
                    Change Number
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    required
                    autoFocus
                    value={loginPin}
                    onChange={(e) => {
                      setLoginPin(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter Password or 4-Digit PIN"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 pr-11 text-sm font-plate tracking-[0.15em] text-slate-900 dark:text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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

              <button
                type="submit"
                disabled={isVerifyingPin}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 active:scale-[0.99] text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
              >
                {isVerifyingPin ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Submit</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* ===================================================== */}
          {/* VIEW 4: DRIVER DASHBOARD (AFTER LOGIN)                */}
          {/* ===================================================== */}
          {view === 'driver-dashboard' && activeDriver && (
            <div className="space-y-5">
              {/* 3D Colourful Premium Digital Driver ID Card */}
              <DriverDigitalIdCard driver={activeDriver} />

              {/* Editable Profile Details Card (NEVER LOCKED) */}
              <form
                onSubmit={handleSaveProfile}
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Driver Profile Details (Editable Anytime)
                </h3>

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

                {/* Calling Number & WhatsApp Number */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Calling Number *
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
                  </div>
                </div>

                {/* Nazdiki Chauraha / Stand Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nazdiki Chauraha / Stand Name *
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

              {/* Vehicle Photo Update Card (STRICT 90-DAY LOCK) */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Camera className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                      <span>Vehicle Photo</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Har {PHOTO_LOCK_DAYS} din (3 mahine) me ek baar photo update kar sakte hain.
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
                      Unlocked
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
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span className="text-xs sm:text-sm font-extrabold">
                        Photo Change Locked (90-Day Rule)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      Agli baar aap vehicle photo{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {photoLock.unlockDateFormatted}
                      </strong>{' '}
                      ko badal sakenge ({photoLock.daysRemaining} din baaki). Name, Phone, WhatsApp
                      aur Chauraha upar se kabhi bhi edit kar sakte hain.
                    </p>
                    <button
                      type="button"
                      disabled
                      className="w-full h-11 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Locked till {photoLock.unlockDateFormatted}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] hover:border-amber-500 dark:hover:border-[#FACC15]/60 p-4 text-center cursor-pointer transition-colors">
                      <Camera className="w-6 h-6 text-amber-600 dark:text-[#FACC15]" />
                      <span className="mt-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        {selectedPhotoFile ? 'Change Selected Photo' : 'Nayi Vehicle Photo Chunein'}
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Photo update karne ke baad 90 din ke liye lock ho jayegi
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

              {/* Clean Driver Profile Footer */}
              <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 text-center space-y-1.5">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Local Auto Ride
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Support:{' '}
                  <a
                    href={supportEmailMailto}
                    className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {supportEmail}
                  </a>
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Made in India
                </p>
              </footer>
            </div>
          )}
        </div>
      </div>

      {/* Copy Confirmation Toast */}
      {copyToastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-[#090D16] shadow-xl border border-slate-700 dark:border-slate-200 flex items-center gap-2 text-xs sm:text-sm font-bold whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-600 shrink-0" />
          <span>{copyToastMessage}</span>
        </div>
      )}
    </div>
  );
};
