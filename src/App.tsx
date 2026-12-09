import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AutoLogo } from './components/AutoLogo';
import { DriverCard } from './components/DriverCard';
import { DriverRegistrationModal } from './components/DriverRegistrationModal';
import { InstallBanner } from './components/InstallBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { fetchAllDrivers } from './services/driverService';
import type { Driver, FilterOption } from './types/driver';

const FILTER_OPTIONS: { id: FilterOption; label: string }[] = [
  { id: 'all', label: 'All Vehicles' },
  { id: 'E-Rickshaw (Toto)', label: 'E-Rickshaw (Toto)' },
  { id: 'Auto Rickshaw', label: 'Auto Rickshaw' },
  { id: 'available', label: 'Available Now' },
];

export default function App() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');

  // Modals
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminDashboardOpen, setIsAdminDashboardOpen] = useState(false);

  // 4-tap secret admin access within 2 seconds
  const tapTimestampsRef = useRef<number[]>([]);

  const loadDrivers = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    try {
      const { drivers: loaded } = await fetchAllDrivers();
      setDrivers(loaded);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDrivers(false);
  }, [loadDrivers]);

  const handleSecretHeaderTap = () => {
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((ts) => now - ts <= 2000);
    recent.push(now);
    tapTimestampsRef.current = recent;

    if (recent.length >= 4) {
      tapTimestampsRef.current = [];
      if (isAdminDashboardOpen) return;
      setIsAdminLoginOpen(true);
    }
  };

  const approvedDrivers = useMemo(
    () =>
      drivers
        .filter((d) => d.is_approved)
        .sort((a, b) => Number(b.is_available) - Number(a.is_available)),
    [drivers],
  );

  const counts = useMemo(
    () => ({
      all: approvedDrivers.length,
      'E-Rickshaw (Toto)': approvedDrivers.filter((d) => d.vehicle_type === 'E-Rickshaw (Toto)')
        .length,
      'Auto Rickshaw': approvedDrivers.filter((d) => d.vehicle_type === 'Auto Rickshaw').length,
      available: approvedDrivers.filter((d) => d.is_available).length,
    }),
    [approvedDrivers],
  );

  const filteredDrivers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return approvedDrivers.filter((driver) => {
      if (activeFilter === 'available' && !driver.is_available) return false;
      if (
        (activeFilter === 'E-Rickshaw (Toto)' || activeFilter === 'Auto Rickshaw') &&
        driver.vehicle_type !== activeFilter
      ) {
        return false;
      }

      if (!query) return true;

      const haystack = [
        driver.driver_name,
        driver.stand_area,
        driver.vehicle_number,
        driver.vehicle_type,
        driver.seating_info,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [approvedDrivers, activeFilter, searchQuery]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#090D16] text-slate-100">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#090D16]/95 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Brand Area (4-tap within 2s unlocks Admin Login) */}
          <button
            type="button"
            onClick={handleSecretHeaderTap}
            className="flex items-center gap-3 text-left min-w-0 select-none focus:outline-none cursor-pointer"
          >
            <AutoLogo className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight truncate">
                Local Auto Ride
              </h1>
              <p className="text-[11px] sm:text-xs font-medium text-[#FACC15] leading-tight truncate mt-0.5">
                Apne Area Ka Auto &amp; Toto Turant Bulayein
              </p>
            </div>
          </button>

          {/* Right Action (Desktop quick register + refresh) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadDrivers(true)}
              aria-label="Refresh driver list"
              title="Refresh list"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#111827] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#FACC15]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setIsRegisterOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.98] text-[#090D16] text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Driver Judein
            </button>
          </div>
        </div>
      </header>

      {/* Sleek Dismissible PWA Install Banner */}
      <InstallBanner />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5 pb-28">
        {/* Search & Filter Controls */}
        <section aria-label="Search and filter vehicles" className="space-y-3.5">
          {/* Smart Real-Time Search Bar */}
          <div className="relative flex items-center">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Stand, Gaon, Route ya Driver ka naam khojein..."
              aria-label="Search by Stand, Village, Route, or Driver Name"
              className="w-full h-13 rounded-2xl bg-[#111827] border border-slate-800 pl-12 pr-12 text-sm sm:text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-[#FACC15] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Horizontal Filter Controls */}
          <div
            role="tablist"
            aria-label="Filter vehicles"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
          >
            {FILTER_OPTIONS.map((option) => {
              const isActive = activeFilter === option.id;
              const count = counts[option.id];

              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveFilter(option.id)}
                  className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#FACC15] text-[#090D16] shadow-sm'
                      : 'bg-[#111827] text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span>{option.label}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isActive ? 'text-[#090D16]/75' : 'text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Quiet Metadata Summary Line */}
        <div className="mt-5 mb-4 flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-400">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-200 tabular-nums">
              {filteredDrivers.length} {filteredDrivers.length === 1 ? 'Vehicle' : 'Vehicles'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400 font-medium tabular-nums">
              {counts.available} Available Now
            </span>
          </div>
          {(searchQuery || activeFilter !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-[#FACC15] hover:underline whitespace-nowrap cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>

        {/* Driver Directory Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-[#111827] border border-slate-800 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-800/70" />
                <div className="p-4 space-y-3">
                  <div className="h-5 w-2/3 rounded bg-slate-800" />
                  <div className="h-4 w-full rounded bg-slate-800/80" />
                  <div className="h-3.5 w-1/2 rounded bg-slate-800/70" />
                  <div className="pt-3 grid grid-cols-2 gap-2.5">
                    <div className="h-12 rounded-xl bg-slate-800" />
                    <div className="h-12 rounded-xl bg-slate-800" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredDrivers.length === 0 ? (
          <div className="rounded-3xl bg-[#111827] border border-slate-800 p-8 sm:p-12 text-center max-w-lg mx-auto mt-6">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FACC15]/10 border border-[#FACC15]/25 flex items-center justify-center">
              <Search className="w-6 h-6 text-[#FACC15]" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-white">Koi Auto ya Toto Nahi Mila</h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Is search ya filter ke liye abhi koi driver nahi dikh raha. Dusra stand naam try karein
              ya sabhi vehicles dekhein.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-5 h-11 px-5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] font-bold text-sm transition-colors cursor-pointer"
            >
              Sabhi Auto &amp; Toto Dekhein
            </button>
          </div>
        ) : (
          <section
            aria-label="Verified local drivers"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {filteredDrivers.map((driver) => (
              <DriverCard key={driver.id} driver={driver} />
            ))}
          </section>
        )}
      </main>

      {/* Clean Footer & Google Play Store Ready Privacy Policy */}
      <footer className="mt-auto border-t border-slate-800/80 bg-[#0B101C]">
        <div className="max-w-6xl mx-auto px-4 py-8 pb-24 sm:pb-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">Local Auto Ride</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-xs text-slate-400">Direct Call &amp; WhatsApp Directory</span>
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              Apne shahar aur gaon ke verified E-Rickshaw (Toto) aur Auto Rickshaw drivers se
              seedha sampark karein — bina kisi extra commission ke.
            </p>
          </div>

          <div className="flex items-center gap-5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIsRegisterOpen(true)}
              className="text-slate-300 hover:text-[#FACC15] transition-colors cursor-pointer whitespace-nowrap"
            >
              + Apna Auto / Toto Jodein
            </button>
            <button
              type="button"
              onClick={() => setIsPrivacyOpen(true)}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {/* Floating Action Button (+ Driver Judein) in Thumb Zone */}
      <button
        type="button"
        onClick={() => setIsRegisterOpen(true)}
        className="fixed bottom-5 right-4 sm:right-6 z-30 h-13 px-5 rounded-2xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.97] text-[#090D16] font-extrabold text-sm flex items-center gap-2 shadow-xl shadow-black/60 border border-yellow-200/60 transition-all cursor-pointer whitespace-nowrap"
      >
        <Plus className="w-5 h-5 stroke-[2.5]" />
        <span>Driver Judein</span>
      </button>

      {/* Offline Toast Indicator */}
      <OfflineIndicator />

      {/* Driver Self-Registration Modal */}
      <DriverRegistrationModal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        onSubmitted={(newDriver) => {
          setDrivers((prev) => [newDriver, ...prev]);
        }}
      />

      {/* Hidden Admin Login Modal (4-Tap Secret Access) */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => setIsAdminLoginOpen(false)}
        onAuthenticated={() => {
          setIsAdminLoginOpen(false);
          setIsAdminDashboardOpen(true);
        }}
      />

      {/* Admin Dashboard */}
      <AdminDashboardModal
        isOpen={isAdminDashboardOpen}
        drivers={drivers}
        onClose={() => setIsAdminDashboardOpen(false)}
        onDriversChange={(updater) => setDrivers(updater)}
      />

      {/* Google Play Store Ready Privacy Policy Modal */}
      <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
    </div>
  );
}
