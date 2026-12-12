import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  Camera,
  CarFront,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import { SUPABASE_SETUP_SQL } from '../lib/supabase';
import { logAdminActivity } from '../services/adminControlService';
import {
  approveDriverApplication,
  authenticateVerificationAgent,
  buildApplicantWhatsAppVerifyUrl,
  buildDriverWelcomeKitWhatsAppUrl,
  createVerificationAgent,
  deleteVerificationAgent,
  fastOnSpotKycApprove,
  fetchAllDriverApplications,
  fetchAllVerificationAgents,
  getApplicationFullName,
  getDefaultPinForMobile,
  getOwnerPortalPin,
  getPermanentDriverIdFromPhone,
  rejectDriverApplication,
  setOwnerPortalPin,
  toggleVerificationAgentActive,
} from '../services/driverApplicationService';
import {
  buildCallUrl,
  deleteDriver,
  formatVehicleNumber,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  updateDriver,
  uploadVehiclePhoto,
} from '../services/driverService';
import type { Driver, DriverApplication, VehicleType, VerificationAgent } from '../types/driver';
import { hasValidCoordinates } from '../utils/location';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';

interface VerificationPortalModalProps {
  isOpen: boolean;
  drivers: Driver[];
  onClose: () => void;
  onDriverApproved: (driver: Driver) => void;
  onDriversChange: (updater: (prev: Driver[]) => Driver[]) => void;
}

type LoginRoleTab = 'owner' | 'agent';
type PortalTab = 'pending' | 'approved' | 'rejected' | 'live' | 'agents';

interface PortalSession {
  role: 'owner' | 'agent';
  label: string;
  agent?: VerificationAgent;
}

interface WelcomeKitState {
  driverName: string;
  mobileNumber: string;
  vehicleNumber: string;
  standArea: string;
  assignedPin: string;
  permanentId: string;
  approvedBy: string;
  whatsappUrl: string;
}

export const VerificationPortalModal: React.FC<VerificationPortalModalProps> = ({
  isOpen,
  drivers,
  onClose,
  onDriverApproved,
  onDriversChange,
}) => {
  // Auth state
  const [session, setSession] = useState<PortalSession | null>(null);
  const [loginRole, setLoginRole] = useState<LoginRoleTab>('owner');
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [agentPhoneInput, setAgentPhoneInput] = useState('');
  const [agentPinInput, setAgentPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Portal data & search state
  const [activeTab, setActiveTab] = useState<PortalTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [applications, setApplications] = useState<DriverApplication[]>([]);
  const [agents, setAgents] = useState<VerificationAgent[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [actionToast, setActionToast] = useState('');
  const [welcomeKit, setWelcomeKit] = useState<WelcomeKitState | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<{ url: string; title: string } | null>(null);

  // Fast On-Spot Driver KYC Form state (Available to Active Field Agents & Owner)
  const [isFastKycOpen, setIsFastKycOpen] = useState(false);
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
  const [kycGpsMessage, setKycGpsMessage] = useState('');
  const [kycError, setKycError] = useState('');
  const [isSubmittingKyc, setIsSubmittingKyc] = useState(false);

  // Owner Live Drivers state (STRICTLY OWNER ONLY)
  const [busyDriverId, setBusyDriverId] = useState<string | null>(null);
  const [confirmDeleteDriverId, setConfirmDeleteDriverId] = useState<string | null>(null);

  // Owner Managers/Agents management state (STRICTLY OWNER ONLY)
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [newAgentPin, setNewAgentPin] = useState('');
  const [isSavingAgent, setIsSavingAgent] = useState(false);
  const [agentFormError, setAgentFormError] = useState('');
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);

  // Owner Master PIN change state (STRICTLY OWNER ONLY)
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [ownerPinMsg, setOwnerPinMsg] = useState('');

  // SQL helper (STRICTLY OWNER ONLY)
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadPortalData = useCallback(async (isOwner: boolean) => {
    setIsLoadingData(true);
    try {
      const [loadedApps, loadedAgents] = await Promise.all([
        fetchAllDriverApplications(),
        isOwner ? fetchAllVerificationAgents() : Promise.resolve([]),
      ]);
      setApplications(loadedApps);
      if (isOwner) {
        setAgents(loadedAgents);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  const resetFastKycForm = useCallback(() => {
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
    setKycGpsMessage('');
    setKycError('');
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSession(null);
      setOwnerPinInput('');
      setAgentPhoneInput('');
      setAgentPinInput('');
      setLoginError('');
      setActionToast('');
      setWelcomeKit(null);
      setSearchQuery('');
      setIsFastKycOpen(false);
      resetFastKycForm();
      setConfirmDeleteDriverId(null);
      setZoomedPhoto(null);
      setShowSql(false);
    }
  }, [isOpen, resetFastKycForm]);

  useEffect(() => {
    if (isOpen && session) {
      void loadPortalData(session.role === 'owner');
    }
  }, [isOpen, session, loadPortalData]);

  // Enforce strict Owner-only tab boundary if role switches to Agent
  useEffect(() => {
    if (session?.role === 'agent' && (activeTab === 'agents' || activeTab === 'live')) {
      setActiveTab('pending');
    }
  }, [session, activeTab]);

  // Map phone -> approved_by from applications so Live Drivers audit badges always resolve
  const appApproverByPhone = useMemo(() => {
    const map = new Map<string, string>();
    for (const app of applications) {
      if (app.status === 'approved' && app.approved_by) {
        const clean = sanitizeMobileNumber(app.mobile_number);
        if (clean && !map.has(clean)) {
          map.set(clean, app.approved_by);
        }
      }
    }
    return map;
  }, [applications]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const normalizedPhoneDigits = searchQuery.replace(/\D/g, '');

  const matchesAppSearch = useCallback(
    (app: DriverApplication) => {
      if (!normalizedQuery) return true;
      const fullName = getApplicationFullName(app).toLowerCase();
      const phone = sanitizeMobileNumber(app.mobile_number);
      const plate = app.vehicle_number.toLowerCase();
      const stand = app.stand_area.toLowerCase();
      return (
        fullName.includes(normalizedQuery) ||
        plate.includes(normalizedQuery) ||
        stand.includes(normalizedQuery) ||
        (normalizedPhoneDigits.length > 0 && phone.includes(normalizedPhoneDigits))
      );
    },
    [normalizedQuery, normalizedPhoneDigits],
  );

  const pendingApps = useMemo(
    () => applications.filter((a) => a.status === 'pending'),
    [applications],
  );
  const approvedApps = useMemo(
    () => applications.filter((a) => a.status === 'approved'),
    [applications],
  );
  const rejectedApps = useMemo(
    () => applications.filter((a) => a.status === 'rejected'),
    [applications],
  );

  const visibleApps = useMemo(() => {
    const source =
      activeTab === 'pending'
        ? pendingApps
        : activeTab === 'approved'
          ? approvedApps
          : rejectedApps;
    return source.filter(matchesAppSearch);
  }, [activeTab, pendingApps, approvedApps, rejectedApps, matchesAppSearch]);

  const liveDrivers = useMemo(
    () => drivers.filter((d) => d.is_approved),
    [drivers],
  );

  const filteredLiveDrivers = useMemo(() => {
    if (!normalizedQuery) return liveDrivers;
    return liveDrivers.filter((driver) => {
      const name = driver.driver_name.toLowerCase();
      const phone = sanitizeMobileNumber(driver.mobile_number);
      const plate = driver.vehicle_number.toLowerCase();
      const stand = driver.stand_area.toLowerCase();
      const approver = (
        driver.approved_by ||
        appApproverByPhone.get(phone) ||
        'Owner Admin'
      ).toLowerCase();
      return (
        name.includes(normalizedQuery) ||
        plate.includes(normalizedQuery) ||
        stand.includes(normalizedQuery) ||
        approver.includes(normalizedQuery) ||
        (normalizedPhoneDigits.length > 0 && phone.includes(normalizedPhoneDigits))
      );
    });
  }, [liveDrivers, normalizedQuery, normalizedPhoneDigits, appApproverByPhone]);

  useBackHandler(
    'verification-photo-lightbox',
    isOpen && zoomedPhoto !== null,
    () => setZoomedPhoto(null),
  );

  if (!isOpen) return null;

  const isOwner = session?.role === 'owner';

  const openWelcomeKit = (params: {
    driverName: string;
    mobileNumber: string;
    vehicleNumber: string;
    standArea: string;
    assignedPin: string;
    approvedBy: string;
  }) => {
    const cleanPhone = sanitizeMobileNumber(params.mobileNumber);
    setWelcomeKit({
      ...params,
      mobileNumber: cleanPhone,
      permanentId: getPermanentDriverIdFromPhone(cleanPhone),
      whatsappUrl: buildDriverWelcomeKitWhatsAppUrl(params),
    });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (loginRole === 'owner') {
      const expectedPin = getOwnerPortalPin();
      if (ownerPinInput.trim() !== expectedPin) {
        setLoginError('Galat Owner Admin PIN! Kripya sahi PIN daalein.');
        return;
      }
      setSession({ role: 'owner', label: 'Owner Admin' });
      setActiveTab('pending');
      setOwnerPinInput('');
      return;
    }

    setIsLoggingIn(true);
    try {
      const { agent, error } = await authenticateVerificationAgent(agentPhoneInput, agentPinInput);
      if (!agent) {
        setLoginError(error);
        return;
      }
      setSession({
        role: 'agent',
        label: `Agent: ${agent.agent_name}`,
        agent,
      });
      setActiveTab('pending');
      setAgentPinInput('');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleApproveApp = async (app: DriverApplication) => {
    if (!session || busyAppId) return;
    setBusyAppId(app.id);
    setActionToast('');
    try {
      const customPin = pinDrafts[app.id] || getDefaultPinForMobile(app.mobile_number);
      const { application: updatedApp, driver, assignedPin } = await approveDriverApplication(
        app,
        session.label,
        customPin,
      );
      setApplications((prev) => prev.map((a) => (a.id === app.id ? updatedApp : a)));
      onDriverApproved(driver);

      const fullName = getApplicationFullName(app);
      openWelcomeKit({
        driverName: fullName,
        mobileNumber: app.mobile_number,
        vehicleNumber: app.vehicle_number,
        standArea: app.stand_area,
        assignedPin,
        approvedBy: session.label,
      });
      setActionToast(`${fullName} approved & activated live! (${session.label})`);
      void logAdminActivity({
        action_type: 'driver_approved',
        actor: session.label,
        title: `Driver Approved: ${fullName}`,
        details: `${app.vehicle_type} (${app.vehicle_number}) · Stand: ${app.stand_area}`,
        target_id: driver.id,
      });
    } catch (err) {
      setActionToast(
        err instanceof Error ? err.message : 'Unable to approve application. Please try again.',
      );
    } finally {
      setBusyAppId(null);
    }
  };

  const handleRejectApp = async (app: DriverApplication) => {
    if (!session || busyAppId) return;
    setBusyAppId(app.id);
    setActionToast('');
    try {
      const updatedApp = await rejectDriverApplication(app, session.label);
      setApplications((prev) => prev.map((a) => (a.id === app.id ? updatedApp : a)));
      const fullName = getApplicationFullName(app);
      setActionToast(`${fullName}'s application was rejected.`);
      void logAdminActivity({
        action_type: 'driver_rejected',
        actor: session.label,
        title: `Application Rejected: ${fullName}`,
        details: `${app.vehicle_type} (${app.vehicle_number}) · +91 ${app.mobile_number}`,
        target_id: app.id,
      });
    } catch (err) {
      setActionToast(
        err instanceof Error ? err.message : 'Unable to reject application. Please try again.',
      );
    } finally {
      setBusyAppId(null);
    }
  };

  const handleCaptureStandGps = () => {
    setKycGpsMessage('');
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setKycGpsMessage('Is device mein GPS geolocation available nahi hai.');
      return;
    }

    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (hasValidCoordinates(latitude, longitude)) {
          setKycLat(Number(latitude.toFixed(6)));
          setKycLng(Number(longitude.toFixed(6)));
          setKycGpsMessage('Exact Stand GPS lock ho gaya!');
        } else {
          setKycGpsMessage('Valid GPS coordinates nahi mile. Dubara try karein.');
        }
        setIsCapturingGps(false);
      },
      () => {
        setKycGpsMessage('GPS permission nahi mili. Phone mein Location ON karke dubara tap karein.');
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handleKycPhotoPick = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'self' | 'vehicle',
  ) => {
    setKycError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setKycError('Kripya sirf photo file (JPG/PNG) capture ya select karein.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    if (kind === 'self') {
      setKycSelfFile(file);
      setKycSelfPreview(previewUrl);
    } else {
      setKycVehicleFile(file);
      setKycVehiclePreview(previewUrl);
    }
  };

  const handleFastKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || isSubmittingKyc) return;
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
      setKycError('10 digit ka valid Registered Mobile Number daalein.');
      return;
    }
    if (cleanPlate.length < 5) {
      setKycError('Gaadi ka sahi Vehicle Number daalein (e.g. UP 65 AT 4521).');
      return;
    }
    if (cleanStand.length < 3) {
      setKycError('Nazdiki Chauraha / Stand ka naam daalein.');
      return;
    }
    if (!kycSelfFile) {
      setKycError('Driver ki Live Camera Selfie capture / upload karein.');
      return;
    }
    if (!kycVehicleFile) {
      setKycError('Gaadi (Vehicle) ki Live Camera Photo capture / upload karein.');
      return;
    }
    if (kycCustomPin.trim() !== '' && cleanPin.length !== 4) {
      setKycError('Custom Driver PIN 4 digits ka hona chahiye (ya khali chhodein auto PIN ke liye).');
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
        session.label,
      );

      setApplications((prev) => [createdApp, ...prev.filter((a) => a.id !== createdApp.id)]);
      onDriverApproved(driver);

      const fullName = [cleanFirst, kycLastName.trim()].filter(Boolean).join(' ');
      openWelcomeKit({
        driverName: fullName,
        mobileNumber: cleanPhone,
        vehicleNumber: cleanPlate,
        standArea: cleanStand,
        assignedPin,
        approvedBy: session.label,
      });

      setActionToast(`On-Spot KYC complete! ${fullName} ab LIVE active ho gaye hain.`);
      void logAdminActivity({
        action_type: 'driver_approved',
        actor: session.label,
        title: `Fast On-Spot KYC Approved: ${fullName}`,
        details: `${kycVehicleType} (${cleanPlate}) · Stand: ${cleanStand}`,
        target_id: driver.id,
      });
      resetFastKycForm();
      setIsFastKycOpen(false);
    } catch (err) {
      setKycError(
        err instanceof Error && err.message
          ? err.message
          : 'Fast KYC save karne mein samasya aayi. Kripya dubara try karein.',
      );
    } finally {
      setIsSubmittingKyc(false);
    }
  };

  // OWNER-ONLY: Toggle driver availability or delete live driver
  const handleOwnerToggleDriverAvailability = async (driver: Driver) => {
    if (!isOwner || busyDriverId) return;
    setBusyDriverId(driver.id);
    try {
      const updated = await updateDriver(driver.id, { is_available: !driver.is_available });
      if (updated) {
        onDriversChange((prev) => prev.map((d) => (d.id === driver.id ? updated : d)));
      }
    } finally {
      setBusyDriverId(null);
    }
  };

  const handleOwnerDeleteDriver = async (driverId: string) => {
    if (!isOwner || busyDriverId) return;
    setBusyDriverId(driverId);
    try {
      const target = drivers.find((d) => d.id === driverId);
      const ok = await deleteDriver(driverId);
      if (ok) {
        onDriversChange((prev) => prev.filter((d) => d.id !== driverId));
        setActionToast('Driver live list se delete kar diya gaya.');
        void logAdminActivity({
          action_type: 'driver_deleted',
          actor: 'Owner Admin',
          title: `Driver Deleted: ${target?.driver_name || driverId}`,
          details: target ? `${target.vehicle_number} · +91 ${target.mobile_number}` : '',
          target_id: driverId,
        });
      }
    } finally {
      setConfirmDeleteDriverId(null);
      setBusyDriverId(null);
    }
  };

  // OWNER-ONLY: Manage Field Agents
  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setAgentFormError('');

    const cleanName = newAgentName.trim();
    const cleanPhone = sanitizeMobileNumber(newAgentPhone);
    const cleanPin = newAgentPin.trim().slice(0, 24);

    if (cleanName.length < 2) {
      setAgentFormError('Agent ka naam daalein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setAgentFormError('Agent ka 10-digit mobile number daalein.');
      return;
    }
    if (cleanPin.length < 4) {
      setAgentFormError('Agent Password / PIN kam se kam 4 characters ka daalein.');
      return;
    }

    setIsSavingAgent(true);
    try {
      const created = await createVerificationAgent({
        agent_name: cleanName,
        agent_phone: cleanPhone,
        agent_pin: cleanPin,
      });
      setAgents((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      setNewAgentName('');
      setNewAgentPhone('');
      setNewAgentPin('');
      setActionToast(`Field Agent "${created.agent_name}" add ho gaye!`);
      void logAdminActivity({
        action_type: 'agent_created',
        actor: 'Owner Admin',
        title: `Field Agent Added: ${created.agent_name}`,
        details: `Mobile: +91 ${created.agent_phone}`,
        target_id: created.id,
      });
    } finally {
      setIsSavingAgent(false);
    }
  };

  const handleToggleAgent = async (agent: VerificationAgent) => {
    if (!isOwner) return;
    setBusyAgentId(agent.id);
    try {
      const updated = await toggleVerificationAgentActive(agent);
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    if (!isOwner) return;
    setBusyAgentId(agentId);
    try {
      await deleteVerificationAgent(agentId);
      setAgents((prev) => prev.filter((a) => a.id !== agentId));
    } finally {
      setBusyAgentId(null);
    }
  };

  // OWNER-ONLY: Change Owner Master PIN
  const handleUpdateOwnerPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setOwnerPinMsg('');
    const clean = newOwnerPin.replace(/\D/g, '').trim();
    if (clean.length < 4 || clean.length > 8) {
      setOwnerPinMsg('PIN 4 se 8 digits ka numeric hona chahiye.');
      return;
    }
    if (setOwnerPortalPin(clean)) {
      setNewOwnerPin('');
      setOwnerPinMsg('Owner Master PIN safaltapoorvak badal gaya hai!');
    }
  };

  const handleCopySql = async () => {
    if (!isOwner) return;
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const formatDateTime = (iso: string) => {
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
      aria-label="Owner Admin and Field Agent Verification Portal"
    >
      {/* Top Header */}
      <header className="shrink-0 bg-[#0F172A] text-white border-b border-slate-800 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFD000] text-[#0F172A] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {session?.role === 'agent' ? 'Field Manager KYC Portal' : 'Verification Portal'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                {session
                  ? `${session.label} · Fast KYC & 1-Tap Approval`
                  : 'Owner Admin & Field Agent Login'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {session && (
              <>
                <button
                  type="button"
                  onClick={() => void loadPortalData(isOwner)}
                  aria-label="Refresh applications"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin text-[#FFD000]' : ''}`} />
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setShowSql((prev) => !prev)}
                    title="Supabase SQL Schema"
                    className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-[#FFD000]" />
                    <span className="hidden sm:inline">SQL</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSession(null);
                    setIsFastKycOpen(false);
                    setWelcomeKit(null);
                    setActionToast('');
                  }}
                  className="h-9 px-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close verification portal"
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-3xl mx-auto pb-12">
          {!session ? (
            /* ============================================================ */
            /* LOGIN VIEW: OWNER ADMIN OR FIELD VERIFICATION AGENT          */
            /* ============================================================ */
            <div className="max-w-md mx-auto mt-4 rounded-3xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-lg p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setLoginRole('owner');
                    setLoginError('');
                  }}
                  className={`h-10 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    loginRole === 'owner'
                      ? 'bg-[#FACC15] text-[#0F172A] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Owner Login</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLoginRole('agent');
                    setLoginError('');
                  }}
                  className={`h-10 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    loginRole === 'agent'
                      ? 'bg-[#FACC15] text-[#0F172A] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Field Agent</span>
                </button>
              </div>

              {loginError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs text-red-700 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {loginRole === 'owner' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Owner Master PIN *
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        required
                        autoFocus
                        value={ownerPinInput}
                        onChange={(e) => {
                          setOwnerPinInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                          if (loginError) setLoginError('');
                        }}
                        placeholder="Enter Owner PIN (Default: 9999)"
                        className="w-full h-12 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-4 pr-11 text-sm font-plate tracking-[0.25em] text-[#0F172A] dark:text-white placeholder:font-sans placeholder:tracking-normal focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-500 flex items-center justify-center cursor-pointer"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Agent Mobile Number *
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        autoFocus
                        value={agentPhoneInput}
                        onChange={(e) => {
                          setAgentPhoneInput(sanitizeMobileNumber(e.target.value));
                          if (loginError) setLoginError('');
                        }}
                        placeholder="10 digit agent mobile number"
                        className="w-full h-12 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-4 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Agent Password / PIN *
                      </label>
                      <div className="relative">
                        <input
                          type={showPin ? 'text' : 'password'}
                          maxLength={24}
                          required
                          value={agentPinInput}
                          onChange={(e) => {
                            setAgentPinInput(e.target.value.slice(0, 24));
                            if (loginError) setLoginError('');
                          }}
                          placeholder="Enter Password or PIN"
                          className="w-full h-12 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-4 pr-11 text-sm font-plate tracking-[0.15em] text-[#0F172A] dark:text-white placeholder:font-sans placeholder:tracking-normal focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((prev) => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-500 flex items-center justify-center cursor-pointer"
                        >
                          {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#0F172A] font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  {isLoggingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 stroke-[2.4]" />
                  )}
                  <span>
                    {loginRole === 'owner' ? 'Unlock Owner Portal' : 'Login as Field Agent'}
                  </span>
                </button>
              </form>
            </div>
          ) : (
            /* ============================================================ */
            /* AUTHENTICATED PORTAL DASHBOARD (OWNER OR FIELD AGENT)        */
            /* ============================================================ */
            <div className="space-y-4">
              {showSql && isOwner && (
                <div className="rounded-2xl bg-[#0F172A] text-slate-200 border border-slate-700 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#FFD000]">
                      Supabase SQL Setup (drivers, driver_applications &amp; verification_agents)
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="h-8 px-3 rounded-lg bg-[#FFD000] text-[#0F172A] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                    </button>
                  </div>
                  <pre className="max-h-48 overflow-auto text-[11px] font-plate bg-black/40 p-3 rounded-xl text-emerald-300">
                    {SUPABASE_SETUP_SQL}
                  </pre>
                </div>
              )}

              {/* 1-TAP WHATSAPP WELCOME KIT BANNER (Shown immediately after any approval!) */}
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
                      aria-label="Dismiss welcome kit"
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
                    className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
                  >
                    <WhatsAppIcon className="w-4 h-4 shrink-0" />
                    <span>Send ID &amp; PIN on WhatsApp</span>
                  </a>
                </div>
              )}

              {actionToast && !welcomeKit && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{actionToast}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionToast('')}
                    className="p-1 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Top Fast-Track CTA Bar: + Fast On-Spot Driver KYC */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsFastKycOpen((prev) => !prev);
                    setKycError('');
                  }}
                  className={`h-12 px-5 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-[0.99] ${
                    isFastKycOpen
                      ? 'bg-slate-900 dark:bg-slate-800 text-white border border-slate-700'
                      : 'bg-[#FFD000] hover:bg-yellow-300 text-[#0F172A] border border-amber-400/70'
                  }`}
                >
                  {isFastKycOpen ? (
                    <>
                      <X className="w-4 h-4 stroke-[2.5]" />
                      <span>Close Fast On-Spot KYC</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 stroke-[2.5]" />
                      <span>+ Fast On-Spot Driver KYC</span>
                    </>
                  )}
                </button>

                {session.role === 'agent' && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-[11px] font-bold text-blue-800 dark:text-blue-300">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Field Agent Mode · Instant KYC &amp; Approval Enabled</span>
                  </div>
                )}
              </div>

              {/* ============================================================ */}
              {/* ON-SPOT "FAST KYC & INSTANT APPROVE" FORM                    */}
              {/* ============================================================ */}
              {isFastKycOpen && (
                <form
                  onSubmit={handleFastKycSubmit}
                  className="rounded-2xl bg-white dark:bg-[#111827] border-2 border-[#FFD000] shadow-md p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
                        <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                        <span>Fast On-Spot Driver KYC &amp; Instant Approve</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Driver ke saath khade hokar live photo + exact Stand GPS capture karein aur turant LIVE approve karein.
                      </p>
                    </div>
                  </div>

                  {kycError && (
                    <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{kycError}</span>
                    </div>
                  )}

                  {/* Name & Mobile */}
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
                        placeholder="e.g. Ramesh"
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
                        placeholder="e.g. Yadav"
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
                        4-Digit Login PIN (Auto if empty)
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={4}
                        value={kycCustomPin}
                        onChange={(e) => setKycCustomPin(sanitizeDriverPin(e.target.value))}
                        placeholder={
                          kycMobile.length >= 4
                            ? `Default: ${getDefaultPinForMobile(kycMobile)}`
                            : 'Auto last 4 digits'
                        }
                        className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* Vehicle Type Toggle */}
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

                  {/* Vehicle Number & Stand */}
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
                        Nazdiki Chauraha / Stand Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={kycStandArea}
                        onChange={(e) => setKycStandArea(e.target.value)}
                        placeholder="e.g. Lanka Chauraha Stand"
                        className="w-full h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* Live Camera Selfie + Live Camera Vehicle Photo */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block cursor-pointer">
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Live Camera Selfie *
                      </span>
                      <div className="relative aspect-[4/3] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-[#F4F7FB] dark:bg-[#090D16] overflow-hidden flex flex-col items-center justify-center gap-1.5 text-center p-2 hover:border-[#FACC15] transition-colors">
                        {kycSelfPreview ? (
                          <img
                            src={kycSelfPreview}
                            alt="Driver live selfie preview"
                            className="w-full h-full object-cover absolute inset-0"
                          />
                        ) : (
                          <>
                            <Camera className="w-6 h-6 text-blue-600 dark:text-[#FACC15]" />
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                              Tap to Capture Selfie
                            </span>
                          </>
                        )}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => handleKycPhotoPick(e, 'self')}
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
                            alt="Vehicle live photo preview"
                            className="w-full h-full object-cover absolute inset-0"
                          />
                        ) : (
                          <>
                            <Camera className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                              Tap to Capture Vehicle
                            </span>
                          </>
                        )}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => handleKycPhotoPick(e, 'vehicle')}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Capture Current Stand GPS */}
                  <div className="rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                          Exact Stand Coordinates (2 km Filter Ready)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {hasValidCoordinates(kycLat, kycLng)
                            ? `Locked GPS: ${kycLat!.toFixed(5)}, ${kycLng!.toFixed(5)}`
                            : 'Stand par khade hokar GPS lock karein'}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isCapturingGps}
                        onClick={handleCaptureStandGps}
                        className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {isCapturingGps ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isCapturingGps ? 'Locating...' : 'Capture Current Stand GPS'}
                        </span>
                      </button>
                    </div>
                    {kycGpsMessage && (
                      <p
                        className={`text-[11px] font-bold ${
                          hasValidCoordinates(kycLat, kycLng)
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {kycGpsMessage}
                      </p>
                    )}
                  </div>

                  {/* Submit Instant Approve */}
                  <button
                    type="submit"
                    disabled={isSubmittingKyc}
                    className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    {isSubmittingKyc ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Uploading Photos &amp; Approving Live...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 stroke-[2.4]" />
                        <span>Verify &amp; Approve Live Now</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Filter Tabs (Owner sees Live Drivers & Managers/Agents; Agents NEVER see them) */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('pending')}
                  className={`h-10 px-4 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'pending'
                      ? 'bg-[#FACC15] text-[#0F172A] shadow-xs'
                      : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pending ({pendingApps.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('approved')}
                  className={`h-10 px-4 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'approved'
                      ? 'bg-[#16A34A] text-white shadow-xs'
                      : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approved ({approvedApps.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('rejected')}
                  className={`h-10 px-4 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'rejected'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Rejected ({rejectedApps.length})</span>
                </button>

                {isOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('live')}
                      className={`h-10 px-4 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                        activeTab === 'live'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-[#0F172A] shadow-xs'
                          : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <CarFront className="w-3.5 h-3.5" />
                      <span>Live Drivers ({liveDrivers.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('agents')}
                      className={`h-10 px-4 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                        activeTab === 'agents'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Managers / Agents ({agents.length})</span>
                    </button>
                  </>
                )}
              </div>

              {/* 1-Tap Search Bar (Shown on Pending, Approved, Rejected & Owner Live Drivers) */}
              {activeTab !== 'agents' && (
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === 'live'
                        ? 'Search live drivers by mobile, name, plate, or approver...'
                        : '1-Tap Search by mobile number, driver name, plate, or stand...'
                    }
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
              )}

              {/* ============================================================ */}
              {/* TAB: MANAGERS / VERIFICATION AGENTS (OWNER ONLY)             */}
              {/* ============================================================ */}
              {activeTab === 'agents' && isOwner ? (
                <div className="space-y-4">
                  {/* Add Field Verification Agent Form */}
                  <form
                    onSubmit={handleAddAgent}
                    className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                        Add Field Manager / Verification Agent
                      </h3>
                    </div>

                    {agentFormError && (
                      <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
                        {agentFormError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={newAgentName}
                        onChange={(e) => setNewAgentName(e.target.value)}
                        placeholder="Agent Name"
                        className="h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-blue-500"
                      />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={newAgentPhone}
                        onChange={(e) => setNewAgentPhone(sanitizeMobileNumber(e.target.value))}
                        placeholder="10-Digit Phone"
                        className="h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                      />
                      <input
                        type="text"
                        maxLength={24}
                        required
                        value={newAgentPin}
                        onChange={(e) => setNewAgentPin(e.target.value.slice(0, 24))}
                        placeholder="Password / PIN"
                        className="h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingAgent}
                      className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSavingAgent ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      <span>Add Verification Agent</span>
                    </button>
                  </form>

                  {/* Agents List */}
                  <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                    {agents.length === 0 ? (
                      <div className="p-6 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        Abhi koi Field Verification Agent add nahi hai. Upar form se trusted agents
                        add karein.
                      </div>
                    ) : (
                      agents.map((agent) => (
                        <div
                          key={agent.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                                {agent.agent_name}
                              </p>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  agent.is_active
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                    : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400'
                                }`}
                              >
                                {agent.is_active ? 'Active' : 'Deactivated'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-plate text-slate-600 dark:text-slate-400">
                              +91 {agent.agent_phone} · PIN: {agent.agent_pin}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyAgentId === agent.id}
                              onClick={() => void handleToggleAgent(agent)}
                              className={`h-9 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                agent.is_active
                                  ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                              }`}
                            >
                              {agent.is_active ? 'Deactivate' : 'Activate'}
                            </button>

                            <button
                              type="button"
                              disabled={busyAgentId === agent.id}
                              onClick={() => void handleDeleteAgent(agent.id)}
                              aria-label="Delete agent"
                              className="w-9 h-9 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Change Owner Master PIN (Owner Only) */}
                  <form
                    onSubmit={handleUpdateOwnerPin}
                    className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                      <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                        Change Owner Master PIN
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={8}
                        value={newOwnerPin}
                        onChange={(e) => setNewOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                        placeholder="New 4-8 digit Owner PIN"
                        className="flex-1 h-11 rounded-xl bg-[#F4F7FB] dark:bg-[#090D16] border border-[#E2E8F0] dark:border-slate-800 px-3.5 text-sm font-plate text-[#0F172A] dark:text-white placeholder:font-sans focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        className="h-11 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-extrabold text-xs sm:text-sm cursor-pointer shrink-0"
                      >
                        Update PIN
                      </button>
                    </div>
                    {ownerPinMsg && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {ownerPinMsg}
                      </p>
                    )}
                  </form>
                </div>
              ) : activeTab === 'live' && isOwner ? (
                /* ============================================================ */
                /* TAB: OWNER LIVE DRIVERS AUDIT LIST (STRICTLY OWNER ONLY)     */
                /* ============================================================ */
                <div className="space-y-3">
                  {filteredLiveDrivers.length === 0 ? (
                    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Koi live driver match nahi hua.
                    </div>
                  ) : (
                    filteredLiveDrivers.map((driver) => {
                      const cleanPhone = sanitizeMobileNumber(driver.mobile_number);
                      const permanentId = getPermanentDriverIdFromPhone(cleanPhone);
                      const approvedByLabel =
                        driver.approved_by || appApproverByPhone.get(cleanPhone) || 'Owner Admin';
                      const isBusy = busyDriverId === driver.id;
                      const isConfirmingDelete = confirmDeleteDriverId === driver.id;

                      return (
                        <article
                          key={driver.id}
                          className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5"
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="w-20 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 shrink-0">
                              <VehicleImage
                                src={driver.photo_url}
                                alt={driver.driver_name}
                                vehicleType={driver.vehicle_type}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                                  {driver.driver_name}
                                </h3>
                                <span className="font-plate text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#FACC15] text-[#0F172A]">
                                  {driver.vehicle_number}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                                {driver.vehicle_type} · +91 {cleanPhone} · {permanentId}
                              </p>
                              <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                                {driver.stand_area}
                              </p>

                              {/* Audit Badge: Approved by [Owner / Agent Name] + PIN */}
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 font-bold">
                                  <ShieldCheck className="w-3 h-3 shrink-0" />
                                  <span>Approved by: {approvedByLabel}</span>
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-plate font-bold">
                                  <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15]" />
                                  PIN: {driver.driver_pin || 'N/A'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Owner-Only Controls */}
                          <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleOwnerToggleDriverAvailability(driver)}
                              className={`h-9 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                driver.is_available
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-red-50 dark:bg-red-500/15 border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {driver.is_available ? 'Online' : 'Offline'}
                            </button>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleOwnerDeleteDriver(driver.id)}
                                  className="h-9 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDriverId(null)}
                                  className="h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDriverId(driver.id)}
                                aria-label={`Delete ${driver.driver_name}`}
                                className="w-9 h-9 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              ) : isLoadingData ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-[#FACC15]" />
                  <span className="text-xs font-semibold">Loading applications...</span>
                </div>
              ) : visibleApps.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-10 text-center space-y-2">
                  <p className="text-base font-extrabold text-[#0F172A] dark:text-white">
                    {searchQuery
                      ? 'Search se koi application match nahi hui'
                      : `Koi ${activeTab === 'pending' ? 'Pending' : activeTab === 'approved' ? 'Approved' : 'Rejected'} Application Nahi Hai`}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {searchQuery
                      ? 'Mobile number ya naam check karein, ya "+ Fast On-Spot Driver KYC" se turant register karein.'
                      : 'Jab naye drivers apply karenge ya "+ Fast On-Spot Driver KYC" bharenge, woh yahan dikhai denge.'}
                  </p>
                </div>
              ) : (
                /* ============================================================ */
                /* APPLICATION REVIEW CARDS (PENDING / APPROVED / REJECTED)     */
                /* ============================================================ */
                <div className="space-y-4">
                  {visibleApps.map((app) => {
                    const fullName = getApplicationFullName(app);
                    const draftPin = pinDrafts[app.id] ?? getDefaultPinForMobile(app.mobile_number);
                    const isBusy = busyAppId === app.id;
                    const resolvedPin = app.assigned_pin || getDefaultPinForMobile(app.mobile_number);
                    const welcomeKitHref = buildDriverWelcomeKitWhatsAppUrl({
                      driverName: fullName,
                      mobileNumber: app.mobile_number,
                      vehicleNumber: app.vehicle_number,
                      standArea: app.stand_area,
                      assignedPin: resolvedPin,
                      approvedBy: app.approved_by || session.label,
                    });

                    return (
                      <article
                        key={app.id}
                        className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm overflow-hidden"
                      >
                        {/* Side-by-Side Self Photo & Vehicle Photo */}
                        <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#090D16] p-2">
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

                        {/* Applicant Details */}
                        <div className="p-4 space-y-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                                {fullName}
                              </h3>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                Applied: {formatDateTime(app.created_at)}
                                {app.approved_by ? ` · ${app.approved_by}` : ''}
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

                          {/* Direct Live Verification Buttons: Call Applicant & WhatsApp Video Verify */}
                          <div className="grid grid-cols-2 gap-2">
                            <a
                              href={buildCallUrl(app.mobile_number)}
                              className="h-10 rounded-xl bg-white hover:bg-blue-50 dark:bg-[#090D16] dark:hover:bg-blue-950/40 border border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                              <span>Call Applicant</span>
                            </a>

                            <a
                              href={buildApplicantWhatsAppVerifyUrl(app)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-10 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
                            >
                              <Video className="w-3.5 h-3.5 shrink-0" />
                              <span>WhatsApp Video Verify</span>
                            </a>
                          </div>

                          {/* Verify & Approve Live / Reject Controls for Pending Applications */}
                          {app.status === 'pending' && (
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
                                  onClick={() => void handleApproveApp(app)}
                                  className="sm:col-span-2 h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-4 h-4" />
                                  )}
                                  <span>Verify &amp; Approve Live</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRejectApp(app)}
                                  className="h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 disabled:opacity-60 text-red-700 dark:text-red-300 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>Reject</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Approved Status + 1-Tap Re-Send WhatsApp Welcome Kit */}
                          {app.status === 'approved' && (
                            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Approved by: {app.approved_by || 'Owner Admin'}</span>
                                </span>
                                <span className="font-plate font-bold text-slate-700 dark:text-slate-300">
                                  ID: {getPermanentDriverIdFromPhone(app.mobile_number)} · PIN: {resolvedPin}
                                </span>
                              </div>

                              <a
                                href={welcomeKitHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                                <span>Send ID &amp; PIN on WhatsApp</span>
                              </a>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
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
