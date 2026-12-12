import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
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
  Mail,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  Sliders,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  ADMIN_ACTIVITY_LOGS_TABLE,
  APP_SETTINGS_TABLE,
  SUPABASE_SETUP_SQL,
  VERIFICATION_AGENTS_TABLE,
} from '../lib/supabase';
import {
  ACTIVITY_LOGS_LOCAL_KEY,
  ACTIVITY_LOGS_UPDATED_EVENT,
  APP_SETTINGS_LOCAL_KEY,
  APP_SETTINGS_UPDATED_EVENT,
  changeAdminPassword,
  fetchAdminActivityLogs,
  fetchAppSettings,
  formatActivityTimestamp,
  logAdminActivity,
  readCachedAppSettings,
  updateAppSettings,
  type AdminActivityLog,
  type AppSettings,
} from '../services/adminControlService';
import {
  createVerificationAgent,
  deleteVerificationAgent,
  fetchAllVerificationAgents,
  sanitizeAgentSecret,
  toggleVerificationAgentActive,
} from '../services/driverApplicationService';
import {
  buildCallUrl,
  createDriver,
  formatVehicleNumber,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  uploadVehiclePhoto,
} from '../services/driverService';
import { subscribeToRealtimeTables } from '../services/realtimeSyncService';
import type { Driver, VehicleType, VerificationAgent } from '../types/driver';
import { hasValidCoordinates, parseCoordinate } from '../utils/location';

type SettingsSection = 'controls' | 'fleet' | 'security' | 'audit';
type FleetSubTab = 'add-vehicle' | 'agents';
type AuditFilter = 'all' | 'drivers' | 'rides' | 'complaints' | 'security';

interface AdminSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDriverAdded: (driver: Driver) => void;
  onAppSettingsChanged?: (settings: AppSettings) => void;
}

export const AdminSettingsModal: React.FC<AdminSettingsModalProps> = ({
  isOpen,
  onClose,
  onDriverAdded,
  onAppSettingsChanged,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>('controls');
  const [fleetSubTab, setFleetSubTab] = useState<FleetSubTab>('add-vehicle');

  // Operational App Settings state
  const [appSettings, setAppSettings] = useState<AppSettings>(() => readCachedAppSettings());
  const [maintenanceDraft, setMaintenanceDraft] = useState(appSettings.maintenance_notice);
  const [supportEmailDraft, setSupportEmailDraft] = useState(appSettings.support_email);
  const [emergencyNumberDraft, setEmergencyNumberDraft] = useState(appSettings.emergency_number);
  const [helpdeskNoteDraft, setHelpdeskNoteDraft] = useState(appSettings.helpdesk_note);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Admin Password Update state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Fleet: Add New Vehicle / Driver form state
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newWhatsapp, setNewWhatsapp] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newType, setNewType] = useState<VehicleType>('E-Rickshaw (Toto)');
  const [newPlate, setNewPlate] = useState('');
  const [newStand, setNewStand] = useState('');
  const [newSeating, setNewSeating] = useState('4 Seater • Reserve & Local');
  const [newAvailable, setNewAvailable] = useState(true);
  const [newLat, setNewLat] = useState('');
  const [newLng, setNewLng] = useState('');
  const [isLocatingAdd, setIsLocatingAdd] = useState(false);
  const [addLocationMsg, setAddLocationMsg] = useState('');
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState('');
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);

  // Fleet: Agents Management state
  const [agents, setAgents] = useState<VerificationAgent[]>([]);
  const [isLoadingAgents, setIsLoadingAgents] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [newAgentPin, setNewAgentPin] = useState('');
  const [isCreatingAgent, setIsCreatingAgent] = useState(false);
  const [agentError, setAgentError] = useState('');
  const [agentSuccess, setAgentSuccess] = useState('');
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);
  const [confirmDeleteAgentId, setConfirmDeleteAgentId] = useState<string | null>(null);

  // Complete Activity & Audit Log state
  const [activityLogs, setActivityLogs] = useState<AdminActivityLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');
  const [auditSearch, setAuditSearch] = useState('');

  const syncSettingsData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoadingAgents(true);
        setIsLoadingLogs(true);
      }
      try {
        const [loadedSettings, loadedAgents, loadedLogs] = await Promise.all([
          fetchAppSettings(),
          fetchAllVerificationAgents(),
          fetchAdminActivityLogs(120),
        ]);
        setAppSettings(loadedSettings);
        if (!silent) {
          setMaintenanceDraft(loadedSettings.maintenance_notice);
          setSupportEmailDraft(loadedSettings.support_email);
          setEmergencyNumberDraft(loadedSettings.emergency_number);
          setHelpdeskNoteDraft(loadedSettings.helpdesk_note);
        }
        setAgents(loadedAgents);
        setActivityLogs(loadedLogs);
      } finally {
        if (!silent) {
          setIsLoadingAgents(false);
          setIsLoadingLogs(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) return;
    setSettingsFeedback(null);
    setPasswordFeedback(null);
    setAddError('');
    setAddSuccess('');
    setAgentError('');
    setAgentSuccess('');
    setConfirmDeleteAgentId(null);

    void syncSettingsData(false);

    const unsubscribe = subscribeToRealtimeTables({
      channelName: 'lar-admin-settings-live',
      tables: [APP_SETTINGS_TABLE, ADMIN_ACTIVITY_LOGS_TABLE, VERIFICATION_AGENTS_TABLE],
      storageKeys: [APP_SETTINGS_LOCAL_KEY, ACTIVITY_LOGS_LOCAL_KEY],
      windowEvents: [APP_SETTINGS_UPDATED_EVENT, ACTIVITY_LOGS_UPDATED_EVENT],
      onTableChange: () => {
        void syncSettingsData(true);
      },
      onFallbackPoll: () => {
        void syncSettingsData(true);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [isOpen, syncSettingsData]);

  useBackHandler('admin-settings-panel', isOpen, onClose);

  const filteredLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (auditFilter === 'drivers' && !log.action_type.startsWith('driver_')) return false;
      if (auditFilter === 'rides' && !log.action_type.startsWith('ride_')) return false;
      if (auditFilter === 'complaints' && !log.action_type.startsWith('complaint_')) return false;
      if (
        auditFilter === 'security' &&
        !['security_updated', 'settings_updated', 'admin_login', 'agent_created', 'agent_toggled', 'agent_deleted'].includes(
          log.action_type,
        )
      ) {
        return false;
      }

      if (!query) return true;
      const haystack = `${log.title} ${log.details} ${log.actor} ${log.action_type}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [activityLogs, auditFilter, auditSearch]);

  if (!isOpen) return null;

  // Operational Toggle Handlers
  const handleToggleDriverRegistration = async () => {
    const nextValue = !appSettings.allow_driver_registration;
    setIsSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const { settings: updated } = await updateAppSettings({
        allow_driver_registration: nextValue,
      });
      setAppSettings(updated);
      onAppSettingsChanged?.(updated);
      await logAdminActivity({
        action_type: 'settings_updated',
        actor: 'Owner Admin',
        title: nextValue
          ? 'Driver Self-Registration Enabled'
          : 'Driver Self-Registration Paused',
        details: nextValue
          ? 'New drivers can submit joining applications from the app.'
          : 'New driver self-registration is temporarily paused by Owner.',
      });
      setSettingsFeedback({
        type: 'success',
        message: nextValue
          ? 'New Driver Self-Registration is now ON.'
          : 'New Driver Self-Registration is now OFF.',
      });
      void syncSettingsData(true);
    } catch {
      setSettingsFeedback({
        type: 'error',
        message: 'Could not update registration setting. Please try again.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleToggleRideBooking = async () => {
    const nextValue = !appSettings.ride_booking_enabled;
    setIsSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const notice = maintenanceDraft.trim() || appSettings.maintenance_notice;
      const { settings: updated } = await updateAppSettings({
        ride_booking_enabled: nextValue,
        maintenance_notice: notice,
      });
      setAppSettings(updated);
      setMaintenanceDraft(updated.maintenance_notice);
      onAppSettingsChanged?.(updated);
      await logAdminActivity({
        action_type: 'settings_updated',
        actor: 'Owner Admin',
        title: nextValue ? 'Live Ride Booking Resumed' : 'Live Ride Booking Paused (Maintenance)',
        details: nextValue
          ? 'Live customer ride booking and OTP generation are active.'
          : `Paused with notice: "${notice}"`,
      });
      setSettingsFeedback({
        type: 'success',
        message: nextValue
          ? 'Live Ride Booking Service is now LIVE.'
          : 'Maintenance / Pause mode enabled across all user screens.',
      });
      void syncSettingsData(true);
    } catch {
      setSettingsFeedback({
        type: 'error',
        message: 'Could not update booking service mode. Please try again.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveMaintenanceNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = maintenanceDraft.trim();
    if (trimmed.length < 5) {
      setSettingsFeedback({
        type: 'error',
        message: 'Please enter a clear maintenance notice message (at least 5 characters).',
      });
      return;
    }
    setIsSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const { settings: updated } = await updateAppSettings({
        maintenance_notice: trimmed,
      });
      setAppSettings(updated);
      onAppSettingsChanged?.(updated);
      await logAdminActivity({
        action_type: 'settings_updated',
        actor: 'Owner Admin',
        title: 'Maintenance Notice Updated',
        details: trimmed,
      });
      setSettingsFeedback({
        type: 'success',
        message: 'Maintenance notice saved and synced in real time.',
      });
      void syncSettingsData(true);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveSupportSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = supportEmailDraft.trim();
    const cleanEmergency = emergencyNumberDraft.replace(/[^0-9+]/g, '').trim();
    const cleanHelpdeskNote = helpdeskNoteDraft.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSettingsFeedback({
        type: 'error',
        message: 'Please enter a valid Official Support Email address.',
      });
      return;
    }
    if (cleanEmergency.length < 3) {
      setSettingsFeedback({
        type: 'error',
        message: 'Please enter a valid Emergency Helpline Number (e.g. 112).',
      });
      return;
    }

    setIsSavingSettings(true);
    setSettingsFeedback(null);
    try {
      const { settings: updated } = await updateAppSettings({
        support_email: cleanEmail,
        emergency_number: cleanEmergency,
        helpdesk_note:
          cleanHelpdeskNote || 'Contact us for trip help, driver feedback, or support',
      });
      setAppSettings(updated);
      setSupportEmailDraft(updated.support_email);
      setEmergencyNumberDraft(updated.emergency_number);
      setHelpdeskNoteDraft(updated.helpdesk_note);
      onAppSettingsChanged?.(updated);
      await logAdminActivity({
        action_type: 'settings_updated',
        actor: 'Owner Admin',
        title: 'Support Email & Emergency Settings Updated',
        details: `Support: ${updated.support_email} · Emergency: ${updated.emergency_number}`,
      });
      setSettingsFeedback({
        type: 'success',
        message: 'Support email & helpdesk info updated live across the app.',
      });
      void syncSettingsData(true);
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Security: Update Owner Admin Password
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    setIsUpdatingPassword(true);
    try {
      const result = await changeAdminPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!result.ok) {
        setPasswordFeedback({
          type: 'error',
          message: result.error || 'Could not update Admin password.',
        });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({
        type: 'success',
        message: result.syncedToCloud
          ? 'Owner Admin password updated in database! Your new password will be required on next login.'
          : 'Owner Admin password updated locally! Run the Supabase SQL setup if you also want it synced across other devices.',
      });
      void syncSettingsData(true);
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  // Fleet: Add Vehicle / Driver
  const captureCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setAddLocationMsg('GPS location is not available in this browser.');
      return;
    }
    setIsLocatingAdd(true);
    setAddLocationMsg('');
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setNewLat(pos.coords.latitude.toFixed(6));
          setNewLng(pos.coords.longitude.toFixed(6));
          setAddLocationMsg('Current stand GPS coordinates captured.');
          setIsLocatingAdd(false);
        },
        () => {
          setAddLocationMsg('Location permission denied or GPS off. You can enter coordinates manually.');
          setIsLocatingAdd(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } catch {
      setAddLocationMsg('Unable to fetch location right now.');
      setIsLocatingAdd(false);
    }
  };

  const handleAddVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    setAddSuccess('');
    const cleanMobile = sanitizeMobileNumber(newMobile);
    const cleanWhatsapp = newWhatsapp.trim() ? sanitizeMobileNumber(newWhatsapp) : '';
    const cleanPin = newPin.trim() ? sanitizeDriverPin(newPin) : '';

    if (
      newName.trim().length < 2 ||
      cleanMobile.length !== 10 ||
      newPlate.trim().length < 5 ||
      newStand.trim().length < 3
    ) {
      setAddError('Please fill in Driver Name, 10-digit Mobile Number, Vehicle Plate, and Stand Name.');
      return;
    }
    if (newWhatsapp.trim() !== '' && cleanWhatsapp.length !== 10) {
      setAddError('WhatsApp number must be 10 digits, or leave empty to use calling number.');
      return;
    }
    if (newPin.trim() !== '' && cleanPin.length !== 4) {
      setAddError('Driver PIN must be 4 digits (e.g. 1234), or leave empty.');
      return;
    }

    const parsedLat = parseCoordinate(newLat);
    const parsedLng = parseCoordinate(newLng);
    if ((newLat.trim() !== '' || newLng.trim() !== '') && !hasValidCoordinates(parsedLat, parsedLng)) {
      setAddError('Please enter valid Latitude (-90 to 90) and Longitude (-180 to 180), or leave both empty.');
      return;
    }

    setIsAddingVehicle(true);
    try {
      let photoUrl = '';
      if (newPhotoFile) {
        photoUrl = await uploadVehiclePhoto(newPhotoFile);
      }

      const created = await createDriver(
        {
          driver_name: newName.trim(),
          mobile_number: cleanMobile,
          whatsapp_number: cleanWhatsapp.length === 10 ? cleanWhatsapp : null,
          driver_pin: cleanPin.length === 4 ? cleanPin : null,
          vehicle_type: newType,
          vehicle_number: formatVehicleNumber(newPlate),
          stand_area: newStand.trim(),
          seating_info: newSeating.trim(),
          photo_url: photoUrl,
          approved_by: 'Owner Admin',
          is_available: newAvailable,
          is_blocked: false,
          latitude: parsedLat,
          longitude: parsedLng,
        },
        { isApproved: true },
      );

      onDriverAdded(created);
      await logAdminActivity({
        action_type: 'driver_added',
        actor: 'Owner Admin',
        title: `Added Live Driver: ${created.driver_name}`,
        details: `${created.vehicle_type} · ${created.vehicle_number} · +91 ${created.mobile_number} · ${created.stand_area}`,
        target_id: created.id,
      });

      setNewName('');
      setNewMobile('');
      setNewWhatsapp('');
      setNewPin('');
      setNewPlate('');
      setNewStand('');
      setNewLat('');
      setNewLng('');
      setAddLocationMsg('');
      setNewPhotoFile(null);
      setNewPhotoPreview('');
      setAddSuccess(`${created.driver_name} (${created.vehicle_number}) is now LIVE in the directory.`);
      void syncSettingsData(true);
    } catch {
      setAddError('Failed to add driver. Please check connection and try again.');
    } finally {
      setIsAddingVehicle(false);
    }
  };

  // Fleet: Agent Handlers
  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgentError('');
    setAgentSuccess('');

    const cleanName = newAgentName.trim();
    const cleanPhone = sanitizeMobileNumber(newAgentPhone);
    const cleanSecret = sanitizeAgentSecret(newAgentPin);

    if (cleanName.length < 2) {
      setAgentError('Please enter the Agent full name.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setAgentError('Please enter a valid 10-digit Agent mobile number.');
      return;
    }
    if (cleanSecret.length < 4) {
      setAgentError('Agent Password / PIN must be at least 4 characters.');
      return;
    }

    setIsCreatingAgent(true);
    try {
      const created = await createVerificationAgent({
        agent_name: cleanName,
        agent_phone: cleanPhone,
        agent_pin: cleanSecret,
      });
      setAgents((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      setNewAgentName('');
      setNewAgentPhone('');
      setNewAgentPin('');
      await logAdminActivity({
        action_type: 'agent_created',
        actor: 'Owner Admin',
        title: `Created Field Agent: ${created.agent_name}`,
        details: `Mobile: +91 ${created.agent_phone} · Can now log in via Driver Login.`,
        target_id: created.id,
      });
      setAgentSuccess(
        `Agent "${created.agent_name}" (+91 ${created.agent_phone}) created successfully!`,
      );
      void syncSettingsData(true);
    } catch {
      setAgentError('Unable to create Agent right now. Please try again.');
    } finally {
      setIsCreatingAgent(false);
    }
  };

  const handleToggleAgentStatus = async (agent: VerificationAgent) => {
    setBusyAgentId(agent.id);
    try {
      const updated = await toggleVerificationAgentActive(agent);
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
      await logAdminActivity({
        action_type: 'agent_toggled',
        actor: 'Owner Admin',
        title: updated.is_active
          ? `Activated Agent: ${agent.agent_name}`
          : `Deactivated Agent: ${agent.agent_name}`,
        details: `Mobile: +91 ${agent.agent_phone}`,
        target_id: agent.id,
      });
      void syncSettingsData(true);
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleDeleteAgent = async (agent: VerificationAgent) => {
    setBusyAgentId(agent.id);
    try {
      await deleteVerificationAgent(agent.id);
      setAgents((prev) => prev.filter((a) => a.id !== agent.id));
      setConfirmDeleteAgentId(null);
      await logAdminActivity({
        action_type: 'agent_deleted',
        actor: 'Owner Admin',
        title: `Removed Agent: ${agent.agent_name}`,
        details: `Mobile: +91 ${agent.agent_phone}`,
        target_id: agent.id,
      });
      void syncSettingsData(true);
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const getActivityCategoryStyle = (actionType: string) => {
    if (actionType.includes('blocked') || actionType.includes('deleted') || actionType.includes('rejected')) {
      return {
        label: 'Alert / Removal',
        textClass: 'text-red-700 dark:text-red-400',
        iconBg: 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400',
      };
    }
    if (actionType.includes('approved') || actionType.includes('added') || actionType.includes('resolved') || actionType.includes('unblocked')) {
      return {
        label: 'Approval / Active',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        iconBg: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      };
    }
    if (actionType.includes('security') || actionType.includes('settings') || actionType.includes('login')) {
      return {
        label: 'Security / Control',
        textClass: 'text-amber-700 dark:text-[#FACC15]',
        iconBg: 'bg-amber-50 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15]',
      };
    }
    return {
      label: 'Update',
      textClass: 'text-blue-700 dark:text-blue-400',
      iconBg: 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400',
    };
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex flex-col bg-slate-50 dark:bg-[#090D16] overflow-hidden transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Owner Admin Settings"
    >
      {/* Top Sticky Header */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to Admin Dashboard"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4.5 h-4.5 stroke-[2.3]" />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                Owner Admin Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Master Control Center · Fleet, Agents, App Access &amp; Activity Log
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Done</span>
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-5xl mx-auto space-y-5 pb-12">
          {/* 4-Section Master Navigation Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setActiveSection('controls')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'controls'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Sliders className="w-4 h-4 shrink-0" />
              <span className="truncate">App Controls</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('fleet')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'fleet'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <CarFront className="w-4 h-4 shrink-0" />
              <span className="truncate">Fleet &amp; Agents ({agents.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('security')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'security'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span className="truncate">Security</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveSection('audit');
                void syncSettingsData(false);
              }}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeSection === 'audit'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span className="truncate">Activity Log ({activityLogs.length})</span>
            </button>
          </div>

          {/* ================================================================ */}
          {/* SECTION C: APP ACCESS & OPERATIONAL CONTROLS                     */}
          {/* ================================================================ */}
          {activeSection === 'controls' && (
            <div className="space-y-4">
              {settingsFeedback && (
                <div
                  role="status"
                  className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 border ${
                    settingsFeedback.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                      : 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {settingsFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{settingsFeedback.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSettingsFeedback(null)}
                    className="p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Live Access Toggles */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-xs dark:shadow-none">
                <div className="px-5 py-4">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    App Access &amp; Operational Controls
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Real-time master switches synced to all user and driver devices immediately.
                  </p>
                </div>

                {/* Toggle 1: New Driver Self-Registration */}
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        New Driver Self-Registration
                      </p>
                      <span
                        className={`text-xs font-extrabold ${
                          appSettings.allow_driver_registration
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        · {appSettings.allow_driver_registration ? 'Open' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Control whether new Auto/Toto drivers can submit Joining / Apply requests from the app.
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={appSettings.allow_driver_registration}
                    disabled={isSavingSettings}
                    onClick={() => void handleToggleDriverRegistration()}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                      appSettings.allow_driver_registration
                        ? 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                        : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {appSettings.allow_driver_registration ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Toggle 2: Live Ride Booking Service + Maintenance Notice */}
                <div className="px-5 py-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          Live Ride Booking Service
                        </p>
                        <span
                          className={`text-xs font-extrabold ${
                            appSettings.ride_booking_enabled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-[#FACC15]'
                          }`}
                        >
                          · {appSettings.ride_booking_enabled ? 'Active' : 'Maintenance Mode'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Turn OFF to pause new ride bookings and show your custom maintenance notice to users.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={appSettings.ride_booking_enabled}
                      disabled={isSavingSettings}
                      onClick={() => void handleToggleRideBooking()}
                      className={`min-h-[42px] px-4 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                        appSettings.ride_booking_enabled
                          ? 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                          : 'bg-red-600 hover:bg-red-500 text-white'
                      }`}
                    >
                      {appSettings.ride_booking_enabled ? 'ON' : 'PAUSED'}
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => void handleSaveMaintenanceNotice(e)}
                    className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
                  >
                    <label
                      htmlFor="maintenance-notice-input"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Custom Maintenance / Pause Notice Message
                    </label>
                    <textarea
                      id="maintenance-notice-input"
                      rows={2}
                      value={maintenanceDraft}
                      onChange={(e) => setMaintenanceDraft(e.target.value)}
                      placeholder="Write the message users will see when ride booking is paused..."
                      className="w-full rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15] resize-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Displayed automatically whenever Live Ride Booking Service is OFF.
                      </span>
                      <button
                        type="submit"
                        disabled={isSavingSettings}
                        className="min-h-[36px] px-3.5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Notice</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* Official Support Email & Emergency Settings */}
              <form
                onSubmit={(e) => void handleSaveSupportSettings(e)}
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs dark:shadow-none"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                      Official Support Email &amp; Emergency Settings
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Updates Profile, Settings, and Support Care &amp; Safety screens in real time.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="support-email-input"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Official Support Email *
                    </label>
                    <input
                      id="support-email-input"
                      type="email"
                      required
                      value={supportEmailDraft}
                      onChange={(e) => setSupportEmailDraft(e.target.value)}
                      placeholder="localautoride@zohomail.in"
                      className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="emergency-number-input"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Emergency Police Helpline Number *
                    </label>
                    <input
                      id="emergency-number-input"
                      type="tel"
                      required
                      value={emergencyNumberDraft}
                      onChange={(e) =>
                        setEmergencyNumberDraft(e.target.value.replace(/[^0-9+]/g, '').slice(0, 15))
                      }
                      placeholder="112"
                      className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="helpdesk-note-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Helpdesk Info / Subtitle
                  </label>
                  <input
                    id="helpdesk-note-input"
                    type="text"
                    value={helpdeskNoteDraft}
                    onChange={(e) => setHelpdeskNoteDraft(e.target.value)}
                    placeholder="Contact us for trip help, driver feedback, or support"
                    className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {isSavingSettings ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Save Support &amp; Emergency Settings</span>
                </button>
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION B: FLEET & AGENT MANAGEMENT (MOVED FROM MAIN SCREEN)     */}
          {/* ================================================================ */}
          {activeSection === 'fleet' && (
            <div className="space-y-4">
              {/* Sub-switcher: + Add New Vehicle / Driver | Manage & Add Agents */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFleetSubTab('add-vehicle')}
                  className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    fleetSubTab === 'add-vehicle'
                      ? 'bg-white dark:bg-[#FACC15] text-slate-900 dark:text-[#090D16] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="truncate">Add New Vehicle</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFleetSubTab('agents')}
                  className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    fleetSubTab === 'agents'
                      ? 'bg-white dark:bg-[#FACC15] text-slate-900 dark:text-[#090D16] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="truncate">Manage &amp; Add Agents ({agents.length})</span>
                </button>
              </div>

              {/* SUB-TAB 1: + ADD NEW VEHICLE / DRIVER */}
              {fleetSubTab === 'add-vehicle' && (
                <form
                  onSubmit={(e) => void handleAddVehicleSubmit(e)}
                  className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4"
                >
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Add New Vehicle / Driver (Auto-Approved)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Register and auto-approve an Auto or E-Rickshaw driver directly into the live app.
                    </p>
                  </div>

                  {addError && (
                    <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200">
                      {addError}
                    </div>
                  )}
                  {addSuccess && (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{addSuccess}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    {(['E-Rickshaw (Toto)', 'Auto Rickshaw'] as VehicleType[]).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => {
                          setNewType(type);
                          setNewSeating(
                            type === 'E-Rickshaw (Toto)'
                              ? '4 Seater • Reserve & Local'
                              : '3 Seater • Reserve & Local',
                          );
                        }}
                        className={`h-12 rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                          newType === type
                            ? 'bg-[#FACC15] text-[#090D16] border-[#FACC15]'
                            : 'bg-slate-50 dark:bg-[#090D16] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Driver Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Driver full name"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Mobile Number *
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={newMobile}
                        onChange={(e) => setNewMobile(sanitizeMobileNumber(e.target.value))}
                        placeholder="10-digit mobile number"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        WhatsApp Number (Optional)
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={newWhatsapp}
                        onChange={(e) => setNewWhatsapp(sanitizeMobileNumber(e.target.value))}
                        placeholder="Leave blank to use calling number"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        4-Digit Driver Login PIN
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={newPin}
                        onChange={(e) => setNewPin(sanitizeDriverPin(e.target.value))}
                        placeholder="e.g. 1234"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate tracking-widest text-slate-900 dark:text-white placeholder:font-sans placeholder:tracking-normal focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Vehicle Number *
                      </label>
                      <input
                        type="text"
                        required
                        value={newPlate}
                        onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
                        placeholder="UP 55 AT 4521"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate uppercase text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Seating &amp; Service
                      </label>
                      <input
                        type="text"
                        value={newSeating}
                        onChange={(e) => setNewSeating(e.target.value)}
                        placeholder="4 Seater • Reserve & Local"
                        className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Primary Stand / Route Area *
                    </label>
                    <input
                      type="text"
                      required
                      value={newStand}
                      onChange={(e) => setNewStand(e.target.value)}
                      placeholder="Bus Stand · Station Road & Gaon Route"
                      className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Stand GPS Coordinates (Optional)
                      </span>
                      <button
                        type="button"
                        disabled={isLocatingAdd}
                        onClick={captureCurrentLocation}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] text-xs font-bold transition-colors cursor-pointer"
                      >
                        {isLocatingAdd ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>Use Current Location</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="number"
                        step="any"
                        value={newLat}
                        onChange={(e) => setNewLat(e.target.value)}
                        placeholder="Latitude (e.g. 26.8467)"
                        className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                      <input
                        type="number"
                        step="any"
                        value={newLng}
                        onChange={(e) => setNewLng(e.target.value)}
                        placeholder="Longitude (e.g. 80.9462)"
                        className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                      />
                    </div>
                    {addLocationMsg && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">{addLocationMsg}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 py-3">
                    <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Initial Live Duty Status
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewAvailable((prev) => !prev)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                        newAvailable
                          ? 'bg-emerald-500 text-[#090D16]'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {newAvailable ? 'Available' : 'Busy'}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Vehicle Photo
                    </label>
                    <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] hover:border-amber-500 dark:hover:border-[#FACC15]/60 p-4 cursor-pointer">
                      {newPhotoPreview ? (
                        <img
                          src={newPhotoPreview}
                          alt="Vehicle Preview"
                          className="w-full max-h-48 object-cover rounded-xl"
                        />
                      ) : (
                        <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 py-2">
                          <Upload className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                          <span>Upload Vehicle Photo</span>
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setNewPhotoFile(file);
                          setNewPhotoPreview(URL.createObjectURL(file));
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isAddingVehicle}
                    className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    {isAddingVehicle ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Driver...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Add Driver to Live App</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* SUB-TAB 2: MANAGE & ADD AGENTS */}
              {fleetSubTab === 'agents' && (
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => void handleCreateAgent(e)}
                    className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                        <UserPlus className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                          Create New Field Agent
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Agents sign in via Driver Login using their Mobile Number &amp; PIN to verify drivers on-spot.
                        </p>
                      </div>
                    </div>

                    {agentError && (
                      <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200">
                        {agentError}
                      </div>
                    )}
                    {agentSuccess && (
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{agentSuccess}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Agent Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={newAgentName}
                          onChange={(e) => setNewAgentName(e.target.value)}
                          placeholder="e.g. Rahul Verma"
                          className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Agent Mobile Number *
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          required
                          value={newAgentPhone}
                          onChange={(e) => setNewAgentPhone(sanitizeMobileNumber(e.target.value))}
                          placeholder="10-digit number"
                          className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Agent Password / PIN *
                        </label>
                        <input
                          type="text"
                          required
                          value={newAgentPin}
                          onChange={(e) => setNewAgentPin(e.target.value.slice(0, 24))}
                          placeholder="e.g. 4321"
                          className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingAgent}
                      className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                    >
                      {isCreatingAgent ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Creating Agent...</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4 stroke-[2.4]" />
                          <span>Create Agent Account</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Registered Agents List */}
                  <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        Registered Field Agents ({agents.length})
                      </h4>
                      {isLoadingAgents && (
                        <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-[#FACC15]" />
                      )}
                    </div>

                    {agents.length === 0 ? (
                      <div className="p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        No verification agents created yet. Use the form above to add your first agent.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {agents.map((agent) => {
                          const isAgentBusy = busyAgentId === agent.id;
                          const isConfirmingRemove = confirmDeleteAgentId === agent.id;
                          return (
                            <div
                              key={agent.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                                    {agent.agent_name}
                                  </p>
                                  <span
                                    className={`text-xs font-bold ${
                                      agent.is_active
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-red-600 dark:text-red-400'
                                    }`}
                                  >
                                    · {agent.is_active ? 'Active' : 'Inactive'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                                  <a
                                    href={buildCallUrl(agent.agent_phone)}
                                    className="font-plate font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                                  >
                                    <PhoneCall className="w-3 h-3" />
                                    <span>+91 {agent.agent_phone}</span>
                                  </a>
                                  <span className="inline-flex items-center gap-1 font-plate font-bold text-slate-700 dark:text-slate-300">
                                    <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15]" />
                                    <span>PIN: {agent.agent_pin}</span>
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isAgentBusy}
                                  onClick={() => void handleToggleAgentStatus(agent)}
                                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                    agent.is_active
                                      ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-200'
                                      : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                                  }`}
                                >
                                  {agent.is_active ? 'Deactivate' : 'Activate'}
                                </button>

                                {isConfirmingRemove ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isAgentBusy}
                                      onClick={() => void handleDeleteAgent(agent)}
                                      className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteAgentId(null)}
                                      className="min-h-[40px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isAgentBusy}
                                    onClick={() => setConfirmDeleteAgentId(agent.id)}
                                    aria-label={`Remove agent ${agent.agent_name}`}
                                    className="min-h-[40px] min-w-[40px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION A: SECURITY & ADMIN PASSWORD UPDATE                      */}
          {/* ================================================================ */}
          {activeSection === 'security' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => void handlePasswordSubmit(e)}
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs dark:shadow-none max-w-xl"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Update Owner Admin Password / PIN
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Encrypted and saved immediately to the backend database for your next login.
                    </p>
                  </div>
                </div>

                {passwordFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-semibold flex items-start gap-2 border ${
                      passwordFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-200'
                    }`}
                  >
                    {passwordFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{passwordFeedback.message}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-current-password"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Current Password *
                  </label>
                  <div className="relative">
                    <input
                      id="admin-current-password"
                      type={showCurrentPwd ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        if (passwordFeedback) setPasswordFeedback(null);
                      }}
                      placeholder="Enter current Admin password"
                      className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 pr-11 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPwd((prev) => !prev)}
                      aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-new-password"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    New Password / PIN *
                  </label>
                  <div className="relative">
                    <input
                      id="admin-new-password"
                      type={showNewPwd ? 'text' : 'password'}
                      required
                      minLength={4}
                      maxLength={64}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (passwordFeedback) setPasswordFeedback(null);
                      }}
                      placeholder="Minimum 4 characters"
                      className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 pr-11 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPwd((prev) => !prev)}
                      aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-confirm-password"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Confirm New Password *
                  </label>
                  <input
                    id="admin-confirm-password"
                    type={showNewPwd ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={64}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (passwordFeedback) setPasswordFeedback(null);
                    }}
                    placeholder="Re-enter new password"
                    className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                >
                  {isUpdatingPassword ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Update Admin Password</span>
                    </>
                  )}
                </button>
              </form>

              {/* Database Schema Reference Helper */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                    <Database className="w-4 h-4 text-amber-600 dark:text-[#FACC15] shrink-0" />
                    <span>Supabase Database Schema SQL (Settings, Audit Logs &amp; Fleet)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopySql()}
                      className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedSql ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSql((prev) => !prev)}
                      className="min-h-[36px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-[#FACC15]/15 text-xs font-bold text-amber-800 dark:text-[#FACC15] cursor-pointer"
                    >
                      {showSql ? 'Hide SQL' : 'View SQL'}
                    </button>
                  </div>
                </div>

                {showSql && (
                  <pre className="max-h-64 overflow-auto p-3 rounded-xl bg-slate-900 dark:bg-[#090D16] border border-slate-800 text-[11px] text-emerald-300 font-plate">
                    {SUPABASE_SETUP_SQL}
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION D: COMPLETE ACTIVITY & AUDIT LOG                         */}
          {/* ================================================================ */}
          {activeSection === 'audit' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                      Complete Activity &amp; Audit Log
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Chronological feed of approvals, edits, blocks, deleted rides, complaints &amp; security changes.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoadingLogs}
                    onClick={() => void syncSettingsData(false)}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Search activity by driver, agent, action, or details..."
                      className="w-full h-10 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'drivers', label: 'Drivers' },
                        { id: 'rides', label: 'Rides' },
                        { id: 'complaints', label: 'Complaints' },
                        { id: 'security', label: 'Security' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAuditFilter(item.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          auditFilter === item.id
                            ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {isLoadingLogs && activityLogs.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading activity logs...</span>
                </div>
              ) : filteredLogs.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-1.5">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    No Activity Recorded Yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    All approvals, driver edits, ride deletions, complaints, and security updates will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-xs dark:shadow-none">
                  {filteredLogs.map((log) => {
                    const style = getActivityCategoryStyle(log.action_type);
                    return (
                      <div key={log.id} className="p-4 flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${style.iconBg}`}
                        >
                          <Activity className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {log.title}
                            </p>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1 shrink-0">
                              <Clock className="w-3 h-3" />
                              {formatActivityTimestamp(log.created_at)}
                            </span>
                          </div>
                          {log.details && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {log.details}
                            </p>
                          )}
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className={`font-bold ${style.textClass}`}>{style.label}</span>
                            <span aria-hidden="true">·</span>
                            <span>By {log.actor}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
