import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CarFront,
  Check,
  CheckCircle2,
  Clock,
  Copy,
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
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { SUPABASE_SETUP_SQL } from '../lib/supabase';
import {
  approveDriverApplication,
  authenticateVerificationAgent,
  buildApplicantWhatsAppVerifyUrl,
  createVerificationAgent,
  deleteVerificationAgent,
  fetchAllDriverApplications,
  fetchAllVerificationAgents,
  getApplicationFullName,
  getDefaultPinForMobile,
  getOwnerPortalPin,
  rejectDriverApplication,
  setOwnerPortalPin,
  toggleVerificationAgentActive,
} from '../services/driverApplicationService';
import { buildCallUrl, sanitizeDriverPin, sanitizeMobileNumber } from '../services/driverService';
import type { Driver, DriverApplication, VerificationAgent } from '../types/driver';

interface VerificationPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDriverApproved: (driver: Driver) => void;
}

type LoginRoleTab = 'owner' | 'agent';
type PortalTab = 'pending' | 'approved' | 'rejected' | 'agents';

interface PortalSession {
  role: 'owner' | 'agent';
  label: string;
  agent?: VerificationAgent;
}

export const VerificationPortalModal: React.FC<VerificationPortalModalProps> = ({
  isOpen,
  onClose,
  onDriverApproved,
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

  // Portal data state
  const [activeTab, setActiveTab] = useState<PortalTab>('pending');
  const [applications, setApplications] = useState<DriverApplication[]>([]);
  const [agents, setAgents] = useState<VerificationAgent[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [actionToast, setActionToast] = useState('');
  const [zoomedPhoto, setZoomedPhoto] = useState<{ url: string; title: string } | null>(null);

  // Owner Agents management state
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentPhone, setNewAgentPhone] = useState('');
  const [newAgentPin, setNewAgentPin] = useState('');
  const [isSavingAgent, setIsSavingAgent] = useState(false);
  const [agentFormError, setAgentFormError] = useState('');
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);

  // Owner PIN change state
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [ownerPinMsg, setOwnerPinMsg] = useState('');

  // SQL helper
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

  useEffect(() => {
    if (!isOpen) {
      setSession(null);
      setOwnerPinInput('');
      setAgentPhoneInput('');
      setAgentPinInput('');
      setLoginError('');
      setActionToast('');
      setZoomedPhoto(null);
      setShowSql(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && session) {
      void loadPortalData(session.role === 'owner');
    }
  }, [isOpen, session, loadPortalData]);

  if (!isOpen) return null;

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
      setActionToast(
        `${getApplicationFullName(app)} approve ho gaye! Driver Login PIN: ${assignedPin} (Mobile: ${app.mobile_number})`,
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
      setActionToast(`${getApplicationFullName(app)} ki application reject kar di gayi.`);
    } finally {
      setBusyAppId(null);
    }
  };

  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgentFormError('');

    const cleanName = newAgentName.trim();
    const cleanPhone = sanitizeMobileNumber(newAgentPhone);
    const cleanPin = sanitizeDriverPin(newAgentPin);

    if (cleanName.length < 2) {
      setAgentFormError('Agent ka naam daalein.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setAgentFormError('Agent ka 10-digit mobile number daalein.');
      return;
    }
    if (cleanPin.length !== 4) {
      setAgentFormError('Agent ka 4-digit PIN daalein.');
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
    } finally {
      setIsSavingAgent(false);
    }
  };

  const handleToggleAgent = async (agent: VerificationAgent) => {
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

  const handleUpdateOwnerPin = (e: React.FormEvent) => {
    e.preventDefault();
    setOwnerPinMsg('');
    const clean = newOwnerPin.replace(/\D/g, '').trim();
    if (clean.length < 4 || clean.length > 8) {
      setOwnerPinMsg('PIN 4 se 8 digits ka numeric hona chahiye.');
      return;
    }
    if (setOwnerPortalPin(clean)) {
      setNewOwnerPin('');
      setOwnerPinMsg('Owner Admin PIN safaltapoorvak badal gaya hai!');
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

  const pendingApps = applications.filter((a) => a.status === 'pending');
  const approvedApps = applications.filter((a) => a.status === 'approved');
  const rejectedApps = applications.filter((a) => a.status === 'rejected');

  const visibleApps =
    activeTab === 'pending'
      ? pendingApps
      : activeTab === 'approved'
        ? approvedApps
        : rejectedApps;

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
                Verification Portal
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                {session
                  ? `${session.label} · Driver KYC & Approval`
                  : 'Owner Admin & Field Agent Login'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {session && (
              <>
                <button
                  type="button"
                  onClick={() => void loadPortalData(session.role === 'owner')}
                  aria-label="Refresh applications"
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin text-[#FFD000]' : ''}`} />
                </button>
                {session.role === 'owner' && (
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
                  onClick={() => setSession(null)}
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
                      Owner Admin PIN *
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
                        4-Digit Agent PIN *
                      </label>
                      <div className="relative">
                        <input
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          maxLength={4}
                          required
                          value={agentPinInput}
                          onChange={(e) => {
                            setAgentPinInput(sanitizeDriverPin(e.target.value));
                            if (loginError) setLoginError('');
                          }}
                          placeholder="4 digit PIN"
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
            /* AUTHENTICATED PORTAL DASHBOARD                               */
            /* ============================================================ */
            <div className="space-y-4">
              {showSql && session.role === 'owner' && (
                <div className="rounded-2xl bg-[#0F172A] text-slate-200 border border-slate-700 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#FFD000]">
                      Supabase SQL Setup (driver_applications &amp; verification_agents)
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

              {actionToast && (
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

              {/* Filter Tabs */}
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
                  <span>Pending Requests ({pendingApps.length})</span>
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

                {session.role === 'owner' && (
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
                    <span>Agents ({agents.length})</span>
                  </button>
                )}
              </div>

              {/* ============================================================ */}
              {/* TAB: MANAGE VERIFICATION AGENTS (OWNER ONLY)                 */}
              {/* ============================================================ */}
              {activeTab === 'agents' && session.role === 'owner' ? (
                <div className="space-y-4">
                  {/* Add Field Verification Agent Form */}
                  <form
                    onSubmit={handleAddAgent}
                    className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
                        Add Field Verification Agent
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
                        type="tel"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={newAgentPin}
                        onChange={(e) => setNewAgentPin(sanitizeDriverPin(e.target.value))}
                        placeholder="4-Digit PIN"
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

                  {/* Change Owner Admin PIN */}
                  <form
                    onSubmit={handleUpdateOwnerPin}
                    className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
                      <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                        Change Owner Admin PIN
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
              ) : isLoadingData ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-[#FACC15]" />
                  <span className="text-xs font-semibold">Loading applications...</span>
                </div>
              ) : visibleApps.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm p-10 text-center space-y-2">
                  <p className="text-base font-extrabold text-[#0F172A] dark:text-white">
                    Koi {activeTab === 'pending' ? 'Pending' : activeTab === 'approved' ? 'Approved' : 'Rejected'} Application Nahi Hai
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Jab naye drivers &quot;New Driver Joining&quot; form bharenge, woh turant yahan
                    dikhai denge.
                  </p>
                </div>
              ) : (
                /* ============================================================ */
                /* APPLICATION REVIEW CARDS                                     */
                /* ============================================================ */
                <div className="space-y-4">
                  {visibleApps.map((app) => {
                    const fullName = getApplicationFullName(app);
                    const draftPin = pinDrafts[app.id] ?? getDefaultPinForMobile(app.mobile_number);
                    const isBusy = busyAppId === app.id;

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
                                {app.approved_by ? ` · By ${app.approved_by}` : ''}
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

                          {/* Direct Live Verification Buttons: Call Applicant & WhatsApp Video/Chat Verify */}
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

                          {/* Approve / Reject Controls for Pending Applications */}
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

                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleApproveApp(app)}
                                  className="h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-4 h-4" />
                                  )}
                                  <span>Approve</span>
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

                          {app.status === 'approved' && app.assigned_pin && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                Approved &amp; Active in Drivers Table
                              </span>
                              <span className="font-plate font-bold text-slate-600 dark:text-slate-300">
                                PIN: {app.assigned_pin}
                              </span>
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
