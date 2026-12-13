import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  Camera,
  CarFront,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  Video,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import { DRIVER_APPLICATIONS_TABLE, DRIVERS_TABLE } from '../lib/supabase';
import {
  approveDriverApplication,
  buildApplicantWhatsAppVerifyUrl,
  buildDriverWelcomeKitWhatsAppUrl,
  fastOnSpotKycApprove,
  fetchPendingDriverApplications,
  getApplicationFullName,
  getDefaultPinForMobile,
  getPermanentDriverIdFromPhone,
  rejectDriverApplication,
} from '../services/driverApplicationService';
import { logAdminActivity } from '../services/adminControlService';
import { subscribeToRealtimeTables } from '../services/realtimeSyncService';
import {
  buildCallUrl,
  formatVehicleNumber,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  uploadVehiclePhoto,
} from '../services/driverService';
import type { Driver, DriverApplication, VehicleType, VerificationAgent } from '../types/driver';
import { hasValidCoordinates } from '../utils/location';
import {
  AGENT_TAB_STORAGE_KEY,
  IN_APP_REFRESH_EVENT,
  readPersistedTab,
  savePersistedTab,
} from '../utils/routePersistence';
import { WhatsAppIcon } from './AutoLogo';

interface AgentDashboardModalProps {
  isOpen: boolean;
  agent: VerificationAgent | null;
  onClose: () => void;
  onLogout: () => void;
  onDriverApproved: (driver: Driver) => void;
}

type AgentTab = 'pending' | 'fast-kyc';

interface WelcomeKitData {
  driverName: string;
  mobileNumber: string;
  vehicleNumber: string;
  standArea: string;
  assignedPin: string;
  permanentId: string;
  approvedBy: string;
  whatsappUrl: string;
}

const AGENT_TABS: readonly AgentTab[] = ['pending', 'fast-kyc'];

export const AgentDashboardModal: React.FC<AgentDashboardModalProps> = ({
  isOpen,
  agent,
  onClose,
  onLogout,
  onDriverApproved,
}) => {
  const [activeTab, setActiveTab] = useState<AgentTab>(() =>
    readPersistedTab<AgentTab>(AGENT_TAB_STORAGE_KEY, AGENT_TABS, 'pending'),
  );

  useEffect(() => {
    savePersistedTab(AGENT_TAB_STORAGE_KEY, activeTab);
  }, [activeTab]);
  const [applications, setApplications] = useState<DriverApplication[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState('');
  const [welcomeKit, setWelcomeKit] = useState<WelcomeKitData | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<{ url: string; title: string } | null>(null);

  // Fast On-Spot KYC Form state
  const [kycFirstName, setKycFirstName] = useState('');
  const [kycLastName, setKycLastName] = useState('');
  const [kycMobile, setKycMobile] = useState('');
  const [kycVehicleType, setKycVehicleType] = useState<VehicleType>('E-Rickshaw (Toto)');
  const [kycVehicleNumber, setKycVehicleNumber] = useState('');
  const [kycStandArea, setKycStandArea] = useState('');
  const [kycCustomPin, setKycCustomPin] = useState('');
  const [kycSelfFile, setKycSelfFile] = useState<File | null>(null);
  const [kycSelfPreview, setKycSelfPreview] = useState('');
  const [kycVehicleFile, setKycVehicleFile] = useState<File | null>(null);
  const [kycVehiclePreview, setKycVehiclePreview] = useState('');
  const [kycLat, setKycLat] = useState<number | null>(null);
  const [kycLng, setKycLng] = useState<number | null>(null);
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [kycGpsMsg, setKycGpsMsg] = useState('');
  const [kycError, setKycError] = useState('');
  const [isSubmittingKyc, setIsSubmittingKyc] = useState(false);

  const [pendingError, setPendingError] = useState('');

  const loadApplications = useCallback(async () => {
    setIsLoading(true);
    setPendingError('');
    try {
      const loaded = await fetchPendingDriverApplications();
      setApplications(loaded);
    } catch (err) {
      setPendingError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to load pending applications from Supabase.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !agent) return;
    void loadApplications();

    const silentRefresh = async () => {
      try {
        const loaded = await fetchPendingDriverApplications();
        setApplications(loaded);
      } catch {
        // Preserve existing list on transient error
      }
    };

    const unsubscribe = subscribeToRealtimeTables({
      channelName: 'lar-agent-dashboard-live',
      tables: [DRIVER_APPLICATIONS_TABLE, DRIVERS_TABLE],
      onTableChange: () => {
        void silentRefresh();
      },
      onFallbackPoll: () => {
        void silentRefresh();
      },
    });

    const handleInAppRefresh = () => {
      void loadApplications();
    };
    window.addEventListener(IN_APP_REFRESH_EVENT, handleInAppRefresh);

    return () => {
      window.removeEventListener(IN_APP_REFRESH_EVENT, handleInAppRefresh);
      unsubscribe();
    };
  }, [isOpen, agent, loadApplications]);

  const pendingApps = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const digits = searchQuery.replace(/\D/g, '');
    return applications.filter((app) => {
      if (app.status !== 'pending') return false;
      if (!query) return true;
      const fullName = getApplicationFullName(app).toLowerCase();
      const phone = sanitizeMobileNumber(app.mobile_number);
      return (
        fullName.includes(query) ||
        app.vehicle_number.toLowerCase().includes(query) ||
        app.stand_area.toLowerCase().includes(query) ||
        (digits.length > 0 && phone.includes(digits))
      );
    });
  }, [applications, searchQuery]);

  useBackHandler(
    'agent-photo-lightbox',
    isOpen && Boolean(agent) && zoomedPhoto !== null,
    () => setZoomedPhoto(null),
  );

  if (!isOpen || !agent) return null;

  const approverStamp = `Agent: ${agent.agent_name}`;

  const showWelcomeKit = (params: {
    driverName: string;
    mobileNumber: string;
    vehicleNumber: string;
    standArea: string;
    assignedPin: string;
  }) => {
    const cleanPhone = sanitizeMobileNumber(params.mobileNumber);
    setWelcomeKit({
      ...params,
      mobileNumber: cleanPhone,
      permanentId: getPermanentDriverIdFromPhone(cleanPhone),
      approvedBy: approverStamp,
      whatsappUrl: buildDriverWelcomeKitWhatsAppUrl({
        ...params,
        approvedBy: approverStamp,
      }),
    });
  };

  const handleApprovePending = async (app: DriverApplication) => {
    if (busyAppId) return;
    setBusyAppId(app.id);
    setToastMsg('');
    setPendingError('');
    try {
      const chosenPin = pinDrafts[app.id] || getDefaultPinForMobile(app.mobile_number);
      const { application: updated, driver, assignedPin } = await approveDriverApplication(
        app,
        approverStamp,
        chosenPin,
      );
      setApplications((prev) => prev.filter((item) => item.id !== app.id && item.id !== updated.id));
      onDriverApproved(driver);

      const fullName = getApplicationFullName(app);
      showWelcomeKit({
        driverName: fullName,
        mobileNumber: app.mobile_number,
        vehicleNumber: app.vehicle_number,
        standArea: app.stand_area,
        assignedPin,
      });
      setToastMsg(`${fullName} approved and activated in Live Drivers!`);
      void logAdminActivity({
        action_type: 'driver_approved',
        actor: approverStamp,
        title: `Driver Approved by Agent: ${fullName}`,
        details: `${app.vehicle_type} (${app.vehicle_number}) · Stand: ${app.stand_area}`,
        target_id: driver.id,
      });
    } catch (err) {
      setPendingError(
        err instanceof Error ? err.message : 'Unable to approve application. Please try again.',
      );
    } finally {
      setBusyAppId(null);
    }
  };

  const handleRejectPending = async (app: DriverApplication) => {
    if (busyAppId) return;
    setBusyAppId(app.id);
    setToastMsg('');
    setPendingError('');
    try {
      const updated = await rejectDriverApplication(app, approverStamp);
      setApplications((prev) => prev.filter((item) => item.id !== app.id && item.id !== updated.id));
      const fullName = getApplicationFullName(app);
      setToastMsg(`${fullName}'s application was rejected.`);
      void logAdminActivity({
        action_type: 'driver_rejected',
        actor: approverStamp,
        title: `Application Rejected by Agent: ${fullName}`,
        details: `${app.vehicle_type} (${app.vehicle_number}) · +91 ${app.mobile_number}`,
        target_id: app.id,
      });
    } catch (err) {
      setPendingError(
        err instanceof Error ? err.message : 'Unable to reject application. Please try again.',
      );
    } finally {
      setBusyAppId(null);
    }
  };

  const handleCaptureGps = () => {
    setKycGpsMsg('');
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setKycGpsMsg('Is phone mein GPS available nahi hai.');
      return;
    }

    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (hasValidCoordinates(latitude, longitude)) {
          setKycLat(Number(latitude.toFixed(6)));
          setKycLng(Number(longitude.toFixed(6)));
          setKycGpsMsg('Exact Stand GPS location lock ho gayi!');
        } else {
          setKycGpsMsg('Sahi GPS coordinates nahi mile. Dubara try karein.');
        }
        setIsCapturingGps(false);
      },
      () => {
        setKycGpsMsg('GPS permission allow karein aur phone Location ON rakhein.');
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handlePickPhoto = (e: React.ChangeEvent<HTMLInputElement>, type: 'self' | 'vehicle') => {
    setKycError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setKycError('Kripya sirf photo file (JPG/PNG) capture karein.');
      return;
    }
    const preview = URL.createObjectURL(file);
    if (type === 'self') {
      setKycSelfFile(file);
      setKycSelfPreview(preview);
    } else {
      setKycVehicleFile(file);
      setKycVehiclePreview(preview);
    }
  };

  const handleFastKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingKyc) return;
    setKycError('');

    const cleanFirst = kycFirstName.trim();
    const cleanPhone = sanitizeMobileNumber(kycMobile);
    const cleanPlate = formatVehicleNumber(kycVehicleNumber);
    const cleanStand = kycStandArea.trim();
    const cleanPin = sanitizeDriverPin(kycCustomPin);

    if (cleanFirst.length < 2) {
      setKycError('Driver ka First Name daalein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setKycError('10 digit ka valid Mobile Number daalein.');
      return;
    }
    if (cleanPlate.length < 5) {
      setKycError('Gaadi ka sahi Vehicle Number daalein.');
      return;
    }
    if (cleanStand.length < 3) {
      setKycError('Stand / Chauraha ka naam daalein.');
      return;
    }
    if (!kycSelfFile) {
      setKycError('Driver ki Live Camera Selfie capture karein.');
      return;
    }
    if (!kycVehicleFile) {
      setKycError('Vehicle (Gaadi) ki Live Camera Photo capture karein.');
      return;
    }
    if (kycCustomPin.trim() !== '' && cleanPin.length !== 4) {
      setKycError('Custom PIN 4 digits ka daalein ya khali chhodein.');
      return;
    }

    setIsSubmittingKyc(true);
    try {
      const [selfPhotoUrl, vehiclePhotoUrl] = await Promise.all([
        uploadVehiclePhoto(kycSelfFile),
        uploadVehiclePhoto(kycVehicleFile),
      ]);

      const { application: createdApp, driver, assignedPin } = await fastOnSpotKycApprove(
        {
          firstName: cleanFirst,
          lastName: kycLastName.trim() || undefined,
          mobileNumber: cleanPhone,
          vehicleType: kycVehicleType,
          vehicleNumber: cleanPlate,
          standArea: cleanStand,
          selfPhotoUrl,
          vehiclePhotoUrl,
          latitude: kycLat,
          longitude: kycLng,
          customPin: cleanPin || undefined,
        },
        approverStamp,
      );

      setApplications((prev) => [createdApp, ...prev.filter((a) => a.id !== createdApp.id)]);
      onDriverApproved(driver);

      const fullName = [cleanFirst, kycLastName.trim()].filter(Boolean).join(' ');
      showWelcomeKit({
        driverName: fullName,
        mobileNumber: cleanPhone,
        vehicleNumber: cleanPlate,
        standArea: cleanStand,
        assignedPin,
      });

      setKycFirstName('');
      setKycLastName('');
      setKycMobile('');
      setKycVehicleType('E-Rickshaw (Toto)');
      setKycVehicleNumber('');
      setKycStandArea('');
      setKycCustomPin('');
      setKycSelfFile(null);
      setKycSelfPreview('');
      setKycVehicleFile(null);
      setKycVehiclePreview('');
      setKycLat(null);
      setKycLng(null);
      setKycGpsMsg('');
      setToastMsg(`${fullName} on-spot KYC ke saath turant LIVE approve ho gaye!`);
      void logAdminActivity({
        action_type: 'driver_approved',
        actor: approverStamp,
        title: `Fast On-Spot KYC Approved: ${fullName}`,
        details: `${kycVehicleType} (${cleanPlate}) · Stand: ${cleanStand}`,
        target_id: driver.id,
      });
    } catch (err) {
      setKycError(
        err instanceof Error && err.message
          ? err.message
          : 'On-Spot KYC submit karne mein dikkat aayi. Dubara try karein.',
      );
    } finally {
      setIsSubmittingKyc(false);
    }
  };

  const formatDate = (iso: string) => {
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
      className="fixed inset-0 z-[60] flex flex-col bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Agent Dashboard"
    >
      {/* Clean Agent Dashboard Header */}
      <header className="shrink-0 bg-[#0F172A] text-white border-b border-slate-800 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FFD000] text-[#0F172A] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 stroke-[2.4]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                  Agent Dashboard
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 whitespace-nowrap shrink-0">
                  <BadgeCheck className="w-3 h-3 shrink-0" />
                  <span>Verified Agent</span>
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {agent.agent_name} · +91 {sanitizeMobileNumber(agent.agent_phone)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadApplications()}
              aria-label="Refresh pending applications"
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#FFD000]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="h-9 px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Agent Dashboard"
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-3xl mx-auto pb-12 space-y-4">
          {/* 1-Tap WhatsApp Welcome Kit Card (Immediately shown on approval) */}
          {welcomeKit && (
            <div className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#13294B] to-[#0B3B2C] text-white border border-emerald-400/50 shadow-lg p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500 text-[#090D16] flex items-center justify-center shrink-0">
                    <BadgeCheck className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                      Driver Approved &amp; Live!
                    </h3>
                    <p className="text-xs text-emerald-200 truncate">
                      {welcomeKit.driverName} · {welcomeKit.approvedBy}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWelcomeKit(null)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/30 border border-white/10 p-3 text-center">
                <div>
                  <p className="text-[10px] font-semibold text-slate-300">Permanent ID</p>
                  <p className="font-plate text-xs sm:text-sm font-extrabold text-[#FFD000] tabular-nums mt-0.5">
                    {welcomeKit.permanentId}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-slate-300">Mobile</p>
                  <p className="font-plate text-xs sm:text-sm font-extrabold text-white tabular-nums mt-0.5">
                    {welcomeKit.mobileNumber}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-slate-300">Login PIN</p>
                  <p className="font-plate text-xs sm:text-sm font-extrabold text-emerald-300 tabular-nums mt-0.5">
                    {welcomeKit.assignedPin}
                  </p>
                </div>
              </div>

              <a
                href={welcomeKit.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
              >
                <WhatsAppIcon className="w-4 h-4 shrink-0" />
                <span>Send ID &amp; PIN on WhatsApp</span>
              </a>
            </div>
          )}

          {toastMsg && !welcomeKit && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{toastMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToastMsg('')}
                className="p-1 text-emerald-700 dark:text-emerald-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Dedicated 2-Tab Navigation Bar (Pending Driver Approvals + Fast On-Spot KYC) */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`min-h-[48px] px-3 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-[#FFD000] text-[#0F172A] shadow-sm'
                  : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span className="truncate">Pending Driver Approvals ({pendingApps.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('fast-kyc')}
              className={`min-h-[48px] px-3 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'fast-kyc'
                  ? 'bg-[#FFD000] text-[#0F172A] shadow-sm'
                  : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="truncate">+ Fast On-Spot KYC</span>
            </button>
          </div>

          {/* ============================================================== */}
          {/* TAB 1: PENDING DRIVER APPROVALS                                */}
          {/* ============================================================== */}
          {activeTab === 'pending' && (
            <div className="space-y-4">
              {/* Search Bar + Refresh Button */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search pending drivers by mobile, name, plate, or stand..."
                    className="w-full h-11 rounded-full bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 pl-10 pr-10 text-xs sm:text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void loadApplications()}
                  className="h-11 px-3.5 rounded-full bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/35 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {pendingError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pendingError}</span>
                </div>
              )}

              {isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-[#FACC15]" />
                  <span className="text-xs font-semibold">Loading pending applications...</span>
                </div>
              ) : pendingApps.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-10 text-center space-y-2.5">
                  <p className="text-base font-extrabold text-[#0F172A] dark:text-white">
                    {searchQuery
                      ? 'Search se koi pending application nahi mili'
                      : 'Abhi koi Pending Driver Application nahi hai'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Naye driver ko on-spot register aur turant approve karne ke liye &quot;+ Fast On-Spot KYC&quot; tab par click karein.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('fast-kyc')}
                    className="mt-2 h-10 px-4 rounded-xl bg-[#FFD000] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>+ Fast On-Spot KYC Kholein</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {pendingApps.map((app) => {
                    const fullName = getApplicationFullName(app);
                    const draftPin = pinDrafts[app.id] ?? getDefaultPinForMobile(app.mobile_number);
                    const isBusy = busyAppId === app.id;

                    return (
                      <article
                        key={app.id}
                        className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm overflow-hidden"
                      >
                        {/* Side-by-Side Self Photo & Vehicle Photo */}
                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-[#090D16] p-2">
                          <button
                            type="button"
                            onClick={() =>
                              app.self_photo_url &&
                              setZoomedPhoto({
                                url: app.self_photo_url,
                                title: `${fullName} — Self Photo`,
                              })
                            }
                            className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer group"
                          >
                            {app.self_photo_url ? (
                              <img
                                src={app.self_photo_url}
                                alt={`${fullName} Selfie`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                                No Selfie
                              </div>
                            )}
                            <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-bold">
                              Self Photo
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              app.vehicle_photo_url &&
                              setZoomedPhoto({
                                url: app.vehicle_photo_url,
                                title: `${app.vehicle_number} — Vehicle Photo`,
                              })
                            }
                            className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer group"
                          >
                            {app.vehicle_photo_url ? (
                              <img
                                src={app.vehicle_photo_url}
                                alt={`${app.vehicle_number} Vehicle`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                                No Vehicle Photo
                              </div>
                            )}
                            <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-bold">
                              Vehicle Photo
                            </span>
                          </button>
                        </div>

                        <div className="p-4 space-y-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                                {fullName}
                              </h3>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                Applied: {formatDate(app.created_at)}
                              </p>
                            </div>
                            <span className="font-plate text-xs font-extrabold px-2.5 py-1 rounded-md bg-[#FACC15] text-[#0F172A] shrink-0">
                              {app.vehicle_number}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300 bg-[#F4F7FB] dark:bg-[#090D16] rounded-xl p-3 border border-[#E2E8F0] dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span className="font-plate font-bold">+91 {app.mobile_number}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span>DOB: {app.dob}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <CarFront className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15] shrink-0" />
                              <span>{app.vehicle_type}</span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span className="truncate">{app.email || 'No Email'}</span>
                            </div>
                            <div className="flex items-start gap-2 sm:col-span-2">
                              <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                              <span className="font-semibold">{app.stand_area}</span>
                            </div>
                          </div>

                          {/* Call & WhatsApp Verify */}
                          <div className="grid grid-cols-2 gap-2">
                            <a
                              href={buildCallUrl(app.mobile_number)}
                              className="h-10 rounded-xl bg-white hover:bg-blue-50 dark:bg-[#090D16] dark:hover:bg-blue-950/40 border border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                              <span>Call</span>
                            </a>

                            <a
                              href={buildApplicantWhatsAppVerifyUrl(app)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-10 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
                            >
                              <Video className="w-3.5 h-3.5 shrink-0" />
                              <span>WhatsApp Verify</span>
                            </a>
                          </div>

                          {/* 4-Digit PIN + Approve Driver / Reject */}
                          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                                Driver Login 4-Digit PIN:
                              </label>
                              <input
                                type="tel"
                                inputMode="numeric"
                                maxLength={4}
                                value={draftPin}
                                onChange={(e) =>
                                  setPinDrafts((prev) => ({
                                    ...prev,
                                    [app.id]: sanitizeDriverPin(e.target.value),
                                  }))
                                }
                                className="w-24 h-9 rounded-lg bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-700 text-center font-plate text-sm font-extrabold text-[#0F172A] dark:text-[#FACC15]"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApprovePending(app)}
                                className="sm:col-span-2 h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4" />
                                )}
                                <span>Approve &amp; Live</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRejectPending(app)}
                                className="h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 disabled:opacity-60 text-red-700 dark:text-red-300 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: + FAST ON-SPOT KYC                                      */}
          {/* ============================================================== */}
          {activeTab === 'fast-kyc' && (
            <form
              onSubmit={handleFastKycSubmit}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-4"
            >
              <div>
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Fast On-Spot KYC &amp; Instant Driver Approval</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Stand par khade naye driver ka live photo + exact GPS capture karein aur turant LIVE approve karein.
                </p>
              </div>

              {kycError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{kycError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    First Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={kycFirstName}
                    onChange={(e) => setKycFirstName(e.target.value)}
                    placeholder="e.g. Suresh"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Last Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={kycLastName}
                    onChange={(e) => setKycLastName(e.target.value)}
                    placeholder="e.g. Kumar"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Registered Mobile Number *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={kycMobile}
                      onChange={(e) => setKycMobile(sanitizeMobileNumber(e.target.value))}
                      placeholder="10 digit mobile"
                      className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 pl-11 pr-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    4-Digit Driver PIN (Auto if blank)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={4}
                    value={kycCustomPin}
                    onChange={(e) => setKycCustomPin(sanitizeDriverPin(e.target.value))}
                    placeholder={
                      kycMobile.length >= 4
                        ? `Auto: ${getDefaultPinForMobile(kycMobile)}`
                        : 'Auto last 4 digits'
                    }
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Vehicle Type *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['E-Rickshaw (Toto)', 'Auto Rickshaw'] as VehicleType[]).map((vType) => (
                    <button
                      key={vType}
                      type="button"
                      onClick={() => setKycVehicleType(vType)}
                      className={`h-11 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                        kycVehicleType === vType
                          ? 'bg-[#FACC15] border-[#FACC15] text-[#0F172A] shadow-xs'
                          : 'bg-[#F4F7FB] dark:bg-[#090D16] border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {vType}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Vehicle Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={kycVehicleNumber}
                    onChange={(e) => setKycVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="UP 65 AT 4521"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate uppercase text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Stand / Chauraha Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={kycStandArea}
                    onChange={(e) => setKycStandArea(e.target.value)}
                    placeholder="e.g. Station Road Stand"
                    className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Live Camera Selfie & Vehicle Photo */}
              <div className="grid grid-cols-2 gap-3">
                <label className="block cursor-pointer">
                  <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Live Camera Selfie *
                  </span>
                  <div className="relative aspect-[4/3] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden flex flex-col items-center justify-center gap-1.5 text-center p-2 hover:border-[#FACC15] transition-colors">
                    {kycSelfPreview ? (
                      <img
                        src={kycSelfPreview}
                        alt="Driver Selfie Preview"
                        className="w-full h-full object-cover absolute inset-0"
                      />
                    ) : (
                      <>
                        <Camera className="w-6 h-6 text-blue-600 dark:text-[#FACC15]" />
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          Capture Selfie
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handlePickPhoto(e, 'self')}
                    className="hidden"
                  />
                </label>

                <label className="block cursor-pointer">
                  <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Live Vehicle Photo *
                  </span>
                  <div className="relative aspect-[4/3] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden flex flex-col items-center justify-center gap-1.5 text-center p-2 hover:border-[#FACC15] transition-colors">
                    {kycVehiclePreview ? (
                      <img
                        src={kycVehiclePreview}
                        alt="Vehicle Photo Preview"
                        className="w-full h-full object-cover absolute inset-0"
                      />
                    ) : (
                      <>
                        <Camera className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          Capture Vehicle
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handlePickPhoto(e, 'vehicle')}
                    className="hidden"
                  />
                </label>
              </div>

              {/* 1-Tap GPS Location Capture */}
              <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                      1-Tap Stand GPS Location
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {hasValidCoordinates(kycLat, kycLng)
                        ? `GPS Locked: ${kycLat!.toFixed(5)}, ${kycLng!.toFixed(5)}`
                        : 'Current stand ke exact GPS coordinates capture karein'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isCapturingGps}
                    onClick={handleCaptureGps}
                    className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {isCapturingGps ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Crosshair className="w-3.5 h-3.5" />
                    )}
                    <span>{isCapturingGps ? 'Locating...' : 'Capture Current Stand GPS'}</span>
                  </button>
                </div>
                {kycGpsMsg && (
                  <p
                    className={`text-[11px] font-bold ${
                      hasValidCoordinates(kycLat, kycLng)
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {kycGpsMsg}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmittingKyc}
                className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                {isSubmittingKyc ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving &amp; Approving Driver...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 stroke-[2.4]" />
                    <span>Approve Driver Live</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Photo Lightbox Preview */}
      {zoomedPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setZoomedPhoto(null)}
        >
          <div className="w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-bold truncate">{zoomedPhoto.title}</span>
              <button
                type="button"
                onClick={() => setZoomedPhoto(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={zoomedPhoto.url}
              alt={zoomedPhoto.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
