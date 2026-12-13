import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CarFront,
  CheckCircle2,
  Clock,
  Headphones,
  Home,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AgentDashboardModal } from './components/AgentDashboardModal';
import { AutoLogo } from './components/AutoLogo';
import { CustomerActiveRideModal } from './components/CustomerActiveRideModal';
import { CustomerOtpModal } from './components/CustomerOtpModal';
import { DriverCard } from './components/DriverCard';
import { DriverJoiningModal } from './components/DriverJoiningModal';
import { DriverRideOtpModal } from './components/DriverRideOtpModal';
import { IncomingRideCallOverlay } from './components/IncomingRideCallOverlay';
import { InstallBanner } from './components/InstallBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { RideHistoryModal } from './components/RideHistoryModal';
import { SettingsModal } from './components/SettingsModal';
import { SupportCareModal } from './components/SupportCareModal';
import { VerificationPortalModal } from './components/VerificationPortalModal';
import { VerifiedDriverProfileModal } from './components/VerifiedDriverProfileModal';
import { useBackHandler } from './hooks/useBackHandler';
import { useTheme } from './hooks/useTheme';
import { APP_SETTINGS_TABLE, DRIVERS_TABLE, RIDE_BOOKINGS_TABLE } from './lib/supabase';
import {
  APP_SETTINGS_LOCAL_KEY,
  APP_SETTINGS_UPDATED_EVENT,
  fetchAppSettings,
  readCachedAppSettings,
  type AppSettings,
} from './services/adminControlService';
import {
  clearLoggedInAgent,
  getStoredLoggedInAgent,
  saveLoggedInAgent,
} from './services/driverApplicationService';
import {
  buildCallUrl,
  clearLocalAppCache,
  fetchAllDrivers,
  fetchDriverForVerification,
  updateDriver,
} from './services/driverService';
import {
  clearAdminSession,
  hasStoredAdminSession,
  saveAdminSession,
  subscribeToRealtimeTables,
} from './services/realtimeSyncService';
import {
  AUTO_EXPIRE_DISTANCE_METERS,
  calculateDistanceMeters,
  clearActiveCustomerBookingId,
  clearActiveDriverBookingId,
  createRideBooking,
  ensureRideAcceptedAt,
  expireRideBooking,
  fetchRideBookingById,
  getActiveCustomerBookingId,
  getActiveDriverBookingId,
  getRecentRideHistory,
  hasPassedAcceptedProtectionWindow,
  isPendingBookingExpired,
  MAX_AUTO_EXPIRE_GPS_ACCURACY_METERS,
  setActiveCustomerBookingId,
  setActiveDriverBookingId,
  setRideAcceptedAt,
  updateDriverBookingLocation,
  type RideBooking,
} from './services/rideBookingService';
import type { Driver, FilterOption, VerificationAgent } from './types/driver';
import {
  calculateDistanceKm,
  hasValidCoordinates,
  NEARBY_RADIUS_KM,
  type Coordinates,
} from './utils/location';
import {
  acquireScreenWakeLock,
  primeAudioContext,
  releaseScreenWakeLock,
  requestRideNotificationPermission,
  showIncomingRideNotification,
  startIncomingRingtone,
  stopIncomingRingtone,
} from './utils/rideAlerts';
import {
  enforceCleanUrlIfNeeded,
  HOME_FILTER_STORAGE_KEY,
  IN_APP_REFRESH_EVENT,
  readInitialPersistedRoute,
  readPersistedTab,
  savePersistedRoute,
  savePersistedTab,
  setAllowVerifyDriverInUrl,
  stripVerifyDriverParamFromUrl,
  type PersistedAppRoute,
} from './utils/routePersistence';

const DRIVER_SESSION_STORAGE_KEY = 'local_auto_ride_driver_session_id';
const RIDE_EXPIRED_MESSAGE = 'OTP Expire';
const PENDING_OTP_EXPIRED_MESSAGE = 'OTP Expire';

interface AccurateGpsReading extends Coordinates {
  accuracy: number;
}

function readHighAccuracyGpsOnce(timeoutMs = 4500): Promise<AccurateGpsReading | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve(null);
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          if (hasValidCoordinates(latitude, longitude)) {
            resolve({
              latitude,
              longitude,
              accuracy: Number.isFinite(accuracy) ? accuracy : Number.POSITIVE_INFINITY,
            });
          } else {
            resolve(null);
          }
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 4000 },
      );
    } catch {
      resolve(null);
    }
  });
}

const FILTER_OPTIONS: { id: FilterOption; label: string }[] = [
  { id: 'all', label: 'All Vehicles' },
  { id: 'E-Rickshaw (Toto)', label: 'E-Rickshaw (Toto)' },
  { id: 'Auto Rickshaw', label: 'Auto Rickshaw' },
  { id: 'available', label: 'Available Now' },
];

const VALID_HOME_FILTERS: readonly FilterOption[] = [
  'all',
  'E-Rickshaw (Toto)',
  'Auto Rickshaw',
  'available',
];

function readInitialDriverId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(DRIVER_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readInitialVerifyDriverQuery(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('verify_driver')?.trim() || '';
  } catch {
    return '';
  }
}

export default function App() {
  const { isDark, toggleTheme } = useTheme();

  // Compute initial sessions + persisted route synchronously once so browser refresh restores the exact screen
  const initialBootstrapRef = useRef<{
    driverId: string | null;
    agent: VerificationAgent | null;
    hasAdmin: boolean;
    verifyQuery: string;
    route: PersistedAppRoute;
  } | null>(null);

  if (initialBootstrapRef.current === null) {
    const driverId = readInitialDriverId();
    const agent = getStoredLoggedInAgent();
    const hasAdmin = hasStoredAdminSession();
    const verifyQuery = readInitialVerifyDriverQuery();
    setAllowVerifyDriverInUrl(Boolean(verifyQuery));
    const persistedRoute = readInitialPersistedRoute({
      hasAdmin,
      hasAgent: Boolean(agent),
      hasDriver: Boolean(driverId),
    });
    initialBootstrapRef.current = {
      driverId,
      agent,
      hasAdmin,
      verifyQuery,
      route: verifyQuery ? 'home' : persistedRoute,
    };
  }

  const initialBootstrap = initialBootstrapRef.current;

  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>(() => readCachedAppSettings());
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterOption>(() =>
    readPersistedTab<FilterOption>(HOME_FILTER_STORAGE_KEY, VALID_HOME_FILTERS, 'all'),
  );
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [appToast, setAppToast] = useState<{
    message: string;
    variant: 'success' | 'warning';
  } | null>(null);
  const appToastTimerRef = useRef<number | null>(null);
  const locationRequestedRef = useRef(false);

  // Persistent Driver Session (stays logged in until explicit Logout)
  const [loggedInDriverId, setLoggedInDriverId] = useState<string | null>(
    () => initialBootstrap.driverId,
  );

  // Persistent Field Agent Session (saved in localStorage as `loggedInAgent` until explicit Logout)
  const [loggedInAgent, setLoggedInAgent] = useState<VerificationAgent | null>(
    () => initialBootstrap.agent,
  );
  const [isAgentDashboardOpen, setIsAgentDashboardOpen] = useState(
    () => initialBootstrap.route === 'agent-dashboard' && Boolean(initialBootstrap.agent),
  );

  // Customer Pickup OTP state (generated strictly once per explicit click, never via useEffect)
  const [isCustomerOtpOpen, setIsCustomerOtpOpen] = useState(false);
  const [otpContactedDriver, setOtpContactedDriver] = useState<Driver | null>(null);
  const [customerOtpBooking, setCustomerOtpBooking] = useState<RideBooking | null>(null);
  const [isGeneratingCustomerOtp, setIsGeneratingCustomerOtp] = useState(false);
  const [customerOtpError, setCustomerOtpError] = useState('');
  const otpRequestIdRef = useRef(0);
  const userCoordsRef = useRef<Coordinates | null>(null);

  // Two-Way Active Ride Tracking state (Customer & Driver persisted via localStorage IDs)
  const [activeCustomerBookingId, setActiveCustomerBookingIdState] = useState<string | null>(() =>
    getActiveCustomerBookingId(),
  );
  const [activeCustomerBooking, setActiveCustomerBooking] = useState<RideBooking | null>(null);
  const [incomingCallBooking, setIncomingCallBooking] = useState<RideBooking | null>(null);
  const [isIncomingCallProcessing, setIsIncomingCallProcessing] = useState(false);
  const [isCustomerActiveRideOpen, setIsCustomerActiveRideOpen] = useState(
    () => initialBootstrap.route === 'my-rides' && !initialBootstrap.driverId,
  );
  const [customerExpiredMessage, setCustomerExpiredMessage] = useState('');
  const answeredCustomerCallIdRef = useRef<string | null>(null);
  const ringingCustomerCallIdRef = useRef<string | null>(null);

  const [activeDriverBookingId, setActiveDriverBookingIdState] = useState<string | null>(() =>
    getActiveDriverBookingId(),
  );
  const [activeDriverBooking, setActiveDriverBooking] = useState<RideBooking | null>(null);
  const [driverExpiredMessage, setDriverExpiredMessage] = useState('');

  // Other Modals & Driver Header Duty Toggle (restored from persisted route on refresh)
  const [isDriverRideOtpOpen, setIsDriverRideOtpOpen] = useState(
    () => initialBootstrap.route === 'my-rides' && Boolean(initialBootstrap.driverId),
  );
  const [isTogglingHeaderDuty, setIsTogglingHeaderDuty] = useState(false);
  const [isSupportCareOpen, setIsSupportCareOpen] = useState(
    () => initialBootstrap.route === 'support',
  );
  const [isRideHistoryOpen, setIsRideHistoryOpen] = useState(
    () => initialBootstrap.route === 'history',
  );
  const [rideHistoryList, setRideHistoryList] = useState<RideBooking[]>(() =>
    initialBootstrap.route === 'history' ? getRecentRideHistory() : [],
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(
    () => initialBootstrap.route === 'profile' || initialBootstrap.route === 'driver-dashboard',
  );
  const [settingsView, setSettingsView] = useState<'general' | 'driver-dashboard'>(() =>
    initialBootstrap.route === 'driver-dashboard' && Boolean(initialBootstrap.driverId)
      ? 'driver-dashboard'
      : 'general',
  );
  const [isDriverJoiningOpen, setIsDriverJoiningOpen] = useState(
    () => initialBootstrap.route === 'driver-joining',
  );
  const [isVerificationPortalOpen, setIsVerificationPortalOpen] = useState(false);
  const [prefillDriverLoginPhone, setPrefillDriverLoginPhone] = useState('');
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  // Persistent Owner Admin session (restored automatically on refresh when on Admin Dashboard)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(
    () => initialBootstrap.hasAdmin,
  );
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminDashboardOpen, setIsAdminDashboardOpen] = useState<boolean>(
    () => initialBootstrap.route === 'admin-dashboard' && initialBootstrap.hasAdmin,
  );

  // Official QR Driver Verification Sheet (?verify_driver=...)
  const [verifyDriverQuery, setVerifyDriverQuery] = useState<string>(
    () => initialBootstrap.verifyQuery,
  );
  const [verifiedProfileDriver, setVerifiedProfileDriver] = useState<Driver | null>(null);
  const [isLoadingVerifiedProfile, setIsLoadingVerifiedProfile] = useState(false);
  const [verifiedProfileError, setVerifiedProfileError] = useState('');
  const [isVerifiedDetailsExpanded, setIsVerifiedDetailsExpanded] = useState(false);
  const isViewingVerifiedProfileRef = useRef<boolean>(Boolean(verifyDriverQuery));

  useEffect(() => {
    isViewingVerifiedProfileRef.current = Boolean(verifyDriverQuery);
    setAllowVerifyDriverInUrl(Boolean(verifyDriverQuery));
  }, [verifyDriverQuery]);

  // Persist Home filter tab across refreshes
  useEffect(() => {
    savePersistedTab(HOME_FILTER_STORAGE_KEY, activeFilter);
  }, [activeFilter]);

  // 4-tap secret admin access within 2 seconds
  const tapTimestampsRef = useRef<number[]>([]);

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          if (hasValidCoordinates(latitude, longitude)) {
            setUserCoords({ latitude, longitude });
          }
        },
        () => {
          // Graceful fallback: permission denied, unavailable, or timed out
        },
        {
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 60000,
        },
      );
    } catch {
      // Graceful fallback if geolocation API throws in restricted environments
    }
  }, []);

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

  const syncDriversLive = useCallback(async () => {
    try {
      const { drivers: loaded } = await fetchAllDrivers();
      setDrivers(loaded);
    } catch {
      // Keep existing live list on transient network glitch
    }
  }, []);

  const syncAppSettingsLive = useCallback(async () => {
    try {
      const latest = await fetchAppSettings();
      setAppSettings(latest);
    } catch {
      // Keep current cached settings on transient error
    }
  }, []);

  useEffect(() => {
    loadDrivers(false);
    void syncAppSettingsLive();
  }, [loadDrivers, syncAppSettingsLive]);

  // Global real-time two-way sync for User & Driver screens (Supabase Realtime + 3s fallback)
  useEffect(() => {
    const unsubscribe = subscribeToRealtimeTables({
      channelName: 'lar-global-live-sync',
      tables: [DRIVERS_TABLE, RIDE_BOOKINGS_TABLE, APP_SETTINGS_TABLE],
      storageKeys: [
        'local_auto_ride_drivers_v1',
        'local_auto_ride_bookings_v1',
        APP_SETTINGS_LOCAL_KEY,
      ],
      windowEvents: [APP_SETTINGS_UPDATED_EVENT],
      onTableChange: (table) => {
        if (table === DRIVERS_TABLE) {
          void syncDriversLive();
        } else if (table === APP_SETTINGS_TABLE) {
          void syncAppSettingsLive();
        } else if (table === RIDE_BOOKINGS_TABLE) {
          if (activeCustomerBookingId) {
            void fetchRideBookingById(activeCustomerBookingId).then((latest) => {
              if (latest) setActiveCustomerBooking(latest);
            });
          }
          if (activeDriverBookingId) {
            void fetchRideBookingById(activeDriverBookingId).then((latest) => {
              if (latest) setActiveDriverBooking(latest);
            });
          }
          setRideHistoryList(getRecentRideHistory());
        } else {
          // Cross-tab local event fallback
          setAppSettings(readCachedAppSettings());
          void syncDriversLive();
        }
      },
      onFallbackPoll: () => {
        if (isViewingVerifiedProfileRef.current) return;
        void syncDriversLive();
        void syncAppSettingsLive();
      },
    });

    return () => {
      unsubscribe();
    };
  }, [syncDriversLive, syncAppSettingsLive, activeCustomerBookingId, activeDriverBookingId]);

  useEffect(() => {
    if (!locationRequestedRef.current) {
      locationRequestedRef.current = true;
      requestUserLocation();
    }
  }, [requestUserLocation]);

  const handleAdminAuthenticated = () => {
    saveAdminSession();
    setIsAdminAuthenticated(true);
    setIsAdminLoginOpen(false);
    setIsAdminDashboardOpen(true);
  };

  const handleAdminLogout = () => {
    clearAdminSession();
    setIsAdminAuthenticated(false);
    setIsAdminDashboardOpen(false);
  };

  const handleSecretHeaderTap = () => {
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((ts) => now - ts <= 2000);
    recent.push(now);
    tapTimestampsRef.current = recent;

    if (recent.length >= 4) {
      tapTimestampsRef.current = [];
      if (isAdminDashboardOpen) return;
      if (isAdminAuthenticated || hasStoredAdminSession()) {
        setIsAdminAuthenticated(true);
        setIsAdminDashboardOpen(true);
      } else {
        setIsAdminLoginOpen(true);
      }
    }
  };

  const approvedDrivers = useMemo(
    () =>
      drivers
        .filter((d) => d.is_approved && !d.is_blocked)
        .sort((a, b) => Number(b.is_available) - Number(a.is_available)),
    [drivers],
  );

  const loggedInDriver = useMemo(
    () =>
      loggedInDriverId
        ? drivers.find((d) => d.id === loggedInDriverId && d.is_approved && !d.is_blocked) ?? null
        : null,
    [drivers, loggedInDriverId],
  );

  // Clear saved session only if the driver record was deleted/unapproved after initial load
  useEffect(() => {
    if (!isLoading && loggedInDriverId && drivers.length > 0 && !loggedInDriver) {
      setLoggedInDriverId(null);
      try {
        window.localStorage.removeItem(DRIVER_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }, [isLoading, loggedInDriverId, drivers, loggedInDriver]);

  const handleDriverLogin = useCallback((driver: Driver) => {
    setLoggedInDriverId(driver.id);
    try {
      window.localStorage.setItem(DRIVER_SESSION_STORAGE_KEY, driver.id);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleDriverLogout = useCallback(() => {
    setLoggedInDriverId(null);
    setIsDriverRideOtpOpen(false);
    try {
      window.localStorage.removeItem(DRIVER_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleAgentLogin = useCallback((agent: VerificationAgent) => {
    saveLoggedInAgent(agent);
    setLoggedInAgent(agent);
    setIsSettingsOpen(false);
    setIsAgentDashboardOpen(true);
  }, []);

  const handleAgentLogout = useCallback(() => {
    clearLoggedInAgent();
    setLoggedInAgent(null);
    setIsAgentDashboardOpen(false);
  }, []);

  const handleHeaderDutyToggle = useCallback(async () => {
    if (!loggedInDriver || isTogglingHeaderDuty) return;
    const driverId = loggedInDriver.id;
    const prevAvailable = loggedInDriver.is_available;
    const nextAvailable = !prevAvailable;

    setIsTogglingHeaderDuty(true);
    // Optimistic UI update so header pill, driver cards, and Driver Dashboard stay instantly synced
    setDrivers((prev) =>
      prev.map((d) => (d.id === driverId ? { ...d, is_available: nextAvailable } : d)),
    );

    try {
      const updated = await updateDriver(driverId, { is_available: nextAvailable });
      if (updated) {
        setDrivers((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      } else {
        setDrivers((prev) =>
          prev.map((d) => (d.id === driverId ? { ...d, is_available: prevAvailable } : d)),
        );
      }
    } catch {
      setDrivers((prev) =>
        prev.map((d) => (d.id === driverId ? { ...d, is_available: prevAvailable } : d)),
      );
    } finally {
      setIsTogglingHeaderDuty(false);
    }
  }, [loggedInDriver, isTogglingHeaderDuty]);

  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);

  const triggerGeneratePickupOtp = useCallback(async (contactedDriver: Driver | null) => {
    if (!appSettings.ride_booking_enabled) {
      setOtpContactedDriver(contactedDriver);
      setIsCustomerOtpOpen(true);
      setIsGeneratingCustomerOtp(false);
      setCustomerOtpBooking(null);
      setCustomerExpiredMessage('');
      setCustomerOtpError(
        appSettings.maintenance_notice ||
          'Live ride booking is temporarily paused for maintenance. Please try again shortly.',
      );
      return;
    }

    // Request Notification permission, Screen WakeLock, and unlock Web Audio inside click gesture
    primeAudioContext();
    void requestRideNotificationPermission();
    void acquireScreenWakeLock();

    const requestId = ++otpRequestIdRef.current;
    setOtpContactedDriver(contactedDriver);
    setIsCustomerOtpOpen(true);
    setIsGeneratingCustomerOtp(true);
    setCustomerOtpError('');
    setCustomerOtpBooking(null);
    setCustomerExpiredMessage('');

    const resolveCoordsOnce = (): Promise<Coordinates | null> =>
      new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
          resolve(userCoordsRef.current);
          return;
        }

        try {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const { latitude, longitude } = pos.coords;
              if (hasValidCoordinates(latitude, longitude)) {
                const coords = { latitude, longitude };
                userCoordsRef.current = coords;
                setUserCoords(coords);
                resolve(coords);
              } else {
                resolve(userCoordsRef.current);
              }
            },
            () => {
              resolve(userCoordsRef.current);
            },
            {
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 15000,
            },
          );
        } catch {
          resolve(userCoordsRef.current);
        }
      });

    try {
      const coords = await resolveCoordsOnce();
      if (otpRequestIdRef.current !== requestId) return;

      if (!coords) {
        setCustomerOtpError(
          'Aapka GPS location nahi mil paya. Kripya phone mein Location (GPS) ON karein aur permission Allow karke dubara try karein.',
        );
        return;
      }

      const created = await createRideBooking(coords.latitude, coords.longitude);
      if (otpRequestIdRef.current !== requestId) return;

      setCustomerOtpBooking(created);
      setActiveCustomerBookingId(created.id);
      setActiveCustomerBookingIdState(created.id);
      setActiveCustomerBooking(created);
      answeredCustomerCallIdRef.current = null;
      ringingCustomerCallIdRef.current = null;
    } catch (err) {
      if (otpRequestIdRef.current !== requestId) return;
      setCustomerOtpError(
        err instanceof Error && err.message
          ? err.message
          : 'OTP generate karne mein samasya aayi. Kripya dubara koshish karein.',
      );
    } finally {
      if (otpRequestIdRef.current === requestId) {
        setIsGeneratingCustomerOtp(false);
      }
    }
  }, [appSettings.ride_booking_enabled, appSettings.maintenance_notice]);

  const handleCloseCustomerOtp = useCallback(() => {
    otpRequestIdRef.current += 1;
    setIsCustomerOtpOpen(false);
    setIsGeneratingCustomerOtp(false);
    setCustomerOtpBooking(null);
    setCustomerOtpError('');
    setOtpContactedDriver(null);
  }, []);

  // Ensure audio & wakeLock clean up if app unmounts
  useEffect(() => {
    return () => {
      stopIncomingRingtone();
      void releaseScreenWakeLock();
    };
  }, []);

  // Customer Mode: Poll active_customer_booking_id every 3 seconds
  // - Unused pending OTP stays valid for 30 minutes
  // - Minimum 5-minute (300s) protection window after acceptance before 10m proximity auto-expire
  // - Proximity auto-expire requires valid GPS coordinates AND accuracy <= 25m
  useEffect(() => {
    if (!activeCustomerBookingId || loggedInDriver) {
      return;
    }

    let isCancelled = false;

    const syncCustomerBooking = async () => {
      const latest = await fetchRideBookingById(activeCustomerBookingId);
      if (isCancelled || !latest) return;

      // Unused pending OTP expires only after 30 minutes
      if (latest.status === 'pending' && isPendingBookingExpired(latest)) {
        await expireRideBooking(latest.id);
        if (isCancelled) return;
        stopIncomingRingtone();
        void releaseScreenWakeLock();
        clearActiveCustomerBookingId();
        setActiveCustomerBookingIdState(null);
        setActiveCustomerBooking({ ...latest, status: 'expired' });
        setIncomingCallBooking(null);
        ringingCustomerCallIdRef.current = null;
        setCustomerExpiredMessage(PENDING_OTP_EXPIRED_MESSAGE);
        return;
      }

      if (latest.status === 'expired') {
        stopIncomingRingtone();
        void releaseScreenWakeLock();
        clearActiveCustomerBookingId();
        setActiveCustomerBookingIdState(null);
        setActiveCustomerBooking(latest);
        setIncomingCallBooking(null);
        ringingCustomerCallIdRef.current = null;
        setCustomerExpiredMessage(RIDE_EXPIRED_MESSAGE);
        return;
      }

      if (latest.status === 'accepted') {
        // Record exact acceptedAt timestamp on first observation of 'accepted'
        const acceptedAt = ensureRideAcceptedAt(latest.id);

        // Only run 10m proximity auto-expire AFTER minimum 5-minute (300,000 ms) protection window
        if (
          hasPassedAcceptedProtectionWindow(acceptedAt) &&
          hasValidCoordinates(latest.driver_lat, latest.driver_lng)
        ) {
          const customerGps = await readHighAccuracyGpsOnce(4000);
          if (isCancelled) return;

          if (
            customerGps &&
            Number.isFinite(customerGps.accuracy) &&
            customerGps.accuracy <= MAX_AUTO_EXPIRE_GPS_ACCURACY_METERS &&
            hasValidCoordinates(customerGps.latitude, customerGps.longitude)
          ) {
            const distMeters = calculateDistanceMeters(
              latest.driver_lat!,
              latest.driver_lng!,
              customerGps.latitude,
              customerGps.longitude,
            );
            if (distMeters <= AUTO_EXPIRE_DISTANCE_METERS) {
              await expireRideBooking(latest.id);
              if (isCancelled) return;
              stopIncomingRingtone();
              void releaseScreenWakeLock();
              clearActiveCustomerBookingId();
              setActiveCustomerBookingIdState(null);
              setActiveCustomerBooking({ ...latest, status: 'expired' });
              setIncomingCallBooking(null);
              ringingCustomerCallIdRef.current = null;
              setCustomerExpiredMessage(RIDE_EXPIRED_MESSAGE);
              setIsCustomerActiveRideOpen(true);
              return;
            }
          }
        }
      }

      setActiveCustomerBooking(latest);

      // As soon as status flips to 'accepted', trigger Full-Screen Phone-Call Alert + Ringtone + Notification
      if (
        latest.status === 'accepted' &&
        answeredCustomerCallIdRef.current !== latest.id &&
        ringingCustomerCallIdRef.current !== latest.id
      ) {
        ringingCustomerCallIdRef.current = latest.id;
        setIsCustomerOtpOpen(false);
        setIncomingCallBooking(latest);
        startIncomingRingtone();
        showIncomingRideNotification(
          latest.driver_name || 'Local Auto Driver',
          latest.driver_vehicle_number || 'VERIFIED',
        );
      }
    };

    void syncCustomerBooking();
    const intervalId = window.setInterval(() => {
      void syncCustomerBooking();
    }, 3000);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeCustomerBookingId, loggedInDriver]);

  // Driver Mode: Poll active_driver_booking_id & update live driver GPS every 5 seconds
  // - Minimum 5-minute (300s) protection window after acceptance before 10m proximity auto-expire
  // - Proximity auto-expire requires valid GPS coordinates AND accuracy <= 25m
  useEffect(() => {
    if (!loggedInDriver || !activeDriverBookingId) {
      return;
    }

    let isCancelled = false;

    const syncDriverLiveRide = async () => {
      const latest = await fetchRideBookingById(activeDriverBookingId);
      if (isCancelled) return;

      if (!latest || latest.status === 'expired') {
        clearActiveDriverBookingId();
        setActiveDriverBookingIdState(null);
        setActiveDriverBooking(null);
        if (latest?.status === 'expired') {
          setDriverExpiredMessage(RIDE_EXPIRED_MESSAGE);
        }
        return;
      }

      if (latest.status !== 'accepted') {
        return;
      }

      const acceptedAt = ensureRideAcceptedAt(latest.id);
      let currentBooking = latest;
      const gps = await readHighAccuracyGpsOnce(4500);
      if (isCancelled) return;

      if (gps) {
        const updated = await updateDriverBookingLocation(latest.id, gps.latitude, gps.longitude);
        if (isCancelled) return;
        if (updated) {
          currentBooking = updated;
        }
      }

      // Proximity auto-expire ONLY after 5-minute protection window + accurate GPS (<= 25m)
      if (
        hasPassedAcceptedProtectionWindow(acceptedAt) &&
        gps &&
        Number.isFinite(gps.accuracy) &&
        gps.accuracy <= MAX_AUTO_EXPIRE_GPS_ACCURACY_METERS &&
        hasValidCoordinates(gps.latitude, gps.longitude) &&
        hasValidCoordinates(currentBooking.customer_lat, currentBooking.customer_lng)
      ) {
        const distMeters = calculateDistanceMeters(
          gps.latitude,
          gps.longitude,
          currentBooking.customer_lat,
          currentBooking.customer_lng,
        );
        if (distMeters <= AUTO_EXPIRE_DISTANCE_METERS) {
          await expireRideBooking(currentBooking.id);
          if (isCancelled) return;
          clearActiveDriverBookingId();
          setActiveDriverBookingIdState(null);
          setActiveDriverBooking(null);
          setDriverExpiredMessage(RIDE_EXPIRED_MESSAGE);
          setIsDriverRideOtpOpen(true);
          return;
        }
      }

      setActiveDriverBooking(currentBooking);
    };

    void syncDriverLiveRide();
    const intervalId = window.setInterval(() => {
      void syncDriverLiveRide();
    }, 5000);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [loggedInDriver, activeDriverBookingId]);

  const handleAcceptIncomingCall = useCallback(() => {
    if (!incomingCallBooking) return;
    ensureRideAcceptedAt(incomingCallBooking.id);
    stopIncomingRingtone();
    void releaseScreenWakeLock();
    answeredCustomerCallIdRef.current = incomingCallBooking.id;
    ringingCustomerCallIdRef.current = null;
    setActiveCustomerBooking(incomingCallBooking);
    setIncomingCallBooking(null);
    setCustomerExpiredMessage('');
    setIsCustomerActiveRideOpen(true);
  }, [incomingCallBooking]);

  const handleDeclineIncomingCall = useCallback(async () => {
    if (!incomingCallBooking) return;
    setIsIncomingCallProcessing(true);
    stopIncomingRingtone();
    void releaseScreenWakeLock();
    try {
      await expireRideBooking(incomingCallBooking.id);
    } finally {
      clearActiveCustomerBookingId();
      setActiveCustomerBookingIdState(null);
      setActiveCustomerBooking(null);
      setIncomingCallBooking(null);
      ringingCustomerCallIdRef.current = null;
      answeredCustomerCallIdRef.current = null;
      setIsIncomingCallProcessing(false);
    }
  }, [incomingCallBooking]);

  const handleCustomerCancelRide = useCallback(async () => {
    stopIncomingRingtone();
    void releaseScreenWakeLock();
    const targetId = activeCustomerBooking?.id || activeCustomerBookingId;
    if (targetId) {
      await expireRideBooking(targetId);
    }
    clearActiveCustomerBookingId();
    setActiveCustomerBookingIdState(null);
    setActiveCustomerBooking(null);
    setIncomingCallBooking(null);
    ringingCustomerCallIdRef.current = null;
    answeredCustomerCallIdRef.current = null;
    setCustomerExpiredMessage(RIDE_EXPIRED_MESSAGE);
  }, [activeCustomerBooking, activeCustomerBookingId]);

  const handleDriverAcceptBooking = useCallback((booking: RideBooking) => {
    setRideAcceptedAt(booking.id, Date.now());
    setActiveDriverBookingId(booking.id);
    setActiveDriverBookingIdState(booking.id);
    setActiveDriverBooking(booking);
    setDriverExpiredMessage('');
  }, []);

  const handleDriverCompleteRide = useCallback(async () => {
    const targetId = activeDriverBooking?.id || activeDriverBookingId;
    if (targetId) {
      await expireRideBooking(targetId);
    }
    clearActiveDriverBookingId();
    setActiveDriverBookingIdState(null);
    setActiveDriverBooking(null);
    setDriverExpiredMessage(RIDE_EXPIRED_MESSAGE);
  }, [activeDriverBooking, activeDriverBookingId]);

  const showAppToast = useCallback(
    (message: string, variant: 'success' | 'warning' = 'success', durationMs = 2400) => {
      setAppToast({ message, variant });
      if (appToastTimerRef.current !== null) {
        window.clearTimeout(appToastTimerRef.current);
      }
      appToastTimerRef.current = window.setTimeout(() => {
        setAppToast(null);
        appToastTimerRef.current = null;
      }, durationMs);
    },
    [],
  );

  const handleCustomerContact = useCallback(
    (driver: Driver, channel: 'call' | 'whatsapp' | 'book') => {
      if (!driver.is_available || driver.is_blocked) {
        showAppToast(
          'Driver Offline — Yeh driver abhi duty par nahi hai. Kripya Available (Online) driver chunein.',
          'warning',
          3600,
        );
        return;
      }
      if (loggedInDriver) {
        if (channel === 'book') {
          setIsDriverRideOtpOpen(true);
        } else if (channel === 'call') {
          window.location.href = buildCallUrl(driver.mobile_number);
        }
        return;
      }
      void triggerGeneratePickupOtp(driver);
    },
    [loggedInDriver, triggerGeneratePickupOtp, showAppToast],
  );

  // Background nearest-chauraha sorting for ALL approved drivers (no 2 km cutoff)
  // Static saved stand coordinates are used silently in the background; never shown on cards.
  const nearestSortedDrivers = useMemo(() => {
    if (!userCoords) {
      return approvedDrivers;
    }

    return approvedDrivers
      .map((driver) => ({
        driver,
        distance: hasValidCoordinates(driver.latitude, driver.longitude)
          ? calculateDistanceKm(
              userCoords.latitude,
              userCoords.longitude,
              driver.latitude!,
              driver.longitude!,
            )
          : Number.POSITIVE_INFINITY,
      }))
      .sort((a, b) => {
        if (a.distance !== b.distance) {
          return a.distance - b.distance;
        }
        return Number(b.driver.is_available) - Number(a.driver.is_available);
      })
      .map((item) => item.driver);
  }, [approvedDrivers, userCoords]);

  // Background 2 km Haversine filter strictly for the "All Vehicles" tab (nearest chauraha first)
  const allVehiclesDrivers = useMemo(() => {
    if (!userCoords) {
      return approvedDrivers;
    }

    const withCoords = approvedDrivers.filter((d) =>
      hasValidCoordinates(d.latitude, d.longitude),
    );

    // Graceful fallback if no drivers have saved stand coordinates yet
    if (withCoords.length === 0) {
      return approvedDrivers;
    }

    const nearbyWithCoords = withCoords
      .map((driver) => ({
        driver,
        distance: calculateDistanceKm(
          userCoords.latitude,
          userCoords.longitude,
          driver.latitude!,
          driver.longitude!,
        ),
      }))
      .filter((item) => item.distance <= NEARBY_RADIUS_KM)
      .sort((a, b) => {
        if (a.distance !== b.distance) {
          return a.distance - b.distance;
        }
        return Number(b.driver.is_available) - Number(a.driver.is_available);
      })
      .map((item) => item.driver);

    if (nearbyWithCoords.length > 0) {
      return nearbyWithCoords;
    }

    // If no coordinated driver is within 2 km, fall back to uncoordinated drivers if any exist
    const withoutCoords = approvedDrivers.filter(
      (d) => !hasValidCoordinates(d.latitude, d.longitude),
    );
    return withoutCoords.length > 0 ? withoutCoords : [];
  }, [approvedDrivers, userCoords]);

  const counts = useMemo(
    () => ({
      all: allVehiclesDrivers.length,
      'E-Rickshaw (Toto)': nearestSortedDrivers.filter((d) => d.vehicle_type === 'E-Rickshaw (Toto)')
        .length,
      'Auto Rickshaw': nearestSortedDrivers.filter((d) => d.vehicle_type === 'Auto Rickshaw').length,
      available: nearestSortedDrivers.filter((d) => d.is_available).length,
    }),
    [allVehiclesDrivers, nearestSortedDrivers],
  );

  const filteredDrivers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const baseList = activeFilter === 'all' ? allVehiclesDrivers : nearestSortedDrivers;

    return baseList.filter((driver) => {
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
  }, [allVehiclesDrivers, nearestSortedDrivers, activeFilter, searchQuery]);

  useEffect(() => {
    return () => {
      if (appToastTimerRef.current !== null) {
        window.clearTimeout(appToastTimerRef.current);
      }
    };
  }, []);

  const handleResetFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
    setUserCoords(null);
    showAppToast('Filters reset', 'success', 2200);
  };

  const hasActiveRideBadge = loggedInDriver
    ? Boolean(activeDriverBooking && activeDriverBooking.status === 'accepted')
    : Boolean(
        activeCustomerBooking &&
          (activeCustomerBooking.status === 'accepted' ||
            activeCustomerBooking.status === 'pending'),
      );

  const clearVerifyDriverOverlay = useCallback((targetRoute?: PersistedAppRoute) => {
    setAllowVerifyDriverInUrl(false);
    setVerifyDriverQuery('');
    setVerifiedProfileDriver(null);
    setVerifiedProfileError('');
    setIsLoadingVerifiedProfile(false);
    setIsVerifiedDetailsExpanded(false);
    stripVerifyDriverParamFromUrl(targetRoute);
    // Double-check after useBackHandler reconciles browser history (`history.go(-1)`)
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        enforceCleanUrlIfNeeded();
      }, 80);
    }
  }, []);

  const openActiveRideScreen = () => {
    if (verifyDriverQuery) clearVerifyDriverOverlay('my-rides');
    setIsRideHistoryOpen(false);
    setIsSettingsOpen(false);
    setSettingsView('general');
    if (loggedInDriver || loggedInDriverId) {
      setIsCustomerActiveRideOpen(false);
      setIsDriverRideOtpOpen(true);
    } else {
      setIsDriverRideOtpOpen(false);
      setIsCustomerActiveRideOpen(true);
    }
  };

  const openRideHistoryScreen = () => {
    if (verifyDriverQuery) clearVerifyDriverOverlay('history');
    setRideHistoryList(getRecentRideHistory());
    setIsCustomerActiveRideOpen(false);
    setIsDriverRideOtpOpen(false);
    setIsSettingsOpen(false);
    setSettingsView('general');
    setIsRideHistoryOpen(true);
  };

  const openHomeScreen = () => {
    if (verifyDriverQuery) clearVerifyDriverOverlay('home');
    setIsCustomerActiveRideOpen(false);
    setIsDriverRideOtpOpen(false);
    setIsRideHistoryOpen(false);
    setIsSettingsOpen(false);
    setSettingsView('general');
    setIsSupportCareOpen(false);
    setIsDriverJoiningOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProfileScreen = () => {
    if (verifyDriverQuery) clearVerifyDriverOverlay('profile');
    setIsCustomerActiveRideOpen(false);
    setIsDriverRideOtpOpen(false);
    setIsRideHistoryOpen(false);
    setSettingsView('general');
    setIsSettingsOpen(true);
  };

  const handleCloseCustomerActiveRide = () => {
    setIsCustomerActiveRideOpen(false);
    if (customerExpiredMessage) {
      setCustomerExpiredMessage('');
      setActiveCustomerBooking(null);
    }
  };

  const handleCloseVerifiedProfile = useCallback(() => {
    clearVerifyDriverOverlay('home');
  }, [clearVerifyDriverOverlay]);

  // Automatically strip `?verify_driver=...` if the user navigates into any dashboard/tab/view
  useEffect(() => {
    if (!verifyDriverQuery) return;
    const hasNavigatedElsewhere =
      isAdminDashboardOpen ||
      isAgentDashboardOpen ||
      isSettingsOpen ||
      isRideHistoryOpen ||
      isCustomerActiveRideOpen ||
      isDriverRideOtpOpen ||
      isSupportCareOpen ||
      isDriverJoiningOpen;

    if (hasNavigatedElsewhere) {
      clearVerifyDriverOverlay();
    }
  }, [
    verifyDriverQuery,
    isAdminDashboardOpen,
    isAgentDashboardOpen,
    isSettingsOpen,
    isRideHistoryOpen,
    isCustomerActiveRideOpen,
    isDriverRideOtpOpen,
    isSupportCareOpen,
    isDriverJoiningOpen,
    clearVerifyDriverOverlay,
  ]);

  // Derive & persist current active screen route in storage + URL hash so refresh keeps the exact screen
  const currentPersistedRoute: PersistedAppRoute = isAdminDashboardOpen
    ? 'admin-dashboard'
    : isAgentDashboardOpen
      ? 'agent-dashboard'
      : isDriverJoiningOpen
        ? 'driver-joining'
        : isSupportCareOpen
          ? 'support'
          : isSettingsOpen
            ? settingsView === 'driver-dashboard' && Boolean(loggedInDriverId)
              ? 'driver-dashboard'
              : 'profile'
            : isRideHistoryOpen
              ? 'history'
              : isCustomerActiveRideOpen || isDriverRideOtpOpen
                ? 'my-rides'
                : 'home';

  useEffect(() => {
    if (verifyDriverQuery) return;
    savePersistedRoute(currentPersistedRoute, true);
  }, [currentPersistedRoute, verifyDriverQuery]);

  // Smooth in-app Refresh button: fetches fresh live Supabase records in place without resetting route/tab
  const handleInAppRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const tasks: Promise<unknown>[] = [
        fetchAllDrivers().then(({ drivers: loaded }) => setDrivers(loaded)),
        syncAppSettingsLive(),
      ];

      if (activeCustomerBookingId) {
        tasks.push(
          fetchRideBookingById(activeCustomerBookingId).then((latest) => {
            if (latest) setActiveCustomerBooking(latest);
          }),
        );
      }
      if (activeDriverBookingId) {
        tasks.push(
          fetchRideBookingById(activeDriverBookingId).then((latest) => {
            if (latest) setActiveDriverBooking(latest);
          }),
        );
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(IN_APP_REFRESH_EVENT));
      }

      await Promise.allSettled(tasks);
      setRideHistoryList(getRecentRideHistory());
      showAppToast('Live data updated', 'success', 2000);
    } finally {
      setIsRefreshing(false);
    }
  }, [activeCustomerBookingId, activeDriverBookingId, syncAppSettingsLive, showAppToast]);

  // Automatically fetch live driver profile from Supabase when opened with ?verify_driver=...
  useEffect(() => {
    if (!verifyDriverQuery) return;
    let isCancelled = false;
    setIsLoadingVerifiedProfile(true);
    setVerifiedProfileError('');

    fetchDriverForVerification(verifyDriverQuery, drivers)
      .then(({ driver, error }) => {
        if (isCancelled) return;
        setVerifiedProfileDriver(driver);
        setVerifiedProfileError(error);
      })
      .catch(() => {
        if (isCancelled) return;
        setVerifiedProfileDriver(null);
        setVerifiedProfileError('Unable to verify driver profile right now. Please try again.');
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoadingVerifiedProfile(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [verifyDriverQuery]);

  // Keep verified profile synced ONLY when actual driver fields change (never churn object reference)
  useEffect(() => {
    if (!verifiedProfileDriver) return;
    const latest = drivers.find((d) => d.id === verifiedProfileDriver.id);
    if (!latest) return;

    const hasActualChange =
      latest.is_available !== verifiedProfileDriver.is_available ||
      latest.is_approved !== verifiedProfileDriver.is_approved ||
      latest.is_blocked !== verifiedProfileDriver.is_blocked ||
      latest.driver_name !== verifiedProfileDriver.driver_name ||
      latest.vehicle_number !== verifiedProfileDriver.vehicle_number ||
      latest.stand_area !== verifiedProfileDriver.stand_area ||
      latest.photo_url !== verifiedProfileDriver.photo_url ||
      latest.self_photo_url !== verifiedProfileDriver.self_photo_url;

    if (hasActualChange) {
      setVerifiedProfileDriver(latest);
    }
  }, [drivers, verifiedProfileDriver]);

  // Global Android hardware Back button & side-swipe gesture stack for all top-level modals/overlays
  useBackHandler('verified-driver-profile', Boolean(verifyDriverQuery), handleCloseVerifiedProfile);
  useBackHandler('support-care', isSupportCareOpen, () => setIsSupportCareOpen(false));
  useBackHandler('ride-history', isRideHistoryOpen, () => setIsRideHistoryOpen(false));
  useBackHandler('customer-otp', isCustomerOtpOpen, handleCloseCustomerOtp);
  useBackHandler('driver-ride-otp', isDriverRideOtpOpen, () => setIsDriverRideOtpOpen(false));
  useBackHandler('customer-active-ride', isCustomerActiveRideOpen, handleCloseCustomerActiveRide);
  useBackHandler('incoming-ride-alert', incomingCallBooking !== null, () => {
    void handleDeclineIncomingCall();
  });
  useBackHandler('admin-login', isAdminLoginOpen, () => setIsAdminLoginOpen(false));
  useBackHandler('admin-dashboard', isAdminDashboardOpen, () => setIsAdminDashboardOpen(false));
  useBackHandler('settings-modal', isSettingsOpen, () => {
    setIsSettingsOpen(false);
    setSettingsView('general');
  });
  useBackHandler('agent-dashboard', isAgentDashboardOpen, () => setIsAgentDashboardOpen(false));
  useBackHandler('driver-joining', isDriverJoiningOpen, () => setIsDriverJoiningOpen(false));
  useBackHandler('verification-portal', isVerificationPortalOpen, () =>
    setIsVerificationPortalOpen(false),
  );
  useBackHandler('privacy-policy', isPrivacyOpen, () => setIsPrivacyOpen(false));

  const activeBottomTab: 'home' | 'rides' | 'history' | 'profile' = isSettingsOpen
    ? 'profile'
    : isRideHistoryOpen
      ? 'history'
      : isCustomerActiveRideOpen || isDriverRideOtpOpen
        ? 'rides'
        : 'home';

  const getFilterIcon = (id: FilterOption) => {
    switch (id) {
      case 'all':
        return <CarFront className="w-4 h-4 shrink-0" />;
      case 'E-Rickshaw (Toto)':
        return <Zap className="w-3.5 h-3.5 shrink-0" />;
      case 'Auto Rickshaw':
        return <Navigation className="w-3.5 h-3.5 shrink-0" />;
      case 'available':
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FB] dark:bg-[#090D16] text-[#0F172A] dark:text-slate-100 transition-colors duration-200">
      {/* Sticky Bright Yellow Branded Top Header */}
      <header className="sticky top-0 z-30 bg-[#FFD000] text-[#0F172A] rounded-b-3xl shadow-md shadow-amber-900/10 dark:shadow-black/40 transition-colors">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {/* Brand Area (4-tap within 2s unlocks Admin Login) */}
          <button
            type="button"
            onClick={handleSecretHeaderTap}
            className="flex items-center gap-3 text-left min-w-0 select-none focus:outline-none cursor-pointer"
          >
            <div className="w-11 h-11 rounded-2xl bg-[#0F172A] p-0.5 shadow-md overflow-hidden shrink-0 ring-1 ring-black/10">
              <AutoLogo className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <h1 className="flex items-center gap-1 text-base sm:text-lg font-extrabold tracking-tight text-[#0F172A] leading-tight">
                <MapPin className="w-4 h-4 text-[#0F172A] stroke-[2.5] shrink-0" aria-hidden="true" />
                <span className="truncate">Local Auto Ride</span>
              </h1>
              <p className="text-[11px] sm:text-xs font-semibold text-[#0F172A]/80 leading-tight truncate mt-0.5">
                Apne Area Ka Auto &amp; Toto Turant Book Kare
              </p>
            </div>
          </button>

          {/* Right Actions: White Squircle Pills (Dark/Light, Refresh, and Settings or Driver Online/Offline Toggle) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={isDark ? 'Light Mode' : 'Dark Mode'}
              className="w-10 h-10 rounded-2xl bg-white hover:bg-slate-50 active:scale-[0.96] shadow-sm text-slate-900 flex items-center justify-center transition-all cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 stroke-[2.2]" /> : <Moon className="w-4 h-4 stroke-[2.2]" />}
            </button>

            <button
              type="button"
              onClick={() => {
                void handleInAppRefresh();
              }}
              aria-label="Refresh live data"
              title="Refresh live data"
              className="w-10 h-10 rounded-2xl bg-white hover:bg-slate-50 active:scale-[0.96] shadow-sm text-slate-900 flex items-center justify-center transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 stroke-[2.2] ${isRefreshing ? 'animate-spin text-blue-600' : ''}`}
              />
            </button>

            {loggedInDriver ? (
              <button
                type="button"
                role="switch"
                aria-checked={loggedInDriver.is_available}
                aria-label={
                  loggedInDriver.is_available
                    ? 'Duty status Online. Tap to go Offline.'
                    : 'Duty status Offline. Tap to go Online.'
                }
                title={loggedInDriver.is_available ? 'Online (Tap to go Offline)' : 'Offline (Tap to go Online)'}
                disabled={isTogglingHeaderDuty}
                onClick={() => {
                  void handleHeaderDutyToggle();
                }}
                className={`h-10 rounded-full p-1 inline-flex items-center gap-1.5 font-extrabold text-xs transition-all duration-200 shadow-sm ring-2 ring-white/90 active:scale-[0.97] cursor-pointer disabled:opacity-75 whitespace-nowrap shrink-0 ${
                  loggedInDriver.is_available
                    ? 'bg-[#16A34A] hover:bg-[#15803D] text-white pl-3 pr-1'
                    : 'bg-red-600 hover:bg-red-500 text-white pl-1 pr-3 flex-row-reverse'
                }`}
              >
                <span className="leading-none tracking-tight">
                  {loggedInDriver.is_available ? 'Online' : 'Offline'}
                </span>
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-white shadow-sm flex items-center justify-center shrink-0"
                >
                  {isTogglingHeaderDuty ? (
                    <Loader2
                      className={`w-3.5 h-3.5 animate-spin ${
                        loggedInDriver.is_available ? 'text-[#16A34A]' : 'text-red-600'
                      }`}
                    />
                  ) : (
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        loggedInDriver.is_available ? 'bg-[#16A34A]' : 'bg-red-600'
                      }`}
                    />
                  )}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openProfileScreen}
                aria-label="Open Settings and Driver Portal"
                title="Settings"
                className="w-10 h-10 rounded-2xl bg-white hover:bg-slate-50 active:scale-[0.96] shadow-sm text-slate-900 flex items-center justify-center transition-all cursor-pointer"
              >
                <Settings className="w-4 h-4 stroke-[2.2]" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sleek Dismissible PWA Install Banner */}
      <InstallBanner />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-4 pb-36">
        {/* Maintenance / Live Ride Booking Paused Notice Banner */}
        {!appSettings.ride_booking_enabled && (
          <div
            role="status"
            className="mb-4 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 px-4 py-3 flex items-start gap-3 shadow-xs"
          >
            <div className="w-9 h-9 rounded-xl bg-[#FACC15] text-[#0F172A] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-amber-950 dark:text-amber-200">
                Ride Booking Service Paused
              </p>
              <p className="text-xs text-amber-900/90 dark:text-amber-100/90 mt-0.5 leading-relaxed">
                {appSettings.maintenance_notice}
              </p>
            </div>
          </div>
        )}

        {/* Search & Filter Controls */}
        <section aria-label="Search and filter vehicles" className="space-y-3.5">
          {/* Full-Width Rounded Pill Search Bar */}
          <div className="relative flex items-center">
            <Search className="w-5 h-5 text-slate-400 dark:text-slate-400 absolute left-4 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search by Stand, Village, Route, or Driver Name"
              className="w-full h-12 rounded-full bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm dark:shadow-none pl-11 pr-20 text-sm sm:text-base text-[#0F172A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-[#FACC15] transition-colors"
            />
            <div className="absolute right-2 flex items-center gap-0.5">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => requestUserLocation()}
                aria-label="Refresh nearby location"
                title="Update nearby stand location"
                className="w-9 h-9 rounded-full bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-600 dark:text-blue-400 flex items-center justify-center transition-colors cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Horizontal Category Pills */}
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
                  onClick={() => {
                    setActiveFilter(option.id);
                    if (option.id === 'all') {
                      requestUserLocation();
                    }
                  }}
                  className={`min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#FACC15] text-[#0F172A] shadow-sm border border-[#FACC15]'
                      : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-[#E2E8F0] dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#0F172A] dark:hover:text-white shadow-2xs dark:shadow-none'
                  }`}
                >
                  {getFilterIcon(option.id)}
                  <span>
                    {option.label}
                    {option.id === 'all' || isActive ? ` (${count})` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Filter Summary Row */}
        <div className="mt-4 mb-4 flex items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              className="w-2.5 h-2.5 rounded-full bg-[#16A34A] shrink-0"
              aria-hidden="true"
            />
            <span className="font-bold text-[#0F172A] dark:text-slate-100 tabular-nums">
              {filteredDrivers.length} {filteredDrivers.length === 1 ? 'Vehicle' : 'Vehicles'}
            </span>
            <span className="text-slate-300 dark:text-slate-600 font-semibold" aria-hidden="true">
              |
            </span>
            <span className="text-[#16A34A] dark:text-emerald-400 font-bold tabular-nums">
              {counts.available} Available Now
            </span>
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/15 active:scale-[0.96] active:bg-blue-100 dark:active:bg-blue-500/25 transition-all whitespace-nowrap shrink-0 cursor-pointer select-none"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </button>
        </div>

        {/* Driver Directory Grid */}
        {isLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm dark:shadow-none p-10 sm:p-14 text-center max-w-lg mx-auto mt-6"
          >
            <Loader2 className="w-9 h-9 animate-spin text-[#FACC15] mx-auto" />
            <p className="mt-4 text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white">
              Loading live drivers...
            </p>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Checking verified Auto &amp; E-Rickshaw drivers in your area
            </p>
          </div>
        ) : approvedDrivers.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm dark:shadow-none p-8 sm:p-12 text-center max-w-lg mx-auto mt-6">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 dark:bg-[#FACC15]/10 border border-amber-200 dark:border-[#FACC15]/25 flex items-center justify-center">
              <CarFront className="w-7 h-7 text-amber-600 dark:text-[#FACC15]" />
            </div>
            <h2 className="mt-4 text-base sm:text-lg font-extrabold text-[#0F172A] dark:text-white leading-snug">
              Abhi is area mein koi driver live nahi hai. Naye drivers jald hi judenge!
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Agar aap Auto ya E-Rickshaw (Toto) chalate hain, toh abhi register karke passengers se
              direct bookings paayein.
            </p>
            <button
              type="button"
              onClick={() => setIsDriverJoiningOpen(true)}
              className="mt-5 h-11 px-6 rounded-full bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.98] text-[#0F172A] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              <UserPlus className="w-4 h-4 stroke-[2.4]" />
              <span>Join as Driver</span>
            </button>
          </div>
        ) : filteredDrivers.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-slate-800 shadow-sm dark:shadow-none p-8 sm:p-12 text-center max-w-lg mx-auto mt-6">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 dark:bg-[#FACC15]/10 border border-amber-200 dark:border-[#FACC15]/25 flex items-center justify-center">
              <Search className="w-6 h-6 text-amber-600 dark:text-[#FACC15]" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#0F172A] dark:text-white">
              No Vehicles Found
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              No matching drivers found for this search or filter. Try another stand name or view
              all vehicles.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-5 h-11 px-5 rounded-full bg-[#FACC15] hover:bg-yellow-300 text-[#0F172A] font-bold text-sm transition-colors cursor-pointer shadow-xs"
            >
              View All Vehicles
            </button>
          </div>
        ) : (
          <section
            aria-label="Verified local drivers"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
          >
            {filteredDrivers.map((driver) => (
              <DriverCard
                key={driver.id}
                driver={driver}
                onCustomerContact={handleCustomerContact}
              />
            ))}
          </section>
        )}
      </main>

      {/* Clean Footer & Google Play Store Ready Privacy Policy */}
      <footer className="mt-auto border-t border-[#E2E8F0] dark:border-slate-800/80 bg-white dark:bg-[#0B101C] transition-colors">
        <div className="max-w-6xl mx-auto px-4 py-6 pb-24 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-[#0F172A] dark:text-white">
                Local Auto Ride
              </span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                ·
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Direct Call &amp; WhatsApp Directory
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-500 max-w-md">
              Apne shahar aur gaon ke verified E-Rickshaw (Toto) aur Auto Rickshaw drivers se
              seedha sampark karein — bina kisi extra commission ke.
            </p>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 pt-0.5 inline-flex items-center gap-1.5">
              <span>Made in India</span>
              <span role="img" aria-label="India flag" className="text-sm leading-none">
                🇮🇳
              </span>
            </p>
          </div>

          <div className="flex items-center gap-5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIsPrivacyOpen(true)}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#16A34A] dark:text-emerald-400" />
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {/* Role-Based Floating Action Button cleanly positioned above Bottom Nav */}
      {loggedInDriver ? (
        <button
          type="button"
          onClick={() => setIsDriverRideOtpOpen(true)}
          className="fixed bottom-20 right-4 sm:right-6 z-30 h-12 px-5 rounded-full bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.97] text-[#0F172A] font-extrabold text-sm flex items-center gap-2 shadow-lg shadow-slate-900/15 dark:shadow-black/60 border border-yellow-400/80 dark:border-yellow-200/60 transition-all cursor-pointer whitespace-nowrap"
        >
          <Navigation className="w-4 h-4 stroke-[2.5]" />
          <span>Ride OTP</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsSupportCareOpen(true)}
          className="fixed bottom-20 right-4 sm:right-6 z-30 h-12 px-5 rounded-full bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.97] text-[#0F172A] font-extrabold text-sm flex items-center gap-2 shadow-lg shadow-slate-900/15 dark:shadow-black/60 border border-yellow-400/80 dark:border-yellow-200/60 transition-all cursor-pointer whitespace-nowrap"
        >
          <Headphones className="w-4 h-4 stroke-[2.5]" />
          <span>Support Care</span>
        </button>
      )}

      {/* Clean Sticky Bottom Navigation Bar (4 Tabs: Home, My Rides, History, Profile) */}
      <nav
        aria-label="Primary Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-slate-800 shadow-[0_-2px_10px_rgba(15,23,42,0.04)] dark:shadow-none transition-colors"
      >
        <div className="max-w-6xl mx-auto grid grid-cols-4 h-16">
          <button
            type="button"
            onClick={openHomeScreen}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeBottomTab === 'home'
                ? 'text-blue-600 dark:text-[#FACC15]'
                : 'text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Home className={`w-5 h-5 ${activeBottomTab === 'home' ? 'stroke-[2.4]' : ''}`} />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">Home</span>
          </button>

          <button
            type="button"
            onClick={openActiveRideScreen}
            className={`relative flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeBottomTab === 'rides'
                ? 'text-blue-600 dark:text-[#FACC15]'
                : 'text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span className="relative">
              <Navigation
                className={`w-5 h-5 ${activeBottomTab === 'rides' ? 'stroke-[2.4]' : ''}`}
              />
              {hasActiveRideBadge && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white dark:ring-[#0F172A]" />
              )}
            </span>
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">My Rides</span>
          </button>

          <button
            type="button"
            onClick={openRideHistoryScreen}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeBottomTab === 'history'
                ? 'text-blue-600 dark:text-[#FACC15]'
                : 'text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Clock className={`w-5 h-5 ${activeBottomTab === 'history' ? 'stroke-[2.4]' : ''}`} />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">History</span>
          </button>

          <button
            type="button"
            onClick={openProfileScreen}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeBottomTab === 'profile'
                ? 'text-blue-600 dark:text-[#FACC15]'
                : 'text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <User className={`w-5 h-5 ${activeBottomTab === 'profile' ? 'stroke-[2.4]' : ''}`} />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">Profile</span>
          </button>
        </div>
      </nav>

      {/* Offline Toast Indicator */}
      <OfflineIndicator />

      {/* Customer Support Care & Safety Modal */}
      <SupportCareModal
        isOpen={isSupportCareOpen}
        appSettings={appSettings}
        onClose={() => setIsSupportCareOpen(false)}
        onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)}
      />

      {/* Ride History Modal (Bottom Nav History Tab) */}
      <RideHistoryModal
        isOpen={isRideHistoryOpen}
        bookings={rideHistoryList}
        onClose={() => setIsRideHistoryOpen(false)}
        onOpenActiveRide={openActiveRideScreen}
        onBookNewRide={() => {
          if (loggedInDriver) {
            setIsDriverRideOtpOpen(true);
          } else {
            void triggerGeneratePickupOtp(null);
          }
        }}
      />

      {/* Customer Pickup OTP Popup (Generate OTP / Auto-OTP on Call & WhatsApp) */}
      <CustomerOtpModal
        isOpen={isCustomerOtpOpen}
        isGenerating={isGeneratingCustomerOtp}
        booking={customerOtpBooking}
        error={customerOtpError}
        contactedDriver={otpContactedDriver}
        onClose={handleCloseCustomerOtp}
        onGenerateNewOtp={() => {
          void triggerGeneratePickupOtp(otpContactedDriver);
        }}
      />

      {/* Driver Ride OTP & Google Maps Pickup Navigation Modal */}
      <DriverRideOtpModal
        isOpen={isDriverRideOtpOpen}
        driver={loggedInDriver}
        activeBooking={activeDriverBooking}
        expiredMessage={driverExpiredMessage}
        onClose={() => setIsDriverRideOtpOpen(false)}
        onBookingAccepted={handleDriverAcceptBooking}
        onCompleteRide={handleDriverCompleteRide}
        onClearExpiredNotice={() => setDriverExpiredMessage('')}
      />

      {/* Customer Active Ride & Live Tracking Page */}
      <CustomerActiveRideModal
        isOpen={isCustomerActiveRideOpen}
        booking={activeCustomerBooking}
        expiredMessage={customerExpiredMessage}
        onClose={handleCloseCustomerActiveRide}
        onCancelRide={handleCustomerCancelRide}
      />

      {/* Full-Screen Phone-Call Style Incoming Ride Alert (z-[9999]) */}
      <IncomingRideCallOverlay
        booking={incomingCallBooking}
        isProcessing={isIncomingCallProcessing}
        onAccept={handleAcceptIncomingCall}
        onDecline={() => {
          void handleDeclineIncomingCall();
        }}
      />

      {/* Hidden Admin Login Modal (4-Tap Secret Access) */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => setIsAdminLoginOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />

      {/* Admin Dashboard */}
      <AdminDashboardModal
        isOpen={isAdminDashboardOpen}
        drivers={drivers}
        onClose={() => setIsAdminDashboardOpen(false)}
        onLogout={handleAdminLogout}
        onSyncDrivers={syncDriversLive}
        onDriversChange={(updater) => setDrivers(updater)}
        onAppSettingsChanged={setAppSettings}
      />

      {/* Settings & Driver / Agent Auto-Detect Login Portal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        drivers={drivers}
        loggedInDriverId={loggedInDriverId}
        loggedInAgent={loggedInAgent}
        appSettings={appSettings}
        hasActiveRide={
          loggedInDriver
            ? Boolean(activeDriverBooking && activeDriverBooking.status === 'accepted')
            : Boolean(
                activeCustomerBooking &&
                  (activeCustomerBooking.status === 'accepted' ||
                    activeCustomerBooking.status === 'pending'),
              )
        }
        activeRideSubtitle={
          loggedInDriver
            ? activeDriverBooking && activeDriverBooking.status === 'accepted'
              ? `Pickup OTP #${activeDriverBooking.ride_pin} · Live GPS Navigation Active`
              : 'Open Driver Ride OTP & Live Pickup Navigation'
            : activeCustomerBooking && activeCustomerBooking.status === 'accepted'
              ? `${activeCustomerBooking.driver_name || 'Driver'} (${activeCustomerBooking.driver_vehicle_number || ''}) · Tap to track`
              : activeCustomerBooking && activeCustomerBooking.status === 'pending'
                ? `Pickup OTP #${activeCustomerBooking.ride_pin} · Waiting for driver`
                : 'Track active ride & driver location'
        }
        initialDriverLoginPhone={prefillDriverLoginPhone}
        initialView={settingsView}
        onViewChange={setSettingsView}
        onConsumePrefillPhone={() => setPrefillDriverLoginPhone('')}
        onClose={() => {
          setIsSettingsOpen(false);
          setSettingsView('general');
        }}
        onOpenActiveRide={() => {
          setIsSettingsOpen(false);
          setSettingsView('general');
          if (loggedInDriver || loggedInDriverId) {
            setIsDriverRideOtpOpen(true);
          } else {
            setIsCustomerActiveRideOpen(true);
          }
        }}
        onOpenDriverJoining={() => {
          setIsSettingsOpen(false);
          setIsDriverJoiningOpen(true);
        }}
        onOpenVerificationPortal={() => {
          setIsSettingsOpen(false);
          setIsVerificationPortalOpen(true);
        }}
        onOpenAgentDashboard={() => {
          setIsSettingsOpen(false);
          setIsAgentDashboardOpen(true);
        }}
        onDriverLogin={handleDriverLogin}
        onDriverLogout={handleDriverLogout}
        onAgentLogin={handleAgentLogin}
        onDriverUpdated={(updated) => {
          setDrivers((prev) =>
            prev.some((d) => d.id === updated.id)
              ? prev.map((d) => (d.id === updated.id ? updated : d))
              : [updated, ...prev],
          );
        }}
        onClearCacheAndReload={async () => {
          await clearLocalAppCache();
          await loadDrivers(true);
        }}
        onOpenFullPrivacy={() => {
          setIsPrivacyOpen(true);
        }}
      />

      {/* Dedicated Agent Dashboard (Opened automatically when an Agent logs in via Driver Login) */}
      <AgentDashboardModal
        isOpen={isAgentDashboardOpen}
        agent={loggedInAgent}
        onClose={() => setIsAgentDashboardOpen(false)}
        onLogout={handleAgentLogout}
        onDriverApproved={(driver) => {
          setDrivers((prev) =>
            prev.some((d) => d.id === driver.id)
              ? prev.map((d) => (d.id === driver.id ? driver : d))
              : [driver, ...prev],
          );
        }}
      />

      {/* New Driver Joining / Job Registration Modal */}
      <DriverJoiningModal
        isOpen={isDriverJoiningOpen}
        allowRegistration={appSettings.allow_driver_registration}
        onClose={() => setIsDriverJoiningOpen(false)}
        onGoToDriverLogin={(phone) => {
          setIsDriverJoiningOpen(false);
          setPrefillDriverLoginPhone(phone || '');
          setIsSettingsOpen(true);
        }}
      />

      {/* Concealed Owner Admin & Field Verification Agent Portal (5-tap on App Version v1.0.0) */}
      <VerificationPortalModal
        isOpen={isVerificationPortalOpen}
        drivers={drivers}
        onClose={() => setIsVerificationPortalOpen(false)}
        onDriverApproved={(driver) => {
          setDrivers((prev) =>
            prev.some((d) => d.id === driver.id)
              ? prev.map((d) => (d.id === driver.id ? driver : d))
              : [driver, ...prev],
          );
        }}
        onDriversChange={(updater) => setDrivers(updater)}
      />

      {/* Google Play Store Ready Privacy Policy Modal */}
      <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />

      {/* Full-Screen Official Verified Driver Profile Sheet (?verify_driver=...) */}
      <VerifiedDriverProfileModal
        isOpen={Boolean(verifyDriverQuery)}
        isLoading={isLoadingVerifiedProfile}
        driver={verifiedProfileDriver}
        errorMessage={verifiedProfileError}
        supportEmail={appSettings.support_email || 'localautoride@zohomail.in'}
        isDetailsExpanded={isVerifiedDetailsExpanded}
        onToggleDetails={() => setIsVerifiedDetailsExpanded((prev) => !prev)}
        onClose={handleCloseVerifiedProfile}
      />

      {/* App Toast (Filters Reset & Driver Offline Warning) */}
      {appToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 w-full max-w-md flex justify-center"
        >
          <div
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold shadow-xl border ${
              appToast.variant === 'warning'
                ? 'bg-[#0F172A] text-white border-amber-400/60 text-left'
                : 'bg-slate-900/95 dark:bg-white text-white dark:text-slate-900 border-white/10 dark:border-slate-200 whitespace-nowrap rounded-full'
            }`}
          >
            {appToast.variant === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-[#FFD000] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
            )}
            <span className="leading-snug">{appToast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
