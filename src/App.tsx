import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound, Moon, Navigation, RefreshCw, Search, Settings, ShieldCheck, Sun, X } from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AutoLogo } from './components/AutoLogo';
import { CustomerActiveRideModal } from './components/CustomerActiveRideModal';
import { CustomerOtpModal } from './components/CustomerOtpModal';
import { DriverCard } from './components/DriverCard';
import { DriverRideOtpModal } from './components/DriverRideOtpModal';
import { IncomingRideCallOverlay } from './components/IncomingRideCallOverlay';
import { InstallBanner } from './components/InstallBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { SettingsModal } from './components/SettingsModal';
import { useTheme } from './hooks/useTheme';
import { clearLocalAppCache, fetchAllDrivers } from './services/driverService';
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
  hasPassedAcceptedProtectionWindow,
  isPendingBookingExpired,
  MAX_AUTO_EXPIRE_GPS_ACCURACY_METERS,
  setActiveCustomerBookingId,
  setActiveDriverBookingId,
  setRideAcceptedAt,
  updateDriverBookingLocation,
  type RideBooking,
} from './services/rideBookingService';
import type { Driver, FilterOption } from './types/driver';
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

const DRIVER_SESSION_STORAGE_KEY = 'local_auto_ride_driver_session_id';
const RIDE_EXPIRED_MESSAGE = 'Ride Shuru / OTP Expire Ho Gaya';
const PENDING_OTP_EXPIRED_MESSAGE =
  'OTP 30 minute baad expire ho gaya. Nayi ride ke liye naya OTP banayein.';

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

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const locationRequestedRef = useRef(false);

  // Persistent Driver Session (stays logged in until explicit Logout)
  const [loggedInDriverId, setLoggedInDriverId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(DRIVER_SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });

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
  const [isCustomerActiveRideOpen, setIsCustomerActiveRideOpen] = useState(false);
  const [customerExpiredMessage, setCustomerExpiredMessage] = useState('');
  const answeredCustomerCallIdRef = useRef<string | null>(null);
  const ringingCustomerCallIdRef = useRef<string | null>(null);

  const [activeDriverBookingId, setActiveDriverBookingIdState] = useState<string | null>(() =>
    getActiveDriverBookingId(),
  );
  const [activeDriverBooking, setActiveDriverBooking] = useState<RideBooking | null>(null);
  const [driverExpiredMessage, setDriverExpiredMessage] = useState('');

  // Other Modals
  const [isDriverRideOtpOpen, setIsDriverRideOtpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminDashboardOpen, setIsAdminDashboardOpen] = useState(false);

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

  useEffect(() => {
    loadDrivers(false);
  }, [loadDrivers]);

  useEffect(() => {
    if (!locationRequestedRef.current) {
      locationRequestedRef.current = true;
      requestUserLocation();
    }
  }, [requestUserLocation]);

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

  const loggedInDriver = useMemo(
    () =>
      loggedInDriverId
        ? drivers.find((d) => d.id === loggedInDriverId && d.is_approved) ?? null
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

  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);

  const triggerGeneratePickupOtp = useCallback(async (contactedDriver: Driver | null) => {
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
  }, []);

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

  const handleCustomerContact = useCallback(
    (driver: Driver) => {
      if (loggedInDriver) return;
      void triggerGeneratePickupOtp(driver);
    },
    [loggedInDriver, triggerGeneratePickupOtp],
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

  const handleResetFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#090D16]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 transition-colors">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Brand Area (4-tap within 2s unlocks Admin Login) */}
          <button
            type="button"
            onClick={handleSecretHeaderTap}
            className="flex items-center gap-3 text-left min-w-0 select-none focus:outline-none cursor-pointer"
          >
            <AutoLogo className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                Local Auto Ride
              </h1>
              <p className="text-[11px] sm:text-xs font-semibold text-amber-700 dark:text-[#FACC15] leading-tight truncate mt-0.5">
                Apne Area Ka Auto &amp; Toto Turant Bulayein
              </p>
            </div>
          </button>

          {/* Right Actions: Theme Toggle + Refresh + Desktop Register */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={isDark ? 'Light Mode' : 'Dark Mode'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#111827] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-[#FACC15] flex items-center justify-center transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => loadDrivers(true)}
              aria-label="Refresh driver list"
              title="Refresh list"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#111827] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-amber-600 dark:text-[#FACC15]' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Open Settings and Driver Portal"
              title="Settings"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#111827] dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-[#FACC15] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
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
            <Search className="w-5 h-5 text-slate-400 dark:text-slate-400 absolute left-4 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Stand, Gaon, Route ya Driver ka naam khojein..."
              aria-label="Search by Stand, Village, Route, or Driver Name"
              className="w-full h-13 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-xs dark:shadow-none pl-12 pr-12 text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 min-h-[40px] min-w-[40px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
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
                  onClick={() => {
                    setActiveFilter(option.id);
                    if (option.id === 'all') {
                      requestUserLocation();
                    }
                  }}
                  className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#FACC15] text-[#090D16] shadow-sm'
                      : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <span>{option.label}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isActive
                        ? 'text-[#090D16]/75'
                        : 'text-slate-400 dark:text-slate-500'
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
        <div className="mt-5 mb-4 flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              {filteredDrivers.length} {filteredDrivers.length === 1 ? 'Vehicle' : 'Vehicles'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
              {counts.available} Available Now
            </span>
          </div>
          {(searchQuery || activeFilter !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-amber-700 dark:text-[#FACC15] hover:underline whitespace-nowrap cursor-pointer"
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
                className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-200/80 dark:bg-slate-800/70" />
                <div className="p-4 space-y-3">
                  <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-4 w-full rounded bg-slate-200/80 dark:bg-slate-800/80" />
                  <div className="h-3.5 w-1/2 rounded bg-slate-200/70 dark:bg-slate-800/70" />
                  <div className="pt-3 grid grid-cols-2 gap-2.5">
                    <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredDrivers.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-none p-8 sm:p-12 text-center max-w-lg mx-auto mt-6">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-100 dark:bg-[#FACC15]/10 border border-amber-300/70 dark:border-[#FACC15]/25 flex items-center justify-center">
              <Search className="w-6 h-6 text-amber-700 dark:text-[#FACC15]" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
              Koi Auto ya Toto Nahi Mila
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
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
              <DriverCard
                key={driver.id}
                driver={driver}
                onCustomerContact={loggedInDriver ? undefined : handleCustomerContact}
              />
            ))}
          </section>
        )}
      </main>

      {/* Clean Footer & Google Play Store Ready Privacy Policy */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B101C] transition-colors">
        <div className="max-w-6xl mx-auto px-4 py-8 pb-24 sm:pb-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Local Auto Ride
              </span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                ·
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Direct Call &amp; WhatsApp Directory
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-500 max-w-md">
              Apne shahar aur gaon ke verified E-Rickshaw (Toto) aur Auto Rickshaw drivers se
              seedha sampark karein — bina kisi extra commission ke.
            </p>
          </div>

          <div className="flex items-center gap-5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIsPrivacyOpen(true)}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>

      {/* Role-Based Floating Action Button in Thumb Zone */}
      {loggedInDriver ? (
        <button
          type="button"
          onClick={() => setIsDriverRideOtpOpen(true)}
          className="fixed bottom-5 right-4 sm:right-6 z-30 h-13 px-5 rounded-2xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.97] text-[#090D16] font-extrabold text-sm flex items-center gap-2 shadow-xl shadow-slate-900/20 dark:shadow-black/60 border border-yellow-400/70 dark:border-yellow-200/60 transition-all cursor-pointer whitespace-nowrap"
        >
          <Navigation className="w-4 h-4 stroke-[2.5]" />
          <span>Ride OTP</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            void triggerGeneratePickupOtp(null);
          }}
          className="fixed bottom-5 right-4 sm:right-6 z-30 h-13 px-5 rounded-2xl bg-[#FACC15] hover:bg-yellow-300 active:scale-[0.97] text-[#090D16] font-extrabold text-sm flex items-center gap-2 shadow-xl shadow-slate-900/20 dark:shadow-black/60 border border-yellow-400/70 dark:border-yellow-200/60 transition-all cursor-pointer whitespace-nowrap"
        >
          <KeyRound className="w-4 h-4 stroke-[2.5]" />
          <span>Generate OTP</span>
        </button>
      )}

      {/* Offline Toast Indicator */}
      <OfflineIndicator />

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
        onClose={() => {
          setIsCustomerActiveRideOpen(false);
          if (customerExpiredMessage) {
            setCustomerExpiredMessage('');
            setActiveCustomerBooking(null);
          }
        }}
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

      {/* Settings & Driver Portal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        drivers={drivers}
        loggedInDriverId={loggedInDriverId}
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
                : 'Apni live ride status aur driver location dekhein'
        }
        onClose={() => setIsSettingsOpen(false)}
        onOpenActiveRide={() => {
          setIsSettingsOpen(false);
          if (loggedInDriver) {
            setIsDriverRideOtpOpen(true);
          } else {
            setIsCustomerActiveRideOpen(true);
          }
        }}
        onDriverLogin={handleDriverLogin}
        onDriverLogout={handleDriverLogout}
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
          setIsSettingsOpen(false);
          setIsPrivacyOpen(true);
        }}
      />

      {/* Google Play Store Ready Privacy Policy Modal */}
      <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
    </div>
  );
}
