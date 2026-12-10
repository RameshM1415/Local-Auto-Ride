import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Database,
  Edit3,
  Eye,
  KeyRound,
  Loader2,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import { isSupabaseConfigured, SUPABASE_SETUP_SQL } from '../lib/supabase';
import {
  createVerificationAgent,
  deleteVerificationAgent,
  fetchAllDriverApplications,
  fetchAllVerificationAgents,
  sanitizeAgentSecret,
  toggleVerificationAgentActive,
} from '../services/driverApplicationService';
import {
  createDriver,
  deleteDriver,
  formatVehicleNumber,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  updateDriver,
  uploadVehiclePhoto,
} from '../services/driverService';
import type {
  Driver,
  DriverApplication,
  VehicleType,
  VerificationAgent,
} from '../types/driver';
import { hasValidCoordinates, parseCoordinate } from '../utils/location';
import { AdminDriverDetailsModal } from './AdminDriverDetailsModal';
import { VehicleImage } from './VehicleImage';

interface AdminDashboardModalProps {
  isOpen: boolean;
  drivers: Driver[];
  onClose: () => void;
  onDriversChange: (updater: (prev: Driver[]) => Driver[]) => void;
}

type AdminTab = 'live' | 'pending' | 'add' | 'add-agent';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  drivers,
  onClose,
  onDriversChange,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('live');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [detailsDriver, setDetailsDriver] = useState<Driver | null>(null);
  const [showSqlHelper, setShowSqlHelper] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Add Vehicle form state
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
  const [isAdding, setIsAdding] = useState(false);

  // Edit form state
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [isLocatingEdit, setIsLocatingEdit] = useState(false);
  const [editLocationMsg, setEditLocationMsg] = useState('');
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [approverByPhone, setApproverByPhone] = useState<Record<string, string>>({});
  const [applicationsByPhone, setApplicationsByPhone] = useState<Record<string, DriverApplication>>({});

  // Verification Agents state (Owner "+ Add Agent" Tab)
  const [agents, setAgents] = useState<VerificationAgent[]>([]);
  const [isLoadingAgents, setIsLoadingAgents] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [newAgentPin, setNewAgentPin] = useState('');
  const [isCreatingAgent, setIsCreatingAgent] = useState(false);
  const [agentError, setAgentError] = useState('');
  const [agentSuccess, setAgentSuccess] = useState('');
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoadingAgents(true);

    const loadAdminExtras = async () => {
      try {
        const [apps, loadedAgents] = await Promise.all([
          fetchAllDriverApplications(),
          fetchAllVerificationAgents(),
        ]);
        if (cancelled) return;

        const map: Record<string, string> = {};
        const appMap: Record<string, DriverApplication> = {};
        for (const app of apps) {
          const clean = sanitizeMobileNumber(app.mobile_number);
          if (clean && !appMap[clean]) {
            appMap[clean] = app;
          }
          if (app.status === 'approved' && app.approved_by) {
            if (clean && !map[clean]) {
              map[clean] = app.approved_by;
            }
          }
        }
        setApproverByPhone(map);
        setApplicationsByPhone(appMap);
        setAgents(loadedAgents);
      } catch {
        // Ignore network issues
      } finally {
        if (!cancelled) {
          setIsLoadingAgents(false);
        }
      }
    };

    void loadAdminExtras();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useBackHandler('admin-edit-driver', isOpen && editingDriver !== null, () =>
    setEditingDriver(null),
  );
  useBackHandler('admin-driver-details', isOpen && detailsDriver !== null, () =>
    setDetailsDriver(null),
  );

  if (!isOpen) return null;

  const approvedDrivers = drivers.filter((d) => d.is_approved);
  const pendingDrivers = drivers.filter((d) => !d.is_approved);
  const availableCount = approvedDrivers.filter((d) => d.is_available).length;

  const handleToggleAvailability = async (driver: Driver) => {
    setBusyId(driver.id);
    const nextStatus = !driver.is_available;
    const updated = await updateDriver(driver.id, { is_available: nextStatus });
    if (updated) {
      onDriversChange((prev) => prev.map((d) => (d.id === driver.id ? updated : d)));
    }
    setBusyId(null);
  };

  const handleApprove = async (driver: Driver) => {
    setBusyId(driver.id);
    const updated = await updateDriver(driver.id, {
      is_approved: true,
      approved_by: driver.approved_by || 'Owner Admin',
      mobile_number: driver.mobile_number,
    });
    if (updated) {
      onDriversChange((prev) => prev.map((d) => (d.id === driver.id ? updated : d)));
    }
    setBusyId(null);
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    const ok = await deleteDriver(id);
    if (ok) {
      onDriversChange((prev) => prev.filter((d) => d.id !== id));
    }
    setConfirmDeleteId(null);
    setBusyId(null);
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgentError('');
    setAgentSuccess('');

    const cleanName = newAgentName.trim();
    const cleanPhone = sanitizeMobileNumber(newAgentPhone);
    const cleanSecret = sanitizeAgentSecret(newAgentPin);

    if (cleanName.length < 2) {
      setAgentError('Kripya Agent ka poora naam daalein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setAgentError('Kripya 10 digit ka valid Agent Mobile Number daalein.');
      return;
    }
    if (cleanSecret.length < 4) {
      setAgentError('Agent Password / PIN kam se kam 4 characters ka hona chahiye.');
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
      setAgentSuccess(
        `Agent "${created.agent_name}" (+91 ${created.agent_phone}) safaltapoorvak create ho gaye! Ab woh Driver Login se seedhe login kar sakte hain.`,
      );
    } catch {
      setAgentError('Agent create karne mein samasya aayi. Kripya dubara try karein.');
    } finally {
      setIsCreatingAgent(false);
    }
  };

  const handleToggleAgentStatus = async (agent: VerificationAgent) => {
    setBusyAgentId(agent.id);
    try {
      const updated = await toggleVerificationAgentActive(agent);
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    setBusyAgentId(agentId);
    try {
      await deleteVerificationAgent(agentId);
      setAgents((prev) => prev.filter((a) => a.id !== agentId));
    } finally {
      setBusyAgentId(null);
    }
  };

  const captureCurrentLocation = (target: 'add' | 'edit') => {
    const setLocating = target === 'add' ? setIsLocatingAdd : setIsLocatingEdit;
    const setMsg = target === 'add' ? setAddLocationMsg : setEditLocationMsg;
    const setLat = target === 'add' ? setNewLat : setEditLat;
    const setLng = target === 'add' ? setNewLng : setEditLng;

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setMsg('Is browser me GPS location available nahi hai.');
      return;
    }

    setLocating(true);
    setMsg('');
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLat(pos.coords.latitude.toFixed(6));
          setLng(pos.coords.longitude.toFixed(6));
          setMsg('Current stand location capture ho gayi.');
          setLocating(false);
        },
        () => {
          setMsg('Location permission denied ya GPS off hai. Aap manually bhi daal sakte hain.');
          setLocating(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } catch {
      setMsg('Location fetch nahi ho payi.');
      setLocating(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');
    setAddSuccess('');
    const cleanMobile = sanitizeMobileNumber(newMobile);
    const cleanWhatsapp = newWhatsapp.trim() ? sanitizeMobileNumber(newWhatsapp) : '';
    const cleanPin = newPin.trim() ? sanitizeDriverPin(newPin) : '';
    if (newName.trim().length < 2 || cleanMobile.length !== 10 || newPlate.trim().length < 5 || newStand.trim().length < 3) {
      setAddError('Kripya sabhi zaroori jankari (Naam, 10-digit Mobile, Plate Number, Stand) sahi se bharein.');
      return;
    }
    if (newWhatsapp.trim() !== '' && cleanWhatsapp.length !== 10) {
      setAddError('WhatsApp number 10 digit ka daalein, ya khali chhodein.');
      return;
    }
    if (newPin.trim() !== '' && cleanPin.length !== 4) {
      setAddError('Driver PIN 4 digit ka hona chahiye (e.g. 1234), ya khali chhodein.');
      return;
    }

    const parsedLat = parseCoordinate(newLat);
    const parsedLng = parseCoordinate(newLng);
    if ((newLat.trim() !== '' || newLng.trim() !== '') && !hasValidCoordinates(parsedLat, parsedLng)) {
      setAddError('Kripya sahi Latitude (-90 se 90) aur Longitude (-180 se 180) daalein, ya dono khali chhodein.');
      return;
    }

    setIsAdding(true);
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
          latitude: parsedLat,
          longitude: parsedLng,
        },
        { isApproved: true },
      );

      onDriversChange((prev) => [created, ...prev]);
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
      setAddSuccess(`${created.driver_name} (${created.vehicle_number}) live list me add ho gaya!`);
    } catch {
      setAddError('Driver add karne me dikkat aayi. Dubara koshish karein.');
    } finally {
      setIsAdding(false);
    }
  };

  const openEditor = (driver: Driver) => {
    setEditingDriver({ ...driver });
    setEditLat(hasValidCoordinates(driver.latitude, driver.longitude) ? String(driver.latitude) : '');
    setEditLng(hasValidCoordinates(driver.latitude, driver.longitude) ? String(driver.longitude) : '');
    setEditLocationMsg('');
    setEditPhotoFile(null);
    setEditPhotoPreview(driver.photo_url);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver) return;
    const parsedLat = parseCoordinate(editLat);
    const parsedLng = parseCoordinate(editLng);
    if ((editLat.trim() !== '' || editLng.trim() !== '') && !hasValidCoordinates(parsedLat, parsedLng)) {
      setEditLocationMsg('Kripya sahi Latitude aur Longitude daalein, ya dono khali chhodein.');
      return;
    }

    setIsSavingEdit(true);
    try {
      let photoUrl = editingDriver.photo_url;
      if (editPhotoFile) {
        photoUrl = await uploadVehiclePhoto(editPhotoFile);
      }
      const cleanWa = editingDriver.whatsapp_number
        ? sanitizeMobileNumber(editingDriver.whatsapp_number)
        : '';
      const cleanPin = editingDriver.driver_pin
        ? sanitizeDriverPin(editingDriver.driver_pin)
        : '';
      const updated = await updateDriver(editingDriver.id, {
        driver_name: editingDriver.driver_name.trim(),
        mobile_number: sanitizeMobileNumber(editingDriver.mobile_number),
        whatsapp_number: cleanWa.length === 10 ? cleanWa : null,
        driver_pin: cleanPin.length === 4 ? cleanPin : null,
        vehicle_type: editingDriver.vehicle_type,
        vehicle_number: formatVehicleNumber(editingDriver.vehicle_number),
        stand_area: editingDriver.stand_area.trim(),
        seating_info: editingDriver.seating_info.trim(),
        is_available: editingDriver.is_available,
        photo_url: photoUrl,
        latitude: parsedLat,
        longitude: parsedLng,
      });
      if (updated) {
        onDriversChange((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      }
      setEditingDriver(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-[#090D16] overflow-hidden transition-colors">
      {/* Top Bar */}
      <header className="shrink-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#090D16] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                Admin Dashboard
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Local Auto Ride · Driver Approvals &amp; Live Fleet Control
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

      {/* Scrollable Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-5xl mx-auto space-y-5 pb-12">
          {/* Quick Stats Bar */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs dark:shadow-none">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Drivers</p>
              <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {approvedDrivers.length}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs dark:shadow-none">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Available Now</p>
              <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {availableCount}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs dark:shadow-none">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pending Requests
              </p>
              <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-[#FACC15] tabular-nums">
                {pendingDrivers.length}
              </p>
            </div>
          </div>

          {/* Optional Supabase Setup Helper (only visible in Admin if keys not yet connected) */}
          {!isSupabaseConfigured && (
            <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                  <Database className="w-4 h-4 text-amber-600 dark:text-[#FACC15] shrink-0" />
                  <span>
                    Supabase keys set nahi hain — abhi local storage mode chal raha hai.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSqlHelper((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-amber-700 dark:text-[#FACC15] cursor-pointer"
                >
                  {showSqlHelper ? 'Hide SQL' : 'View Supabase SQL'}
                </button>
              </div>
              {showSqlHelper && (
                <div className="mt-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Set <code className="text-slate-900 dark:text-slate-200">VITE_SUPABASE_URL</code> &amp;{' '}
                      <code className="text-slate-900 dark:text-slate-200">VITE_SUPABASE_ANON_KEY</code> in env vars:
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs text-slate-900 dark:text-white dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedSql ? 'Copied' : 'Copy SQL'}
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-900 dark:bg-[#090D16] border border-slate-800 text-[11px] text-slate-200 overflow-x-auto font-plate">
                    {SUPABASE_SETUP_SQL}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Admin Navigation Tabs (Clean 2x2 Grid on Mobile, 4 Columns on Desktop) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'live'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span className="truncate">Live Drivers ({approvedDrivers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span className="truncate">Pending Approvals</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] tabular-nums shrink-0 ${
                  activeTab === 'pending'
                    ? 'bg-[#090D16] text-[#FACC15]'
                    : pendingDrivers.length > 0
                      ? 'bg-[#FACC15] text-[#090D16]'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {pendingDrivers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('add')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'add'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="truncate">Add Vehicle</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('add-agent')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'add-agent'
                  ? 'bg-[#FACC15] text-[#090D16] shadow-xs'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="truncate">Add Agent ({agents.length})</span>
            </button>
          </div>

          {/* TAB 1: LIVE DRIVERS */}
          {activeTab === 'live' && (
            <div className="space-y-3">
              {approvedDrivers.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-600 dark:text-slate-400 text-sm">
                  Abhi koi approved driver live nahi hai. "Add Vehicle" ya "Pending Approvals" se driver jodein.
                </div>
              ) : (
                approvedDrivers.map((driver) => {
                  const isBusy = busyId === driver.id;
                  const isConfirmingDelete = confirmDeleteId === driver.id;

                  return (
                    <div
                      key={driver.id}
                      className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                    >
                      <div className="flex items-center gap-3.5 flex-1 min-w-0">
                        <div className="w-20 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] shrink-0 border border-slate-200 dark:border-slate-800">
                          <VehicleImage
                            src={driver.photo_url}
                            alt={driver.driver_name}
                            vehicleType={driver.vehicle_type}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                              {driver.driver_name}
                            </h3>
                            <span className="font-plate text-xs font-bold px-2 py-0.5 rounded bg-[#FACC15] text-[#090D16]">
                              {driver.vehicle_number}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                            {driver.vehicle_type} · +91 {driver.mobile_number}
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 truncate">
                            {driver.stand_area}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 font-bold">
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              <span>
                                Approved by:{' '}
                                {driver.approved_by ||
                                  approverByPhone[sanitizeMobileNumber(driver.mobile_number)] ||
                                  'Owner Admin'}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-plate font-bold">
                              <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15]" />
                              PIN: {driver.driver_pin || 'Not Set'}
                            </span>
                            {driver.whatsapp_number && driver.whatsapp_number !== driver.mobile_number && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-plate">
                                WA: +91 {driver.whatsapp_number}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Admin 1-Tap Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800/80">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleAvailability(driver)}
                          className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            driver.is_available
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                              : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-500/40 hover:bg-red-100 dark:hover:bg-red-500/25'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              driver.is_available ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-red-500 dark:bg-red-400'
                            }`}
                          />
                          {driver.is_available ? 'Available' : 'Busy'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditor(driver)}
                          aria-label={`Edit ${driver.driver_name}`}
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(driver.id)}
                              className="min-h-[42px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Delete?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[42px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(driver.id)}
                            aria-label={`Delete ${driver.driver_name}`}
                            className="min-h-[42px] min-w-[42px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setDetailsDriver(driver)}
                          aria-label={`View complete details for ${driver.driver_name}`}
                          className="min-h-[42px] bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/35 rounded-xl px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Details</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: PENDING APPROVALS */}
          {activeTab === 'pending' && (
            <div className="space-y-3">
              {pendingDrivers.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    No Pending Requests
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    New driver joining applications awaiting approval will appear here.
                  </p>
                </div>
              ) : (
                pendingDrivers.map((driver) => {
                  const isBusy = busyId === driver.id;
                  return (
                    <div
                      key={driver.id}
                      className="rounded-2xl bg-white dark:bg-[#111827] border border-amber-300 dark:border-[#FACC15]/30 shadow-xs dark:shadow-none p-4 flex flex-col sm:flex-row gap-4"
                    >
                      <div className="w-full sm:w-40 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] shrink-0 border border-slate-200 dark:border-slate-800">
                        <VehicleImage
                          src={driver.photo_url}
                          alt={driver.driver_name}
                          vehicleType={driver.vehicle_type}
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white">
                              {driver.driver_name}
                            </h3>
                            <span className="font-plate text-xs font-bold px-2 py-0.5 rounded bg-[#FACC15] text-[#090D16]">
                              {driver.vehicle_number}
                            </span>
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              · {driver.vehicle_type}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
                            {driver.stand_area}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Mobile:{' '}
                            <span className="font-plate text-slate-800 dark:text-slate-200">
                              +91 {driver.mobile_number}
                            </span>{' '}
                            · {driver.seating_info}
                          </p>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApprove(driver)}
                            className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D16] text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            Approve &amp; Live
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(driver.id)}
                            className="h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-300 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: DIRECT ADD VEHICLE (AUTO-APPROVED) */}
          {activeTab === 'add' && (
            <form
              onSubmit={handleAddSubmit}
              className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4 max-w-2xl"
            >
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Add New Auto / Toto (Auto-Approved)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Vehicles added by Admin appear immediately in the live directory.
                </p>
              </div>

              {addError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-sm text-red-700 dark:text-red-200">
                  {addError}
                </div>
              )}
              {addSuccess && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
                  {addSuccess}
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
                    className={`h-12 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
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
                    placeholder="Driver ka naam"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                    placeholder="10 digit number"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                    placeholder="Khali = Calling number"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    4-Digit Driver PIN (Portal Login)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) => setNewPin(sanitizeDriverPin(e.target.value))}
                    placeholder="e.g. 1234"
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate uppercase text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                    className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                  className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>

              {/* Optional Stand GPS Coordinates */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Stand GPS Coordinates (Optional — 2 km nearby filter)
                  </span>
                  <button
                    type="button"
                    disabled={isLocatingAdd}
                    onClick={() => captureCurrentLocation('add')}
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
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={newLat}
                      onChange={(e) => setNewLat(e.target.value)}
                      placeholder="e.g. 26.8467"
                      className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={newLng}
                      onChange={(e) => setNewLng(e.target.value)}
                      placeholder="e.g. 80.9462"
                      className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                {addLocationMsg && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{addLocationMsg}</p>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 py-3">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Initial Live Status
                </span>
                <button
                  type="button"
                  onClick={() => setNewAvailable((prev) => !prev)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    newAvailable
                      ? 'bg-emerald-500 text-[#090D16]'
                      : 'bg-red-500 text-white'
                  }`}
                >
                  {newAvailable ? 'Available' : 'Busy'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Vehicle Photo (uploads to vehicle-photos)
                </label>
                <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] hover:border-amber-500 dark:hover:border-[#FACC15]/60 p-4 cursor-pointer">
                  {newPhotoPreview ? (
                    <img
                      src={newPhotoPreview}
                      alt="Preview"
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
                disabled={isAdding}
                className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {isAdding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Add Driver to Live App</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* TAB 4: + ADD AGENT (OWNER ONLY) */}
          {activeTab === 'add-agent' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAgent}
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none p-5 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-[#FACC15]/15 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Add New Agent
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Create Field Verification Agents — they can log in directly through &quot;Driver Login&quot; using their Mobile Number &amp; Password / PIN.
                    </p>
                  </div>
                </div>

                {agentError && (
                  <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200">
                    {agentError}
                  </div>
                )}

                {agentSuccess && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{agentSuccess}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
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
                      className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                      placeholder="10 digit number"
                      className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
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
                      placeholder="e.g. 4321 or agent123"
                      className="w-full h-12 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-4 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isCreatingAgent}
                  className="w-full h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
                >
                  {isCreatingAgent ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Agent...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 stroke-[2.4]" />
                      <span>Submit &amp; Create Agent</span>
                    </>
                  )}
                </button>
              </form>

              {/* Created Agents List */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Registered Verification Agents ({agents.length})
                  </h4>
                  {isLoadingAgents && (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-[#FACC15]" />
                  )}
                </div>

                {agents.length === 0 ? (
                  <div className="p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Abhi koi Verification Agent create nahi hua hai. Upar form se naya Agent add karein.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {agents.map((agent) => {
                      const isAgentBusy = busyAgentId === agent.id;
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
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  agent.is_active
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                    : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30'
                                }`}
                              >
                                {agent.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                              <span className="font-plate font-bold">+91 {agent.agent_phone}</span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-plate font-bold">
                                <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15]" />
                                PIN: {agent.agent_pin}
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
                              {agent.is_active ? 'Set Inactive' : 'Set Active'}
                            </button>

                            <button
                              type="button"
                              disabled={isAgentBusy}
                              onClick={() => void handleDeleteAgent(agent.id)}
                              aria-label={`Delete agent ${agent.agent_name}`}
                              className="min-h-[40px] min-w-[40px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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
      </div>

      {/* Edit Driver Sub-Modal */}
      {editingDriver && (
        <div
          className="fixed inset-0 z-60 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm sm:p-4"
          onClick={() => setEditingDriver(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Driver Details
              </h3>
              <button
                type="button"
                onClick={() => setEditingDriver(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['E-Rickshaw (Toto)', 'Auto Rickshaw'] as VehicleType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setEditingDriver({ ...editingDriver, vehicle_type: type })}
                  className={`h-11 rounded-xl text-xs font-bold border cursor-pointer ${
                    editingDriver.vehicle_type === type
                      ? 'bg-[#FACC15] text-[#090D16] border-[#FACC15]'
                      : 'bg-slate-50 dark:bg-[#090D16] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Driver Name
              </label>
              <input
                type="text"
                required
                value={editingDriver.driver_name}
                onChange={(e) =>
                  setEditingDriver({ ...editingDriver, driver_name: e.target.value })
                }
                className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mobile
                </label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={editingDriver.mobile_number}
                  onChange={(e) =>
                    setEditingDriver({
                      ...editingDriver,
                      mobile_number: sanitizeMobileNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Vehicle No.
                </label>
                <input
                  type="text"
                  required
                  value={editingDriver.vehicle_number}
                  onChange={(e) =>
                    setEditingDriver({
                      ...editingDriver,
                      vehicle_number: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate uppercase text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp No. (Optional)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={editingDriver.whatsapp_number || ''}
                  onChange={(e) =>
                    setEditingDriver({
                      ...editingDriver,
                      whatsapp_number: sanitizeMobileNumber(e.target.value),
                    })
                  }
                  placeholder="Same as Mobile"
                  className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate text-slate-900 dark:text-white placeholder:font-sans focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  4-Digit Driver PIN
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={editingDriver.driver_pin || ''}
                  onChange={(e) =>
                    setEditingDriver({
                      ...editingDriver,
                      driver_pin: sanitizeDriverPin(e.target.value),
                    })
                  }
                  placeholder="e.g. 1234"
                  className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm font-plate tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Stand / Route Area
              </label>
              <input
                type="text"
                required
                value={editingDriver.stand_area}
                onChange={(e) =>
                  setEditingDriver({ ...editingDriver, stand_area: e.target.value })
                }
                className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Seating / Booking Info
              </label>
              <input
                type="text"
                value={editingDriver.seating_info}
                onChange={(e) =>
                  setEditingDriver({ ...editingDriver, seating_info: e.target.value })
                }
                className="w-full h-11 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
              />
            </div>

            {/* Optional Stand GPS Coordinates */}
            <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Stand GPS Location (Optional)
                </span>
                <button
                  type="button"
                  disabled={isLocatingEdit}
                  onClick={() => captureCurrentLocation('edit')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-[#090D16] text-xs font-bold transition-colors cursor-pointer"
                >
                  {isLocatingEdit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="w-3.5 h-3.5" />
                  )}
                  <span>Use Current Location</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={editLat}
                    onChange={(e) => setEditLat(e.target.value)}
                    placeholder="e.g. 26.8467"
                    className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={editLng}
                    onChange={(e) => setEditLng(e.target.value)}
                    placeholder="e.g. 80.9462"
                    className="w-full h-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-3 text-xs font-plate text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
              </div>
              {editLocationMsg && (
                <p className="text-xs text-slate-600 dark:text-slate-400">{editLocationMsg}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Update Vehicle Photo
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D16] p-2.5 cursor-pointer hover:border-amber-500 dark:hover:border-[#FACC15]/50">
                <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0">
                  <VehicleImage
                    src={editPhotoPreview}
                    alt={editingDriver.driver_name}
                    vehicleType={editingDriver.vehicle_type}
                  />
                </div>
                <span className="text-xs font-semibold text-amber-700 dark:text-[#FACC15]">
                  Upload New Photo
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setEditPhotoFile(file);
                    setEditPhotoPreview(URL.createObjectURL(file));
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingDriver(null)}
                className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="h-12 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isSavingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Complete A-to-Z Driver Details Sub-Modal */}
      <AdminDriverDetailsModal
        driver={detailsDriver}
        initialApplication={
          detailsDriver
            ? applicationsByPhone[sanitizeMobileNumber(detailsDriver.mobile_number)] ?? null
            : null
        }
        fallbackApprover={
          detailsDriver
            ? approverByPhone[sanitizeMobileNumber(detailsDriver.mobile_number)]
            : undefined
        }
        onClose={() => setDetailsDriver(null)}
      />
    </div>
  );
};
