import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BellRing,
  Calendar,
  CarFront,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  Database,
  Edit3,
  Eye,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageSquareWarning,
  MoreVertical,
  Navigation,
  PhoneCall,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  DRIVER_APPLICATIONS_TABLE,
  DRIVERS_TABLE,
  isSupabaseConfigured,
  RIDE_BOOKINGS_TABLE,
  SUPABASE_SETUP_SQL,
  USER_COMPLAINTS_TABLE,
} from '../lib/supabase';
import { logAdminActivity, type AppSettings } from '../services/adminControlService';
import {
  approveDriverApplication,
  buildApplicantWhatsAppVerifyUrl,
  buildDriverWelcomeKitWhatsAppUrl,
  fetchAllDriverApplications,
  fetchPendingDriverApplications,
  getApplicationFullName,
  getDefaultPinForMobile,
  getPermanentDriverIdFromPhone,
  rejectDriverApplication,
} from '../services/driverApplicationService';
import {
  buildCallUrl,
  buildWhatsAppUrl,
  deleteDriver,
  formatVehicleNumber,
  sanitizeDriverPin,
  sanitizeMobileNumber,
  updateDriver,
  uploadVehiclePhoto,
} from '../services/driverService';
import {
  buildComplaintWhatsAppUrl,
  deleteUserComplaint,
  fetchUserComplaints,
  formatComplaintDateTime,
  updateUserComplaintStatus,
  type UserComplaint,
} from '../services/complaintService';
import {
  playAdminNotificationChime,
  subscribeToRealtimeTables,
} from '../services/realtimeSyncService';
import {
  buildGoogleMapsNavigationUrl,
  deleteRideBooking,
  deleteRideBookingsBulk,
  expireRideBooking,
  fetchAllRideBookings,
  type RideBooking,
} from '../services/rideBookingService';
import type { Driver, DriverApplication, VehicleType } from '../types/driver';
import { hasValidCoordinates, parseCoordinate } from '../utils/location';
import { AdminDriverDetailsModal } from './AdminDriverDetailsModal';
import { AdminSettingsModal } from './AdminSettingsModal';
import { WhatsAppIcon } from './AutoLogo';
import { VehicleImage } from './VehicleImage';
import {
  ADMIN_TAB_STORAGE_KEY,
  IN_APP_REFRESH_EVENT,
  readPersistedTab,
  savePersistedTab,
} from '../utils/routePersistence';

interface AdminDashboardModalProps {
  isOpen: boolean;
  drivers: Driver[];
  onClose: () => void;
  onLogout: () => void;
  onSyncDrivers: () => Promise<void>;
  onDriversChange: (updater: (prev: Driver[]) => Driver[]) => void;
  onAppSettingsChanged?: (settings: AppSettings) => void;
}

type AdminTab = 'live' | 'pending' | 'complaints' | 'bookings';

const ADMIN_TABS: readonly AdminTab[] = ['live', 'pending', 'complaints', 'bookings'];

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  drivers,
  onClose,
  onLogout,
  onSyncDrivers,
  onDriversChange,
  onAppSettingsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>(() =>
    readPersistedTab<AdminTab>(ADMIN_TAB_STORAGE_KEY, ADMIN_TABS, 'live'),
  );

  useEffect(() => {
    savePersistedTab(ADMIN_TAB_STORAGE_KEY, activeTab);
  }, [activeTab]);
  const [isAdminSettingsOpen, setIsAdminSettingsOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [detailsDriver, setDetailsDriver] = useState<Driver | null>(null);
  const [showSqlHelper, setShowSqlHelper] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [driverSearch, setDriverSearch] = useState('');
  const [driverStatusFilter, setDriverStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');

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

  // Live Pending Applications from Supabase `driver_applications` (`status = 'pending'`)
  const [pendingApplications, setPendingApplications] = useState<DriverApplication[]>([]);
  const [isLoadingPending, setIsLoadingPending] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const [pendingPinDrafts, setPendingPinDrafts] = useState<Record<string, string>>({});
  const [approvedWelcomeKit, setApprovedWelcomeKit] = useState<{
    driverName: string;
    mobileNumber: string;
    permanentId: string;
    assignedPin: string;
    whatsappUrl: string;
  } | null>(null);
  const [zoomedPendingPhoto, setZoomedPendingPhoto] = useState<{
    url: string;
    title: string;
  } | null>(null);

  // Real-time User Complaints state
  const [complaints, setComplaints] = useState<UserComplaint[]>([]);
  const [isLoadingComplaints, setIsLoadingComplaints] = useState(false);
  const [complaintFilter, setComplaintFilter] = useState<'all' | 'Pending' | 'Resolved'>('all');
  const [busyComplaintId, setBusyComplaintId] = useState<string | null>(null);
  const [confirmDeleteComplaintId, setConfirmDeleteComplaintId] = useState<string | null>(null);

  // Real-time Ride Bookings state + 3-dot menu & WhatsApp-style Long-Press Multi-Select
  const [rideBookings, setRideBookings] = useState<RideBooking[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(false);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [openBookingMenuId, setOpenBookingMenuId] = useState<string | null>(null);
  const [confirmDeleteBooking, setConfirmDeleteBooking] = useState<RideBooking | null>(null);
  const [isBookingSelectMode, setIsBookingSelectMode] = useState(false);
  const [selectedBookingIds, setSelectedBookingIds] = useState<string[]>([]);
  const [isBulkDeletingBookings, setIsBulkDeletingBookings] = useState(false);
  const [bookingActionError, setBookingActionError] = useState('');
  const [bookingToast, setBookingToast] = useState('');
  const bookingToastTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextCardClickRef = useRef(false);

  // Live notification banner when new complaints / applications / bookings arrive
  const [liveAlert, setLiveAlert] = useState<{
    message: string;
    targetTab: AdminTab;
  } | null>(null);
  const liveAlertTimerRef = useRef<number | null>(null);
  const hasInitializedLiveRefs = useRef(false);
  const seenPendingIdsRef = useRef<Set<string>>(new Set());
  const seenComplaintIdsRef = useRef<Set<string>>(new Set());
  const seenBookingIdsRef = useRef<Set<string>>(new Set());

  const triggerLiveAlert = useCallback((message: string, targetTab: AdminTab) => {
    playAdminNotificationChime();
    setLiveAlert({ message, targetTab });
    if (liveAlertTimerRef.current !== null) {
      window.clearTimeout(liveAlertTimerRef.current);
    }
    liveAlertTimerRef.current = window.setTimeout(() => {
      setLiveAlert(null);
    }, 6500);
  }, []);

  const loadComplaints = useCallback(async () => {
    setIsLoadingComplaints(true);
    try {
      const list = await fetchUserComplaints();
      setComplaints(list);
    } finally {
      setIsLoadingComplaints(false);
    }
  }, []);

  const loadRideBookings = useCallback(async () => {
    setIsLoadingBookings(true);
    try {
      const list = await fetchAllRideBookings(50);
      setRideBookings(list);
    } finally {
      setIsLoadingBookings(false);
    }
  }, []);

  const loadPendingApplications = useCallback(async () => {
    setIsLoadingPending(true);
    setPendingError('');
    try {
      const pendingRows = await fetchPendingDriverApplications();
      setPendingApplications(pendingRows);
    } catch (err) {
      setPendingError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to load pending applications from Supabase.',
      );
    } finally {
      setIsLoadingPending(false);
    }
  }, []);

  const syncAllAdminTables = useCallback(
    async (silent = false) => {
      try {
        const [apps, pendingRows, loadedComplaints, loadedBookings] = await Promise.all([
          fetchAllDriverApplications(),
          fetchPendingDriverApplications(),
          fetchUserComplaints(),
          fetchAllRideBookings(50),
        ]);

        const map: Record<string, string> = {};
        const appMap: Record<string, DriverApplication> = {};
        for (const app of apps) {
          const clean = sanitizeMobileNumber(app.phone || app.mobile_number);
          if (clean && !appMap[clean]) {
            appMap[clean] = app;
          }
          if (app.status === 'approved' && app.approved_by) {
            if (clean && !map[clean]) {
              map[clean] = app.approved_by;
            }
          }
        }

        // Detect brand-new incoming items for instant live notification chime & banner
        if (hasInitializedLiveRefs.current) {
          const newPending = pendingRows.find((row) => !seenPendingIdsRef.current.has(row.id));
          const newComplaint = loadedComplaints.find(
            (row) => row.status === 'Pending' && !seenComplaintIdsRef.current.has(row.id),
          );
          const newBooking = loadedBookings.find(
            (row) =>
              (row.status === 'pending' || row.status === 'accepted') &&
              !seenBookingIdsRef.current.has(row.id),
          );

          if (newComplaint) {
            triggerLiveAlert(
              `New Complaint from ${newComplaint.user_name}`,
              'complaints',
            );
          } else if (newPending) {
            triggerLiveAlert(
              `New Driver Joining Request: ${getApplicationFullName(newPending)}`,
              'pending',
            );
          } else if (newBooking) {
            triggerLiveAlert(
              `New Ride Booking · OTP #${newBooking.ride_pin}`,
              'bookings',
            );
          }
        }

        seenPendingIdsRef.current = new Set(pendingRows.map((row) => row.id));
        seenComplaintIdsRef.current = new Set(loadedComplaints.map((row) => row.id));
        seenBookingIdsRef.current = new Set(loadedBookings.map((row) => row.id));
        hasInitializedLiveRefs.current = true;

        setApproverByPhone(map);
        setApplicationsByPhone(appMap);
        setPendingApplications(pendingRows);
        setPendingError('');
        setComplaints(loadedComplaints);
        setRideBookings(loadedBookings);
      } catch (err) {
        if (!silent) {
          setPendingError(
            err instanceof Error && err.message
              ? err.message
              : 'Failed to load pending applications from Supabase.',
          );
        }
      }
    },
    [triggerLiveAlert],
  );

  useEffect(() => {
    if (!isOpen) {
      hasInitializedLiveRefs.current = false;
      setLiveAlert(null);
      setIsAdminSettingsOpen(false);
      if (liveAlertTimerRef.current !== null) {
        window.clearTimeout(liveAlertTimerRef.current);
        liveAlertTimerRef.current = null;
      }
      return;
    }

    void syncAllAdminTables(false);

    const unsubscribeRealtime = subscribeToRealtimeTables({
      channelName: 'lar-admin-dashboard-live',
      tables: [
        DRIVERS_TABLE,
        DRIVER_APPLICATIONS_TABLE,
        USER_COMPLAINTS_TABLE,
        RIDE_BOOKINGS_TABLE,
      ],
      storageKeys: [
        'local_auto_ride_user_complaints_v1',
        'local_auto_ride_bookings_v1',
        'local_auto_ride_drivers_v1',
        'local_auto_ride_applications_v1',
      ],
      windowEvents: ['local-auto-ride:complaints-updated'],
      onTableChange: (table) => {
        if (table === DRIVERS_TABLE) {
          void onSyncDrivers();
        } else {
          void syncAllAdminTables(true);
        }
      },
      onFallbackPoll: () => {
        void onSyncDrivers();
        void syncAllAdminTables(true);
      },
    });

    const handleInAppRefresh = () => {
      void onSyncDrivers();
      void syncAllAdminTables(true);
    };
    window.addEventListener(IN_APP_REFRESH_EVENT, handleInAppRefresh);

    return () => {
      window.removeEventListener(IN_APP_REFRESH_EVENT, handleInAppRefresh);
      unsubscribeRealtime();
      if (liveAlertTimerRef.current !== null) {
        window.clearTimeout(liveAlertTimerRef.current);
        liveAlertTimerRef.current = null;
      }
      if (bookingToastTimerRef.current !== null) {
        window.clearTimeout(bookingToastTimerRef.current);
        bookingToastTimerRef.current = null;
      }
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
  }, [isOpen, onSyncDrivers, syncAllAdminTables]);

  // Exit booking selection mode or open dropdown when switching tabs or closing modal
  useEffect(() => {
    if (!isOpen || activeTab !== 'bookings') {
      setIsBookingSelectMode(false);
      setSelectedBookingIds([]);
      setOpenBookingMenuId(null);
      setConfirmDeleteBooking(null);
      setBookingActionError('');
    }
  }, [isOpen, activeTab]);

  // Keep selectedBookingIds pruned to currently existing bookings
  useEffect(() => {
    if (selectedBookingIds.length === 0) return;
    const existingSet = new Set(rideBookings.map((b) => b.id));
    setSelectedBookingIds((prev) => {
      const filtered = prev.filter((id) => existingSet.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [rideBookings, selectedBookingIds.length]);

  // Close 3-dot dropdown on outside click
  useEffect(() => {
    if (!openBookingMenuId) return;
    const handleOutsideClick = () => setOpenBookingMenuId(null);
    window.addEventListener('click', handleOutsideClick);
    return () => {
      window.removeEventListener('click', handleOutsideClick);
    };
  }, [openBookingMenuId]);

  const showBookingToast = useCallback((message: string) => {
    setBookingToast(message);
    if (bookingToastTimerRef.current !== null) {
      window.clearTimeout(bookingToastTimerRef.current);
    }
    bookingToastTimerRef.current = window.setTimeout(() => {
      setBookingToast('');
    }, 2800);
  }, []);

  const exitBookingSelectMode = useCallback(() => {
    setIsBookingSelectMode(false);
    setSelectedBookingIds([]);
    setOpenBookingMenuId(null);
  }, []);

  useBackHandler('admin-edit-driver', isOpen && editingDriver !== null, () =>
    setEditingDriver(null),
  );
  useBackHandler('admin-driver-details', isOpen && detailsDriver !== null, () =>
    setDetailsDriver(null),
  );
  useBackHandler('admin-pending-lightbox', isOpen && zoomedPendingPhoto !== null, () =>
    setZoomedPendingPhoto(null),
  );
  useBackHandler(
    'admin-booking-delete-confirm',
    isOpen && confirmDeleteBooking !== null,
    () => setConfirmDeleteBooking(null),
  );
  useBackHandler(
    'admin-booking-multiselect',
    isOpen && activeTab === 'bookings' && isBookingSelectMode,
    exitBookingSelectMode,
  );

  const approvedDrivers = useMemo(
    () => drivers.filter((d) => d.is_approved && !d.is_blocked),
    [drivers],
  );
  const blockedDrivers = useMemo(
    () => drivers.filter((d) => d.is_blocked || !d.is_approved),
    [drivers],
  );
  const filteredManagedDrivers = useMemo(() => {
    const query = driverSearch.trim().toLowerCase();
    const digits = driverSearch.replace(/\D/g, '');
    return drivers.filter((driver) => {
      const isBlocked = Boolean(driver.is_blocked) || !driver.is_approved;
      if (driverStatusFilter === 'active' && isBlocked) return false;
      if (driverStatusFilter === 'blocked' && !isBlocked) return false;
      if (!query) return true;
      const phone = sanitizeMobileNumber(driver.mobile_number);
      return (
        driver.driver_name.toLowerCase().includes(query) ||
        driver.vehicle_number.toLowerCase().includes(query) ||
        driver.stand_area.toLowerCase().includes(query) ||
        driver.vehicle_type.toLowerCase().includes(query) ||
        (digits.length > 0 && phone.includes(digits))
      );
    });
  }, [drivers, driverSearch, driverStatusFilter]);

  if (!isOpen) return null;

  const availableCount = approvedDrivers.filter((d) => d.is_available).length;
  const pendingComplaintsCount = complaints.filter((c) => c.status === 'Pending').length;
  const activeBookingsCount = rideBookings.filter(
    (b) => b.status === 'pending' || b.status === 'accepted',
  ).length;
  const allBookingsSelected =
    rideBookings.length > 0 && selectedBookingIds.length === rideBookings.length;
  const visibleComplaints =
    complaintFilter === 'all'
      ? complaints
      : complaints.filter((c) => c.status === complaintFilter);

  const cancelLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const toggleBookingSelection = (bookingId: string) => {
    setSelectedBookingIds((prev) =>
      prev.includes(bookingId) ? prev.filter((id) => id !== bookingId) : [...prev, bookingId],
    );
  };

  const handleToggleSelectAllBookings = () => {
    if (allBookingsSelected) {
      setSelectedBookingIds([]);
    } else {
      setSelectedBookingIds(rideBookings.map((b) => b.id));
    }
  };

  const handleBookingCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    bookingId: string,
  ) => {
    if (isBookingSelectMode || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, button')) return;

    cancelLongPressTimer();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      suppressNextCardClickRef.current = true;
      try {
        navigator.vibrate?.(20);
      } catch {
        // Ignore vibrate errors
      }
      setOpenBookingMenuId(null);
      setIsBookingSelectMode(true);
      setSelectedBookingIds((prev) => (prev.includes(bookingId) ? prev : [...prev, bookingId]));
    }, 400);
  };

  const handleBookingCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) {
      cancelLongPressTimer();
    }
  };

  const handleBookingCardClick = (bookingId: string) => {
    if (suppressNextCardClickRef.current) {
      suppressNextCardClickRef.current = false;
      return;
    }
    if (isBookingSelectMode) {
      toggleBookingSelection(bookingId);
    }
  };

  const handleConfirmSingleDeleteBooking = async () => {
    if (!confirmDeleteBooking) return;
    const target = confirmDeleteBooking;
    setBusyBookingId(target.id);
    setBookingActionError('');
    try {
      await deleteRideBooking(target.id);
      setRideBookings((prev) => prev.filter((b) => b.id !== target.id));
      setSelectedBookingIds((prev) => prev.filter((id) => id !== target.id));
      setConfirmDeleteBooking(null);
      showBookingToast('Ride booking deleted');
      void logAdminActivity({
        action_type: 'ride_deleted',
        actor: 'Owner Admin',
        title: `Deleted Ride Booking OTP #${target.ride_pin}`,
        details: target.driver_name
          ? `Driver: ${target.driver_name} (${target.driver_vehicle_number || 'N/A'})`
          : 'Unassigned OTP booking deleted from history.',
        target_id: target.id,
      });
    } catch (err) {
      setBookingActionError(
        err instanceof Error ? err.message : 'Unable to delete ride booking. Please try again.',
      );
      setConfirmDeleteBooking(null);
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleBulkDeleteSelectedBookings = async () => {
    if (selectedBookingIds.length === 0 || isBulkDeletingBookings) return;
    const idsToDelete = [...selectedBookingIds];
    setIsBulkDeletingBookings(true);
    setBookingActionError('');
    try {
      await deleteRideBookingsBulk(idsToDelete);
      const deletedSet = new Set(idsToDelete);
      setRideBookings((prev) => prev.filter((b) => !deletedSet.has(b.id)));
      exitBookingSelectMode();
      showBookingToast('Selected history deleted');
      void logAdminActivity({
        action_type: 'ride_deleted',
        actor: 'Owner Admin',
        title: `Bulk Deleted ${idsToDelete.length} Ride Booking${idsToDelete.length > 1 ? 's' : ''}`,
        details: `Permanently cleared ${idsToDelete.length} ride record(s) from Live Rides history.`,
      });
    } catch (err) {
      setBookingActionError(
        err instanceof Error
          ? err.message
          : 'Unable to delete selected bookings. Please try again.',
      );
    } finally {
      setIsBulkDeletingBookings(false);
    }
  };

  const handleExpireBookingFromAdmin = async (bookingId: string) => {
    setBusyBookingId(bookingId);
    try {
      const target = rideBookings.find((b) => b.id === bookingId);
      const updated = await expireRideBooking(bookingId);
      if (updated) {
        setRideBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
        void logAdminActivity({
          action_type: 'ride_closed',
          actor: 'Owner Admin',
          title: `Closed Active Ride OTP #${updated.ride_pin}`,
          details: target?.driver_name
            ? `Driver: ${target.driver_name}`
            : 'Marked ride booking as completed/expired.',
          target_id: bookingId,
        });
      }
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleToggleComplaintStatus = async (complaint: UserComplaint) => {
    setBusyComplaintId(complaint.id);
    try {
      const nextStatus = complaint.status === 'Resolved' ? 'Pending' : 'Resolved';
      const updated = await updateUserComplaintStatus(complaint.id, nextStatus);
      if (updated) {
        setComplaints((prev) => prev.map((c) => (c.id === complaint.id ? updated : c)));
        void logAdminActivity({
          action_type: nextStatus === 'Resolved' ? 'complaint_resolved' : 'complaint_reopened',
          actor: 'Owner Admin',
          title:
            nextStatus === 'Resolved'
              ? `Resolved Complaint from ${complaint.user_name}`
              : `Reopened Complaint from ${complaint.user_name}`,
          details: `Contact: +91 ${sanitizeMobileNumber(complaint.contact_number)}`,
          target_id: complaint.id,
        });
      }
    } finally {
      setBusyComplaintId(null);
    }
  };

  const handleDeleteComplaint = async (id: string) => {
    setBusyComplaintId(id);
    try {
      const target = complaints.find((c) => c.id === id);
      const ok = await deleteUserComplaint(id);
      if (ok) {
        setComplaints((prev) => prev.filter((c) => c.id !== id));
        void logAdminActivity({
          action_type: 'complaint_deleted',
          actor: 'Owner Admin',
          title: `Deleted Complaint${target ? ` from ${target.user_name}` : ''}`,
          details: target ? `Contact: +91 ${sanitizeMobileNumber(target.contact_number)}` : '',
          target_id: id,
        });
      }
      setConfirmDeleteComplaintId(null);
    } finally {
      setBusyComplaintId(null);
    }
  };

  const handleToggleAvailability = async (driver: Driver) => {
    setBusyId(driver.id);
    const nextStatus = !driver.is_available;
    const updated = await updateDriver(driver.id, { is_available: nextStatus });
    if (updated) {
      onDriversChange((prev) => prev.map((d) => (d.id === driver.id ? updated : d)));
      void logAdminActivity({
        action_type: 'driver_status',
        actor: 'Owner Admin',
        title: `Set ${driver.driver_name} as ${nextStatus ? 'Available' : 'Busy'}`,
        details: `${driver.vehicle_number} · +91 ${driver.mobile_number}`,
        target_id: driver.id,
      });
    }
    setBusyId(null);
  };

  const handleToggleBlockDriver = async (driver: Driver) => {
    setBusyId(driver.id);
    const currentlyBlocked = Boolean(driver.is_blocked) || !driver.is_approved;
    const nextBlocked = !currentlyBlocked;
    try {
      const updated = await updateDriver(driver.id, {
        is_approved: !nextBlocked,
        is_blocked: nextBlocked,
        is_available: nextBlocked ? false : driver.is_available,
      });
      if (updated) {
        onDriversChange((prev) => prev.map((d) => (d.id === driver.id ? updated : d)));
        showBookingToast(
          nextBlocked
            ? `${driver.driver_name} suspended & hidden from app`
            : `${driver.driver_name} unblocked & restored live`,
        );
        void logAdminActivity({
          action_type: nextBlocked ? 'driver_blocked' : 'driver_unblocked',
          actor: 'Owner Admin',
          title: nextBlocked
            ? `Suspended / Blocked Driver: ${driver.driver_name}`
            : `Unblocked Driver: ${driver.driver_name}`,
          details: `${driver.vehicle_number} · +91 ${driver.mobile_number}`,
          target_id: driver.id,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveApplication = async (app: DriverApplication) => {
    setBusyId(app.id);
    setPendingError('');
    try {
      const customPin = pendingPinDrafts[app.id];
      const { driver, assignedPin } = await approveDriverApplication(
        app,
        'Owner Admin',
        customPin,
      );
      onDriversChange((prev) =>
        prev.some((d) => d.id === driver.id)
          ? prev.map((d) => (d.id === driver.id ? driver : d))
          : [driver, ...prev],
      );
      setPendingApplications((prev) => prev.filter((item) => item.id !== app.id));
      const cleanPhone = sanitizeMobileNumber(app.phone || app.mobile || app.mobile_number);
      const fullName =
        app.full_name?.trim() ||
        app.name?.trim() ||
        app.driver_name?.trim() ||
        getApplicationFullName(app) ||
        'Unknown Driver';
      const vehiclePlate = app.vehicle_number || app.plate_number || 'N/A';
      const standArea =
        app.stand_name || app.stand_area || app.stand || app.route || 'Stand Not Provided';
      setApproverByPhone((prev) => ({ ...prev, [cleanPhone]: 'Owner Admin' }));
      setApprovedWelcomeKit({
        driverName: fullName,
        mobileNumber: cleanPhone,
        permanentId: getPermanentDriverIdFromPhone(cleanPhone),
        assignedPin,
        whatsappUrl: buildDriverWelcomeKitWhatsAppUrl({
          driverName: fullName,
          mobileNumber: cleanPhone,
          vehicleNumber: vehiclePlate,
          standArea,
          assignedPin,
          approvedBy: 'Owner Admin',
        }),
      });
      void logAdminActivity({
        action_type: 'driver_approved',
        actor: 'Owner Admin',
        title: `Approved Driver: ${fullName}`,
        details: `${app.vehicle_type} · ${vehiclePlate} · +91 ${cleanPhone}`,
        target_id: driver.id,
      });
    } catch (err) {
      setPendingError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to approve application. Please try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectApplication = async (app: DriverApplication) => {
    setBusyId(app.id);
    setPendingError('');
    try {
      await rejectDriverApplication(app, 'Owner Admin');
      setPendingApplications((prev) => prev.filter((item) => item.id !== app.id));
      const fullName =
        app.full_name?.trim() ||
        app.name?.trim() ||
        app.driver_name?.trim() ||
        getApplicationFullName(app) ||
        'Unknown Driver';
      const vehiclePlate = app.vehicle_number || app.plate_number || 'N/A';
      const cleanPhone = sanitizeMobileNumber(app.phone || app.mobile || app.mobile_number);
      void logAdminActivity({
        action_type: 'driver_rejected',
        actor: 'Owner Admin',
        title: `Rejected Application: ${fullName}`,
        details: `${vehiclePlate} · +91 ${cleanPhone}`,
        target_id: app.id,
      });
    } catch (err) {
      setPendingError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to reject application. Please try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    const target = drivers.find((d) => d.id === id);
    const ok = await deleteDriver(id);
    if (ok) {
      onDriversChange((prev) => prev.filter((d) => d.id !== id));
      if (target) {
        void logAdminActivity({
          action_type: 'driver_deleted',
          actor: 'Owner Admin',
          title: `Deleted Driver: ${target.driver_name}`,
          details: `${target.vehicle_number} · +91 ${target.mobile_number}`,
          target_id: id,
        });
      }
    }
    setConfirmDeleteId(null);
    setBusyId(null);
  };

  const captureEditLocation = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setEditLocationMsg('Is browser me GPS location available nahi hai.');
      return;
    }

    setIsLocatingEdit(true);
    setEditLocationMsg('');
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setEditLat(pos.coords.latitude.toFixed(6));
          setEditLng(pos.coords.longitude.toFixed(6));
          setEditLocationMsg('Current stand location capture ho gayi.');
          setIsLocatingEdit(false);
        },
        () => {
          setEditLocationMsg('Location permission denied ya GPS off hai. Aap manually bhi daal sakte hain.');
          setIsLocatingEdit(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } catch {
      setEditLocationMsg('Location fetch nahi ho payi.');
      setIsLocatingEdit(false);
    }
  };

  const openEditor = (driver: Driver) => {
    const isBlocked = Boolean(driver.is_blocked) || !driver.is_approved;
    setEditingDriver({ ...driver, is_blocked: isBlocked, is_approved: !isBlocked });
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
      const isBlocked = Boolean(editingDriver.is_blocked) || !editingDriver.is_approved;

      const updated = await updateDriver(editingDriver.id, {
        driver_name: editingDriver.driver_name.trim(),
        mobile_number: sanitizeMobileNumber(editingDriver.mobile_number),
        whatsapp_number: cleanWa.length === 10 ? cleanWa : null,
        driver_pin: cleanPin.length === 4 ? cleanPin : null,
        vehicle_type: editingDriver.vehicle_type,
        vehicle_number: formatVehicleNumber(editingDriver.vehicle_number),
        stand_area: editingDriver.stand_area.trim(),
        seating_info: editingDriver.seating_info.trim(),
        is_available: isBlocked ? false : editingDriver.is_available,
        is_approved: !isBlocked,
        is_blocked: isBlocked,
        photo_url: photoUrl,
        latitude: parsedLat,
        longitude: parsedLng,
      });
      if (updated) {
        onDriversChange((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        showBookingToast(`Updated ${updated.driver_name} & synced live`);
        void logAdminActivity({
          action_type: 'driver_edited',
          actor: 'Owner Admin',
          title: `Edited Driver Profile: ${updated.driver_name}`,
          details: `${updated.vehicle_type} · ${updated.vehicle_number} · ${updated.stand_area} · ${
            isBlocked ? 'Blocked' : 'Approved'
          }`,
          target_id: updated.id,
        });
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
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F1F5F9] dark:bg-[#080C15] overflow-hidden transition-colors">
      {/* Executive Dark-Charcoal & Gold Top Header */}
      <header className="shrink-0 bg-gradient-to-r from-[#0B1120] via-[#111827] to-[#0F172A] text-white border-b border-amber-400/25 shadow-lg shadow-slate-950/15 px-4 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FDE047] via-[#FACC15] to-[#EAB308] text-[#090D16] flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20 ring-1 ring-amber-200/40">
              <Shield className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap leading-tight">
                Admin Dashboard
              </h2>
              <p className="text-[11px] sm:text-xs font-medium text-slate-300/90 truncate mt-0.5">
                Owner Master Control • Local Auto Ride
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/35 text-red-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Logout</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Dashboard"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4 stroke-[2.4]" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Main Content */}
      <div className="flex-1 overflow-y-auto px-4 pt-3.5 pb-6">
        <div className="max-w-5xl mx-auto space-y-4 pb-12">
          {/* Live Incoming Activity Alert Banner */}
          {liveAlert && (
            <div
              role="status"
              className="rounded-2xl bg-[#0F172A] dark:bg-[#FACC15] text-white dark:text-[#090D16] px-4 py-3 flex items-center justify-between gap-3 shadow-md border border-amber-400/30"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[#FACC15] dark:bg-[#090D16] text-[#090D16] dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </span>
                <p className="text-xs sm:text-sm font-extrabold truncate">{liveAlert.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab(liveAlert.targetTab);
                    setLiveAlert(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#FACC15] dark:bg-[#090D16] text-[#090D16] dark:text-[#FACC15] text-xs font-extrabold cursor-pointer"
                >
                  View
                </button>
                <button
                  type="button"
                  onClick={() => setLiveAlert(null)}
                  aria-label="Dismiss notification"
                  className="w-7 h-7 rounded-lg bg-white/10 dark:bg-black/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Top Action Row: Sleek Settings Pill directly below X and above Pending Requests */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400">
              Fleet Overview
            </p>
            <button
              type="button"
              onClick={() => setIsAdminSettingsOpen(true)}
              className="min-h-[40px] px-4 rounded-full bg-[#0F172A] hover:bg-slate-800 dark:bg-[#FACC15] dark:hover:bg-yellow-300 text-[#FACC15] dark:text-[#090D16] border border-amber-400/40 dark:border-amber-300 shadow-sm text-xs font-extrabold inline-flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4 stroke-[2.3]" />
              <span>Settings</span>
            </button>
          </div>

          {/* Executive KPI Stat Cards */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className="relative overflow-hidden text-left rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm dark:shadow-none hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-slate-800 via-slate-600 to-slate-400 dark:from-slate-500 dark:to-slate-700"
              />
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-tight">
                  Total Drivers
                </p>
                <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight">
                {approvedDrivers.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('live');
                setDriverStatusFilter('active');
              }}
              className="relative overflow-hidden text-left rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm dark:shadow-none hover:border-emerald-300 dark:hover:border-emerald-500/40 transition-colors cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400"
              />
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-tight">
                  Available Now
                </p>
                <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums tracking-tight">
                {availableCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('pending');
                void loadPendingApplications();
              }}
              className="relative overflow-hidden text-left rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm dark:shadow-none hover:border-amber-300 dark:hover:border-[#FACC15]/40 transition-colors cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500 via-[#FACC15] to-yellow-400"
              />
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-tight">
                  Pending Requests
                </p>
                <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-[#FACC15]/15 text-amber-600 dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-[#FACC15] tabular-nums tracking-tight">
                {pendingApplications.length}
              </p>
            </button>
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

          {/* High-Contrast Executive Navigation Tabs (4 Main Tabs) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`min-h-[46px] px-3.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'live'
                  ? 'bg-[#0F172A] text-white dark:bg-[#FACC15] dark:text-[#090D16] shadow-md shadow-slate-900/15 ring-1 ring-amber-400/40'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
              }`}
            >
              <CarFront className="w-4 h-4 shrink-0" />
              <span className="truncate">Live Drivers</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums shrink-0 ${
                  activeTab === 'live'
                    ? 'bg-[#FACC15] text-[#090D16] dark:bg-[#090D16] dark:text-[#FACC15]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {approvedDrivers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('pending');
                void loadPendingApplications();
              }}
              className={`min-h-[46px] px-3.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-[#0F172A] text-white dark:bg-[#FACC15] dark:text-[#090D16] shadow-md shadow-slate-900/15 ring-1 ring-amber-400/40'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span className="truncate">Pending</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums shrink-0 ${
                  activeTab === 'pending'
                    ? 'bg-[#FACC15] text-[#090D16] dark:bg-[#090D16] dark:text-[#FACC15]'
                    : pendingApplications.length > 0
                      ? 'bg-amber-400 text-[#090D16]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {pendingApplications.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('complaints');
                void loadComplaints();
              }}
              className={`min-h-[46px] px-3.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'complaints'
                  ? 'bg-[#0F172A] text-white dark:bg-[#FACC15] dark:text-[#090D16] shadow-md shadow-slate-900/15 ring-1 ring-amber-400/40'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
              }`}
            >
              <MessageSquareWarning className="w-4 h-4 shrink-0" />
              <span className="truncate">Complaints</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums shrink-0 ${
                  activeTab === 'complaints'
                    ? 'bg-[#FACC15] text-[#090D16] dark:bg-[#090D16] dark:text-[#FACC15]'
                    : pendingComplaintsCount > 0
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {pendingComplaintsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('bookings');
                void loadRideBookings();
              }}
              className={`min-h-[46px] px-3.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'bookings'
                  ? 'bg-[#0F172A] text-white dark:bg-[#FACC15] dark:text-[#090D16] shadow-md shadow-slate-900/15 ring-1 ring-amber-400/40'
                  : 'bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
              }`}
            >
              <Navigation className="w-4 h-4 shrink-0" />
              <span className="truncate">Live Rides</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums shrink-0 ${
                  activeTab === 'bookings'
                    ? 'bg-[#FACC15] text-[#090D16] dark:bg-[#090D16] dark:text-[#FACC15]'
                    : activeBookingsCount > 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {activeBookingsCount}
              </span>
            </button>
          </div>

          {/* TAB 1: LIVE DRIVERS (WITH FULL ISSUE RESOLUTION, BLOCK/UNBLOCK, CALL & WHATSAPP) */}
          {activeTab === 'live' && (
            <div className="space-y-3">
              {/* Search + Active/Blocked Filter Bar */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shadow-xs dark:shadow-none">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                    placeholder="Search driver name, mobile, plate, or stand..."
                    className="w-full h-10 rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-[#FACC15]"
                  />
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 gap-1 shrink-0">
                  {(
                    [
                      { id: 'all', label: `All (${drivers.length})` },
                      { id: 'active', label: `Live (${approvedDrivers.length})` },
                      { id: 'blocked', label: `Blocked (${blockedDrivers.length})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDriverStatusFilter(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        driverStatusFilter === opt.id
                          ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredManagedDrivers.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-600 dark:text-slate-400 text-sm">
                  {driverSearch || driverStatusFilter !== 'all'
                    ? 'No drivers match this search or filter.'
                    : 'Abhi koi driver live nahi hai. Settings → Fleet & Agents ya Pending se driver jodein.'}
                </div>
              ) : (
                filteredManagedDrivers.map((driver) => {
                  const isBusy = busyId === driver.id;
                  const isConfirmingDelete = confirmDeleteId === driver.id;
                  const isBlocked = Boolean(driver.is_blocked) || !driver.is_approved;
                  const cleanPhone = sanitizeMobileNumber(driver.mobile_number);
                  const cleanWa = sanitizeMobileNumber(driver.whatsapp_number || driver.mobile_number);

                  return (
                    <div
                      key={driver.id}
                      className={`rounded-2xl bg-white dark:bg-[#111827] border shadow-sm dark:shadow-none p-4 space-y-3.5 transition-colors ${
                        isBlocked
                          ? 'border-red-300 dark:border-red-500/40 bg-red-50/25 dark:bg-red-950/15'
                          : 'border-slate-200/90 dark:border-slate-800'
                      }`}
                    >
                      {/* Top Executive Driver Profile Header */}
                      <div className="flex items-start gap-3.5">
                        <div className="w-20 h-18 sm:w-24 sm:h-20 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] shrink-0 border border-slate-200 dark:border-slate-800 shadow-2xs">
                          <VehicleImage
                            src={driver.photo_url}
                            alt={driver.driver_name}
                            vehicleType={driver.vehicle_type}
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                              {driver.driver_name}
                            </h3>

                            {/* Authentic Indian High-Security Registration Plate (HSRP) Badge */}
                            <span className="inline-flex items-stretch rounded-md border-[1.5px] border-slate-900/90 dark:border-amber-300/80 overflow-hidden shadow-2xs shrink-0 select-none">
                              <span className="px-1 bg-[#1D4ED8] text-white text-[8px] font-extrabold tracking-tighter flex items-center justify-center leading-none">
                                IND
                              </span>
                              <span className="px-2 py-0.5 bg-[#FACC15] text-[#090D16] font-plate text-[11px] sm:text-xs font-extrabold tracking-wider uppercase leading-tight">
                                {driver.vehicle_number}
                              </span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {driver.vehicle_type}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-plate font-bold text-slate-800 dark:text-slate-200">
                              +91 {driver.mobile_number}
                            </span>
                            {isBlocked && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-extrabold text-red-600 dark:text-red-400">
                                  Suspended
                                </span>
                              </>
                            )}
                          </div>

                          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1 truncate">
                            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15] shrink-0" />
                            <span className="truncate">{driver.stand_area}</span>
                          </p>

                          {/* Sharp Approver & PIN Metadata Strip */}
                          <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                            <span className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-400">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Approved by{' '}
                                {driver.approved_by ||
                                  approverByPhone[cleanPhone] ||
                                  'Owner Admin'}
                              </span>
                            </span>

                            <span className="inline-flex items-center gap-1 font-plate font-extrabold text-slate-800 dark:text-slate-200">
                              <KeyRound className="w-3 h-3 text-amber-600 dark:text-[#FACC15] shrink-0" />
                              <span>PIN: {driver.driver_pin || 'Not Set'}</span>
                            </span>

                            {driver.whatsapp_number &&
                              driver.whatsapp_number !== driver.mobile_number && (
                                <span className="font-plate font-semibold text-emerald-700 dark:text-emerald-400">
                                  WA: +91 {driver.whatsapp_number}
                                </span>
                              )}
                          </div>
                        </div>
                      </div>

                      {/* Clean 2-Row Executive Action Bar */}
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                        {/* Row 1: Call + WhatsApp + Available Status Pill */}
                        <div className="grid grid-cols-3 gap-2">
                          <a
                            href={buildCallUrl(cleanPhone)}
                            className="min-h-[42px] px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border border-blue-200/90 dark:border-blue-500/35 text-blue-700 dark:text-blue-300 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                            <span>Call</span>
                          </a>

                          <a
                            href={buildWhatsAppUrl(cleanWa)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 text-white shrink-0" />
                            <span>WhatsApp</span>
                          </a>

                          {isBlocked ? (
                            <div className="min-h-[42px] px-2.5 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 text-red-700 dark:text-red-300 text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap">
                              <Ban className="w-3.5 h-3.5 shrink-0" />
                              <span>Blocked</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleAvailability(driver)}
                              className={`min-h-[42px] px-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                                driver.is_available
                                  ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                                  : 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{driver.is_available ? 'Available' : 'Busy'}</span>
                            </button>
                          )}
                        </div>

                        {/* Row 2: Edit + Details + Block + Red Delete Icon */}
                        {isConfirmingDelete ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(driver.id)}
                              className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Confirm Delete</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                            <button
                              type="button"
                              onClick={() => openEditor(driver)}
                              aria-label={`Edit ${driver.driver_name}`}
                              className="min-h-[40px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5 shrink-0" />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDetailsDriver(driver)}
                              aria-label={`View complete details for ${driver.driver_name}`}
                              className="min-h-[40px] px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 border border-indigo-200/80 dark:border-indigo-500/35 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>Details</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleBlockDriver(driver)}
                              className={`min-h-[40px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                                isBlocked
                                  ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-500 text-[#090D16]'
                                  : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border-amber-300 dark:border-amber-500/35 text-amber-800 dark:text-amber-200'
                              }`}
                            >
                              {isBlocked ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Unblock</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5 shrink-0" />
                                  <span>Block</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(driver.id)}
                              aria-label={`Delete ${driver.driver_name}`}
                              className="min-h-[40px] min-w-[42px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200/80 dark:border-red-500/35 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: PENDING APPROVALS (LIVE SUPABASE `driver_applications` WHERE status = 'pending') */}
          {activeTab === 'pending' && (
            <div className="space-y-3.5">
              {/* Top Bar with Live Count & Refresh Button */}
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-xs dark:shadow-none">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    Pending Applications ({pendingApplications.length})
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Live requests from Supabase · newest first
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isLoadingPending}
                  onClick={() => void loadPendingApplications()}
                  className="min-h-[38px] px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/35 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPending ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {approvedWelcomeKit && (
                <div className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#064E3B] border border-emerald-400/40 p-4 text-white shadow-lg space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold truncate">
                          {approvedWelcomeKit.driverName} Approved &amp; Live!
                        </p>
                        <p className="text-xs text-emerald-200">
                          ID: <span className="font-plate font-bold">{approvedWelcomeKit.permanentId}</span> · PIN:{' '}
                          <span className="font-plate font-bold">{approvedWelcomeKit.assignedPin}</span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setApprovedWelcomeKit(null)}
                      className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <a
                    href={approvedWelcomeKit.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <WhatsAppIcon className="w-4 h-4 shrink-0" />
                    <span>Send ID &amp; PIN on WhatsApp</span>
                  </a>
                </div>
              )}

              {pendingError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pendingError}</span>
                </div>
              )}

              {isLoadingPending && pendingApplications.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-amber-600 dark:text-[#FACC15] mx-auto" />
                  <p className="mt-3 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
                    Loading pending applications...
                  </p>
                </div>
              ) : pendingApplications.length === 0 ? (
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
                pendingApplications.map((app) => {
                  const isBusy = busyId === app.id;
                  const fullName =
                    app.full_name?.trim() ||
                    app.name?.trim() ||
                    app.driver_name?.trim() ||
                    getApplicationFullName(app) ||
                    'Unknown Driver';
                  const cleanPhone = sanitizeMobileNumber(
                    app.phone || app.mobile || app.mobile_number || '',
                  );
                  const vehiclePlate = app.vehicle_number || app.plate_number || 'N/A';
                  const standName =
                    app.stand_name ||
                    app.stand_area ||
                    app.stand ||
                    app.route ||
                    'Stand Not Provided';
                  const selfPhoto = app.self_photo || app.self_photo_url;
                  const vehiclePhoto = app.vehicle_photo || app.vehicle_photo_url;
                  const draftPin =
                    pendingPinDrafts[app.id] !== undefined
                      ? pendingPinDrafts[app.id]
                      : getDefaultPinForMobile(cleanPhone);

                  return (
                    <div
                      key={app.id}
                      className="rounded-2xl bg-white dark:bg-[#111827] border border-amber-300 dark:border-[#FACC15]/30 shadow-xs dark:shadow-none p-4 space-y-4"
                    >
                      {/* Side-by-side Self Photo + Vehicle Photo */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Self Photo
                          </span>
                          <button
                            type="button"
                            disabled={!selfPhoto}
                            onClick={() =>
                              selfPhoto &&
                              setZoomedPendingPhoto({
                                url: selfPhoto,
                                title: `${fullName} — Self Photo`,
                              })
                            }
                            className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 cursor-pointer"
                          >
                            {selfPhoto ? (
                              <img
                                src={selfPhoto}
                                alt={`${fullName} Selfie`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                                No Self Photo
                              </div>
                            )}
                          </button>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Vehicle Photo
                          </span>
                          <button
                            type="button"
                            disabled={!vehiclePhoto}
                            onClick={() =>
                              vehiclePhoto &&
                              setZoomedPendingPhoto({
                                url: vehiclePhoto,
                                title: `${fullName} — ${vehiclePlate}`,
                              })
                            }
                            className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 cursor-pointer"
                          >
                            <VehicleImage
                              src={vehiclePhoto}
                              alt={fullName}
                              vehicleType={app.vehicle_type}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Applicant Details */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                            {fullName}
                          </h3>
                          <span className="inline-flex items-stretch rounded-md border-[1.5px] border-slate-900/90 dark:border-amber-300/80 overflow-hidden shadow-2xs shrink-0 select-none">
                            <span className="px-1 bg-[#1D4ED8] text-white text-[8px] font-extrabold tracking-tighter flex items-center justify-center leading-none">
                              IND
                            </span>
                            <span className="px-2 py-0.5 bg-[#FACC15] text-[#090D16] font-plate text-[11px] sm:text-xs font-extrabold tracking-wider uppercase leading-tight">
                              {vehiclePlate}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            · {app.vehicle_type}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-1.5">
                            <PhoneCall className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="font-plate font-bold">
                              {cleanPhone ? `+91 ${cleanPhone}` : 'Not Provided'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>DOB: {app.dob || 'Not Provided'}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{app.email || 'No Email'}</span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15] shrink-0 mt-0.5" />
                            <span className="font-semibold">{standName}</span>
                          </div>
                        </div>

                        {/* Quick Call & WhatsApp Verify */}
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <a
                            href={buildCallUrl(cleanPhone)}
                            className="h-10 rounded-xl bg-white hover:bg-blue-50 dark:bg-[#090D16] dark:hover:bg-blue-950/40 border border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                            <span>Call</span>
                          </a>
                          <a
                            href={buildApplicantWhatsAppVerifyUrl(app)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-10 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Video className="w-3.5 h-3.5 shrink-0" />
                            <span>WhatsApp Verify</span>
                          </a>
                        </div>
                      </div>

                      {/* 4-Digit PIN + Approve & Live / Reject */}
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                            4-Digit Login PIN:
                          </label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={4}
                            value={draftPin}
                            onChange={(e) =>
                              setPendingPinDrafts((prev) => ({
                                ...prev,
                                [app.id]: sanitizeDriverPin(e.target.value),
                              }))
                            }
                            className="w-24 h-9 rounded-lg bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 text-center font-plate text-sm font-extrabold text-slate-900 dark:text-[#FACC15]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveApplication(app)}
                            className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#090D16] text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            )}
                            <span>Approve &amp; Live</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectApplication(app)}
                            className="h-11 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/35 disabled:opacity-60 text-red-700 dark:text-red-300 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}



          {/* TAB: REAL-TIME USER COMPLAINTS */}
          {activeTab === 'complaints' && (
            <div className="space-y-4">
              {/* Header Bar + Filters + Refresh */}
              <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs dark:shadow-none">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <MessageSquareWarning className="w-4.5 h-4.5 text-amber-600 dark:text-[#FACC15]" />
                    <span>User Complaints</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Live
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {pendingComplaintsCount} Pending · {complaints.length - pendingComplaintsCount} Resolved · {complaints.length} Total
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1 gap-1">
                    {(['all', 'Pending', 'Resolved'] as const).map((statusOption) => (
                      <button
                        key={statusOption}
                        type="button"
                        onClick={() => setComplaintFilter(statusOption)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          complaintFilter === statusOption
                            ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {statusOption === 'all' ? 'All' : statusOption}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={isLoadingComplaints}
                    onClick={() => void loadComplaints()}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingComplaints ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {isLoadingComplaints && complaints.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading user complaints...</span>
                </div>
              ) : visibleComplaints.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2 shadow-xs dark:shadow-none">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {complaintFilter === 'Pending'
                      ? 'No Pending Complaints'
                      : complaintFilter === 'Resolved'
                        ? 'No Resolved Complaints Yet'
                        : 'No User Complaints Yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    New complaints submitted from Support Care &amp; Safety will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleComplaints.map((complaint) => {
                    const isBusy = busyComplaintId === complaint.id;
                    const isResolved = complaint.status === 'Resolved';
                    const cleanPhone = sanitizeMobileNumber(complaint.contact_number);

                    return (
                      <div
                        key={complaint.id}
                        className={`rounded-2xl bg-white dark:bg-[#111827] border p-4 sm:p-5 space-y-3.5 shadow-xs dark:shadow-none ${
                          isResolved
                            ? 'border-emerald-200/80 dark:border-emerald-500/25'
                            : 'border-amber-300/80 dark:border-[#FACC15]/35'
                        }`}
                      >
                        {/* Top Row: User Name, Status Badge, Date & Time */}
                        <div className="flex flex-wrap items-start justify-between gap-2.5">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                                {complaint.user_name}
                              </h4>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                                  isResolved
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                    : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30'
                                }`}
                              >
                                {isResolved ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                <span>{complaint.status}</span>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                              <a
                                href={buildCallUrl(cleanPhone)}
                                className="inline-flex items-center gap-1 font-plate font-bold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                                <span>+91 {cleanPhone}</span>
                              </a>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5" />
                                <span>{formatComplaintDateTime(complaint.created_at)}</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Complaint Message */}
                        <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200/80 dark:border-slate-800 px-3.5 py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {complaint.complaint_message}
                        </div>

                        {/* Action Bar: Call, WhatsApp, Mark Resolved, Delete */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={buildCallUrl(cleanPhone)}
                              className="min-h-[38px] px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                              <span>Call</span>
                            </a>

                            <a
                              href={buildComplaintWhatsAppUrl(cleanPhone, complaint.user_name)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                              <span>WhatsApp</span>
                            </a>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleComplaintStatus(complaint)}
                              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                                isResolved
                                  ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                                  : 'bg-[#FACC15] hover:bg-yellow-300 text-[#090D16] shadow-xs'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                              )}
                              <span>{isResolved ? 'Mark Pending' : 'Mark Resolved'}</span>
                            </button>

                            {confirmDeleteComplaintId === complaint.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteComplaint(complaint.id)}
                                  className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteComplaintId(null)}
                                  className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteComplaintId(complaint.id)}
                                aria-label={`Delete complaint from ${complaint.user_name}`}
                                className="min-h-[38px] min-w-[38px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: REAL-TIME ACTIVE & NEW RIDE BOOKINGS */}
          {activeTab === 'bookings' && (
            <div className={`space-y-4 ${isBookingSelectMode && selectedBookingIds.length > 0 ? 'pb-24' : ''}`}>
              {/* Sticky Top Multi-Select Header Bar (WhatsApp-style) */}
              {isBookingSelectMode ? (
                <div className="sticky top-0 z-30 rounded-2xl bg-[#0F172A] dark:bg-[#FACC15] text-white dark:text-[#090D16] px-4 py-3 flex items-center justify-between gap-3 shadow-lg border border-slate-700 dark:border-yellow-400">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={handleToggleSelectAllBookings}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 dark:bg-black/10 dark:hover:bg-black/15 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer shrink-0"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                          allBookingsSelected
                            ? 'bg-[#FACC15] dark:bg-[#090D16] border-[#FACC15] dark:border-[#090D16] text-[#090D16] dark:text-[#FACC15]'
                            : 'border-white/70 dark:border-[#090D16]/70'
                        }`}
                      >
                        {allBookingsSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <span>Select All</span>
                    </button>

                    <span className="text-xs sm:text-sm font-extrabold tabular-nums truncate">
                      {selectedBookingIds.length} Selected
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={exitBookingSelectMode}
                    aria-label="Cancel selection mode"
                    className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                    <span>Cancel</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs dark:shadow-none">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Navigation className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Live Ride Bookings</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Live
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeBookingsCount} Active / Waiting OTP · {rideBookings.length} Recent Total
                      {rideBookings.length > 0 && ' · Long-press a card to multi-select'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isLoadingBookings}
                    onClick={() => void loadRideBookings()}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingBookings ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </button>
                </div>
              )}

              {bookingActionError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-200 flex items-start justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{bookingActionError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBookingActionError('')}
                    className="shrink-0 text-red-500 hover:text-red-700 dark:text-red-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {isLoadingBookings && rideBookings.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading ride bookings...</span>
                </div>
              ) : rideBookings.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2 shadow-xs dark:shadow-none">
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    No Ride Bookings Yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    New customer OTP bookings and active rides appear here automatically in real time.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {rideBookings.map((booking) => {
                    const isPending = booking.status === 'pending';
                    const isAccepted = booking.status === 'accepted';
                    const isBusy = busyBookingId === booking.id;
                    const isSelected = selectedBookingIds.includes(booking.id);
                    const isMenuOpen = openBookingMenuId === booking.id;
                    const hasPickup = hasValidCoordinates(booking.customer_lat, booking.customer_lng);

                    return (
                      <div
                        key={booking.id}
                        onPointerDown={(e) => handleBookingCardPointerDown(e, booking.id)}
                        onPointerMove={handleBookingCardPointerMove}
                        onPointerUp={cancelLongPressTimer}
                        onPointerCancel={cancelLongPressTimer}
                        onPointerLeave={cancelLongPressTimer}
                        onContextMenu={(e) => {
                          if (isBookingSelectMode || longPressTimerRef.current !== null) {
                            e.preventDefault();
                          }
                        }}
                        onClick={() => handleBookingCardClick(booking.id)}
                        className={`relative rounded-2xl border p-4 space-y-3 shadow-xs dark:shadow-none select-none transition-all ${
                          isBookingSelectMode ? 'cursor-pointer' : ''
                        } ${
                          isSelected
                            ? 'bg-amber-50/90 dark:bg-[#FACC15]/10 border-amber-500 dark:border-[#FACC15] ring-2 ring-amber-400/50 dark:ring-[#FACC15]/40'
                            : isAccepted
                              ? 'bg-white dark:bg-[#111827] border-emerald-300 dark:border-emerald-500/40'
                              : isPending
                                ? 'bg-white dark:bg-[#111827] border-amber-300 dark:border-[#FACC15]/40'
                                : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-3 min-w-0">
                            {/* Multi-Select Checkbox Indicator */}
                            {isBookingSelectMode && (
                              <div
                                aria-checked={isSelected}
                                role="checkbox"
                                className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                                  isSelected
                                    ? 'bg-[#16A34A] border-[#16A34A] text-white scale-105 shadow-xs'
                                    : 'bg-white dark:bg-[#090D16] border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </div>
                            )}

                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] dark:bg-[#FACC15] text-[#FACC15] dark:text-[#090D16] font-plate font-extrabold text-xs tracking-wider">
                                  OTP #{booking.ride_pin}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                                    isAccepted
                                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                      : isPending
                                        ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-[#FACC15] border border-amber-200 dark:border-[#FACC15]/30'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {isAccepted
                                    ? 'Active Ride'
                                    : isPending
                                      ? 'Waiting OTP'
                                      : 'Completed / Expired'}
                                </span>
                              </div>

                              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 shrink-0" />
                                <span>{formatComplaintDateTime(booking.created_at)}</span>
                              </p>
                            </div>
                          </div>

                          {/* Top-Right Controls: Pickup Map, Close Ride, and 3-Dot Delete Menu */}
                          {!isBookingSelectMode && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {hasPickup && (
                                <a
                                  href={buildGoogleMapsNavigationUrl(
                                    booking.customer_lat,
                                    booking.customer_lng,
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="min-h-[36px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  <span>Pickup Map</span>
                                </a>
                              )}

                              {(isPending || isAccepted) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleExpireBookingFromAdmin(booking.id);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                >
                                  {isBusy ? 'Closing...' : 'Close Ride'}
                                </button>
                              )}

                              {/* Vertical 3-Dot Menu (⋮) */}
                              <div className="relative">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={`More options for OTP #${booking.ride_pin}`}
                                  aria-haspopup="menu"
                                  aria-expanded={isMenuOpen}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenBookingMenuId((prev) =>
                                      prev === booking.id ? null : booking.id,
                                    );
                                  }}
                                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>

                                {isMenuOpen && (
                                  <div
                                    role="menu"
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute right-0 top-full mt-1.5 z-30 min-w-[155px] rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 overflow-hidden"
                                  >
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenBookingMenuId(null);
                                        setConfirmDeleteBooking(booking);
                                      }}
                                      className="w-full px-3.5 py-2.5 text-left text-xs font-extrabold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 flex items-center gap-2 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4 shrink-0" />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {booking.driver_name && (
                          <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="space-y-0.5">
                              <p className="font-extrabold text-slate-900 dark:text-white">
                                Driver: {booking.driver_name}
                                {booking.driver_vehicle_number
                                  ? ` · ${booking.driver_vehicle_number}`
                                  : ''}
                              </p>
                              {booking.driver_stand && (
                                <p className="text-slate-500 dark:text-slate-400">
                                  Stand: {booking.driver_stand}
                                </p>
                              )}
                            </div>
                            {booking.driver_phone && (
                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href={buildCallUrl(sanitizeMobileNumber(booking.driver_phone))}
                                  onClick={(e) => {
                                    if (isBookingSelectMode) {
                                      e.preventDefault();
                                    } else {
                                      e.stopPropagation();
                                    }
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 font-plate font-bold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                  <span>Call</span>
                                </a>
                                <a
                                  href={buildWhatsAppUrl(sanitizeMobileNumber(booking.driver_phone))}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => {
                                    if (isBookingSelectMode) {
                                      e.preventDefault();
                                    } else {
                                      e.stopPropagation();
                                    }
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-bold inline-flex items-center gap-1"
                                >
                                  <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                                  <span>WhatsApp</span>
                                </a>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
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

            {/* Approval / Block Status & Live Duty Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Account Access
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {editingDriver.is_blocked || !editingDriver.is_approved
                      ? 'Blocked from app & login'
                      : 'Approved & Live'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextBlocked = !(
                      Boolean(editingDriver.is_blocked) || !editingDriver.is_approved
                    );
                    setEditingDriver({
                      ...editingDriver,
                      is_blocked: nextBlocked,
                      is_approved: !nextBlocked,
                      is_available: nextBlocked ? false : editingDriver.is_available,
                    });
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                    editingDriver.is_blocked || !editingDriver.is_approved
                      ? 'bg-red-600 text-white'
                      : 'bg-emerald-500 text-[#090D16]'
                  }`}
                >
                  {editingDriver.is_blocked || !editingDriver.is_approved ? 'Blocked' : 'Approved'}
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Duty Availability
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {editingDriver.is_available ? 'Accepting rides' : 'Marked busy'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(editingDriver.is_blocked) || !editingDriver.is_approved}
                  onClick={() =>
                    setEditingDriver({
                      ...editingDriver,
                      is_available: !editingDriver.is_available,
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    editingDriver.is_available
                      ? 'bg-emerald-500 text-[#090D16]'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {editingDriver.is_available ? 'Available' : 'Busy'}
                </button>
              </div>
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
                  onClick={captureEditLocation}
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

      {/* Pending Application Photo Lightbox */}
      {zoomedPendingPhoto && (
        <div
          className="fixed inset-0 z-[80] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setZoomedPendingPhoto(null)}
        >
          <div className="w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-bold truncate">{zoomedPendingPhoto.title}</span>
              <button
                type="button"
                onClick={() => setZoomedPendingPhoto(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={zoomedPendingPhoto.url}
              alt={zoomedPendingPhoto.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}

      {/* Floating Bottom Big Red Bulk Delete Button (Multi-Select Mode) */}
      {activeTab === 'bookings' && isBookingSelectMode && selectedBookingIds.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-[65] pointer-events-none">
          <div className="max-w-5xl mx-auto pointer-events-auto">
            <button
              type="button"
              disabled={isBulkDeletingBookings}
              onClick={() => void handleBulkDeleteSelectedBookings()}
              className="w-full h-13 rounded-2xl bg-red-600 hover:bg-red-500 disabled:opacity-70 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-2xl shadow-red-950/40 border border-red-500/80 transition-all cursor-pointer"
            >
              {isBulkDeletingBookings ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Deleting Selected ({selectedBookingIds.length})...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-5 h-5 stroke-[2.4]" />
                  <span>Delete Selected ({selectedBookingIds.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Quick In-App Single Booking Delete Confirmation Modal */}
      {confirmDeleteBooking && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete ride booking"
          onClick={() => setConfirmDeleteBooking(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Delete Ride Booking?
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Permanently delete{' '}
                  <strong className="text-slate-900 dark:text-white">
                    OTP #{confirmDeleteBooking.ride_pin}
                  </strong>
                  {confirmDeleteBooking.driver_name
                    ? ` (Driver: ${confirmDeleteBooking.driver_name})`
                    : ''}
                  ? This cannot be undone.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={busyBookingId === confirmDeleteBooking.id}
                onClick={() => setConfirmDeleteBooking(null)}
                className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyBookingId === confirmDeleteBooking.id}
                onClick={() => void handleConfirmSingleDeleteBooking()}
                className="h-11 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {busyBookingId === confirmDeleteBooking.id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Admin Settings Master Control Center */}
      <AdminSettingsModal
        isOpen={isAdminSettingsOpen}
        onClose={() => setIsAdminSettingsOpen(false)}
        onDriverAdded={(created) => {
          onDriversChange((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
        }}
        onAppSettingsChanged={onAppSettingsChanged}
      />

      {/* Brief Deletion / Action Toast */}
      {bookingToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[85] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-[#090D16] shadow-xl border border-slate-700 dark:border-slate-200 flex items-center gap-2 text-xs sm:text-sm font-bold whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-600 shrink-0" />
          <span>{bookingToast}</span>
        </div>
      )}
    </div>
  );
};
