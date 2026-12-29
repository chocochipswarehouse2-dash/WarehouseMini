import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { NumberInput } from '../common/NumberInput';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { getSavedModuleSubTab, saveModuleSubTab } from '../../utils/workspaceState';
import {
  Edit2,
  Save,
  X,
  Clock,
  Calendar,
  CheckCircle2,
  LogIn,
  LogOut,
  AlertCircle,
  Sparkles,
  CalendarDays,
  UserCheck,
  Coffee,
  RotateCcw,
  ShieldAlert,
  Shield,
  Zap,
  ArrowRightLeft,
  Award,
  TrendingUp,
  AlertTriangle,
  FileText,
  Lock,
  Unlock,
  Palmtree,
  Plus,
  Trash2,
  MapPin,
  LocateFixed,
  Settings2,
  ExternalLink,
  Compass,
  Search,
  Filter,
  Wallet,
  RefreshCw,
} from 'lucide-react';
import { RosterShiftView } from './RosterShiftView';
import {
  UserSession,
  PresensiRecord,
  RosterShiftRecord,
  MasterShiftRecord,
  KaryawanRecord,
  IzinPulangAwalRecord,
  TukarShiftRecord,
  KpiAbsensiSummary,
} from '../../types';
import { hasPermission, isSuperadmin } from '../../services/permissions';
import { getUserPersonName, getUserNik } from '../../utils/userResolver';
import { fetchWmsSettings } from '../../services/settings';
import { LocationMapPickerModal } from './LocationMapPickerModal';
import {
  fetchPresensiToday,
  fetchPresensiRange,
  submitPresensiRecord,
  updatePresensiRecord,
  deletePresensiRecord,
  calculateLatenessStatus,
  fetchRosterShiftList,
  fetchMasterShiftList,
  fetchKaryawanDirectory,
  fetchIzinPulangAwalList,
  submitIzinPulangAwalRecord,
  fetchCutiRecords,
  fetchTukarShiftList,
  submitTukarShiftRecord,
  fetchLemburRecords,
} from '../../services/supabase';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
import { calculateKpiAbsensi } from '../../utils/kpiCalculator';
import { evaluatePresensiForAudit } from '../../utils/hrExportUtils';
import { getActivePayrollPeriod } from '../../utils/hrPayrollUtils';
import {
  fetchEmployeePublishedPeriods,
  fetchEmployeePublishedPayslip,
  PublishedPayslipPeriodMeta,
  PublishedEmployeePayslip,
} from '../../services/hrPayslipService';
import {
  WORK_BUILDING_OPTIONS,
  getBuildingShortLabel,
  resolveEmployeeWarehousesForDate,
} from '../../utils/hrLocationUtils';
import {
  getPresensiLocationConfig,
  savePresensiLocationConfig,
  calculateHaversineDistance,
  getBrowserGeolocation,
  formatDistanceMeters,
  evaluateUserLocationMatch,
  PresensiLocationConfig,
  PresensiLocationItem,
  DEFAULT_PRESENSI_LOCATIONS,
} from '../../utils/geoUtils';

interface PresensiViewProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  initialTab?: 'harian' | 'roster' | 'kpi' | 'tukar_shift' | 'log' | 'slip_gaji';
}

const formatClockTime = (d: Date = new Date()): string => {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
};

const formatTodayIso = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const LiveDigitalClock: React.FC = React.memo(() => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const timeStr = formatClockTime(now);
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <>
      <h1 className="text-3xl sm:text-5xl font-black tracking-tight font-mono text-white drop-shadow-md">
        {timeStr}
      </h1>
      <p className="text-sm sm:text-base text-slate-300 mt-1 flex items-center gap-2">
        <Calendar className="w-4 h-4 text-primary-400" />
        {dateStr}
      </p>
    </>
  );
});

export const PresensiView: React.FC<PresensiViewProps> = ({ session, onShowToast, initialTab }) => {
  const [currentMinute, setCurrentMinute] = useState<string>(() => formatClockTime().slice(0, 5));
  const [todayIso, setTodayIso] = useState<string>(() => formatTodayIso());

  // Geofence & GPS States
  const [locationConfig, setLocationConfig] = useState<PresensiLocationConfig>(() => getPresensiLocationConfig());

  // Sinkronisasi titik lokasi dari Supabase Cloud (berdampak ke semua user & perangkat)
  useEffect(() => {
    fetchWmsSettings(true).then((s) => {
      if (s?.presensi_locations && s.presensi_locations.locations) {
        setLocationConfig(s.presensi_locations);
      }
    }).catch(() => { });

    const handleLocChange = (e: any) => {
      if (e.detail && e.detail.locations) {
        setLocationConfig(e.detail);
      }
    };
    window.addEventListener("wms_presensi_location_changed", handleLocChange);
    return () => window.removeEventListener("wms_presensi_location_changed", handleLocChange);
  }, []);
  const [showLocationSettingsModal, setShowLocationSettingsModal] = useState<boolean>(false);
  const [editingLocConfig, setEditingLocConfig] = useState<PresensiLocationConfig>(() => getPresensiLocationConfig());
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [capturingAdminGps, setCapturingAdminGps] = useState<boolean>(false);
  const [mapPickerTargetIndex, setMapPickerTargetIndex] = useState<number | null>(null);

  const canViewPresensiPerm =
    isSuperadmin(session) ||
    session?.role === 'Super Admin' ||
    session?.role === 'Manager' ||
    hasPermission(session, 'menu_hr_karyawan') ||
    hasPermission(session, 'menu_hr_approval') ||
    hasPermission(session, 'menu_hr_presensi');
  const canViewRosterPerm =
    isSuperadmin(session) ||
    session?.role === 'Super Admin' ||
    session?.role === 'Manager' ||
    hasPermission(session, 'menu_hr_roster');

  const [activeTab, setActiveTab] = useState<'harian' | 'roster' | 'kpi' | 'tukar_shift' | 'log' | 'slip_gaji'>(() => {
    if (initialTab) {
      if (initialTab === 'roster' && canViewRosterPerm) return 'roster';
      if (initialTab !== 'roster' && canViewPresensiPerm) return initialTab;
    }
    if (!canViewPresensiPerm && canViewRosterPerm) return 'roster';
    return (
      getSavedModuleSubTab(
        'hr_presensi',
        ['harian', 'roster', 'kpi', 'tukar_shift', 'log', 'slip_gaji'] as const,
        session?.username
      ) || 'harian'
    );
  });

  useEffect(() => {
    if (initialTab) {
      if (initialTab === 'roster' && canViewRosterPerm) {
        setActiveTab('roster');
      } else if (initialTab !== 'roster' && canViewPresensiPerm) {
        setActiveTab(initialTab);
      }
    }
  }, [initialTab, canViewPresensiPerm, canViewRosterPerm]);

  useEffect(() => {
    saveModuleSubTab('hr_presensi', activeTab, session?.username);
  }, [activeTab, session?.username]);
  const [logRecords, setLogRecords] = useState<PresensiRecord[]>([]);
  const [logVisibleCount, setLogVisibleCount] = useState<number>(100);
  const [loadingLog, setLoadingLog] = useState<boolean>(false);
  const [editingPresensi, setEditingPresensi] = useState<PresensiRecord | null>(null);
  const [savingEditPresensi, setSavingEditPresensi] = useState<boolean>(false);
  const [deletingPresensiId, setDeletingPresensiId] = useState<number | string | null>(null);

  // Filter & Search States for Log Presensi
  const [logSearchQuery, setLogSearchQuery] = useState<string>('');
  const [logStartDate, setLogStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return formatTodayIso(d);
  });
  const [logEndDate, setLogEndDate] = useState<string>(() => formatTodayIso());
  const [logNikFilter, setLogNikFilter] = useState<string>('ALL');
  const [logShiftFilter, setLogShiftFilter] = useState<string>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<string>('ALL');

  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [todayPresensi, setTodayPresensi] = useState<PresensiRecord | null>(null);
  const [upcomingRoster, setUpcomingRoster] = useState<RosterShiftRecord[]>([]);
  const [shifts, setShifts] = useState<MasterShiftRecord[]>([]);
  const [karyawanList, setKaryawanList] = useState<KaryawanRecord[]>([]);

  // Early checkout (Izin Pulang Awal)
  const [izinPulangList, setIzinPulangList] = useState<IzinPulangAwalRecord[]>([]);
  const [showIzinPulangModal, setShowIzinPulangModal] = useState<boolean>(false);
  const [showConfirmPulangModal, setShowConfirmPulangModal] = useState<boolean>(false);
  const [izinPulangJam, setIzinPulangJam] = useState<string>('14:00');
  const [izinPulangAlasan, setIzinPulangAlasan] = useState<string>('');
  const [submittingIzinPulang, setSubmittingIzinPulang] = useState<boolean>(false);

  // Tukar shift states
  const [tukarShiftList, setTukarShiftList] = useState<TukarShiftRecord[]>([]);
  const [showTukarShiftModal, setShowTukarShiftModal] = useState<boolean>(false);
  const [tsMyTanggal, setTsMyTanggal] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [tsMyShift, setTsMyShift] = useState<string>('Shift 1');
  const [tsTargetNik, setTsTargetNik] = useState<string>('');
  const [tsTargetTanggal, setTsTargetTanggal] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [tsTargetShift, setTsTargetShift] = useState<string>('Shift 2');
  const [tsAlasan, setTsAlasan] = useState<string>('');
  const [submittingTukarShift, setSubmittingTukarShift] = useState<boolean>(false);

  // KPI states
  const [myKpiSummary, setMyKpiSummary] = useState<KpiAbsensiSummary | null>(null);
  const [loadingKpi, setLoadingKpi] = useState<boolean>(false);

  // Slip Gaji Saya (Hanya tampil jika HR sudah klik Publish untuk periode tersebut)
  const [publishedPeriods, setPublishedPeriods] = useState<PublishedPayslipPeriodMeta[]>([]);
  const [selectedSlipMonth, setSelectedSlipMonth] = useState<string>('');
  const [myPublishedPayslip, setMyPublishedPayslip] = useState<PublishedEmployeePayslip | null>(null);
  const [loadingMyPayslip, setLoadingMyPayslip] = useState<boolean>(false);

  const userNik = getUserNik(session);
  const userName = session?.name || getUserPersonName(session?.username) || 'Karyawan';

  // Helper for ISO-compliant time string (HH:mm:ss with colons)
  const getFormatTime = (d: Date = new Date()): string => formatClockTime(d);

  // Minute-level checker (only updates parent state when HH:mm or date changes, never every second)
  useEffect(() => {
    const syncMinuteAndDate = () => {
      const now = new Date();
      const hhmm = formatClockTime(now).slice(0, 5);
      const iso = formatTodayIso(now);
      setCurrentMinute((prev) => (prev === hhmm ? prev : hhmm));
      setTodayIso((prev) => (prev === iso ? prev : iso));
    };

    syncMinuteAndDate();
    const interval = setInterval(syncMinuteAndDate, 15000);
    return () => clearInterval(interval);
  }, []);

  // Load data for today
  const loadData = useCallback(async () => {
    if (!todayIso || !userNik) return;
    setLoading(true);
    try {
      const [presensi, masterShifts, roster, kList, izinPulang, tukarShift, cutis] = await Promise.all([
        fetchPresensiToday(userNik, todayIso),
        fetchMasterShiftList(),
        fetchRosterShiftList(userNik, todayIso),
        fetchKaryawanDirectory(),
        fetchIzinPulangAwalList(userNik, todayIso),
        fetchTukarShiftList(userNik),
        fetchCutiRecords(userNik, todayIso, todayIso),
      ]);
      setTodayPresensi(presensi);
      setShifts(masterShifts);

      let effectiveRoster = [...roster];
      const todayApprovedCuti = (cutis || []).find(
        (c) => c.status === 'Disetujui' && c.tgl_mulai <= todayIso && c.tgl_selesai >= todayIso
      );
      if (todayApprovedCuti) {
        const jUpper = (todayApprovedCuti.jenis || '').toUpperCase();
        const leaveShift = jUpper.includes('SAKIT') ? 'Sakit' : jUpper.includes('CUTI') ? 'Cuti' : 'Izin';
        const existingIdx = effectiveRoster.findIndex((r) => r.tanggal === todayIso);
        const cutiRec = {
          nik: userNik,
          tanggal: todayIso,
          shift: leaveShift,
          jam_masuk: '',
          jam_pulang: '',
          keterangan: `[${todayApprovedCuti.jenis || leaveShift}] ${todayApprovedCuti.alasan || ''}`.trim(),
        };
        if (existingIdx !== -1) {
          effectiveRoster[existingIdx] = { ...effectiveRoster[existingIdx], ...cutiRec };
        } else {
          effectiveRoster.push(cutiRec);
        }
      }

      setUpcomingRoster(effectiveRoster.slice(0, 7));
      setKaryawanList(kList);
      setIzinPulangList(izinPulang);
      setTukarShiftList(tukarShift);
    } catch (err) {
      console.warn('Gagal memuat data presensi:', err);
    } finally {
      setLoading(false);
    }
  }, [todayIso, userNik]);

  useEffect(() => {
    if (todayIso) {
      loadData();
    }
  }, [todayIso, loadData]);

  // Load Log Data
  const loadLogData = useCallback(async () => {
    setLoadingLog(true);
    try {
      const start = logStartDate || todayIso;
      const end = logEndDate || todayIso;
      const data = await fetchPresensiRange(start <= end ? start : end, start <= end ? end : start);
      setLogRecords(data);
      setLogVisibleCount(100);
    } catch (e) {
      console.warn(e);
    } finally {
      setLoadingLog(false);
    }
  }, [logStartDate, logEndDate, todayIso]);

  useEffect(() => {
    if (activeTab === 'log') {
      loadLogData();
    }
  }, [activeTab, loadLogData]);

  const setLogDatePreset = (preset: 'today' | '7d' | '30d' | 'this_month') => {
    const now = new Date();
    const end = formatTodayIso(now);
    if (preset === 'today') {
      setLogStartDate(end);
      setLogEndDate(end);
    } else if (preset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      setLogStartDate(formatTodayIso(d));
      setLogEndDate(end);
    } else if (preset === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      setLogStartDate(formatTodayIso(d));
      setLogEndDate(end);
    } else if (preset === 'this_month') {
      const activePeriod = getActivePayrollPeriod(now);
      setLogStartDate(activePeriod.startDate);
      setLogEndDate(activePeriod.endDate);
    }
  };

  const logShiftOptions = useMemo(() => {
    const set = new Set<string>();
    logRecords.forEach((r) => {
      if (r.shift && r.shift.trim()) set.add(r.shift.trim());
    });
    return Array.from(set).sort();
  }, [logRecords]);

  const filteredLogRecords = useMemo(() => {
    const q = logSearchQuery.trim().toLowerCase();
    return logRecords.filter((r) => {
      if (logStartDate && r.tanggal < logStartDate) return false;
      if (logEndDate && r.tanggal > logEndDate) return false;
      if (logNikFilter !== 'ALL' && String(r.nik || '').toUpperCase() !== logNikFilter.toUpperCase()) {
        return false;
      }
      if (logShiftFilter !== 'ALL' && (r.shift || '').toLowerCase() !== logShiftFilter.toLowerCase()) {
        return false;
      }
      const evalRes = evaluatePresensiForAudit(r);
      if (logStatusFilter !== 'ALL') {
        if (logStatusFilter === 'BOLOS_SEMUA') {
          if (!evalRes.isBolosTidakAbsenPulang && !evalRes.isBolosTidakAbsenDatang) return false;
        } else if (logStatusFilter === 'BOLOS_TIDAK_PULANG' || logStatusFilter === 'BELUM_PULANG') {
          if (!evalRes.isBolosTidakAbsenPulang) return false;
        } else if (logStatusFilter === 'BOLOS_TIDAK_DATANG') {
          if (!evalRes.isBolosTidakAbsenDatang) return false;
        } else if (
          (r.status || '').toLowerCase() !== logStatusFilter.toLowerCase() &&
          evalRes.auditStatusLabel.toLowerCase() !== logStatusFilter.toLowerCase()
        ) {
          return false;
        }
      }
      if (q) {
        const resolvedName =
          r.nama && r.nama.trim().toLowerCase() !== String(r.nik || '').trim().toLowerCase()
            ? r.nama
            : getUserPersonName(r.nik, r.nama || r.nik);
        const matchName = (resolvedName || '').toLowerCase().includes(q);
        const matchNik = String(r.nik || '').toLowerCase().includes(q);
        const matchTanggal = String(r.tanggal || '').toLowerCase().includes(q);
        const matchShift = String(r.shift || '').toLowerCase().includes(q);
        const matchStatus =
          String(r.status || '').toLowerCase().includes(q) ||
          evalRes.auditStatusLabel.toLowerCase().includes(q);
        const matchCatatan = String(r.catatan || '').toLowerCase().includes(q);
        if (!matchName && !matchNik && !matchTanggal && !matchShift && !matchStatus && !matchCatatan) {
          return false;
        }
      }
      return true;
    });
  }, [logRecords, logStartDate, logEndDate, logNikFilter, logShiftFilter, logStatusFilter, logSearchQuery]);

  const hasActiveLogFilter =
    Boolean(logSearchQuery.trim()) ||
    logNikFilter !== 'ALL' ||
    logShiftFilter !== 'ALL' ||
    logStatusFilter !== 'ALL';

  // Load My KPI Data for this month (without depending on karyawanList state to avoid double-fetch cascade)
  const loadMyKpi = useCallback(async () => {
    if (!userNik) return;
    setLoadingKpi(true);
    try {
      const activePeriod = getActivePayrollPeriod();
      const todayStr = formatTodayIso(new Date());
      const kpiStartDate = activePeriod.startDate;
      const kpiEndDate = todayStr < activePeriod.endDate ? todayStr : activePeriod.endDate;

      const [presensis, rosters, lemburs, cutis, izins, kList] = await Promise.all([
        fetchPresensiRange(kpiStartDate, kpiEndDate, userNik),
        fetchRosterShiftList(userNik, kpiStartDate, kpiEndDate),
        fetchLemburRecords(userNik, kpiStartDate, kpiEndDate),
        fetchCutiRecords(userNik, kpiStartDate, kpiEndDate),
        fetchIzinPulangAwalList(userNik, undefined, kpiStartDate, kpiEndDate),
        fetchKaryawanDirectory(),
      ]);

      const me = kList.find((k) => k.nik === userNik) || {
        nik: userNik,
        nama: userName,
        divisi: session?.role || 'Warehouse',
      };

      const kpi = calculateKpiAbsensi({
        karyawan: me,
        presensiList: presensis,
        rosterList: rosters,
        lemburList: lemburs,
        cutiList: cutis,
        izinPulangAwalList: izins,
        startDate: kpiStartDate,
        endDate: kpiEndDate,
      });

      setMyKpiSummary(kpi);
    } catch (err) {
      console.warn('Gagal kalkulasi KPI absensi:', err);
    } finally {
      setLoadingKpi(false);
    }
  }, [userNik, userName, session?.role]);

  useEffect(() => {
    if (activeTab === 'kpi' || activeTab === 'harian') {
      loadMyKpi();
    }
  }, [activeTab, loadMyKpi]);

  const loadMyPublishedPayslips = useCallback(
    async (forceRefresh = false) => {
      if (!userNik) return;
      setLoadingMyPayslip(true);
      try {
        const periods = await fetchEmployeePublishedPeriods(userNik, forceRefresh);
        setPublishedPeriods(periods);
        if (periods.length === 0) {
          setSelectedSlipMonth('');
          setMyPublishedPayslip(null);
          return;
        }
        const targetMonth =
          selectedSlipMonth && periods.some((p) => p.monthKey === selectedSlipMonth)
            ? selectedSlipMonth
            : periods[0].monthKey;
        if (targetMonth !== selectedSlipMonth) {
          setSelectedSlipMonth(targetMonth);
        }
        const slip = await fetchEmployeePublishedPayslip(userNik, targetMonth, forceRefresh);
        setMyPublishedPayslip(slip);
      } catch (err) {
        console.warn('Gagal memuat slip gaji karyawan:', err);
        setMyPublishedPayslip(null);
      } finally {
        setLoadingMyPayslip(false);
      }
    },
    [userNik, selectedSlipMonth]
  );

  useEffect(() => {
    if (activeTab === 'slip_gaji') {
      loadMyPublishedPayslips(true);
    }
  }, [activeTab, loadMyPublishedPayslips]);

  const handleSelectEmployeeSlipMonth = async (monthKey: string) => {
    setSelectedSlipMonth(monthKey);
    if (!userNik || !monthKey) {
      setMyPublishedPayslip(null);
      return;
    }
    setLoadingMyPayslip(true);
    try {
      const slip = await fetchEmployeePublishedPayslip(userNik, monthKey, true);
      setMyPublishedPayslip(slip);
    } catch {
      setMyPublishedPayslip(null);
    } finally {
      setLoadingMyPayslip(false);
    }
  };

  const todayRoster = upcomingRoster.find((r) => r.tanggal === todayIso);
  const isShiftLibur = Boolean(todayRoster?.shift?.toLowerCase().includes('libur'));
  const isShiftCutiOrIzin = Boolean(
    todayRoster?.shift?.toLowerCase().includes('cuti') ||
    todayRoster?.shift?.toLowerCase().includes('izin') ||
    todayRoster?.shift?.toLowerCase().includes('ijin') ||
    todayRoster?.shift?.toLowerCase().includes('sakit')
  );

  const userIsAdmin = Boolean(
    isSuperadmin(session) ||
    session?.role === 'Super Admin' ||
    session?.role === 'Manager' ||
    hasPermission(session, 'menu_hr_karyawan') ||
    hasPermission(session, 'menu_hr_approval')
  );

  // Deteksi lokasi user
  const handleDetectUserLocation = useCallback(async (silent = false) => {
    if (!locationConfig.enabled) return null;
    setGpsLoading(true);
    setGpsError(null);
    try {
      const pos = await getBrowserGeolocation();
      const coords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      setCurrentCoords(coords);
      return coords;
    } catch (err: any) {
      const msg = err?.message || 'Gagal mendeteksi lokasi GPS';
      setGpsError(msg);
      if (!silent) {
        onShowToast(msg, 'warning');
      }
      return null;
    } finally {
      setGpsLoading(false);
    }
  }, [locationConfig.enabled, onShowToast]);

  useEffect(() => {
    handleDetectUserLocation(true);
  }, [handleDetectUserLocation]);

  // Evaluasi Multi-Lokasi Presensi (otomatis mengikuti gedung default / override jadwal shift hari ini)
  const myKaryawanRecord = useMemo(() => {
    const key = String(userNik || '').trim().toUpperCase();
    return karyawanList.find((k) => String(k.nik || '').trim().toUpperCase() === key) || null;
  }, [karyawanList, userNik]);

  const effectiveWorkWarehouseIds = useMemo(() => {
    if (!myKaryawanRecord && !todayRoster) return undefined;
    return resolveEmployeeWarehousesForDate(myKaryawanRecord, todayRoster);
  }, [myKaryawanRecord, todayRoster]);

  const locationMatch = useMemo(() => {
    if (!currentCoords) return null;
    return evaluateUserLocationMatch(
      currentCoords.lat,
      currentCoords.lng,
      userNik,
      locationConfig,
      currentCoords.accuracy,
      effectiveWorkWarehouseIds
    );
  }, [currentCoords, userNik, locationConfig, effectiveWorkWarehouseIds]);

  const isWithinGeofence = Boolean(
    !locationConfig.enabled || (locationMatch && locationMatch.isWithin)
  );

  const distanceToOffice = locationMatch ? locationMatch.closestDistance : null;

  // Handler simpan setting geofence multi-lokasi admin
  const handleSaveLocationSettings = (e: React.FormEvent) => {
    e.preventDefault();
    // Validasi minimal 1 lokasi
    if (!editingLocConfig.locations || editingLocConfig.locations.length === 0) {
      onShowToast('Minimal harus ada 1 titik lokasi kerja!', 'warning');
      return;
    }

    // Validasi lokasi khusus karyawan tertentu
    const unassignedSpecific = editingLocConfig.locations.find(
      (l) => l.accessMode === 'specific' && (!l.allowedNikList || l.allowedNikList.length === 0)
    );
    if (unassignedSpecific) {
      onShowToast(
        `Perhatian: Lokasi "${unassignedSpecific.name}" disetel "Karyawan Tertentu Saja", namun belum ada karyawan yang dicentang. Silakan centang minimal 1 karyawan atau pilih "Semua Karyawan".`,
        'warning'
      );
      return;
    }

    savePresensiLocationConfig(editingLocConfig);
    setLocationConfig({ ...editingLocConfig });
    setShowLocationSettingsModal(false);
    playSuccessBeep();
    onShowToast(`Pengaturan ${editingLocConfig.locations.length} titik lokasi presensi tersimpan ke Cloud Supabase & berdampak ke seluruh karyawan!`, 'success');
  };

  // Handler Kalibrasi Cepat 1-Klik: Set Lokasi Saya Saat Ini Sebagai Titik Kerja Terdekat & Langsung Simpan
  const handleQuickCalibrateLocation = async () => {
    let coordsToUse = currentCoords;
    if (!coordsToUse) {
      setCapturingAdminGps(true);
      try {
        const pos = await getBrowserGeolocation();
        coordsToUse = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setCurrentCoords(coordsToUse);
      } catch (err: any) {
        onShowToast(`Gagal membaca sinyal GPS: ${err?.message || "Izin lokasi ditolak"}`, "error");
        setCapturingAdminGps(false);
        return;
      }
      setCapturingAdminGps(false);
    }

    if (!coordsToUse) return;

    const targetLoc = locationMatch?.closestLocation || locationConfig.locations[0];
    if (!targetLoc) return;

    const newLat = Number(coordsToUse.lat.toFixed(6));
    const newLng = Number(coordsToUse.lng.toFixed(6));

    const updatedLocations = (locationConfig.locations || []).map((l) =>
      l.id === targetLoc.id
        ? {
          ...l,
          latitude: newLat,
          longitude: newLng,
          radiusMeters: Math.max(l.radiusMeters || 25, 50), // Atur minimal 50m agar leluasa di area warehouse
        }
        : l
    );

    const updatedConfig: PresensiLocationConfig = {
      ...locationConfig,
      enabled: true,
      locations: updatedLocations,
      latitude: updatedLocations[0]?.latitude,
      longitude: updatedLocations[0]?.longitude,
      radiusMeters: updatedLocations[0]?.radiusMeters || 50,
      updatedAt: new Date().toISOString(),
      updatedBy: session?.name || session?.username || "Admin",
    };

    savePresensiLocationConfig(updatedConfig);
    setLocationConfig(updatedConfig);
    playSuccessBeep();
    onShowToast(
      `Titik "${targetLoc.name}" berhasil dikalibrasi ke posisi GPS Anda saat ini (${newLat}, ${newLng}) & tersimpan ke Cloud! Radius: 50m. Status: Di Dalam Radius!`,
      "success"
    );
  };

  // Handler Ambil & Simpan Langsung (1-Klik di Modal)
  const handleCaptureAndSaveDirectly = async (index: number) => {
    setCapturingAdminGps(true);
    try {
      const pos = await getBrowserGeolocation();
      const newLat = Number(pos.coords.latitude.toFixed(6));
      const newLng = Number(pos.coords.longitude.toFixed(6));

      const locs = [...(editingLocConfig.locations || [])];
      if (locs[index]) {
        locs[index] = {
          ...locs[index],
          latitude: newLat,
          longitude: newLng,
        };
      }

      const updatedConfig: PresensiLocationConfig = {
        ...editingLocConfig,
        locations: locs,
        updatedAt: new Date().toISOString(),
        updatedBy: session?.name || session?.username || "Admin",
      };

      savePresensiLocationConfig(updatedConfig);
      setLocationConfig(updatedConfig);
      setEditingLocConfig(updatedConfig);
      setShowLocationSettingsModal(false);
      playSuccessBeep();
      onShowToast(
        `Titik "${locs[index]?.name || "Lokasi"}" berhasil diset ke GPS Anda (${newLat}, ${newLng}) & langsung tersimpan ke Cloud Supabase!`,
        "success"
      );
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal membaca koordinat: ${err?.message || "Error"}`, "error");
    } finally {
      setCapturingAdminGps(false);
    }
  };

  // Handler ambil GPS admin untuk titik lokasi tertentu
  const handleCaptureAdminLocationForIndex = async (index: number) => {
    setCapturingAdminGps(true);
    try {
      const pos = await getBrowserGeolocation();
      setEditingLocConfig((prev) => {
        const locs = [...prev.locations];
        if (locs[index]) {
          locs[index] = {
            ...locs[index],
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
          };
        }
        return { ...prev, locations: locs };
      });
      playSuccessBeep();
      onShowToast(`Koordinat GPS saat ini berhasil diambil untuk lokasi ini! (Akurasi: ±${Math.round(pos.coords.accuracy)}m)`, 'info');
    } catch (err: any) {
      playErrorBeep();
      onShowToast(`Gagal membaca koordinat: ${err?.message || 'Error'}`, 'error');
    } finally {
      setCapturingAdminGps(false);
    }
  };

  // Handler tambah lokasi baru
  const handleAddNewLocationItem = () => {
    const newLoc: PresensiLocationItem = {
      id: `loc_${Date.now()}`,
      name: `Lokasi Kerja ${(editingLocConfig.locations?.length || 0) + 1}`,
      latitude: currentCoords?.lat || -6.175392,
      longitude: currentCoords?.lng || 106.827153,
      radiusMeters: 25,
      allowedNikList: ['*'],
    };
    setEditingLocConfig((prev) => ({
      ...prev,
      locations: [...(prev.locations || []), newLoc],
    }));
  };

  // Handler hapus lokasi
  const handleRemoveLocationItem = (index: number) => {
    if ((editingLocConfig.locations?.length || 0) <= 1) {
      onShowToast('Minimal harus ada 1 titik lokasi kerja.', 'warning');
      return;
    }
    setEditingLocConfig((prev) => ({
      ...prev,
      locations: prev.locations.filter((_, idx) => idx !== index),
    }));
  };

  // Determine standard shift end time
  const shiftStandarPulang = useMemo(() => {
    if (todayRoster?.jam_pulang) return todayRoster.jam_pulang.slice(0, 5);
    const sLower = (todayRoster?.shift || 'Shift 1').toLowerCase();
    if (sLower.includes('3b') || sLower.includes('s3b')) return '20:00';
    if (sLower.includes('shift 2') || sLower === '2') return '18:00';
    if (sLower.includes('shift 3') || sLower === '3') return '21:00';
    return '17:00';
  }, [todayRoster]);

  // Check if current time has reached checkout time (DEFAULT FALSE agar tombol tidak langsung aktif sebelum jam pulang)
  const isPastCheckoutTime = useMemo(() => {
    if (!currentMinute || !shiftStandarPulang) return false;
    return currentMinute >= shiftStandarPulang;
  }, [currentMinute, shiftStandarPulang]);

  // Check today's early checkout approval status
  const todayApprovedEarlyCheckout = useMemo(() => {
    return izinPulangList.find((i) => i.tanggal === todayIso && i.status === 'Disetujui');
  }, [izinPulangList, todayIso]);

  const todayPendingEarlyCheckout = useMemo(() => {
    return izinPulangList.find((i) => i.tanggal === todayIso && i.status === 'Diajukan');
  }, [izinPulangList, todayIso]);

  // Can checkout condition: already checked in, not checked out yet, and (reached shift end OR has approved early checkout)
  const canCheckoutNow = Boolean(
    todayPresensi?.jam_masuk &&
    !todayPresensi?.jam_pulang &&
    (isPastCheckoutTime || todayApprovedEarlyCheckout)
  );

  // Handle Absen Masuk
  const handleAbsenMasuk = async () => {
    if (!userNik || !todayIso) return;
    setSubmitting(true);
    try {
      const nowTime = getFormatTime();
      const currentRoster = upcomingRoster.find((r) => r.tanggal === todayIso);
      const shiftName = currentRoster?.shift || 'Shift 1';
      const staffFullName = session?.name || getUserPersonName(userNik, userNik);

      if (locationConfig.enabled) {
        if (!currentCoords) {
          playErrorBeep();
          onShowToast('Mohon izinkan & tunggu deteksi lokasi GPS sebelum absen.', 'warning');
          handleDetectUserLocation(false);
          setSubmitting(false);
          return;
        }
        if (!isWithinGeofence) {
          playErrorBeep();
          const targetName = locationMatch?.closestLocation?.name || "titik lokasi kerja";
          const maxDist = locationMatch?.closestLocation?.radiusMeters || 25;
          onShowToast(
            `Presensi Ditolak! Anda berada ${formatDistanceMeters(locationMatch?.closestDistance || 0)} di luar jangkauan ${targetName} (Toleransi: ${maxDist}m).`,
            'error'
          );
          setSubmitting(false);
          return;
        }
      }

      const matchedLocName = locationMatch?.matchedLocation?.name || "Kantor/Gudang";
      const geoNote = locationConfig.enabled && locationMatch?.matchedLocation
        ? ` [${matchedLocName}: ${formatDistanceMeters(locationMatch.closestDistance)}]`
        : '';

      const payload: Partial<PresensiRecord> = {
        nik: userNik,
        nama: staffFullName,
        tanggal: todayIso,
        shift: shiftName,
        status: 'Hadir',
        jam_masuk: nowTime,
        checkin_warehouse_id:
          locationMatch?.matchedLocation?.warehouseId ||
          effectiveWorkWarehouseIds?.[0] ||
          null,
        checkin_location_id: locationMatch?.matchedLocation?.id || null,
        checkin_distance_m:
          locationConfig.enabled && locationMatch?.matchedLocation
            ? Number(locationMatch.closestDistance.toFixed(1))
            : null,
        catatan: `Presensi Masuk via WMS (${nowTime})${geoNote}`,
      };

      const result = await submitPresensiRecord(payload);
      if (result) {
        setTodayPresensi(result);
        playSuccessBeep();
        onShowToast(`Berhasil Presensi Masuk jam ${nowTime}! Semangat bekerja!`, 'success');
        loadMyKpi();
      }
    } catch (err) {
      playErrorBeep();
      const msg = err instanceof Error ? err.message : 'Gagal presensi masuk.';
      onShowToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Absen Pulang
  const handleAbsenPulang = async () => {
    if (!todayPresensi || !userNik || !todayIso) return;
    setSubmitting(true);
    try {
      const nowTime = getFormatTime();
      const staffFullName = session?.name || todayPresensi.nama || getUserPersonName(userNik, userNik);

      let noteAppend = ` | Pulang (${nowTime})`;
      if (todayApprovedEarlyCheckout) {
        noteAppend += ` [Izin Pulang Awal Disetujui: ${todayApprovedEarlyCheckout.approved_by || 'HR'}]`;
      }

      if (locationConfig.enabled) {
        if (!currentCoords) {
          playErrorBeep();
          onShowToast('Mohon tunggu sinyal GPS sebelum absen pulang.', 'warning');
          handleDetectUserLocation(false);
          setSubmitting(false);
          return;
        }
        if (!isWithinGeofence) {
          playErrorBeep();
          const targetName = locationMatch?.closestLocation?.name || "titik lokasi kerja";
          const maxDist = locationMatch?.closestLocation?.radiusMeters || 25;
          onShowToast(
            `Presensi Pulang Ditolak! Anda berada ${formatDistanceMeters(locationMatch?.closestDistance || 0)} di luar jangkauan ${targetName} (Toleransi: ${maxDist}m).`,
            'error'
          );
          setSubmitting(false);
          return;
        }
      }

      const matchedLocName = locationMatch?.matchedLocation?.name || "Kantor/Gudang";
      const geoNote = locationConfig.enabled && locationMatch?.matchedLocation
        ? ` [Pulang ${matchedLocName}: ${formatDistanceMeters(locationMatch.closestDistance)}]`
        : '';

      const payload: Partial<PresensiRecord> = {
        ...todayPresensi,
        nama: staffFullName,
        jam_pulang: nowTime,
        catatan: (todayPresensi.catatan || '') + noteAppend + geoNote,
      };

      const result = await submitPresensiRecord(payload);
      if (result) {
        setTodayPresensi(result);
        playSuccessBeep();
        onShowToast(`Berhasil Presensi Pulang jam ${nowTime}! Terima kasih atas dedikasinya hari ini!`, 'success');
        loadMyKpi();
      }
    } catch (err) {
      playErrorBeep();
      const msg = err instanceof Error ? err.message : 'Gagal presensi pulang.';
      onShowToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Submit Izin Pulang Lebih Awal
  const handleSubmitIzinPulang = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!izinPulangAlasan.trim()) {
      onShowToast('Mohon tuliskan alasan izin pulang lebih awal.', 'warning');
      return;
    }
    setSubmittingIzinPulang(true);
    try {
      const record = await submitIzinPulangAwalRecord({
        nik: userNik,
        nama: userName,
        divisi: session?.role || 'Warehouse',
        tanggal: todayIso,
        jam_pulang_rencana: izinPulangJam,
        jam_pulang_standar: shiftStandarPulang,
        shift: todayRoster?.shift || 'Shift 1',
        alasan: izinPulangAlasan.trim(),
      });
      setIzinPulangList((prev) => [record, ...prev]);
      setShowIzinPulangModal(false);
      setIzinPulangAlasan('');
      playSuccessBeep();
      onShowToast('Pengajuan izin pulang awal berhasil dikirim ke Manajemen/Atasan!', 'success');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal mengajukan izin pulang awal: ' + (err?.message || 'Error'), 'error');
    } finally {
      setSubmittingIzinPulang(false);
    }
  };

  // Handle Submit Tukar Shift
  const handleSubmitTukarShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tsTargetNik) {
      onShowToast('Pilih rekan kerja yang diajak tukar shift.', 'warning');
      return;
    }
    if (!tsAlasan.trim()) {
      onShowToast('Tuliskan alasan pengajuan tukar shift.', 'warning');
      return;
    }
    const targetKaryawan = karyawanList.find((k) => k.nik === tsTargetNik);
    setSubmittingTukarShift(true);
    try {
      const record = await submitTukarShiftRecord({
        pemohon_nik: userNik,
        pemohon_nama: userName,
        pemohon_tanggal: tsMyTanggal,
        pemohon_shift_asal: tsMyShift,
        target_nik: tsTargetNik,
        target_nama: targetKaryawan?.nama || tsTargetNik,
        target_tanggal: tsTargetTanggal,
        target_shift_asal: tsTargetShift,
        alasan: tsAlasan.trim(),
      });
      setTukarShiftList((prev) => [record, ...prev]);
      setShowTukarShiftModal(false);
      setTsAlasan('');
      playSuccessBeep();
      onShowToast('Pengajuan tukar shift berhasil dikirim! Jadwal shift akan otomatis berubah setelah di-approve HR.', 'success');
    } catch (err: any) {
      playErrorBeep();
      onShowToast('Gagal mengajukan tukar shift: ' + (err?.message || 'Error'), 'error');
    } finally {
      setSubmittingTukarShift(false);
    }
  };

  const normalizeTimeForInput = (val?: string | null): string => {
    const s = String(val || '').trim().replace(/\./g, ':');
    return !s || s === '-' ? '' : s;
  };

  const handleOpenEditPresensi = (r: PresensiRecord) => {
    if (r.id == null) return;
    const resolvedName =
      r.nama && r.nama.trim().toLowerCase() !== String(r.nik || '').trim().toLowerCase()
        ? r.nama
        : getUserPersonName(r.nik, r.nama || r.nik);
    setEditingPresensi({
      ...r,
      nama: resolvedName,
      shift: r.shift || 'Shift 1',
      status: r.status || 'Hadir',
      jam_masuk: normalizeTimeForInput(r.jam_masuk),
      jam_pulang: normalizeTimeForInput(r.jam_pulang),
      catatan: r.catatan || '',
    });
  };

  const handleRecalcEditStatus = () => {
    if (!editingPresensi) return;
    const jamMasuk = normalizeTimeForInput(editingPresensi.jam_masuk);
    if (!jamMasuk) {
      onShowToast('Isi Jam Masuk terlebih dahulu sebelum menghitung status keterlambatan.', 'warning');
      return;
    }
    const shiftStr = String(editingPresensi.shift || 'Shift 1').trim();
    const sLower = shiftStr.toLowerCase();
    const matchedMaster = shifts.find(
      (s) => s.nama_shift.trim().toLowerCase() === sLower
    );
    let schedStart = matchedMaster?.jam_masuk ? normalizeTimeForInput(matchedMaster.jam_masuk) : '';
    if (!schedStart) {
      if (sLower.includes('3b')) schedStart = '11:00';
      else if (sLower.includes('shift 2') || sLower === '2') schedStart = '09:00';
      else if (sLower.includes('shift 3') || sLower === '3') schedStart = '12:00';
      else schedStart = '08:00';
    }
    const calc = calculateLatenessStatus(jamMasuk, schedStart, 15);
    const cleanedNote = String(editingPresensi.catatan || '')
      .replace(/\s*\|\s*Terlambat \d+ mnt[^\n]*/gi, '')
      .replace(/Terlambat \d+ mnt[^\n]*/gi, '')
      .trim();
    const updatedNote =
      calc.status === 'Terlambat'
        ? cleanedNote
          ? `${cleanedNote} | Terlambat ${calc.minutesLate} mnt (${shiftStr})`
          : `Terlambat ${calc.minutesLate} mnt (${shiftStr})`
        : cleanedNote;
    setEditingPresensi({
      ...editingPresensi,
      status: calc.status,
      catatan: updatedNote,
    });
  };

  const handleSaveEditPresensi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPresensi || editingPresensi.id == null) return;
    setSavingEditPresensi(true);
    try {
      const payload: Partial<PresensiRecord> = {
        shift: String(editingPresensi.shift || '').trim() || 'Shift 1',
        status: String(editingPresensi.status || '').trim() || 'Hadir',
        jam_masuk: editingPresensi.jam_masuk?.trim() || null,
        jam_pulang: editingPresensi.jam_pulang?.trim() || null,
        catatan: editingPresensi.catatan?.trim() || null,
      };
      const res = await updatePresensiRecord(editingPresensi.id, payload);
      if (!res.success) {
        throw new Error(res.error || 'Gagal memperbarui presensi');
      }
      const savedRow: PresensiRecord = {
        ...(res.data || editingPresensi),
        nama:
          editingPresensi.nama ||
          getUserPersonName(editingPresensi.nik, editingPresensi.nik),
      };
      setLogRecords((prev) =>
        prev.map((row) => (row.id === editingPresensi.id ? savedRow : row))
      );
      if (
        todayPresensi &&
        (todayPresensi.id === editingPresensi.id ||
          (todayPresensi.nik === editingPresensi.nik &&
            todayPresensi.tanggal === todayIso))
      ) {
        setTodayPresensi(savedRow);
      }
      playSuccessBeep();
      onShowToast('Log presensi berhasil diperbarui!', 'success');
      setEditingPresensi(null);
    } catch (err: any) {
      playErrorBeep();
      onShowToast(
        `Gagal update presensi: ${err?.message || 'Error'}`,
        'error'
      );
    } finally {
      setSavingEditPresensi(false);
    }
  };

  const handleDeleteLogPresensi = async (r: PresensiRecord) => {
    if (r.id == null) return;
    const displayName =
      r.nama && r.nama.trim().toLowerCase() !== String(r.nik || '').trim().toLowerCase()
        ? r.nama
        : getUserPersonName(r.nik, r.nama || r.nik);
    if (
      !window.confirm(
        `Hapus log presensi ${displayName} (${r.nik}) pada ${r.tanggal}? Tindakan ini tidak dapat dibatalkan.`
      )
    ) {
      return;
    }
    setDeletingPresensiId(r.id);
    try {
      const res = await deletePresensiRecord(r.id);
      if (!res.success) {
        throw new Error(res.error || 'Gagal menghapus log presensi');
      }
      setLogRecords((prev) => prev.filter((row) => row.id !== r.id));
      if (
        todayPresensi &&
        (todayPresensi.id === r.id ||
          (todayPresensi.nik === r.nik && todayPresensi.tanggal === todayIso))
      ) {
        setTodayPresensi(null);
      }
      playSuccessBeep();
      onShowToast(`Log presensi ${displayName} berhasil dihapus.`, 'success');
    } catch (err: any) {
      playErrorBeep();
      onShowToast(
        `Gagal menghapus log presensi: ${err?.message || 'Error'}`,
        'error'
      );
    } finally {
      setDeletingPresensiId(null);
    }
  };

  const editShiftOptions = useMemo(() => {
    const defaults = [
      'Shift 1',
      'Shift 2',
      'Shift 3a',
      'Shift 3b',
      'Libur',
      'Cuti',
      'Izin',
      'Sakit',
    ];
    const fromMaster = shifts.map((s) => s.nama_shift?.trim()).filter(Boolean) as string[];
    const current = editingPresensi?.shift?.trim() ? [editingPresensi.shift.trim()] : [];
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const val of [...fromMaster, ...defaults, ...current]) {
      const key = val.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(val);
      }
    }
    return combined;
  }, [shifts, editingPresensi?.shift]);

  const editStatusOptions = useMemo(() => {
    const defaults = [
      'Hadir',
      'Tepat Waktu',
      'Terlambat',
      'Izin',
      'Cuti',
      'Sakit',
      'Alpha',
      'Libur',
    ];
    const current = editingPresensi?.status?.trim() ? [editingPresensi.status.trim()] : [];
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const val of [...defaults, ...current]) {
      const key = val.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(val);
      }
    }
    return combined;
  }, [editingPresensi?.status]);

  const canViewPresensi = userIsAdmin || hasPermission(session, 'menu_hr_presensi');
  const canViewRoster = userIsAdmin || hasPermission(session, 'menu_hr_roster');

  if (!canViewPresensi && !canViewRoster) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#101726] border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center shadow-lg space-y-2">
          <div className="w-16 h-16 bg-primary-100 dark:bg-primary-950/60 rounded-2xl flex items-center justify-center mx-auto text-primary-600 dark:text-primary-400">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            Akses Presensi &amp; Jadwal Roster Dibatasi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Akun Anda (<b className="text-slate-700 dark:text-slate-200">{session?.name || session?.username}</b> - Role: <b className="text-primary-500">{session?.role}</b>) tidak memiliki hak akses untuk membuka modul <b>Presensi &amp; Jadwal Roster</b>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Tabs — Liquid Glass Sliding Pill & Mobile Expanding Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="min-w-0 max-w-full flex-1">
          <MobileExpandingTabs
            ariaLabel="Tab Presensi & Roster"
            variant="pill"
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as typeof activeTab)}
            items={[
              ...(canViewPresensi
                ? [
                    {
                      id: 'harian',
                      label: 'Presensi Harian',
                      shortLabel: 'Harian',
                      icon: Clock,
                    },
                  ]
                : []),
              ...(canViewRoster
                ? [
                    {
                      id: 'roster',
                      label: 'Jadwal Roster Tim',
                      shortLabel: 'Roster',
                      icon: CalendarDays,
                    },
                  ]
                : []),
              ...(canViewPresensi
                ? [
                    {
                      id: 'kpi',
                      label: 'KPI Absensi Saya',
                      shortLabel: 'KPI',
                      icon: Award,
                      badge: myKpiSummary ? `${myKpiSummary.grade}` : null,
                    },
                    {
                      id: 'tukar_shift',
                      label: 'Pengajuan Tukar Shift',
                      shortLabel: 'Tukar Shift',
                      icon: ArrowRightLeft,
                      badgeDot: tukarShiftList.filter((t) => t.status === 'Diajukan').length > 0,
                    },
                    {
                      id: 'log',
                      label: 'Log Presensi',
                      shortLabel: 'Log',
                      icon: FileText,
                    },
                    {
                      id: 'slip_gaji',
                      label: 'Slip Gaji',
                      shortLabel: 'Slip Gaji',
                      icon: Wallet,
                      badge: publishedPeriods.length > 0 ? publishedPeriods.length : null,
                    },
                  ]
                : []),
            ]}
          />
        </div>

        {userIsAdmin && activeTab !== 'roster' && (
          <button
            type="button"
            onClick={() => {
              setEditingLocConfig(JSON.parse(JSON.stringify(locationConfig)));
              if (karyawanList.length === 0) {
                fetchKaryawanDirectory().then((kList) => setKaryawanList(kList)).catch(() => { });
              }
              setShowLocationSettingsModal(true);
            }}
            className="my-1.5 mr-2 px-3 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 to-primary-500 text-white shadow-md shadow-primary-500/20 flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 shrink-0"
            title="Kelola Titik Koordinat & Radius Lokasi Presensi (Bisa Multi-Lokasi)"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>⚙️ Atur Titik Lokasi ({locationConfig.locations?.length || 1})</span>
          </button>
        )}
      </div>

      {/* ================= TAB ROSTER: JADWAL ROSTER TIM (TERINTEGRASI) ================= */}
      {activeTab === 'roster' && canViewRoster && (
        <RosterShiftView session={session} onShowToast={onShowToast} />
      )}

      {/* ================= TAB 1: PRESENSI HARIAN ================= */}
      {activeTab === 'harian' && canViewPresensi && (
        <div className="space-y-4">
          {/* HEADER CLOCK & PROFILE BANNER */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-[#1e293b] p-6 sm:p-8 text-white shadow-xl border border-slate-700/60">
            <div className="absolute -right-10 -bottom-10 w-64 h-64 bg-primary-500/15 rounded-full blur-3xl pointer-events-none"></div>
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Clock className="w-44 h-44" />
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 min-w-0">
              <div className="min-w-[240px] flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="px-3 py-1 bg-primary-500/20 border border-primary-500/40 text-primary-400 rounded-full text-xs font-black tracking-wider uppercase flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Live Digital Presensi WMS
                  </span>
                  <span className="px-2.5 py-1 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-full text-xs font-bold">
                    WIB (UTC+7)
                  </span>
                </div>

                <LiveDigitalClock />
              </div>

              {/* User Badge Info & Quick KPI */}
              <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-primary-500 to-amber-400 flex items-center justify-center text-white font-black text-lg shadow-md">
                  {session?.name ? session.name.charAt(0).toUpperCase() : session?.username.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="font-extrabold text-sm text-white">
                    {session?.name || getUserPersonName(session?.username) || session?.username}
                  </div>
                  <div className="text-xs text-slate-300 font-mono">NIK: {userNik}</div>
                  <div className="text-[11px] font-semibold text-primary-300">{session?.role}</div>
                </div>
                {myKpiSummary && (
                  <div className="pl-3 border-l border-white/20 text-right">
                    <div className="text-[10px] text-slate-300 uppercase font-bold">Nilai Absensi</div>
                    <div className="text-base font-black text-amber-300">
                      {myKpiSummary.nilaiKpiAbsensi} <span className="text-xs font-bold text-white">({myKpiSummary.grade})</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* TODAY PRESENSI CARD ACTION */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* ACTION CARD */}
            <div className="md:col-span-2 bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-primary-500/10 flex items-center justify-center text-primary-500">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                        Absensi Kehadiran Hari Ini
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Jadwal Shift: <b className="text-slate-700 dark:text-slate-200">{todayRoster?.shift || 'Shift 1'}</b>
                        {todayRoster?.jam_masuk && ` (${todayRoster.jam_masuk} - ${todayRoster.jam_pulang})`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={loadData}
                    disabled={loading}
                    title="Refresh Status"
                    className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
                  >
                    <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {/* Status Indicator Box */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 mb-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Status</div>
                      <div className="mt-1 flex items-center gap-1.5 font-extrabold text-sm">
                        {todayPresensi ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" /> {todayPresensi.status || 'Hadir'}
                          </span>
                        ) : isShiftLibur ? (
                          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <Coffee className="w-4 h-4" /> Libur
                          </span>
                        ) : isShiftCutiOrIzin ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-extrabold">
                            <Palmtree className="w-4 h-4" /> {todayRoster?.shift || 'Cuti / Izin'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-500">
                            <AlertCircle className="w-4 h-4" /> Belum Presensi
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Jam Masuk</div>
                      <div className="mt-1 font-mono font-black text-sm text-slate-800 dark:text-white">
                        {todayPresensi?.jam_masuk || '--:--'}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Jam Pulang Shift</div>
                      <div className="mt-1 font-mono font-black text-sm text-slate-800 dark:text-white">
                        {shiftStandarPulang}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Jam Checkout Aktual</div>
                      <div className="mt-1 font-mono font-black text-sm text-slate-800 dark:text-white">
                        {todayPresensi?.jam_pulang || '--:--'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CUTI / IZIN RESMI NOTICE */}
                {isShiftCutiOrIzin && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                    <Palmtree className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold text-sm flex items-center gap-1.5">
                        <span>Status Hari Ini: {todayRoster?.shift} Resmi (Disetujui)</span>
                      </div>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                        {todayRoster?.keterangan || "Anda sedang dalam masa cuti / izin resmi. Anda bebas dari kewajiban presensi masuk & pulang hari ini."}
                      </p>
                    </div>
                  </div>
                )}

                {/* EARLY CHECKOUT NOTICE / BADGE */}
                {todayApprovedEarlyCheckout && !todayPresensi?.jam_pulang && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                    <Unlock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold flex items-center gap-1.5">
                        <span>Izin Pulang Lebih Awal Telah Disetujui!</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100 text-[10px]">
                          Approved by {todayApprovedEarlyCheckout.approved_by || 'HR'}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                        Jam rencana pulang: <b>{todayApprovedEarlyCheckout.jam_pulang_rencana}</b> — Alasan: "{todayApprovedEarlyCheckout.alasan}". Anda sudah dapat melakukan presensi pulang sekarang.
                      </p>
                    </div>
                  </div>
                )}

                {todayPendingEarlyCheckout && !todayPresensi?.jam_pulang && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                    <div>
                      <div className="font-extrabold">Pengajuan Izin Pulang Lebih Awal Sedang Ditinjau (Pending)</div>
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                        Jam diajukan: <b>{todayPendingEarlyCheckout.jam_pulang_rencana}</b> — Menunggu persetujuan dari Atasan / Manajemen.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* GEOFENCE RADAR & STATUS JANGKAUAN */}
              <div
                className={`mb-4 p-3.5 rounded-2xl border transition-all ${!locationConfig.enabled
                  ? "bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  : isWithinGeofence
                    ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200"
                    : "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200"
                  }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${!locationConfig.enabled
                        ? "bg-slate-200 dark:bg-slate-800 text-slate-500"
                        : isWithinGeofence
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 animate-pulse"
                          : "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                        }`}
                    >
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-extrabold text-xs flex items-center gap-1.5">
                        {!locationConfig.enabled ? (
                          <span>Validasi Radius Lokasi Dinonaktifkan</span>
                        ) : isWithinGeofence ? (
                          <span className="text-emerald-700 dark:text-emerald-300">
                            ✅ Terverifikasi di Area: <b>{locationMatch?.matchedLocation?.name || "Lokasi Kerja"}</b>
                          </span>
                        ) : (
                          <span className="text-rose-700 dark:text-rose-300">
                            ❌ Di Luar Radius Lokasi Kerja
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5 space-y-0.5">
                        {!locationConfig.enabled ? (
                          <p>Presensi dapat dilakukan bebas dari lokasi mana pun.</p>
                        ) : currentCoords && locationMatch ? (
                          <>
                            <p>
                              Jarak terdekat: <b>{formatDistanceMeters(locationMatch.closestDistance)}</b> dari{" "}
                              <b>{locationMatch.closestLocation?.name}</b> (Toleransi:{" "}
                              {locationMatch.closestLocation?.radiusMeters}m)
                              {currentCoords.accuracy ? ` • Akurasi GPS ±${Math.round(currentCoords.accuracy)}m` : ""}
                            </p>
                            {locationConfig.locations?.length > 1 && (
                              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 flex-wrap">
                                <span>Semua Titik:</span>
                                {locationMatch.allDistances.map((d) => (
                                  <span
                                    key={d.location.id}
                                    className={`px-1.5 py-0.5 rounded-md font-mono ${d.isWithin
                                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 font-bold"
                                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                      }`}
                                  >
                                    {d.location.name}: {formatDistanceMeters(d.distance)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </>
                        ) : gpsError ? (
                          <span className="text-rose-600 dark:text-rose-400">{gpsError}</span>
                        ) : (
                          <p>Mendeteksi sinyal GPS presisi...</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    {locationConfig.enabled && (
                      <button
                        type="button"
                        onClick={() => handleDetectUserLocation(false)}
                        disabled={gpsLoading}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition shadow-xs"
                        title="Perbarui koordinat lokasi GPS saat ini"
                      >
                        <LocateFixed className={`w-3.5 h-3.5 ${gpsLoading ? "animate-spin text-primary-500" : ""}`} />
                        <span>{gpsLoading ? "Mendeteksi..." : "Cek Lokasi GPS"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Tombol Kalibrasi Instan Langsung untuk Superadmin / Manager saat di lokasi */}
                {!isWithinGeofence && userIsAdmin && (
                  <div className="mt-3 pt-3 border-t border-rose-200/60 dark:border-rose-800/60 flex flex-col sm:flex-row items-center justify-between gap-2.5 bg-rose-100/60 dark:bg-rose-950/40 p-3 rounded-2xl">
                    <div className="text-xs text-rose-800 dark:text-rose-200 font-semibold leading-relaxed">
                      📍 <b>Anda Superadmin di lokasi kerja saat ini?</b> Jadikan titik GPS HP Anda langsung sebagai koordinat resmi <b>{locationMatch?.closestLocation?.name || "Gudang Utama"}</b>:
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickCalibrateLocation}
                      disabled={capturingAdminGps}
                      className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-md shadow-amber-600/25 flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0 active:scale-95 disabled:opacity-50"
                      title="Set titik koordinat lokasi terdekat ke posisi GPS Anda saat ini dan langsung simpan ke Supabase Cloud"
                    >
                      <LocateFixed className={`w-3.5 h-3.5 ${capturingAdminGps ? "animate-spin" : ""}`} />
                      <span>{capturingAdminGps ? "Mengkalibrasi..." : "⚡ Kalibrasi Titik Ini ke Posisi Saya (Simpan Otomatis)"}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* TOMBOL MASUK */}
                  {!todayPresensi?.jam_masuk ? (
                    <button
                      type="button"
                      onClick={handleAbsenMasuk}
                      disabled={
                        submitting ||
                        loading ||
                        isShiftLibur ||
                        isShiftCutiOrIzin ||
                        Boolean(locationConfig.enabled && (!currentCoords || !isWithinGeofence))
                      }
                      className="w-full py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <LogIn className="w-5 h-5" />
                      <span>
                        {submitting
                          ? "Memproses..."
                          : isShiftCutiOrIzin
                            ? `Sedang ${todayRoster?.shift || "Cuti / Izin"}`
                            : isShiftLibur
                              ? "Hari Ini Libur (Off)"
                              : locationConfig.enabled && !currentCoords
                                ? "Mendeteksi Lokasi GPS..."
                                : locationConfig.enabled && !isWithinGeofence
                                  ? `Di Luar Radius (${formatDistanceMeters(distanceToOffice || 0)})`
                                  : "Presensi Masuk Sekarang"}
                      </span>
                    </button>
                  ) : (
                    <div className="py-3.5 px-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold text-sm flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>Sudah Masuk ({todayPresensi.jam_masuk})</span>
                    </div>
                  )}

                  {/* TOMBOL PULANG (HANYA AKTIF SAAT SUDAH JAM PULANG / ADA IZIN APPROVED) */}
                  {!todayPresensi?.jam_pulang ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!canCheckoutNow) {
                          onShowToast(`Belum waktu jam pulang (${shiftStandarPulang}). Jika ada keperluan mendesak, silakan ajukan Izin Pulang Awal.`, 'warning');
                          return;
                        }
                        setShowConfirmPulangModal(true);
                      }}
                      disabled={
                        !canCheckoutNow ||
                        submitting ||
                        loading ||
                        Boolean(locationConfig.enabled && (!currentCoords || !isWithinGeofence))
                      }
                      className={`w-full py-3.5 px-5 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:cursor-not-allowed ${canCheckoutNow && !(locationConfig.enabled && (!currentCoords || !isWithinGeofence))
                        ? "bg-primary-500 hover:bg-primary-600 text-white shadow-lg shadow-primary-500/20"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700"
                        }`}
                    >
                      {canCheckoutNow ? (
                        <>
                          <LogOut className="w-5 h-5" />
                          <span>{submitting ? 'Memproses...' : 'Presensi Pulang Sekarang'}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 text-slate-400" />
                          <span>Belum Jam Pulang ({shiftStandarPulang})</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="py-3.5 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-sm flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <span>Sudah Presensi Pulang ({todayPresensi.jam_pulang})</span>
                    </div>
                  )}
                </div>

                {/* ALTERNATIF: AJUKAN IZIN PULANG LEBIH AWAL */}
                {todayPresensi?.jam_masuk && !todayPresensi?.jam_pulang && !isPastCheckoutTime && !todayApprovedEarlyCheckout && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50">
                    <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Perlu pulang sebelum jam {shiftStandarPulang}? Ajukan izin pulang awal.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowIzinPulangModal(true)}
                      disabled={Boolean(todayPendingEarlyCheckout)}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{todayPendingEarlyCheckout ? 'Izin Diajukan' : 'Ajukan Izin Pulang Awal'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* SHIFT RULES & QUICK ROSTER */}
            <div className="bg-white dark:bg-[#131d31] rounded-3xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-500">
                      <Clock className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Ketentuan Shift
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTukarShiftModal(true)}
                    className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 font-bold text-[11px] flex items-center gap-1 border border-indigo-200 dark:border-indigo-800 cursor-pointer transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Tukar Shift</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {shifts.length > 0 ? (
                    shifts.map((s) => (
                      <div
                        key={s.id || s.nama_shift}
                        className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-extrabold text-xs text-slate-800 dark:text-slate-200">
                            {s.nama_shift}
                          </span>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Toleransi {s.toleransi} menit
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold px-2 py-1 bg-white dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700">
                          {s.jam_masuk?.slice(0, 5)} - {s.jam_pulang?.slice(0, 5)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 text-xs flex justify-between">
                        <b>Shift 1</b>
                        <span className="font-mono">08:00 - 17:00</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 text-xs flex justify-between">
                        <b>Shift 2</b>
                        <span className="font-mono">09:00 - 18:00</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Roster 7 Hari Ke Depan */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-primary-500" />
                  <span>Jadwal 7 Hari Anda:</span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {upcomingRoster.map((r) => (
                    <div
                      key={r.tanggal}
                      className={`p-2 rounded-xl text-center min-w-[54px] shrink-0 border ${r.tanggal === todayIso
                        ? 'bg-primary-50 dark:bg-primary-950/60 border-primary-500 text-primary-700 dark:text-primary-300 font-extrabold'
                        : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                    >
                      <div className="text-[9px] font-bold uppercase">{r.tanggal.slice(8, 10)}/{r.tanggal.slice(5, 7)}</div>
                      <div className="text-[10px] font-extrabold truncate mt-0.5">{r.shift}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: KPI ABSENSI SAYA ================= */}
      {activeTab === 'kpi' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-6 h-6 text-amber-500" />
                <span>KPI &amp; Nilai Kedisiplinan Absensi Saya</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Periode {getActivePayrollPeriod().label} ({getActivePayrollPeriod().shortRangeLabel}, siklus 26–25) — Dinilai otomatis dari ketepatan jam berangkat, jam pulang, dan absensi.
              </p>
            </div>
            <button
              onClick={loadMyKpi}
              disabled={loadingKpi}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loadingKpi ? 'animate-spin' : ''}`} />
              <span>Hitung Ulang KPI</span>
            </button>
          </div>

          {myKpiSummary && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* SKOR UTAMA */}
              <div className="md:col-span-1 rounded-3xl p-6 bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 text-white shadow-lg flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-100">Nilai KPI Absensi</div>
                  <div className="text-5xl font-black font-mono mt-2">{myKpiSummary.nilaiKpiAbsensi}</div>
                  <div className="text-sm font-extrabold mt-1 text-amber-100">Grade: {myKpiSummary.grade}</div>
                </div>
                <div className="mt-4 pt-3 border-t border-white/20">
                  <span className="px-3 py-1 rounded-full bg-white/20 text-white text-xs font-extrabold">
                    {myKpiSummary.labelStatus}
                  </span>
                </div>
              </div>

              {/* 3 METRIK RINCIAN */}
              <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. Nilai Berangkat */}
                <div className="bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500">Skor Jam Berangkat</span>
                    <LogIn className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="my-2">
                    <div className="text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                      {myKpiSummary.skorBerangkat} <span className="text-xs text-slate-400 font-normal">/ 100</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Tepat Waktu: <b>{myKpiSummary.totalOnTime}</b> hari ({myKpiSummary.persenOnTime}%)
                    </div>
                  </div>
                  <div className="text-[11px] text-amber-600 dark:text-amber-400">
                    Terlambat: {myKpiSummary.totalTerlambat} hari ({myKpiSummary.totalMenitTerlambat} mnt)
                  </div>
                </div>

                {/* 2. Nilai Pulang */}
                <div className="bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500">Skor Jam Pulang</span>
                    <LogOut className="w-4 h-4 text-primary-500" />
                  </div>
                  <div className="my-2">
                    <div className="text-3xl font-black font-mono text-primary-500">
                      {myKpiSummary.skorPulang} <span className="text-xs text-slate-400 font-normal">/ 100</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Pulang Tepat/Lembur: <b>{myKpiSummary.totalPulangNormal}</b> hari
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Izin Pulang Awal: {myKpiSummary.totalPulangAwalIzin}x | Tanpa Izin: {myKpiSummary.totalPulangAwalTanpaIzin}x
                  </div>
                </div>

                {/* 3. Rekap Kehadiran */}
                <div className="bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500">Tingkat Kehadiran</span>
                    <TrendingUp className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="my-2">
                    <div className="text-3xl font-black font-mono text-blue-600 dark:text-blue-400">
                      {myKpiSummary.persenKehadiran}%
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Hadir: <b>{myKpiSummary.totalHadir}</b> dari {myKpiSummary.totalHariKerja} hari kerja
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Cuti/Izin: {myKpiSummary.totalCutiIzin} hari | Alpha: {myKpiSummary.totalAlpha}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STANDAR PENILAIAN CARD */}
          <div className="bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <Shield className="w-4 h-4 text-primary-500" />
              <span>Standar &amp; Rumus Penilaian KPI Absensi Warehouse</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 space-y-1">
                <div className="font-bold text-slate-800 dark:text-slate-200">1. Kedisiplinan Berangkat (Bobot 45%)</div>
                <p className="text-[11px] text-slate-500">Tepat waktu = 100 Pts. Terlambat 1-15m = 85 Pts, 16-30m = 70 Pts, &gt;30m = 50 Pts.</p>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 space-y-1">
                <div className="font-bold text-slate-800 dark:text-slate-200">2. Kedisiplinan Pulang (Bobot 35%)</div>
                <p className="text-[11px] text-slate-500">Pulang sesuai jam shift = 100 Pts. Izin Pulang Awal (Disetujui Atasan) = 90 Pts. Pulang cepat tanpa izin = 40 Pts.</p>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 space-y-1">
                <div className="font-bold text-slate-800 dark:text-slate-200">3. Kehadiran &amp; Mangkir (Bobot 20%)</div>
                <p className="text-[11px] text-slate-500">Persentase hari masuk kerja dikurangi penalti mangkir (Alpha -8 Pts per hari).</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: PENGAJUAN TUKAR SHIFT ================= */}
      {activeTab === 'tukar_shift' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#131d31] p-5 rounded-3xl border border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ArrowRightLeft className="w-6 h-6 text-indigo-500" />
                <span>Pengajuan Tukar Shift Antar Karyawan</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ajukan pertukaran jadwal shift dengan rekan kerja. Begitu disetujui oleh Manajemen/Superadmin, jadwal shift kedua pihak otomatis tertukar di sistem.
              </p>
            </div>
            <button
              onClick={() => setShowTukarShiftModal(true)}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-indigo-600/20 cursor-pointer transition-colors"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>+ Buat Pengajuan Tukar Shift</span>
            </button>
          </div>

          {/* RIWAYAT PENGAJUAN TUKAR SHIFT */}
          <div className="bg-white dark:bg-[#131d31] rounded-3xl p-5 border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">
              Daftar Pengajuan Tukar Shift Anda
            </h3>

            {tukarShiftList.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs">
                Belum ada riwayat pengajuan tukar shift.
              </div>
            ) : (
              <div className="space-y-3">
                {tukarShiftList.map((ts) => (
                  <div
                    key={ts.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white">
                          {ts.pemohon_nama} ({ts.pemohon_tanggal} - {ts.pemohon_shift_asal})
                        </span>
                        <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-500" />
                        <span className="font-extrabold text-xs text-slate-900 dark:text-white">
                          {ts.target_nama} ({ts.target_tanggal} - {ts.target_shift_asal})
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Alasan: "{ts.alasan}"
                      </p>
                      {ts.catatan && (
                        <p className="text-[11px] text-slate-400">
                          Catatan Persetujuan: {ts.catatan} (oleh: {ts.approved_by || 'Admin'})
                        </p>
                      )}
                    </div>

                    <div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-black inline-flex items-center gap-1 ${ts.status === 'Disetujui'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : ts.status === 'Ditolak'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                      >
                        {ts.status === 'Disetujui' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {ts.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 4: LOG PRESENSI ================= */}
      {activeTab === 'log' && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
          {/* Header & Quick Date Presets */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary-500" />
                <span>Riwayat Log Presensi</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 font-mono">
                  {filteredLogRecords.length}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Periode {logStartDate} s/d {logEndDate} • Total {logRecords.length} rekaman dimuat
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setLogDatePreset('today')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${logStartDate === todayIso && logEndDate === todayIso
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setLogDatePreset('7d')}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                7 Hari
              </button>
              <button
                type="button"
                onClick={() => setLogDatePreset('30d')}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                30 Hari
              </button>
              <button
                type="button"
                onClick={() => setLogDatePreset('this_month')}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                Periode Ini (26–25)
              </button>
              <button
                type="button"
                onClick={loadLogData}
                disabled={loadingLog}
                title="Refresh Data Log Presensi"
                className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer transition"
              >
                <RotateCcw className={`w-4 h-4 ${loadingLog ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              {/* Search Keyword */}
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Cari Nama / NIK / Catatan
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={logSearchQuery}
                    onChange={(e) => {
                      setLogSearchQuery(e.target.value);
                      setLogVisibleCount(100);
                    }}
                    placeholder="Ketik nama karyawan, NIK, shift, status, atau lokasi..."
                    className="w-full pl-8 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  {logSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setLogSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="Bersihkan pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Dari Tanggal */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={logStartDate}
                  onChange={(e) => setLogStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Sampai Tanggal */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={logEndDate}
                  onChange={(e) => setLogEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Filter Karyawan */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Karyawan
                </label>
                <select
                  value={logNikFilter}
                  onChange={(e) => {
                    setLogNikFilter(e.target.value);
                    setLogVisibleCount(100);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 truncate"
                >
                  <option value="ALL">Semua Karyawan</option>
                  {karyawanList.map((k) => (
                    <option key={k.nik} value={k.nik}>
                      {k.nama} ({k.nik})
                    </option>
                  ))}
                </select>
              </div>

              {/* Filter Shift & Status */}
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Shift
                  </label>
                  <select
                    value={logShiftFilter}
                    onChange={(e) => {
                      setLogShiftFilter(e.target.value);
                      setLogVisibleCount(100);
                    }}
                    className="w-full px-2 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">Semua</option>
                    {logShiftOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={logStatusFilter}
                    onChange={(e) => {
                      setLogStatusFilter(e.target.value);
                      setLogVisibleCount(100);
                    }}
                    className="w-full px-2 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">Semua</option>
                    <option value="Hadir">Hadir (Lengkap Masuk & Pulang)</option>
                    <option value="Tepat Waktu">Tepat Waktu</option>
                    <option value="Terlambat">Terlambat</option>
                    <option value="BOLOS_SEMUA">Bolos (Semua Audit Bolos)</option>
                    <option value="BOLOS_TIDAK_PULANG">Bolos (Tidak Absen Pulang)</option>
                    <option value="BOLOS_TIDAK_DATANG">Bolos (Tidak Absen Datang)</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Sakit">Sakit</option>
                    <option value="Alpha">Alpha</option>
                    <option value="Libur">Libur</option>
                  </select>
                </div>
              </div>
            </div>

            {hasActiveLogFilter && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">
                  Menampilkan <b className="text-slate-800 dark:text-white">{filteredLogRecords.length}</b> dari{' '}
                  <b>{logRecords.length}</b> data presensi
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLogSearchQuery('');
                    setLogNikFilter('ALL');
                    setLogShiftFilter('ALL');
                    setLogStatusFilter('ALL');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-bold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Reset Filter</span>
                </button>
              </div>
            )}
          </div>

          {/* MOBILE APP LIST (< md) */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLogRecords.length === 0 && !loadingLog ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Belum ada data log presensi pada filter ini.
              </div>
            ) : (
              filteredLogRecords.slice(0, logVisibleCount).map((r, i) => {
                    const evalRes = evaluatePresensiForAudit(r);
                    const isBolosAudit = evalRes.isBolosTidakAbsenPulang || evalRes.isBolosTidakAbsenDatang;
                    const isTodayActive = evalRes.isTodayInProgress;
                    const displayName =
                      r.nama && r.nama.trim().toLowerCase() !== r.nik.trim().toLowerCase()
                        ? r.nama
                        : getUserPersonName(r.nik, r.nama || r.nik);

                    return (
                      <div
                        key={`m_${r.id || i}`}
                        className={`px-3.5 py-3 space-y-2 ${isBolosAudit ? 'bg-rose-50/35 dark:bg-rose-950/15' : isTodayActive ? 'bg-sky-50/30 dark:bg-sky-950/10' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">{displayName}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                              <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{r.tanggal}</span>
                              <span>·</span>
                              <span className="font-mono">{r.nik}</span>
                              {r.shift && (
                                <>
                                  <span>·</span>
                                  <span>{r.shift}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              isBolosAudit
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                                : isTodayActive
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60'
                                : evalRes.isValidHadir && (r.status === 'Hadir' || r.status === 'Tepat Waktu')
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : evalRes.isValidHadir && r.status === 'Terlambat'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {evalRes.auditStatusLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 text-xs font-mono tabular-nums">
                          <div>
                            <div className="text-[9.5px] font-sans font-bold uppercase text-slate-400">Jam Masuk</div>
                            <div className="mt-0.5 font-bold">
                              {evalRes.hasMasuk ? (
                                <span className="text-emerald-600 dark:text-emerald-400">{r.jam_masuk}</span>
                              ) : isTodayActive ? (
                                <span className="text-[10.5px] font-sans text-sky-600 dark:text-sky-400">Belum Absen</span>
                              ) : evalRes.isBolosTidakAbsenDatang ? (
                                <span className="text-[10.5px] font-sans text-rose-600 dark:text-rose-400">Tidak Absen Datang</span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </div>
                          </div>
                          <div className="border-l border-slate-200/80 dark:border-slate-700/70 pl-2">
                            <div className="text-[9.5px] font-sans font-bold uppercase text-slate-400">Jam Pulang</div>
                            <div className="mt-0.5 font-bold">
                              {evalRes.hasPulang ? (
                                <span className="text-slate-900 dark:text-white">{r.jam_pulang}</span>
                              ) : isTodayActive && evalRes.hasMasuk ? (
                                <span className="text-[10.5px] font-sans text-sky-600 dark:text-sky-400">Belum Pulang (Aktif)</span>
                              ) : evalRes.isBolosTidakAbsenPulang ? (
                                <span className="text-[10.5px] font-sans text-rose-600 dark:text-rose-400">Tidak Absen Pulang</span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </div>
                          </div>
                        </div>

                    {(r.catatan || evalRes.isBolosTidakAbsenPulang || userIsAdmin) && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 min-w-0 truncate">
                          {r.catatan || (evalRes.isBolosTidakAbsenPulang && r.status ? `Log awal: ${r.status} (${r.jam_masuk})` : '')}
                        </div>
                        {userIsAdmin && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditPresensi(r)}
                              disabled={r.id == null}
                              title="Edit Log Presensi"
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-40"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLogPresensi(r)}
                              disabled={r.id == null || deletingPresensiId === r.id}
                              title="Hapus Log Presensi"
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* DESKTOP TABLE (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap text-slate-900 dark:text-white">
              <thead className="bg-slate-50 dark:bg-slate-900/50 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Tanggal</th>
                  <th className="p-3">NIK</th>
                  <th className="p-3">Nama</th>
                  <th className="p-3">Shift</th>
                  <th className="p-3">Jam Masuk</th>
                  <th className="p-3">Jam Pulang</th>
                  <th className="p-3">Status Audit</th>
                  <th className="p-3">Catatan Absensi (Audit)</th>
                  {userIsAdmin && <th className="p-3">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogRecords.slice(0, logVisibleCount).map((r, i) => {
                  const evalRes = evaluatePresensiForAudit(r);
                  const isBolosAudit = evalRes.isBolosTidakAbsenPulang || evalRes.isBolosTidakAbsenDatang;
                  const isTodayActive = evalRes.isTodayInProgress;
                  return (
                    <tr
                      key={r.id || i}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors ${
                        isBolosAudit ? 'bg-rose-50/30 dark:bg-rose-950/10' : isTodayActive ? 'bg-sky-50/25 dark:bg-sky-950/10' : ''
                      }`}
                    >
                      <td className="p-3 font-mono font-bold">{r.tanggal}</td>
                      <td className="p-3 font-mono text-slate-500 dark:text-slate-400">{r.nik}</td>
                      <td className="p-3 font-bold">
                        {r.nama && r.nama.trim().toLowerCase() !== r.nik.trim().toLowerCase()
                          ? r.nama
                          : getUserPersonName(r.nik, r.nama || r.nik)}
                      </td>
                      <td className="p-3">{r.shift}</td>
                      <td className="p-3 font-mono font-bold">
                        {evalRes.hasMasuk ? (
                          <span className="text-emerald-600 dark:text-emerald-400">{r.jam_masuk}</span>
                        ) : isTodayActive ? (
                          <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 text-[10px] font-bold">
                            Belum Absen
                          </span>
                        ) : evalRes.isBolosTidakAbsenDatang ? (
                          <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            Tidak Absen Datang
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-3 font-mono">
                        {evalRes.hasPulang ? (
                          <span className="font-bold">{r.jam_pulang}</span>
                        ) : isTodayActive && evalRes.hasMasuk ? (
                          <span
                            className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 text-[10px] font-bold"
                            title="Shift hari ini masih berjalan — belum dihitung Bolos"
                          >
                            Belum Pulang (Aktif)
                          </span>
                        ) : evalRes.isBolosTidakAbsenPulang ? (
                          <span
                            className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold"
                            title="Karyawan melakukan tap masuk namun tidak melakukan absen pulang -> Ditandai Bolos (Tidak dihitung masuk kerja)"
                          >
                            Tidak Absen Pulang
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col items-start gap-0.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isBolosAudit
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                              : isTodayActive
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60'
                                : evalRes.isValidHadir && (r.status === 'Hadir' || r.status === 'Tepat Waktu')
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : evalRes.isValidHadir && r.status === 'Terlambat'
                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                          >
                            {evalRes.auditStatusLabel}
                          </span>
                          {evalRes.isBolosTidakAbsenPulang && r.status && (
                            <span className="text-[9px] text-slate-400">
                              Log awal: {r.status} (Tap Masuk {r.jam_masuk})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-slate-500 dark:text-slate-400 max-w-xs truncate" title={r.catatan || ''}>
                        {r.catatan || '-'}
                      </td>
                      {userIsAdmin && (
                        <td className="p-3">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditPresensi(r)}
                              disabled={r.id == null}
                              title="Edit Log Presensi"
                              className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40 transition cursor-pointer disabled:opacity-40"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLogPresensi(r)}
                              disabled={r.id == null || deletingPresensiId === r.id}
                              title="Hapus Log Presensi"
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 transition cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredLogRecords.length === 0 && !loadingLog && (
                  <tr>
                    <td colSpan={userIsAdmin ? 9 : 8} className="text-center p-8 text-slate-400">
                      {hasActiveLogFilter
                        ? 'Tidak ada data log presensi yang cocok dengan filter pencarian.'
                        : 'Tidak ada log data presensi pada periode ini.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {filteredLogRecords.length > logVisibleCount && (
              <div className="pt-4 flex items-center justify-between text-xs text-slate-500">
                <span>Menampilkan {logVisibleCount} dari {filteredLogRecords.length} log presensi</span>
                <button
                  type="button"
                  onClick={() => setLogVisibleCount((prev) => prev + 100)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Tampilkan Lebih Banyak (+100)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL 1: IZIN PULANG LEBIH AWAL ================= */}
      {/* MODAL KONFIRMASI PRESENSI PULANG (MENCEGAH KEPENCET TIDAK SENGAJA) */}
      {showConfirmPulangModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                <LogOut className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Konfirmasi Presensi Pulang
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pastikan seluruh pekerjaan gudang hari ini telah selesai.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Nama Karyawan:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{userName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Jam Masuk Hari Ini:</span>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{todayPresensi?.jam_masuk || '--:--'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Jam Pulang Sekarang:</span>
                <span className="font-mono font-extrabold text-primary-600 dark:text-primary-400 text-sm">{getFormatTime()}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Jam Standar Shift:</span>
                <span className="font-mono text-slate-600 dark:text-slate-400">{shiftStandarPulang}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmPulangModal(false)}
                disabled={submitting}
                className="flex-1 py-3 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowConfirmPulangModal(false);
                  await handleAbsenPulang();
                }}
                disabled={submitting}
                className="flex-1 py-3 px-4 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-extrabold text-xs shadow-md shadow-primary-500/25 cursor-pointer transition-all flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>{submitting ? 'Menyimpan...' : 'Ya, Presensi Pulang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showIzinPulangModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500 font-black">
                  <Zap className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                  Izin Pulang Lebih Awal
                </h3>
              </div>
              <button
                onClick={() => setShowIzinPulangModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitIzinPulang} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Jam Pulang yang Diinginkan
                </label>
                <input
                  type="time"
                  required
                  value={izinPulangJam}
                  onChange={(e) => setIzinPulangJam(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Jam pulang normal shift Anda: <b>{shiftStandarPulang}</b>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Alasan Pulang Lebih Awal
                </label>
                <textarea
                  required
                  rows={3}
                  value={izinPulangAlasan}
                  onChange={(e) => setIzinPulangAlasan(e.target.value)}
                  placeholder="Contoh: Sakit mendadak / ada keperluan keluarga darurat / dsb"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                ></textarea>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIzinPulangModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingIzinPulang}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 disabled:opacity-50"
                >
                  {submittingIzinPulang ? 'Mengirim...' : 'Kirim Pengajuan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: PENGAJUAN TUKAR SHIFT ================= */}
      {showTukarShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-500 font-black">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                    Formulir Tukar Shift
                  </h3>
                  <p className="text-[11px] text-slate-400">Shift PIC otomatis tertukar saat disetujui Atasan</p>
                </div>
              </div>
              <button
                onClick={() => setShowTukarShiftModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitTukarShift} className="space-y-3.5">
              {/* SHIFT SAYA */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 space-y-2">
                <span className="text-xs font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
                  1. Jadwal Shift Anda Yang Mau Ditukar
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Tanggal Shift Anda</label>
                    <input
                      type="date"
                      required
                      value={tsMyTanggal}
                      onChange={(e) => setTsMyTanggal(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Shift Anda</label>
                    <select
                      value={tsMyShift}
                      onChange={(e) => setTsMyShift(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value="Shift 1">Shift 1 (08:00 - 17:00)</option>
                      <option value="Shift 2">Shift 2 (09:00 - 18:00)</option>
                      <option value="Shift 3a">Shift 3a (12:00 - 21:00)</option>
                      <option value="Shift 3b">Shift 3b (11:00 - 20:00)</option>
                      <option value="Libur">Libur (Off)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* SHIFT REKAN KERJA */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 space-y-2">
                <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                  2. Ditukar Dengan Rekan Kerja &amp; Shift
                </span>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Pilih Rekan Kerja</label>
                  <select
                    required
                    value={tsTargetNik}
                    onChange={(e) => setTsTargetNik(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="">-- Pilih Rekan Karyawan --</option>
                    {karyawanList
                      .filter((k) => k.nik !== userNik)
                      .map((k) => (
                        <option key={k.nik} value={k.nik}>
                          {k.nama} ({k.nik} - {k.divisi || 'Staff'})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Tanggal Shift Rekan</label>
                    <input
                      type="date"
                      required
                      value={tsTargetTanggal}
                      onChange={(e) => setTsTargetTanggal(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Shift Rekan Yang Diambil</label>
                    <select
                      value={tsTargetShift}
                      onChange={(e) => setTsTargetShift(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value="Shift 1">Shift 1 (08:00 - 17:00)</option>
                      <option value="Shift 2">Shift 2 (09:00 - 18:00)</option>
                      <option value="Shift 3a">Shift 3a (12:00 - 21:00)</option>
                      <option value="Shift 3b">Shift 3b (11:00 - 20:00)</option>
                      <option value="Libur">Libur (Off)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Alasan Tukar Shift
                </label>
                <textarea
                  required
                  rows={2}
                  value={tsAlasan}
                  onChange={(e) => setTsAlasan(e.target.value)}
                  placeholder="Contoh: Ada acara keluarga penting / kuliah / urusan pribadi"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                ></textarea>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTukarShiftModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingTukarShift}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 disabled:opacity-50"
                >
                  {submittingTukarShift ? 'Mengirim...' : 'Kirim Pengajuan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL INTERACTIVE GOOGLE MAPS PICKER ================= */}
      {mapPickerTargetIndex !== null && editingLocConfig.locations[mapPickerTargetIndex] && (
        <LocationMapPickerModal
          isOpen={true}
          initialLat={editingLocConfig.locations[mapPickerTargetIndex].latitude}
          initialLng={editingLocConfig.locations[mapPickerTargetIndex].longitude}
          initialRadius={editingLocConfig.locations[mapPickerTargetIndex].radiusMeters}
          locationName={editingLocConfig.locations[mapPickerTargetIndex].name}
          onSave={(lat, lng) => {
            setEditingLocConfig((prev) => {
              const copy = [...prev.locations];
              if (copy[mapPickerTargetIndex]) {
                copy[mapPickerTargetIndex] = {
                  ...copy[mapPickerTargetIndex],
                  latitude: lat,
                  longitude: lng,
                };
              }
              return { ...prev, locations: copy };
            });
            playSuccessBeep();
            onShowToast(`Koordinat ${editingLocConfig.locations[mapPickerTargetIndex].name} berhasil diperbarui dari peta! (${lat}, ${lng})`, 'success');
          }}
          onClose={() => setMapPickerTargetIndex(null)}
        />
      )}

      {/* ================= TAB 5: SLIP GAJI SAYA (HANYA TAMPIL JIKA HR SUDAH PUBLISH, TIDAK DAPAT DICETAK KARYAWAN) ================= */}
      {activeTab === 'slip_gaji' && canViewPresensi && (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4 print:hidden select-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Slip Gaji Saya</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Hanya menampilkan periode gaji yang telah dipublikasikan HR (tampilan lihat saja, tidak dapat dicetak).
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {publishedPeriods.length > 0 && (
                <select
                  value={selectedSlipMonth}
                  onChange={(e) => handleSelectEmployeeSlipMonth(e.target.value)}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white"
                >
                  {publishedPeriods.map((p) => (
                    <option key={p.monthKey} value={p.monthKey}>
                      {p.label} ({p.rangeLabel})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => loadMyPublishedPayslips(true)}
                disabled={loadingMyPayslip}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMyPayslip ? 'animate-spin' : ''}`} />
                <span>Segarkan</span>
              </button>
            </div>
          </div>

          {loadingMyPayslip ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Memeriksa slip gaji terpublikasi...
            </div>
          ) : !myPublishedPayslip ? (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                Belum Ada Slip Gaji yang Dipublish
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Slip gaji periode berjalan belum dipublikasikan oleh HR / Admin. Setelah HR menekan tombol <b>Publish Slip Gaji</b>, rincian gaji Anda akan otomatis tampil di halaman ini.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Banner Profil & Periode */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">
                    {myPublishedPayslip.nama}{' '}
                    <span className="font-mono text-xs text-slate-500">({myPublishedPayslip.nik})</span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {myPublishedPayslip.divisi} · {myPublishedPayslip.jabatan} · Periode{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{myPublishedPayslip.payrollPeriodLabel}</strong> ({myPublishedPayslip.rangeLabel})
                  </div>
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-xl font-semibold">
                  Dipublish oleh {myPublishedPayslip.publishedBy} · {new Date(myPublishedPayslip.publishedAt).toLocaleDateString('id-ID')}
                </div>
              </div>

              {myPublishedPayslip.isProrataKaryawanBaru && (
                <div className="p-3 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 text-[11px] text-indigo-900 dark:text-indigo-200 space-y-1">
                  <div className="font-extrabold">
                    Karyawan Baru · Perhitungan Prorata (Tanggal Bergabung: {myPublishedPayslip.tglBergabung || '-'})
                  </div>
                  <p>
                    Tanggal <strong>{myPublishedPayslip.praJoinLabel || `${myPublishedPayslip.totalHariBelumBergabung || 0} hari`}</strong> berstatus{' '}
                    <span className="font-bold underline decoration-indigo-400">Belum Bergabung (Pra-Join)</span> — tidak dihitung Bolos &amp; tidak memotong KPI.
                    Gaji Pokok &amp; Tunjangan diprorata{' '}
                    <strong>
                      {myPublishedPayslip.totalJadwalKerja}/
                      {myPublishedPayslip.totalHariKerjaPeriodePenuh || myPublishedPayslip.totalJadwalKerja} hari kerja aktif
                    </strong>.
                  </p>
                </div>
              )}

              {/* Ringkasan Kehadiran */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">Dibayar / Jadwal</div>
                  <div className="text-sm font-black font-mono text-emerald-600 dark:text-emerald-400">
                    {myPublishedPayslip.totalHariDibayar}/{myPublishedPayslip.totalJadwalKerja}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">Tak Absen Pulang</div>
                  <div className="text-sm font-black font-mono text-amber-600 dark:text-amber-400">
                    {myPublishedPayslip.totalTidakAbsenPulang}x
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">Cuti/Izin/Sakit</div>
                  <div className="text-sm font-black font-mono text-teal-600 dark:text-teal-400">
                    {myPublishedPayslip.totalHariCutiIzinSakit}h
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">Tak Hadir</div>
                  <div className="text-sm font-black font-mono text-rose-600 dark:text-rose-400">
                    {myPublishedPayslip.totalTidakHadirTanpaAbsen}h
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 col-span-2 sm:col-span-1">
                  <div className="text-[10px] text-slate-400 font-bold">Telat (Akumulasi)</div>
                  <div className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400">
                    {myPublishedPayslip.totalMenitTerlambat}m
                  </div>
                </div>
              </div>

              {/* Pendapatan vs Potongan */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Pendapatan
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Gaji Pokok
                      {myPublishedPayslip.isProrataKaryawanBaru && (
                        <span className="ml-1 text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          (Prorata {myPublishedPayslip.totalJadwalKerja}/{myPublishedPayslip.totalHariKerjaPeriodePenuh || myPublishedPayslip.totalJadwalKerja}h)
                        </span>
                      )}
                    </span>
                    <span className="font-mono font-bold shrink-0">Rp {myPublishedPayslip.gajiPokok.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Tunjangan
                      {myPublishedPayslip.isProrataKaryawanBaru && (myPublishedPayslip.tunjanganBulanan || 0) > 0 && (
                        <span className="ml-1 text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          (Prorata)
                        </span>
                      )}
                    </span>
                    <span className="font-mono font-bold shrink-0">Rp {myPublishedPayslip.tunjangan.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">
                      Upah Lembur ACC ({myPublishedPayslip.totalJamLembur} Jam)
                    </span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      +Rp {myPublishedPayslip.uangLembur.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between font-black">
                    <span>Total Pendapatan Kotor</span>
                    <span className="font-mono">Rp {myPublishedPayslip.totalPendapatanKotor.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Potongan
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Denda Tak Absen Pulang ({myPublishedPayslip.totalTidakAbsenPulang}x)
                    </span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      -Rp {myPublishedPayslip.potonganTidakAbsenPulang.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Tidak Hadir Tanpa Absen ({myPublishedPayslip.totalTidakHadirTanpaAbsen}/26 × Gaji Pokok)
                    </span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      -Rp {myPublishedPayslip.potonganTidakHadir.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Cuti / Izin / Sakit Unpaid ({myPublishedPayslip.totalHariCutiIzinSakit}/26 × Gaji Pokok)
                    </span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      -Rp {myPublishedPayslip.potonganCutiIzinSakit.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Telat &gt;{myPublishedPayslip.toleransiTerlambatMenit} mnt ({myPublishedPayslip.totalHariTerlambatDipotong} hari)
                    </span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      -Rp {myPublishedPayslip.potonganTerlambat.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Potongan Kasbon</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      -Rp {myPublishedPayslip.potonganKasbon.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between font-black text-rose-600 dark:text-rose-400">
                    <span>Total Potongan</span>
                    <span className="font-mono">-Rp {myPublishedPayslip.totalPotongan.toLocaleString('id-ID')}</span>
                  </div>
                </div>
              </div>

              {/* Take Home Pay */}
              <div className="p-4 rounded-2xl bg-indigo-600 text-white flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100">
                    Gaji Bersih Diterima (Take-Home Pay)
                  </div>
                  <div className="text-xs text-indigo-100">
                    Periode {myPublishedPayslip.payrollPeriodLabel} ({myPublishedPayslip.rangeLabel})
                  </div>
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono tabular-nums">
                  Rp {myPublishedPayslip.gajiBersih.toLocaleString('id-ID')}
                </div>
              </div>

              {/* Rincian Ketidakhadiran & Keterlambatan */}
              {myPublishedPayslip.detailTidakHadirItems.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Rincian Tanggal Ketidakhadiran &amp; Tak Absen Pulang
                  </div>
                  <div className="space-y-1.5">
                    {myPublishedPayslip.detailTidakHadirItems.map((it) => (
                      <div key={`${it.tanggal}_${it.tipe}`} className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-slate-800 last:border-b-0">
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{it.tanggal}</span>{' '}
                          <span className="font-bold text-slate-700 dark:text-slate-300">· {it.statusLabel}</span>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{it.alasan}</div>
                        </div>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                          {it.potonganNominal > 0 ? `-Rp ${it.potonganNominal.toLocaleString('id-ID')}` : 'Rp 0'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {myPublishedPayslip.detailTerlambatItems.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Rincian Keterlambatan (Toleransi {myPublishedPayslip.toleransiTerlambatMenit} mnt/bln)
                  </div>
                  <div className="space-y-1">
                    {myPublishedPayslip.detailTerlambatItems.map((lt) => (
                      <div key={lt.tanggal} className="flex items-center justify-between gap-2 text-[11px]">
                        <span>
                          <strong className="font-mono">{lt.tanggal}</strong> · Masuk {lt.jamMasuk} (+{lt.menitTerlambat}m, akum {lt.akumulasiMenit}m)
                        </span>
                        <span className={`font-mono font-bold ${lt.melewatiToleransi ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {lt.melewatiToleransi ? `-Rp ${lt.potonganNominal.toLocaleString('id-ID')}` : 'Toleransi'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= MODAL ATUR MULTI-TITIK LOKASI GEOFENCING (ADMIN) ================= */}
      {showLocationSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#131d31] rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-primary-500/10 flex items-center justify-center text-primary-500">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Pengaturan Titik Lokasi Presensi (Geofencing)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bisa atur lebih dari 1 lokasi kerja (Gudang, Toko, Kantor Pusat) & tentukan hak akses staf
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLocationSettingsModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveLocationSettings} className="space-y-4 pt-4 overflow-y-auto flex-1 pr-1">
              {/* Master Toggle */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs font-black text-slate-800 dark:text-white">
                    Aktifkan Validasi Lokasi GPS (Geofencing)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Jika aktif, karyawan di luar radius titik lokasi yang ditentukan tidak dapat melakukan presensi
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingLocConfig.enabled}
                    onChange={(e) =>
                      setEditingLocConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-500"></div>
                </label>
              </div>

              {/* DAFTAR KARTU LOKASI */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Daftar Titik Lokasi Kerja ({editingLocConfig.locations?.length || 0})
                  </label>
                  <button
                    type="button"
                    onClick={handleAddNewLocationItem}
                    className="px-2.5 py-1 rounded-xl bg-primary-50 hover:bg-primary-100 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300 border border-primary-200 dark:border-primary-800 text-xs font-extrabold flex items-center gap-1 cursor-pointer transition shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Tambah Lokasi Baru</span>
                  </button>
                </div>

                {(editingLocConfig.locations || []).map((loc, idx) => {
                  const isSpecific = loc.accessMode === "specific";
                  const currentSelectedNiks = Array.isArray(loc.allowedNikList)
                    ? loc.allowedNikList.filter((n) => n !== "*")
                    : [];

                  return (
                    <div
                      key={loc.id || idx}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3 relative"
                    >
                      {/* Baris Atas: Nama Lokasi & Tombol Hapus */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1">
                          <span className="w-6 h-6 rounded-lg bg-primary-500/10 text-primary-600 dark:text-primary-400 font-black text-xs flex items-center justify-center shrink-0">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            required
                            value={loc.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditingLocConfig((prev) => {
                                const copy = [...prev.locations];
                                copy[idx] = { ...copy[idx], name: val };
                                return { ...prev, locations: copy };
                              });
                            }}
                            placeholder="Contoh: Gudang Utama / Kantor Pusat"
                            className="font-black text-xs text-slate-900 dark:text-white bg-transparent border-b border-dashed border-slate-300 dark:border-slate-700 px-1 py-0.5 focus:outline-none focus:border-primary-500 w-full max-w-xs"
                          />
                        </div>

                        {(editingLocConfig.locations?.length || 0) > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLocationItem(idx)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer"
                            title="Hapus titik lokasi ini"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Tautan Gedung Kerja (Opsional: Validasi GPS otomatis ikut jadwal shift) */}
                      <div className="pt-1">
                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
                          Tautkan ke Gedung Kerja (Opsional — Ikut Jadwal Shift)
                        </label>
                        <select
                          value={loc.warehouseId || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditingLocConfig((prev) => {
                              const copy = [...prev.locations];
                              copy[idx] = { ...copy[idx], warehouseId: val || undefined };
                              return { ...prev, locations: copy };
                            });
                          }}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                        >
                          <option value="">Manual (Pakai aturan Semua / NIK tertentu)</option>
                          {WORK_BUILDING_OPTIONS.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.label}
                            </option>
                          ))}
                        </select>
                        {loc.warehouseId && (
                          <p className="text-[10px] text-teal-700 dark:text-teal-300 mt-1">
                            Karyawan dengan jadwal shift di <b>{getBuildingShortLabel(loc.warehouseId)}</b> otomatis diizinkan absen di titik ini.
                          </p>
                        )}
                      </div>

                      {/* Koordinat Latitude & Longitude */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
                            Latitude
                          </label>
                          <NumberInput
                            step="any"
                            allowDecimal
                            allowNegative
                            required
                            value={loc.latitude}
                            onValueChange={(val) => {
                              setEditingLocConfig((prev) => {
                                const copy = [...prev.locations];
                                copy[idx] = { ...copy[idx], latitude: val };
                                return { ...prev, locations: copy };
                              });
                            }}
                            placeholder="-6.175392"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
                            Longitude
                          </label>
                          <NumberInput
                            step="any"
                            allowDecimal
                            allowNegative
                            required
                            value={loc.longitude}
                            onValueChange={(val) => {
                              setEditingLocConfig((prev) => {
                                const copy = [...prev.locations];
                                copy[idx] = { ...copy[idx], longitude: val };
                                return { ...prev, locations: copy };
                              });
                            }}
                            placeholder="106.827153"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      {/* Tombol Ambil Koordinat & Maps */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCaptureAndSaveDirectly(idx)}
                            disabled={capturingAdminGps}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            title="Ambil titik GPS Anda saat ini dan LANGSUNG SIMPAN ke Cloud tanpa perlu scroll ke bawah"
                          >
                            <Save className={`w-3.5 h-3.5 ${capturingAdminGps ? "animate-spin" : ""}`} />
                            <span>{capturingAdminGps ? "Menyimpan..." : "💾 Ambil & Simpan Langsung"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCaptureAdminLocationForIndex(idx)}
                            disabled={capturingAdminGps}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            title="Ambil titik GPS ke form untuk diedit terlebih dahulu"
                          >
                            <LocateFixed className="w-3.5 h-3.5" />
                            <span>Ambil ke Form</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setMapPickerTargetIndex(idx)}
                            className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-black border border-amber-500/30 transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                            title="Buka peta Google Maps interaktif dan klik/geser pin untuk memilih titik ini"
                          >
                            <MapPin className="w-3.5 h-3.5 text-amber-500" />
                            <span>🗺️ Pilih dari Peta</span>
                          </button>

                          <a
                            href={`https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Lihat Maps</span>
                          </a>
                        </div>
                      </div>

                      {/* Radius Toleransi (Meter) */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                            Toleransi Radius: <b>{loc.radiusMeters} meter</b>
                          </label>
                          <div className="flex items-center gap-1">
                            {[15, 25, 50, 75, 100, 150, 200].map((rVal) => (
                              <button
                                key={rVal}
                                type="button"
                                onClick={() => {
                                  setEditingLocConfig((prev) => {
                                    const copy = [...prev.locations];
                                    copy[idx] = { ...copy[idx], radiusMeters: rVal };
                                    return { ...prev, locations: copy };
                                  });
                                }}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${loc.radiusMeters === rVal
                                  ? "bg-primary-500 text-white"
                                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                                  }`}
                              >
                                {rVal}m
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Hak Akses Karyawan (Semua vs Karyawan Tertentu) */}
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                            Hak Akses Presensi di Titik Ini
                          </label>
                          {isSpecific && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                              {currentSelectedNiks.length} Karyawan Dipilih
                            </span>
                          )}
                        </div>

                        {/* Dua Tombol Tab Pilihan Hak Akses */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLocConfig((prev) => {
                                const copy = [...prev.locations];
                                copy[idx] = {
                                  ...copy[idx],
                                  accessMode: "all",
                                  allowedNikList: ["*"],
                                };
                                return { ...prev, locations: copy };
                              });
                            }}
                            className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border ${!isSpecific
                              ? "bg-primary-500 text-white border-primary-500 shadow-sm shadow-primary-500/25"
                              : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                              }`}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Semua Karyawan (Umum)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingLocConfig((prev) => {
                                const copy = [...prev.locations];
                                copy[idx] = {
                                  ...copy[idx],
                                  accessMode: "specific",
                                  allowedNikList: currentSelectedNiks,
                                };
                                return { ...prev, locations: copy };
                              });
                            }}
                            className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border ${isSpecific
                              ? "bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/25"
                              : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                              }`}
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Karyawan Tertentu Saja</span>
                          </button>
                        </div>

                        {/* Panel Checklist Karyawan Tertentu */}
                        {isSpecific && (
                          <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/50 space-y-2 animate-in fade-in duration-150">
                            {/* Header Panel */}
                            <div className="flex items-center justify-between text-[11px] pb-1 border-b border-slate-100 dark:border-slate-800">
                              <span className="font-extrabold text-slate-700 dark:text-slate-300">
                                Centang staf yang boleh absen di {loc.name}:
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLocConfig((prev) => {
                                      const copy = [...prev.locations];
                                      copy[idx] = {
                                        ...copy[idx],
                                        accessMode: "specific",
                                        allowedNikList: karyawanList.map((k) => k.nik),
                                      };
                                      return { ...prev, locations: copy };
                                    });
                                  }}
                                  className="text-primary-600 dark:text-primary-400 hover:underline font-bold text-[11px] cursor-pointer"
                                >
                                  Pilih Semua
                                </button>
                                <span className="text-slate-300 dark:text-slate-700">•</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLocConfig((prev) => {
                                      const copy = [...prev.locations];
                                      copy[idx] = {
                                        ...copy[idx],
                                        accessMode: "specific",
                                        allowedNikList: [],
                                      };
                                      return { ...prev, locations: copy };
                                    });
                                  }}
                                  className="text-rose-500 hover:underline font-bold text-[11px] cursor-pointer"
                                >
                                  Kosongkan
                                </button>
                              </div>
                            </div>

                            {/* Daftar Karyawan dengan Checklist */}
                            {karyawanList.length === 0 ? (
                              <div className="py-4 text-center text-xs text-slate-400">
                                Sedang memuat data karyawan atau belum ada staf terdaftar di Master Karyawan.
                              </div>
                            ) : (
                              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                                {karyawanList.map((k) => {
                                  const isChecked = currentSelectedNiks.includes(k.nik);
                                  return (
                                    <label
                                      key={k.nik}
                                      className={`flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl cursor-pointer transition border ${isChecked
                                        ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/60"
                                        : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/60 dark:border-slate-700/60 hover:bg-slate-100"
                                        }`}
                                    >
                                      <div className="flex items-center gap-2.5">
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={(e) => {
                                            const checked = e.target.checked;
                                            setEditingLocConfig((prev) => {
                                              const copy = [...prev.locations];
                                              const cur = (copy[idx].allowedNikList || []).filter((n) => n !== "*");
                                              const updated = checked
                                                ? [...cur, k.nik]
                                                : cur.filter((n) => n !== k.nik);
                                              copy[idx] = {
                                                ...copy[idx],
                                                accessMode: "specific",
                                                allowedNikList: updated,
                                              };
                                              return { ...prev, locations: copy };
                                            });
                                          }}
                                          className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 cursor-pointer"
                                        />
                                        <div>
                                          <div className="font-black text-slate-800 dark:text-slate-100">
                                            {k.nama}
                                          </div>
                                          <div className="text-[10px] text-slate-400 font-mono">
                                            NIK: {k.nik}
                                          </div>
                                        </div>
                                      </div>
                                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                        {k.divisi || "Warehouse"}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}

                            {currentSelectedNiks.length === 0 && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-2 rounded-xl border border-amber-200 dark:border-amber-800/40 font-medium">
                                ⚠️ Belum ada karyawan yang dicentang. Silakan centang minimal 1 karyawan agar dapat absen di titik ini.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {/* Edukasi & Rekomendasi */}
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                💡 <b>Multi-Lokasi Presensi:</b> Karyawan yang diberi akses ke 2 titik lokasi (misal: <i>Gudang Utama</i> dan <i>Kantor Pusat</i>) dapat absen di lokasi mana pun saat mereka tiba di tempat kerja tersebut. Sistem secara otomatis mendeteksi lokasi terdekat dan mencatat nama titik lokasi tersebut pada riwayat absensi.
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLocationSettingsModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-bold text-xs shadow-md shadow-primary-500/20 transition cursor-pointer"
                >
                  Simpan Semua Titik Lokasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL EDIT LOG PRESENSI (ADMIN) ================= */}
      {editingPresensi && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveEditPresensi}
            className="bg-white dark:bg-[#131d31] rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                    Edit Log Presensi
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {editingPresensi.nama || editingPresensi.nik}
                    </span>{' '}
                    • <span className="font-mono">{editingPresensi.nik}</span> •{' '}
                    <span className="font-mono">{editingPresensi.tanggal}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingEditPresensi && setEditingPresensi(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    Shift
                  </label>
                  <select
                    value={editingPresensi.shift || 'Shift 1'}
                    onChange={(e) =>
                      setEditingPresensi({ ...editingPresensi, shift: e.target.value })
                    }
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {editShiftOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    Status Kehadiran
                  </label>
                  <select
                    value={editingPresensi.status || 'Hadir'}
                    onChange={(e) =>
                      setEditingPresensi({ ...editingPresensi, status: e.target.value })
                    }
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {editStatusOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-600 dark:text-slate-300 font-bold">
                      Jam Masuk
                    </label>
                    {editingPresensi.jam_masuk && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPresensi({ ...editingPresensi, jam_masuk: '' })
                        }
                        className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <input
                    type="time"
                    step="1"
                    value={editingPresensi.jam_masuk || ''}
                    onChange={(e) =>
                      setEditingPresensi({
                        ...editingPresensi,
                        jam_masuk: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-600 dark:text-slate-300 font-bold">
                      Jam Pulang
                    </label>
                    {editingPresensi.jam_pulang && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPresensi({ ...editingPresensi, jam_pulang: '' })
                        }
                        className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <input
                    type="time"
                    step="1"
                    value={editingPresensi.jam_pulang || ''}
                    onChange={(e) =>
                      setEditingPresensi({
                        ...editingPresensi,
                        jam_pulang: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {editingPresensi.jam_masuk && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Perbarui status telat otomatis sesuai jadwal shift &amp; toleransi 15 mnt?
                  </span>
                  <button
                    type="button"
                    onClick={handleRecalcEditStatus}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[11px] hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer shrink-0"
                  >
                    Hitung Status Telat
                  </button>
                </div>
              )}

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                  Catatan
                </label>
                <textarea
                  value={editingPresensi.catatan || ''}
                  onChange={(e) =>
                    setEditingPresensi({ ...editingPresensi, catatan: e.target.value })
                  }
                  placeholder="Kosongkan jika tidak ada catatan..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingPresensi(null)}
                disabled={savingEditPresensi}
                className="px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEditPresensi}
                className="flex items-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingEditPresensi ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};