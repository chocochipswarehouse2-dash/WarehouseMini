import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  Calendar,
  Search,
  Users,
  Filter,
  RotateCcw,
  Plus,
  Edit2,
  Trash2,
  Download,
  Upload,
  LayoutGrid,
  Table as TableIcon,
  CalendarDays,
  Clock,
  CheckCircle2,
  AlertTriangle,
  X,
  FileSpreadsheet,
  Check,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  FileDown,
  Shield,
  Lock,
  ChevronDown,
  Sparkles,
  ArrowRight,
  ListFilter,
  CheckSquare,
  Square,
  Layers,
  ClipboardCheck,
} from 'lucide-react';
import { UserSession, RosterShiftRecord, KaryawanRecord, MasterShiftRecord, PerijinanCutiRecord, PresensiRecord } from '../../types';
import { canManageRosterShift, hasPermission, isSuperadmin } from '../../services/permissions';
import {
  WORK_BUILDING_OPTIONS,
  getBuildingShortLabel,
  getBuildingBadgeClass,
} from '../../utils/hrLocationUtils';
import {
  fetchRosterShiftList,
  fetchKaryawanDirectory,
  saveRosterShift,
  batchSaveRosterShifts,
  deleteRosterShift,
  fetchMasterShiftList,
  fetchCutiRecords,
  fetchPresensiRange,
  submitPresensiRecord,
  updatePresensiRecord,
  deletePresensiRecord,
} from '../../services/supabase';

interface RosterShiftViewProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

type ViewMode = 'monthly' | 'weekly' | 'table' | 'cards';
type RosterMode = 'jadwal' | 'absensi';
type AttendanceCellCode =
  | 'PRA_JOIN'
  | 'TEPAT_WAKTU'
  | 'TERLAMBAT'
  | 'TAK_PULANG'
  | 'CUTI'
  | 'SAKIT'
  | 'IZIN'
  | 'BOLOS'
  | 'LIBUR'
  | 'MASUK'
  | 'BELUM';

interface AttendanceCellInfo {
  code: AttendanceCellCode;
  shortCode: string;
  label: string;
  badgeBg: string;
  badgeText: string;
  lateMins: number;
  jamMasuk: string;
  jamPulang: string;
  rosterShift: string;
  presensiRec?: PresensiRecord;
  tooltip: string;
}

interface ShiftPreset {
  masuk: string;
  pulang: string;
  color: string;
  label: string;
  badgeBg: string;
  badgeText: string;
}

const DEFAULT_SHIFTS: Record<string, ShiftPreset> = {
  'Shift 1': {
    masuk: '08:00',
    pulang: '17:00',
    color: 'blue',
    label: 'Shift 1 (08:00 - 17:00)',
    badgeBg: 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800',
    badgeText: 'text-blue-700 dark:text-blue-300',
  },
  'Shift 2': {
    masuk: '09:00',
    pulang: '18:00',
    color: 'indigo',
    label: 'Shift 2 (09:00 - 18:00)',
    badgeBg: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800',
    badgeText: 'text-indigo-700 dark:text-indigo-300',
  },
  'Shift 3a': {
    masuk: '12:00',
    pulang: '21:00',
    color: 'purple',
    label: 'Shift 3a (12:00 - 21:00)',
    badgeBg: 'bg-purple-50 dark:bg-purple-950/60 border-purple-200 dark:border-purple-800',
    badgeText: 'text-purple-700 dark:text-purple-300',
  },
  'Shift 3b': {
    masuk: '11:00',
    pulang: '20:00',
    color: 'teal',
    label: 'Shift 3b (11:00 - 20:00)',
    badgeBg: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800',
    badgeText: 'text-teal-700 dark:text-teal-300',
  },
  'Libur': {
    masuk: '',
    pulang: '',
    color: 'rose',
    label: 'Libur (Off)',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
    badgeText: 'text-rose-700 dark:text-rose-300',
  },
  'Cuti': {
    masuk: '',
    pulang: '',
    color: 'amber',
    label: 'Cuti Tahunan',
    badgeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
    badgeText: 'text-amber-700 dark:text-amber-300',
  },
  'Sakit': {
    masuk: '',
    pulang: '',
    color: 'rose',
    label: 'Izin Sakit',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
    badgeText: 'text-rose-700 dark:text-rose-300',
  },
  'Izin': {
    masuk: '',
    pulang: '',
    color: 'teal',
    label: 'Izin / Sakit',
    badgeBg: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800',
    badgeText: 'text-teal-700 dark:text-teal-300',
  },
  'Bolos': {
    masuk: '',
    pulang: '',
    color: 'red',
    label: 'Bolos (Tanpa Absen Datang/Pulang)',
    badgeBg: 'bg-red-100 dark:bg-red-950/80 border-red-400 dark:border-red-700 ring-1 ring-red-400/40',
    badgeText: 'text-red-800 dark:text-red-200',
  },
};

export const RosterShiftView: React.FC<RosterShiftViewProps> = ({ session, onShowToast }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [rosterList, setRosterList] = useState<RosterShiftRecord[]>([]);
  const [presensiList, setPresensiList] = useState<PresensiRecord[]>([]);
  const [karyawanList, setKaryawanList] = useState<KaryawanRecord[]>([]);
  const [masterShifts, setMasterShifts] = useState<MasterShiftRecord[]>([]);
  const [cutiList, setCutiList] = useState<PerijinanCutiRecord[]>([]);

  // 2-Mode Separation: 'jadwal' (Jadwal Shift murni) vs 'absensi' (Hasil Absensi: Tepat Waktu, Telat, Cuti, Bolos, dll)
  const [rosterMode, setRosterMode] = useState<RosterMode>('jadwal');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<string>('ALL');

  // Edit Hasil Absensi Modal (Hanya menulis ke tabel presensi, tidak mengubah roster_shift)
  const [isAbsensiModalOpen, setIsAbsensiModalOpen] = useState<boolean>(false);
  const [editingAbsensi, setEditingAbsensi] = useState<{
    nik: string;
    nama: string;
    tanggal: string;
    presensiId?: string | number;
    rosterShift: string;
    rosterJamMasuk: string;
    rosterJamPulang: string;
    status: 'Hadir' | 'Terlambat' | 'TakPulang' | 'Sakit' | 'Izin' | 'Cuti' | 'Alpha' | 'Libur';
    jam_masuk: string;
    jam_pulang: string;
    catatan: string;
  } | null>(null);
  const [savingAbsensi, setSavingAbsensi] = useState<boolean>(false);

  // Access check: Pengaturan/Edit/Hapus Shift untuk Admin, Superadmin, Manager, HR, atau izin `menu_hr_roster_manage`
  const userIsAdmin = useMemo(() => {
    if (!session) return false;
    return canManageRosterShift(session);
  }, [session]);

  // View & Filter States (Default to 'monthly' matrix so Admin can immediately manage a full month for all employees)
  const [viewMode, setViewMode] = useState<ViewMode>('monthly');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedShift, setSelectedShift] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });

  // Monthly Matrix View State (YYYY-MM)
  const [selectedMonthYear, setSelectedMonthYear] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // Interactive Matrix Brush & Staging Drafts (Zero-Modal Fast Editing for 1 Month x Many Employees)
  const [activeBrushShift, setActiveBrushShift] = useState<string>('Shift 1'); // 'Shift 1' | 'Shift 2' | 'Shift 3' | 'Shift 3a' | 'Shift 3b' | 'Libur' | 'Cuti' | 'Izin' | 'MODAL'
  const [activeBrushWarehouseId, setActiveBrushWarehouseId] = useState<string>(''); // '' = ikuti gedung default karyawan
  const [isMousePainting, setIsMousePainting] = useState<boolean>(false);
  const [matrixDrafts, setMatrixDrafts] = useState<Record<string, { nik: string; tanggal: string; shift: string; keterangan?: string; warehouse_id?: string | null }>>({});
  const [selectedMatrixNiks, setSelectedMatrixNiks] = useState<string[]>([]);
  const [bulkMonthShiftPattern, setBulkMonthShiftPattern] = useState<string>('Shift 1'); // 'Shift 1' | 'Shift 2' | 'Shift 3' | 'Shift 3a' | 'Shift 3b' | 'ROTASI_MINGGUAN' | 'SPLIT_TIM_1_2'
  const [bulkMonthOffRule, setBulkMonthOffRule] = useState<string>('OFF_0'); // Default Pola Reguler: Libur Hari Minggu ('OFF_0')
  const [employeeOffDayPref, setEmployeeOffDayPref] = useState<Record<string, string>>({});
  const [isSavingMatrixDrafts, setIsSavingMatrixDrafts] = useState<boolean>(false);
  const [monthlyDisplayStyle, setMonthlyDisplayStyle] = useState<'grid' | 'staff_calendar'>('grid');
  const [monthlyDayRangeFilter, setMonthlyDayRangeFilter] = useState<'ALL' | 'W1' | 'W2' | 'W3' | 'W4'>('ALL');
  const [isMobileGeneratorOpen, setIsMobileGeneratorOpen] = useState<boolean>(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState<boolean>(false);
  const lastPaintedByPointerRef = useRef<boolean>(false);

  // Weekly View Date Anchor (start of current week)
  const [weeklyAnchorDate, setWeeklyAnchorDate] = useState<Date>(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday
    return new Date(d.setDate(diff));
  });

  // Modal States
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editingShift, setEditingShift] = useState<Partial<RosterShiftRecord> | null>(null);
  const [savingShift, setSavingShift] = useState<boolean>(false);

  // Dropdown / Combobox Search states in Edit Modal
  const [employeeSearchText, setEmployeeSearchText] = useState<string>('');
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState<boolean>(false);
  const employeeDropdownRef = useRef<HTMLDivElement>(null);

  const [shiftSearchText, setShiftSearchText] = useState<string>('');
  const [isShiftDropdownOpen, setIsShiftDropdownOpen] = useState<boolean>(false);
  const shiftDropdownRef = useRef<HTMLDivElement>(null);

  // Inline Quick Shift Change State (Dropdown in table)
  const [inlineOpenRowId, setInlineOpenRowId] = useState<number | null>(null);
  const [inlineSavingRowId, setInlineSavingRowId] = useState<number | null>(null);

  // Import CSV Modal States
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [parsedCsvRows, setParsedCsvRows] = useState<Array<{
    nik: string;
    nama: string;
    tanggal: string;
    shift: string;
    jam_masuk: string;
    jam_pulang: string;
    keterangan: string;
    isValid: boolean;
    errorMsg?: string;
  }>>([]);
  const [importing, setImporting] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete Confirm State
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Template Generator Modal States (Range Tanggal & Pilih Karyawan)
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState<boolean>(false);
  const [templateStartDate, setTemplateStartDate] = useState<string>(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
  });
  const [templateEndDate, setTemplateEndDate] = useState<string>(() => {
    const d = new Date();
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
  });
  const [selectedTemplateEmployeeNiks, setSelectedTemplateEmployeeNiks] = useState<string[]>([]);
  const [templateDeptFilter, setTemplateDeptFilter] = useState<string>('all');
  const [templateEmployeeSearch, setTemplateEmployeeSearch] = useState<string>('');
  const [templatePattern, setTemplatePattern] = useState<string>('DEFAULT'); // 'DEFAULT' | '5_2_WEEKEND_OFF' | '6_1_SUNDAY_OFF' | 'ROTATING'
  const [templateDefaultShift, setTemplateDefaultShift] = useState<string>('Shift 1');
  const [templateDefaultKeterangan, setTemplateDefaultKeterangan] = useState<string>('Jadwal Reguler');
  const [isApplyingTemplate, setIsApplyingTemplate] = useState<boolean>(false);
  const [rosterVisibleCount, setRosterVisibleCount] = useState<number>(100);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (employeeDropdownRef.current && !employeeDropdownRef.current.contains(e.target as Node)) {
        setIsEmployeeDropdownOpen(false);
      }
      if (shiftDropdownRef.current && !shiftDropdownRef.current.contains(e.target as Node)) {
        setIsShiftDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load Data (Terpisah Murni: rosterList untuk Jadwal Shift, presensiList & cutiList untuk Hasil Absensi)
  const loadData = async () => {
    setLoading(true);
    try {
      const [roster, employees, shifts, cutis, presensis] = await Promise.all([
        fetchRosterShiftList(),
        fetchKaryawanDirectory(),
        fetchMasterShiftList(),
        fetchCutiRecords(),
        fetchPresensiRange('2025-01-01', '2027-12-31'),
      ]);
      setRosterList(roster || []);
      setPresensiList(presensis || []);
      setCutiList(cutis || []);
      setKaryawanList(employees);
      setMasterShifts(shifts);
    } catch (err) {
      console.warn('Gagal memuat jadwal roster:', err);
      onShowToast('Gagal memuat jadwal roster', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Map NIK to employee
  const empMap = useMemo(() => {
    const map: Record<string, KaryawanRecord> = {};
    karyawanList.forEach((k) => {
      map[k.nik] = k;
    });
    return map;
  }, [karyawanList]);

  // Combined Shift Options (Presets + Custom from master_shift)
  const allShiftOptions = useMemo(() => {
    const map = new Map<string, ShiftPreset>();
    Object.entries(DEFAULT_SHIFTS).forEach(([k, v]) => {
      map.set(k, v);
    });

    masterShifts.forEach((m) => {
      if (m.nama_shift && !map.has(m.nama_shift)) {
        map.set(m.nama_shift, {
          masuk: m.jam_masuk || '',
          pulang: m.jam_pulang || '',
          color: 'blue',
          label: `${m.nama_shift} (${m.jam_masuk || '08:00'} - ${m.jam_pulang || '17:00'})`,
          badgeBg: 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800',
          badgeText: 'text-blue-700 dark:text-blue-300',
        });
      }
    });

    return Array.from(map.entries()).map(([name, config]) => ({
      name,
      ...config,
    }));
  }, [masterShifts]);

  // Helper untuk standarisasi nama Shift
  const standardizeShiftName = (rawShift: string): string => {
    const s = (rawShift || '').replace(/['"]/g, '').trim();
    const lower = s.toLowerCase();
    if (lower === '1' || lower === 'shift 1' || lower === 'shift1') return 'Shift 1';
    if (lower === '2' || lower === 'shift 2' || lower === 'shift2') return 'Shift 2';
    if (lower === '3a' || lower === 'shift 3a' || lower === 'shift3a') return 'Shift 3a';
    if (lower === '3b' || lower === 'shift 3b' || lower === 'shift3b') return 'Shift 3b';
    if (lower === '3' || lower === 'shift 3' || lower === 'shift3') return 'Shift 3a';
    if (lower === 'libur' || lower === 'off' || lower === 'libur (off)') return 'Libur';
    if (lower === 'cuti' || lower === 'cuti tahunan') return 'Cuti';
    if (lower === 'izin' || lower === 'ijin' || lower === 'sakit') return 'Izin';
    if (lower === 'bolos' || lower === 'alpha' || lower.includes('bolos')) return 'Bolos';
    return s || 'Shift 1';
  };

  // Helper untuk menyelesaikan jam kerja otomatis berdasarkan aturan Shift
  const resolveShiftHours = (
    shiftName: string,
    providedJm?: string,
    providedJp?: string
  ): { jamMasuk: string; jamPulang: string } => {
    const std = standardizeShiftName(shiftName);
    const sLower = std.toLowerCase();

    // 1. Jika Libur / Off / Cuti / Izin / Sakit / Bolos -> jam kerja kosong
    if (
      sLower.includes('libur') ||
      sLower.includes('off') ||
      sLower.includes('cuti') ||
      sLower.includes('izin') ||
      sLower.includes('ijin') ||
      sLower.includes('sakit') ||
      sLower.includes('bolos') ||
      sLower.includes('alpha')
    ) {
      return { jamMasuk: '', jamPulang: '' };
    }

    // 2. Cocokkan langsung dengan allShiftOptions (Master Shift & Default Presets)
    const exact = allShiftOptions.find((opt) => opt.name.toLowerCase() === sLower) || DEFAULT_SHIFTS[std];
    if (exact && (exact.masuk || exact.pulang)) {
      return { jamMasuk: exact.masuk || '08:00', jamPulang: exact.pulang || '17:00' };
    }

    // 3. Pencocokan cerdas / fuzzy keyword shift:
    if (sLower.includes('3b')) {
      const opt = allShiftOptions.find((o) => o.name.toLowerCase().includes('3b'));
      return { jamMasuk: opt?.masuk || '11:00', jamPulang: opt?.pulang || '20:00' };
    }
    if (sLower.includes('3a') || sLower.includes('shift 3') || sLower === '3') {
      const opt = allShiftOptions.find((o) => o.name.toLowerCase().includes('3a') || o.name.toLowerCase().includes('3'));
      return { jamMasuk: opt?.masuk || '12:00', jamPulang: opt?.pulang || '21:00' };
    }
    if (sLower.includes('shift 2') || sLower === '2') {
      const opt = allShiftOptions.find((o) => o.name.toLowerCase().includes('2'));
      return { jamMasuk: opt?.masuk || '09:00', jamPulang: opt?.pulang || '18:00' };
    }
    if (sLower.includes('shift 1') || sLower === '1') {
      const opt = allShiftOptions.find((o) => o.name.toLowerCase().includes('1'));
      return { jamMasuk: opt?.masuk || '08:00', jamPulang: opt?.pulang || '17:00' };
    }

    // 4. Jika custom shift dan jam kerja valid disediakan
    if (providedJm && providedJp && /^\d{1,2}:\d{2}$/.test(providedJm) && /^\d{1,2}:\d{2}$/.test(providedJp)) {
      return { jamMasuk: providedJm, jamPulang: providedJp };
    }

    return { jamMasuk: '08:00', jamPulang: '17:00' };
  };

  // Filtered Employees for Droplist in Edit Modal
  const filteredEmployeesForModal = useMemo(() => {
    if (!employeeSearchText.trim()) return karyawanList;
    const q = employeeSearchText.toLowerCase().trim();
    return karyawanList.filter(
      (k) =>
        k.nik.toLowerCase().includes(q) ||
        (k.nama && k.nama.toLowerCase().includes(q)) ||
        (k.divisi && k.divisi.toLowerCase().includes(q)) ||
        (k.jabatan && k.jabatan.toLowerCase().includes(q))
    );
  }, [karyawanList, employeeSearchText]);

  // Filtered Shifts for Droplist in Edit Modal
  const filteredShiftsForModal = useMemo(() => {
    if (!shiftSearchText.trim()) return allShiftOptions;
    const q = shiftSearchText.toLowerCase().trim();
    return allShiftOptions.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q) ||
        s.masuk.includes(q) ||
        s.pulang.includes(q)
    );
  }, [allShiftOptions, shiftSearchText]);

  // Unique departments list
  const departments = useMemo(() => {
    const set = new Set<string>();
    karyawanList.forEach((k) => {
      if (k.divisi) set.add(k.divisi);
    });
    return Array.from(set);
  }, [karyawanList]);

  // Filtered Roster
  const filteredRoster = useMemo(() => {
    return rosterList.filter((r) => {
      // Date filter
      if (selectedDate && r.tanggal !== selectedDate) {
        return false;
      }
      // Shift filter
      if (selectedShift !== 'all' && !(r.shift || '').toLowerCase().includes(selectedShift.toLowerCase())) {
        return false;
      }
      // Department filter
      if (selectedDepartment !== 'all') {
        const emp = empMap[r.nik];
        if (emp && emp.divisi !== selectedDepartment) {
          return false;
        }
      }
      // Search
      if (searchQuery.trim()) {
        const emp = empMap[r.nik];
        const text = `${r.nik} ${emp?.nama || ''} ${emp?.divisi || ''} ${r.shift} ${r.keterangan || ''}`.toLowerCase();
        if (!text.includes(searchQuery.toLowerCase())) {
          return false;
        }
      }
      return true;
    });
  }, [rosterList, selectedDate, selectedShift, selectedDepartment, searchQuery, empMap]);

  // O(1) Lookup map for weekly & monthly matrix views (case-normalized NIK)
  const rosterByNikDate = useMemo(() => {
    const map = new Map<string, RosterShiftRecord>();
    for (const r of rosterList) {
      if (r.nik && r.tanggal) {
        const normNik = String(r.nik).trim().toUpperCase();
        const normDate = String(r.tanggal).trim();
        map.set(`${normNik}_${normDate}`, r);
        if (r.nik !== normNik) {
          map.set(`${r.nik}_${normDate}`, r);
        }
      }
    }
    return map;
  }, [rosterList]);

  // O(1) Lookup map for presensi & approved cuti (untuk mode Hasil Absensi)
  const presensiByNikDate = useMemo(() => {
    const map = new Map<string, PresensiRecord>();
    for (const p of presensiList) {
      if (p.nik && p.tanggal) {
        const normNik = String(p.nik).trim().toUpperCase();
        const normDate = String(p.tanggal).trim();
        const key = `${normNik}_${normDate}`;
        if (!map.has(key)) map.set(key, p);
        if (p.nik !== normNik && !map.has(`${p.nik}_${normDate}`)) {
          map.set(`${p.nik}_${normDate}`, p);
        }
      }
    }
    return map;
  }, [presensiList]);

  const approvedCutiByNik = useMemo(() => {
    const map = new Map<string, PerijinanCutiRecord[]>();
    for (const c of cutiList) {
      if (c.status !== 'Disetujui' || !c.nik) continue;
      const key = String(c.nik).trim().toUpperCase();
      const arr = map.get(key);
      if (arr) arr.push(c);
      else map.set(key, [c]);
    }
    return map;
  }, [cutiList]);

  const parseClockMins = (val?: string | null): number | null => {
    if (!val) return null;
    const clean = String(val).replace(/\./g, ':').trim();
    const parts = clean.split(':');
    if (parts.length < 2) return null;
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  };

  // Resolver Hasil Absensi murni per karyawan x tanggal tanpa memutasi roster_shift
  const resolveAttendanceCell = (emp: KaryawanRecord, dateStr: string): AttendanceCellInfo => {
    const nikUpper = String(emp.nik || '').trim().toUpperCase();
    const key = `${nikUpper}_${dateStr}`;
    const r = rosterByNikDate.get(key);
    const p = presensiByNikDate.get(key);
    const rosterShift = r?.shift ? String(r.shift).trim() : '-';

    const joinDate =
      emp.tgl_bergabung && /^\d{4}-\d{2}-\d{2}$/.test(emp.tgl_bergabung.trim())
        ? emp.tgl_bergabung.trim()
        : '';

    if (joinDate && dateStr < joinDate) {
      return {
        code: 'PRA_JOIN',
        shortCode: 'PRA',
        label: 'Belum Bergabung (Pra-Join)',
        badgeBg: 'bg-slate-100 dark:bg-slate-800/70 border-dashed border-slate-300 dark:border-slate-700',
        badgeText: 'text-slate-500 dark:text-slate-400',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Belum Bergabung (Pra-Join, Join: ${joinDate})`,
      };
    }

    const now = new Date();
    const todayLocalStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const matchingCuti = (approvedCutiByNik.get(nikUpper) || []).find(
      (c) => dateStr >= c.tgl_mulai && dateStr <= c.tgl_selesai
    );

    const pStatusLower = String(p?.status || '').trim().toLowerCase();
    const rShiftLower = rosterShift.toLowerCase();
    const isRosterOff = rShiftLower.includes('libur') || rShiftLower === 'off' || rShiftLower.includes('(off)');
    const isRosterLeave =
      rShiftLower.includes('sakit') ||
      rShiftLower.includes('cuti') ||
      rShiftLower.includes('izin') ||
      rShiftLower.includes('ijin');
    const isRosterExplicitBolos = rShiftLower.includes('bolos') || rShiftLower.includes('alpha');

    // 1. Cek status non-hadir eksplisit pada log presensi
    if (p && (pStatusLower.includes('libur') || pStatusLower === 'off')) {
      return {
        code: 'LIBUR',
        shortCode: 'OFF',
        label: 'Libur (Off)',
        badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
        badgeText: 'text-rose-700 dark:text-rose-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Libur · Jadwal: ${rosterShift}${p.catatan ? ` · ${p.catatan}` : ''}`,
      };
    }
    if (p && pStatusLower.includes('sakit')) {
      return {
        code: 'SAKIT',
        shortCode: 'SKT',
        label: 'Sakit',
        badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
        badgeText: 'text-rose-700 dark:text-rose-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Sakit · Jadwal: ${rosterShift}${p.catatan ? ` · ${p.catatan}` : ''}`,
      };
    }
    if (p && pStatusLower.includes('cuti')) {
      return {
        code: 'CUTI',
        shortCode: 'CT',
        label: 'Cuti',
        badgeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
        badgeText: 'text-amber-700 dark:text-amber-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Cuti · Jadwal: ${rosterShift}${p.catatan ? ` · ${p.catatan}` : ''}`,
      };
    }
    if (p && (pStatusLower.includes('izin') || pStatusLower.includes('ijin'))) {
      return {
        code: 'IZIN',
        shortCode: 'IZN',
        label: 'Izin',
        badgeBg: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800',
        badgeText: 'text-teal-700 dark:text-teal-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Izin · Jadwal: ${rosterShift}${p.catatan ? ` · ${p.catatan}` : ''}`,
      };
    }
    if (p && (pStatusLower.includes('alpha') || pStatusLower.includes('bolos'))) {
      return {
        code: 'BOLOS',
        shortCode: 'BOLOS',
        label: 'Bolos / Alpha',
        badgeBg: 'bg-red-100 dark:bg-red-950/80 border-red-400 dark:border-red-700',
        badgeText: 'text-red-800 dark:text-red-200',
        lateMins: 0,
        jamMasuk: p.jam_masuk || '',
        jamPulang: p.jam_pulang || '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Bolos / Alpha · Jadwal: ${rosterShift}${p.catatan ? ` · ${p.catatan}` : ''}`,
      };
    }

    // Helper jadwal jam masuk/pulang standar (Roster-first)
    const activeShiftRaw = (
      (r && !isRosterOff && !isRosterLeave && !isRosterExplicitBolos ? r.shift : '') ||
      p?.shift ||
      ''
    ).toLowerCase();
    let schedStart = parseClockMins(r && !isRosterOff && !isRosterLeave ? r.jam_masuk : null);
    if (schedStart === null || schedStart <= 0) {
      if (activeShiftRaw.includes('3b') || activeShiftRaw.includes('s3b')) schedStart = 11 * 60;
      else if (activeShiftRaw.includes('3a') || activeShiftRaw.includes('3') || activeShiftRaw.includes('s3')) schedStart = 12 * 60;
      else if (activeShiftRaw.includes('2') || activeShiftRaw.includes('s2')) schedStart = 9 * 60;
      else schedStart = 8 * 60;
    }
    let schedEnd = parseClockMins(r && !isRosterOff && !isRosterLeave ? r.jam_pulang : null);
    if (schedEnd === null || schedEnd <= 0) {
      if (activeShiftRaw.includes('3b') || activeShiftRaw.includes('s3b')) schedEnd = 20 * 60;
      else if (activeShiftRaw.includes('3a') || activeShiftRaw.includes('3') || activeShiftRaw.includes('s3')) schedEnd = 21 * 60;
      else if (activeShiftRaw.includes('2') || activeShiftRaw.includes('s2')) schedEnd = 18 * 60;
      else schedEnd = 17 * 60;
    }

    const hasMasuk = Boolean(p?.jam_masuk && p.jam_masuk.trim() !== '' && p.jam_masuk.trim() !== '-');
    const hasPulang = Boolean(p?.jam_pulang && p.jam_pulang.trim() !== '' && p.jam_pulang.trim() !== '-');

    // 2. Cek log presensi masuk
    if (p && hasMasuk) {
      const actStart = parseClockMins(p.jam_masuk);
      let lateMins = 0;
      if (actStart !== null) {
        const diff = actStart - schedStart;
        if (diff > 15 || (pStatusLower === 'terlambat' && diff > 0)) {
          lateMins = diff;
        }
      } else {
        const noteMatch = (p.catatan || '').match(/Terlambat\s+(\d+)\s*mnt/i);
        lateMins = noteMatch ? parseInt(noteMatch[1], 10) || 0 : 0;
      }

      if (hasPulang) {
        if (lateMins > 0) {
          return {
            code: 'TERLAMBAT',
            shortCode: 'TELAT',
            label: `Terlambat (${lateMins} mnt)`,
            badgeBg: 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700',
            badgeText: 'text-amber-800 dark:text-amber-200',
            lateMins,
            jamMasuk: p.jam_masuk || '',
            jamPulang: p.jam_pulang || '',
            rosterShift,
            presensiRec: p,
            tooltip: `${emp.nama} (${dateStr}): Terlambat ${lateMins} mnt · Masuk ${p.jam_masuk}, Pulang ${p.jam_pulang} · Jadwal: ${rosterShift}`,
          };
        }
        return {
          code: 'TEPAT_WAKTU',
          shortCode: 'HADIR',
          label: 'Tepat Waktu',
          badgeBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
          badgeText: 'text-emerald-700 dark:text-emerald-300',
          lateMins: 0,
          jamMasuk: p.jam_masuk || '',
          jamPulang: p.jam_pulang || '',
          rosterShift,
          presensiRec: p,
          tooltip: `${emp.nama} (${dateStr}): Tepat Waktu · Masuk ${p.jam_masuk}, Pulang ${p.jam_pulang} · Jadwal: ${rosterShift}`,
        };
      }

      // Masuk ada tapi Pulang kosong
      const isElapsed = dateStr < todayLocalStr || (dateStr === todayLocalStr && nowMinutes >= schedEnd + 60);
      if (isElapsed) {
        return {
          code: 'TAK_PULANG',
          shortCode: 'NO-OUT',
          label: 'Tak Absen Pulang',
          badgeBg: 'bg-orange-100 dark:bg-orange-950/70 border-orange-300 dark:border-orange-700',
          badgeText: 'text-orange-800 dark:text-orange-200',
          lateMins,
          jamMasuk: p.jam_masuk || '',
          jamPulang: '',
          rosterShift,
          presensiRec: p,
          tooltip: `${emp.nama} (${dateStr}): Datang (${p.jam_masuk}), Tidak Absen Pulang · Jadwal: ${rosterShift}`,
        };
      }
      return {
        code: 'MASUK',
        shortCode: 'IN',
        label: 'Sedang Bekerja',
        badgeBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800',
        badgeText: 'text-sky-700 dark:text-sky-300',
        lateMins,
        jamMasuk: p.jam_masuk || '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Sudah Masuk (${p.jam_masuk}), belum jam pulang · Jadwal: ${rosterShift}`,
      };
    }

    // 3. Cek pengajuan Cuti / Izin / Sakit Disetujui (atau catatan cuti di roster)
    if (matchingCuti || isRosterLeave) {
      const jenisRaw = `${matchingCuti?.jenis || ''} ${rosterShift}`.toLowerCase();
      if (jenisRaw.includes('sakit')) {
        return {
          code: 'SAKIT',
          shortCode: 'SKT',
          label: 'Sakit',
          badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
          badgeText: 'text-rose-700 dark:text-rose-300',
          lateMins: 0,
          jamMasuk: '',
          jamPulang: '',
          rosterShift,
          presensiRec: p,
          tooltip: `${emp.nama} (${dateStr}): Sakit${matchingCuti?.alasan ? ` — ${matchingCuti.alasan}` : ''} · Jadwal: ${rosterShift}`,
        };
      }
      if (jenisRaw.includes('cuti')) {
        return {
          code: 'CUTI',
          shortCode: 'CT',
          label: 'Cuti',
          badgeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
          badgeText: 'text-amber-700 dark:text-amber-300',
          lateMins: 0,
          jamMasuk: '',
          jamPulang: '',
          rosterShift,
          presensiRec: p,
          tooltip: `${emp.nama} (${dateStr}): Cuti${matchingCuti?.alasan ? ` — ${matchingCuti.alasan}` : ''} · Jadwal: ${rosterShift}`,
        };
      }
      return {
        code: 'IZIN',
        shortCode: 'IZN',
        label: 'Izin',
        badgeBg: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800',
        badgeText: 'text-teal-700 dark:text-teal-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Izin${matchingCuti?.alasan ? ` — ${matchingCuti.alasan}` : ''} · Jadwal: ${rosterShift}`,
      };
    }

    // 4. Roster Libur / Off
    if (isRosterOff) {
      return {
        code: 'LIBUR',
        shortCode: 'OFF',
        label: 'Libur (Off)',
        badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
        badgeText: 'text-rose-700 dark:text-rose-300',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Libur Sesuai Jadwal`,
      };
    }

    // 5. Jika ada jadwal kerja namun hari sudah lewat tanpa absen -> Bolos
    const hasWorkingSchedule = Boolean(r && r.shift && r.shift.trim() !== '-' && !isRosterOff);
    const isElapsed = dateStr < todayLocalStr || (dateStr === todayLocalStr && nowMinutes >= schedEnd + 60);
    if ((hasWorkingSchedule && isElapsed) || isRosterExplicitBolos) {
      return {
        code: 'BOLOS',
        shortCode: 'BOLOS',
        label: 'Bolos / Tanpa Absen',
        badgeBg: 'bg-red-100 dark:bg-red-950/80 border-red-400 dark:border-red-700 ring-1 ring-red-400/40',
        badgeText: 'text-red-800 dark:text-red-200',
        lateMins: 0,
        jamMasuk: '',
        jamPulang: '',
        rosterShift,
        presensiRec: p,
        tooltip: `${emp.nama} (${dateStr}): Tidak Ada Absen (Bolos) · Jadwal: ${rosterShift}`,
      };
    }

    return {
      code: 'BELUM',
      shortCode: '-',
      label: 'Belum / Masa Depan',
      badgeBg: 'bg-slate-50/60 dark:bg-slate-800/40 border-dashed border-slate-200 dark:border-slate-800',
      badgeText: 'text-slate-400 dark:text-slate-500',
      lateMins: 0,
      jamMasuk: '',
      jamPulang: '',
      rosterShift,
      presensiRec: p,
      tooltip: `${emp.nama} (${dateStr}): Belum waktunya / Jadwal: ${rosterShift}`,
    };
  };

  const matchesAttendanceFilter = (code: AttendanceCellCode): boolean => {
    if (attendanceStatusFilter === 'ALL') return true;
    if (attendanceStatusFilter === 'TEPAT_WAKTU') return code === 'TEPAT_WAKTU' || code === 'MASUK';
    if (attendanceStatusFilter === 'TERLAMBAT') return code === 'TERLAMBAT';
    if (attendanceStatusFilter === 'TAK_PULANG') return code === 'TAK_PULANG';
    if (attendanceStatusFilter === 'LEAVE') return code === 'CUTI' || code === 'SAKIT' || code === 'IZIN';
    if (attendanceStatusFilter === 'BOLOS') return code === 'BOLOS';
    if (attendanceStatusFilter === 'LIBUR') return code === 'LIBUR' || code === 'PRA_JOIN';
    return true;
  };

  // Buka Modal Edit Hasil Absensi (Hanya mengubah presensi, TIDAK menyentuh roster_shift)
  const handleOpenEditAbsensi = (emp: KaryawanRecord, dateStr: string) => {
    const info = resolveAttendanceCell(emp, dateStr);
    const nikUpper = String(emp.nik || '').trim().toUpperCase();
    const r = rosterByNikDate.get(`${nikUpper}_${dateStr}`);
    const rosterShiftVal = r?.shift || 'Shift 1';
    const hrs = resolveShiftHours(rosterShiftVal, r?.jam_masuk, r?.jam_pulang);

    let initialStatus: 'Hadir' | 'Terlambat' | 'TakPulang' | 'Sakit' | 'Izin' | 'Cuti' | 'Alpha' | 'Libur' = 'Hadir';
    if (info.code === 'TERLAMBAT') initialStatus = 'Terlambat';
    else if (info.code === 'TAK_PULANG') initialStatus = 'TakPulang';
    else if (info.code === 'SAKIT') initialStatus = 'Sakit';
    else if (info.code === 'IZIN') initialStatus = 'Izin';
    else if (info.code === 'CUTI') initialStatus = 'Cuti';
    else if (info.code === 'BOLOS') initialStatus = 'Alpha';
    else if (info.code === 'LIBUR') initialStatus = 'Libur';

    setEditingAbsensi({
      nik: emp.nik,
      nama: emp.nama || emp.nik,
      tanggal: dateStr,
      presensiId: info.presensiRec?.id,
      rosterShift: r?.shift || 'Belum diatur',
      rosterJamMasuk: hrs.jamMasuk || '08:00',
      rosterJamPulang: hrs.jamPulang || '17:00',
      status: initialStatus,
      jam_masuk: info.presensiRec?.jam_masuk ? info.presensiRec.jam_masuk.slice(0, 5) : hrs.jamMasuk || '08:00',
      jam_pulang: info.presensiRec?.jam_pulang ? info.presensiRec.jam_pulang.slice(0, 5) : hrs.jamPulang || '17:00',
      catatan: info.presensiRec?.catatan || '',
    });
    setIsAbsensiModalOpen(true);
  };

  const handleSaveAbsensiEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIsAdmin || !editingAbsensi) return;
    setSavingAbsensi(true);
    try {
      const isWorkingStatus =
        editingAbsensi.status === 'Hadir' ||
        editingAbsensi.status === 'Terlambat' ||
        editingAbsensi.status === 'TakPulang';

      const dbStatus: PresensiRecord['status'] =
        editingAbsensi.status === 'TakPulang' ? 'Hadir' : editingAbsensi.status;

      const effectiveShift =
        editingAbsensi.rosterShift && editingAbsensi.rosterShift !== 'Belum diatur' && !editingAbsensi.rosterShift.toLowerCase().includes('libur')
          ? editingAbsensi.rosterShift
          : 'Shift 1';

      const jamMasukVal = isWorkingStatus ? editingAbsensi.jam_masuk || editingAbsensi.rosterJamMasuk : null;
      const jamPulangVal =
        editingAbsensi.status === 'Hadir' || editingAbsensi.status === 'Terlambat'
          ? editingAbsensi.jam_pulang || editingAbsensi.rosterJamPulang
          : null;

      if (editingAbsensi.presensiId) {
        const res = await updatePresensiRecord(editingAbsensi.presensiId, {
          shift: effectiveShift,
          status: dbStatus,
          jam_masuk: jamMasukVal as any,
          jam_pulang: jamPulangVal as any,
          catatan: editingAbsensi.catatan.trim() || undefined,
        });
        if (!res.success) {
          throw new Error(res.error || 'Gagal memperbarui log presensi');
        }
      } else {
        await submitPresensiRecord({
          nik: editingAbsensi.nik,
          nama: editingAbsensi.nama,
          tanggal: editingAbsensi.tanggal,
          shift: effectiveShift,
          status: dbStatus,
          jam_masuk: jamMasukVal || undefined,
          jam_pulang: jamPulangVal || undefined,
          catatan:
            editingAbsensi.catatan.trim() ||
            `Diatur HR pada Roster Hasil Absensi (${editingAbsensi.status})`,
        });
      }

      onShowToast(
        `Hasil absensi ${editingAbsensi.nama} (${editingAbsensi.tanggal}) diperbarui tanpa mengubah Jadwal Shift!`,
        'success'
      );
      setIsAbsensiModalOpen(false);
      setEditingAbsensi(null);
      await loadData();
    } catch (err: any) {
      onShowToast(`Gagal menyimpan hasil absensi: ${err?.message || 'Error'}`, 'error');
    } finally {
      setSavingAbsensi(false);
    }
  };

  const handleDeleteAbsensiLog = async () => {
    if (!userIsAdmin || !editingAbsensi?.presensiId) return;
    if (!confirm(`Hapus log absensi ${editingAbsensi.nama} pada ${editingAbsensi.tanggal}? Jadwal shift tetap dipertahankan.`)) {
      return;
    }
    setSavingAbsensi(true);
    try {
      const res = await deletePresensiRecord(editingAbsensi.presensiId);
      if (!res.success) {
        throw new Error(res.error || 'Gagal menghapus log presensi');
      }
      onShowToast('Log absensi dihapus tanpa mengubah Jadwal Shift.', 'success');
      setIsAbsensiModalOpen(false);
      setEditingAbsensi(null);
      await loadData();
    } catch (err: any) {
      onShowToast(`Gagal menghapus log absensi: ${err?.message || 'Error'}`, 'error');
    } finally {
      setSavingAbsensi(false);
    }
  };

  // Reset pagination when filters change
  useEffect(() => {
    setRosterVisibleCount(100);
  }, [selectedDate, selectedShift, selectedDepartment, searchQuery]);

  // Ringkasan Jadwal Shift murni (khusus mode Jadwal Shift)
  const summaryStats = useMemo(() => {
    const active = selectedDate
      ? rosterList.filter((r) => r.tanggal === selectedDate)
      : rosterList;
    let s1 = 0;
    let s2 = 0;
    let s3a = 0;
    let s3b = 0;
    let libur = 0;

    active.forEach((r) => {
      const s = (r.shift || '').toLowerCase();
      if (s.includes('3b')) s3b++;
      else if (s.includes('3a') || s.includes('shift 3') || s === '3') s3a++;
      else if (s.includes('shift 2') || s === '2') s2++;
      else if (s.includes('shift 1') || s === '1') s1++;
      else if (s.includes('libur') || s.includes('off')) libur++;
    });

    return { total: active.length, s1, s2, s3a, s3b, libur };
  }, [rosterList, selectedDate]);

  // Days in current weekly view
  const weeklyDays = useMemo(() => {
    const days: { dateStr: string; dayName: string; formattedDate: string }[] = [];
    const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weeklyAnchorDate);
      d.setDate(d.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dt = String(d.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${dt}`;
      days.push({
        dateStr,
        dayName: dayNames[i],
        formattedDate: `${dt}/${m}`,
      });
    }
    return days;
  }, [weeklyAnchorDate]);

  // Days in selected month for Monthly Matrix View (1 s/d 28/29/30/31)
  const monthlyDays = useMemo(() => {
    const [rawY, rawM] = (selectedMonthYear || '').split('-').map(Number);
    const now = new Date();
    const y = Number.isFinite(rawY) && rawY > 2000 ? rawY : now.getFullYear();
    const m = Number.isFinite(rawM) && rawM >= 1 && rawM <= 12 ? rawM : now.getMonth() + 1;
    const totalDays = new Date(y, m, 0).getDate();
    const shortDayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const result: Array<{
      dateStr: string;
      dayNum: number;
      dayOfWeek: number;
      shortDay: string;
      isWeekend: boolean;
      weekIndex: number;
    }> = [];

    for (let d = 1; d <= totalDays; d++) {
      const dateObj = new Date(y, m - 1, d);
      const dow = dateObj.getDay();
      const dtStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      result.push({
        dateStr: dtStr,
        dayNum: d,
        dayOfWeek: dow,
        shortDay: shortDayNames[dow],
        isWeekend: dow === 0 || dow === 6,
        weekIndex: Math.floor((d - 1) / 7),
      });
    }
    return result;
  }, [selectedMonthYear]);

  // Filtered days in Monthly Matrix when user selects a 7-day week slice (e.g., on mobile)
  const visibleMonthlyDays = useMemo(() => {
    if (monthlyDayRangeFilter === 'W1') return monthlyDays.filter((d) => d.dayNum >= 1 && d.dayNum <= 7);
    if (monthlyDayRangeFilter === 'W2') return monthlyDays.filter((d) => d.dayNum >= 8 && d.dayNum <= 14);
    if (monthlyDayRangeFilter === 'W3') return monthlyDays.filter((d) => d.dayNum >= 15 && d.dayNum <= 21);
    if (monthlyDayRangeFilter === 'W4') return monthlyDays.filter((d) => d.dayNum >= 22);
    return monthlyDays;
  }, [monthlyDays, monthlyDayRangeFilter]);

  // Leading empty slots (Monday = 0 .. Sunday = 6) for 7-column Staff Monthly Calendar view
  const monthlyLeadingEmptySlots = useMemo(() => {
    if (monthlyDays.length === 0) return 0;
    const firstDow = monthlyDays[0].dayOfWeek; // 0 = Sun, 1 = Mon ... 6 = Sat
    return firstDow === 0 ? 6 : firstDow - 1;
  }, [monthlyDays]);

  // Filtered employees for Weekly & Monthly Matrix
  const matrixEmployees = useMemo(() => {
    return karyawanList
      .filter((k) => selectedDepartment === 'all' || k.divisi === selectedDepartment)
      .filter((k) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          (k.nik || '').toLowerCase().includes(q) ||
          (k.nama || '').toLowerCase().includes(q) ||
          (k.divisi && k.divisi.toLowerCase().includes(q)) ||
          (k.jabatan && k.jabatan.toLowerCase().includes(q))
        );
      });
  }, [karyawanList, selectedDepartment, searchQuery]);

  // Ringkasan Hasil Absensi Bulanan (khusus mode Hasil Absensi)
  const attendanceSummaryStats = useMemo(() => {
    let tepatWaktu = 0;
    let terlambat = 0;
    let takPulang = 0;
    let cutiIzinSakit = 0;
    let bolos = 0;
    let libur = 0;

    for (const emp of matrixEmployees) {
      for (const day of monthlyDays) {
        const info = resolveAttendanceCell(emp, day.dateStr);
        if (info.code === 'TEPAT_WAKTU' || info.code === 'MASUK') tepatWaktu++;
        else if (info.code === 'TERLAMBAT') terlambat++;
        else if (info.code === 'TAK_PULANG') takPulang++;
        else if (info.code === 'CUTI' || info.code === 'SAKIT' || info.code === 'IZIN') cutiIzinSakit++;
        else if (info.code === 'BOLOS') bolos++;
        else if (info.code === 'LIBUR') libur++;
      }
    }
    return { tepatWaktu, terlambat, takPulang, cutiIzinSakit, bolos, libur };
  }, [matrixEmployees, monthlyDays, presensiByNikDate, rosterByNikDate, approvedCutiByNik]);

  // Initialize selectedMatrixNiks when karyawanList loads
  useEffect(() => {
    if (karyawanList.length > 0 && selectedMatrixNiks.length === 0) {
      setSelectedMatrixNiks(karyawanList.map((k) => k.nik));
    }
  }, [karyawanList]);

  // Stop mouse drag painting on global mouseup
  useEffect(() => {
    const handleUp = () => setIsMousePainting(false);
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, []);

  // Short code label for compact monthly cell display
  const getShortShiftCode = (shiftName?: string | null): string => {
    const s = String(shiftName || '').trim();
    if (!s || s === '-') return '+';
    const lower = s.toLowerCase();
    if (lower.includes('bolos') || lower.includes('alpha')) return 'BOLOS';
    if (lower.includes('3b')) return 'S3b';
    if (lower.includes('3a') || lower.includes('shift 3') || lower === '3') return 'S3a';
    if (lower.includes('shift 2') || lower === '2') return 'S2';
    if (lower.includes('shift 1') || lower === '1') return 'S1';
    if (lower.includes('libur') || lower.includes('off')) return 'OFF';
    if (lower.includes('cuti')) return 'CT';
    if (lower.includes('sakit')) return 'SKT';
    if (lower.includes('izin') || lower.includes('ijin')) return 'IZN';
    return s.slice(0, 3).toUpperCase();
  };

  // Helper: Resolve Pola Reguler Shift (termasuk Shift 3 otomatis: Senin-Jumat = Shift 3a, Sabtu = Shift 3b)
  const resolveRegulerShiftByDay = (pattern: string, dayOfWeek: number, weekIndex = 0, empIdx = 0): string => {
    if (pattern === 'Shift 3' || pattern === 'S3_REGULER') {
      // Aturan Shift 3 Reguler: Senin-Jumat = Shift 3a (12:00-21:00), Sabtu = Shift 3b (11:00-20:00)
      return dayOfWeek === 6 ? 'Shift 3b' : 'Shift 3a';
    }
    if (pattern === 'ROTASI_MINGGUAN') {
      return (weekIndex + empIdx) % 2 === 0 ? 'Shift 1' : 'Shift 2';
    }
    if (pattern === 'SPLIT_TIM_1_2') {
      return empIdx % 2 === 0 ? 'Shift 1' : 'Shift 2';
    }
    return pattern;
  };

  // Paint a single cell in Monthly/Weekly matrix
  const paintMatrixCell = (nik: string, dateStr: string, explicitShift?: string) => {
    if (!userIsAdmin) return;
    const rawBrush = explicitShift || activeBrushShift;
    if (rawBrush === 'MODAL') {
      const existing = rosterByNikDate.get(`${nik}_${dateStr}`);
      if (existing) {
        handleOpenEdit(existing);
      } else {
        const hrs = resolveShiftHours('Shift 1');
        setEditingShift({
          nik,
          tanggal: dateStr,
          shift: 'Shift 1',
          jam_masuk: hrs.jamMasuk,
          jam_pulang: hrs.jamPulang,
          keterangan: 'Jadwal Reguler',
        });
        setIsEditModalOpen(true);
      }
      return;
    }

    const dow = new Date(dateStr).getDay();
    const shiftToUse =
      rawBrush === 'Shift 3'
        ? dow === 0
          ? 'Libur'
          : dow === 6
          ? 'Shift 3b'
          : 'Shift 3a'
        : rawBrush;

    const key = `${nik}_${dateStr}`;
    setMatrixDrafts((prev) => ({
      ...prev,
      [key]: {
        nik,
        tanggal: dateStr,
        shift: shiftToUse,
        keterangan: shiftToUse === 'Libur' ? 'Libur Rutin' : 'Jadwal Bulanan',
        ...(shiftToUse !== 'Libur' && activeBrushWarehouseId
          ? { warehouse_id: activeBrushWarehouseId }
          : activeBrushWarehouseId === ''
          ? {}
          : { warehouse_id: null }),
      },
    }));
  };

  // Fill 1 Full Month for a Single Employee Row in 1 Click (Default Pola Reguler: Libur Hari Minggu / OFF_0)
  const fillSingleEmployeeMonth = (nik: string, empIdx: number, pattern: string, customOffRule?: string) => {
    if (!userIsAdmin) return;
    const offRule = customOffRule ?? employeeOffDayPref[nik] ?? 'OFF_0';
    setMatrixDrafts((prev) => {
      const next = { ...prev };
      monthlyDays.forEach((day) => {
        let isOff = false;
        if (offRule === 'OFF_WEEKEND') {
          isOff = day.dayOfWeek === 0 || day.dayOfWeek === 6;
        } else if (offRule === 'ROTATING_OFF') {
          isOff = day.dayOfWeek === empIdx % 7;
        } else if (offRule.startsWith('OFF_')) {
          const targetDow = Number(offRule.replace('OFF_', ''));
          isOff = day.dayOfWeek === targetDow;
        }

        const shiftVal = isOff
          ? 'Libur'
          : resolveRegulerShiftByDay(pattern, day.dayOfWeek, day.weekIndex, empIdx);

        next[`${nik}_${day.dateStr}`] = {
          nik,
          tanggal: day.dateStr,
          shift: shiftVal,
          keterangan: isOff ? 'Libur Hari Minggu' : 'Jadwal Reguler Bulanan',
        };
      });
      return next;
    });
  };

  // Fill 1 Full Month for All Checked Employees at Once (with optional immediate DB save)
  const handleBulkFillMonthlyMatrix = async (explicitPattern?: string, autoSave = false) => {
    if (!userIsAdmin) return;
    const targetEmps = matrixEmployees.filter((k) => selectedMatrixNiks.includes(k.nik));
    if (targetEmps.length === 0) {
      onShowToast('Centang minimal 1 karyawan pada tabel untuk diisi jadwal sebulan penuh', 'warning');
      return;
    }

    const patternToApply = explicitPattern || bulkMonthShiftPattern;
    if (explicitPattern) {
      setBulkMonthShiftPattern(explicitPattern);
    }

    const newDraftEntries: Record<string, { nik: string; tanggal: string; shift: string; keterangan?: string }> = {
      ...matrixDrafts,
    };

    targetEmps.forEach((emp, empIdx) => {
      const personalOff = employeeOffDayPref[emp.nik];
      const effectiveOffRule = personalOff || bulkMonthOffRule;

      monthlyDays.forEach((day) => {
        let isOff = false;
        if (effectiveOffRule === 'OFF_WEEKEND') {
          isOff = day.dayOfWeek === 0 || day.dayOfWeek === 6;
        } else if (effectiveOffRule === 'ROTATING_OFF') {
          isOff = day.dayOfWeek === empIdx % 7;
        } else if (effectiveOffRule.startsWith('OFF_')) {
          const targetDow = Number(effectiveOffRule.replace('OFF_', ''));
          isOff = day.dayOfWeek === targetDow;
        }

        const shiftVal = isOff
          ? 'Libur'
          : resolveRegulerShiftByDay(patternToApply, day.dayOfWeek, day.weekIndex, empIdx);

        newDraftEntries[`${emp.nik}_${day.dateStr}`] = {
          nik: emp.nik,
          tanggal: day.dateStr,
          shift: shiftVal,
          keterangan: isOff ? 'Libur Hari Minggu' : 'Jadwal Reguler Bulanan',
        };
      });
    });

    setMatrixDrafts(newDraftEntries);

    if (autoSave) {
      await handleSaveAllMatrixDrafts(newDraftEntries);
    } else {
      onShowToast(
        `Berhasil mengisi tabel 1 bulan penuh (${targetEmps.length} karyawan × ${monthlyDays.length} hari). Klik tombol hijau "SIMPAN DATA SHIFT KE DATABASE" untuk menyimpan!`,
        'info'
      );
    }
  };

  // Fill an entire Day Column (e.g. Tanggal Merah / Piket) for checked employees
  const handleFillDayColumn = (dateStr: string) => {
    if (!userIsAdmin || activeBrushShift === 'MODAL') return;
    const dow = new Date(dateStr).getDay();
    const shiftToUse =
      activeBrushShift === 'Shift 3'
        ? dow === 0
          ? 'Libur'
          : dow === 6
          ? 'Shift 3b'
          : 'Shift 3a'
        : activeBrushShift;

    const targetEmps =
      selectedMatrixNiks.length > 0
        ? matrixEmployees.filter((k) => selectedMatrixNiks.includes(k.nik))
        : matrixEmployees;
    setMatrixDrafts((prev) => {
      const next = { ...prev };
      targetEmps.forEach((emp) => {
        next[`${emp.nik}_${dateStr}`] = {
          nik: emp.nik,
          tanggal: dateStr,
          shift: shiftToUse,
          keterangan: shiftToUse === 'Libur' ? 'Libur Bersama' : 'Jadwal Harian',
        };
      });
      return next;
    });
  };

  // Save all staged matrixDrafts to Supabase in 1 batch
  const handleSaveAllMatrixDrafts = async (
    overrideDrafts?: Record<string, { nik: string; tanggal: string; shift: string; keterangan?: string; warehouse_id?: string | null }>
  ) => {
    const sourceMap = overrideDrafts || matrixDrafts;
    const draftValues = Object.values(sourceMap) as Array<{
      nik: string;
      tanggal: string;
      shift: string;
      keterangan?: string;
      warehouse_id?: string | null;
    }>;
    if (draftValues.length === 0) return;

    setIsSavingMatrixDrafts(true);
    try {
      const payload: Partial<RosterShiftRecord>[] = draftValues.map((d) => {
        const hrs = resolveShiftHours(d.shift);
        return {
          nik: d.nik,
          tanggal: d.tanggal,
          shift: d.shift,
          jam_masuk: hrs.jamMasuk || '',
          jam_pulang: hrs.jamPulang || '',
          keterangan: d.keterangan || 'Jadwal Reguler Bulanan',
          ...(d.warehouse_id !== undefined ? { warehouse_id: d.warehouse_id } : {}),
        };
      });

      const res = await batchSaveRosterShifts(payload);
      if (res.savedRecords && res.savedRecords.length > 0) {
        // Optimistically merge saved records into rosterList immediately so cells never flicker
        setRosterList((prev) => {
          const map = new Map<string, RosterShiftRecord>();
          for (const item of prev) {
            if (item.nik && item.tanggal) {
              map.set(`${String(item.nik).trim().toUpperCase()}_${String(item.tanggal).trim()}`, item);
            }
          }
          for (const saved of res.savedRecords!) {
            if (saved.nik && saved.tanggal) {
              map.set(`${String(saved.nik).trim().toUpperCase()}_${String(saved.tanggal).trim()}`, saved);
            }
          }
          return Array.from(map.values()).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
        });
      }

      if (res.failed > 0) {
        onShowToast(
          `Tersimpan ${res.success} jadwal, gagal ${res.failed} jadwal: ${res.errors[0] || ''}`,
          'warning'
        );
      } else {
        onShowToast(
          `Berhasil menyimpan ${res.success} jadwal shift bulanan penuh ke database!`,
          'success'
        );
        setMatrixDrafts({});
      }
      await loadData();
    } catch (err: any) {
      onShowToast(`Gagal menyimpan perubahan matriks: ${err?.message || 'Error'}`, 'error');
    } finally {
      setIsSavingMatrixDrafts(false);
    }
  };

  const handleChangeMonth = (offset: number) => {
    const [y, m] = selectedMonthYear.split('-').map(Number);
    const d = new Date(y, m - 1 + offset, 1);
    setSelectedMonthYear(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  // Open Edit Modal for existing or new shift
  const handleOpenEdit = (shift?: RosterShiftRecord) => {
    if (!userIsAdmin) {
      onShowToast('Hanya Admin yang dapat menambah atau mengedit jadwal shift', 'warning');
      return;
    }
    setEmployeeSearchText('');
    setShiftSearchText('');
    setIsEmployeeDropdownOpen(false);
    setIsShiftDropdownOpen(false);

    if (shift) {
      const sName = standardizeShiftName(shift.shift || 'Shift 1');
      const hours = resolveShiftHours(sName, shift.jam_masuk, shift.jam_pulang);
      setEditingShift({
        id: shift.id,
        nik: shift.nik,
        tanggal: shift.tanggal,
        shift: sName,
        jam_masuk: hours.jamMasuk,
        jam_pulang: hours.jamPulang,
        warehouse_id: shift.warehouse_id || null,
        keterangan: shift.keterangan || '',
      });
    } else {
      // Default new shift
      const defaultNik = karyawanList[0]?.nik || '';
      const nowStr = selectedDate || new Date().toISOString().slice(0, 10);
      const sName = 'Shift 1';
      const hours = resolveShiftHours(sName);
      setEditingShift({
        nik: defaultNik,
        tanggal: nowStr,
        shift: sName,
        jam_masuk: hours.jamMasuk,
        jam_pulang: hours.jamPulang,
        warehouse_id: null,
        keterangan: '',
      });
    }
    setIsEditModalOpen(true);
  };

  // Handle Preset or Droplist Shift Selection in Modal
  const handleSelectShift = (shiftName: string) => {
    if (!editingShift) return;
    const std = standardizeShiftName(shiftName);
    const hours = resolveShiftHours(std);
    setEditingShift({
      ...editingShift,
      shift: std,
      jam_masuk: hours.jamMasuk,
      jam_pulang: hours.jamPulang,
    });
    setIsShiftDropdownOpen(false);
  };

  // Quick Inline Shift Change from Table or Card
  const handleQuickInlineShiftChange = async (
    shiftRecord: RosterShiftRecord,
    newShiftName: string
  ) => {
    if (!userIsAdmin) {
      onShowToast('Hanya Admin yang dapat mengedit shift', 'warning');
      return;
    }
    setInlineSavingRowId(shiftRecord.id);
    try {
      const match = allShiftOptions.find((s) => s.name === newShiftName) || DEFAULT_SHIFTS[newShiftName];
      const payload: Partial<RosterShiftRecord> = {
        id: shiftRecord.id,
        nik: shiftRecord.nik,
        tanggal: shiftRecord.tanggal,
        shift: newShiftName,
        jam_masuk: match?.masuk || '',
        jam_pulang: match?.pulang || '',
        keterangan: shiftRecord.keterangan,
      };

      const saved = await saveRosterShift(payload);
      onShowToast(
        `Shift ${saved.nik} diubah ke ${newShiftName}. Presensi & kalkulasi keterlambatan telah disinkronkan otomatis!`,
        'success'
      );
      setInlineOpenRowId(null);
      await loadData();
    } catch (err: any) {
      console.error('Quick inline shift error:', err);
      onShowToast(`Gagal mengubah shift: ${err.message || 'Error'}`, 'error');
    } finally {
      setInlineSavingRowId(null);
    }
  };

  // Save Shift Handler from Modal
  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin yang dapat menyimpan jadwal shift', 'error');
      return;
    }
    if (!editingShift || !editingShift.nik || !editingShift.tanggal || !editingShift.shift) {
      onShowToast('Mohon lengkapi NIK/Karyawan, Tanggal, dan Pilihan Shift', 'warning');
      return;
    }

    setSavingShift(true);
    try {
      const saved = await saveRosterShift(editingShift);
      onShowToast(
        `Jadwal shift ${saved.nik} (${saved.tanggal}) berhasil disimpan. Presensi & kalkulasi keterlambatan diperbarui otomatis!`,
        'success'
      );
      setIsEditModalOpen(false);
      setEditingShift(null);
      await loadData();
    } catch (err: any) {
      console.error('Save roster shift error:', err);
      onShowToast(`Gagal menyimpan jadwal shift: ${err.message || 'Terjadi kesalahan'}`, 'error');
    } finally {
      setSavingShift(false);
    }
  };

  // Delete Shift Handler
  const handleDeleteShift = async (id: number) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin yang dapat menghapus jadwal shift', 'error');
      return;
    }
    if (!id) return;
    if (!window.confirm('Yakin ingin menghapus jadwal shift ini?')) return;

    setDeletingId(id);
    try {
      await deleteRosterShift(id);
      onShowToast('Jadwal shift berhasil dihapus', 'success');
      setRosterList((prev) => prev.filter((r) => r.id !== id));
      if (isEditModalOpen) {
        setIsEditModalOpen(false);
        setEditingShift(null);
      }
    } catch (err: any) {
      console.error('Delete roster shift error:', err);
      onShowToast(`Gagal menghapus shift: ${err.message || 'Error'}`, 'error');
    } finally {
      setDeletingId(null);
    }
  };

  // Helper untuk mendapatkan array tanggal dalam rentang start - end
  const getDatesInRange = (startDateStr: string, endDateStr: string): string[] => {
    const dates: string[] = [];
    if (!startDateStr || !endDateStr) return dates;
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return dates;

    const current = new Date(start);
    while (current <= end) {
      const y = current.getFullYear();
      const m = String(current.getMonth() + 1).padStart(2, '0');
      const d = String(current.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
      current.setDate(current.getDate() + 1);
    }
    return dates;
  };

  // Quick Preset Range Tanggal Generator
  const handleSetTemplatePresetDates = (preset: 'today' | 'this_week' | 'next_week' | 'this_month' | 'next_month') => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();

    const formatDateStr = (date: Date) => {
      const yr = date.getFullYear();
      const mo = String(date.getMonth() + 1).padStart(2, '0');
      const dt = String(date.getDate()).padStart(2, '0');
      return `${yr}-${mo}-${dt}`;
    };

    if (preset === 'today') {
      const todayStr = formatDateStr(now);
      setTemplateStartDate(todayStr);
      setTemplateEndDate(todayStr);
    } else if (preset === 'this_week') {
      const day = now.getDay();
      const diffMon = d - day + (day === 0 ? -6 : 1);
      const mon = new Date(y, m, diffMon);
      const sun = new Date(y, m, diffMon + 6);
      setTemplateStartDate(formatDateStr(mon));
      setTemplateEndDate(formatDateStr(sun));
    } else if (preset === 'next_week') {
      const day = now.getDay();
      const diffMon = d - day + (day === 0 ? -6 : 1) + 7;
      const mon = new Date(y, m, diffMon);
      const sun = new Date(y, m, diffMon + 6);
      setTemplateStartDate(formatDateStr(mon));
      setTemplateEndDate(formatDateStr(sun));
    } else if (preset === 'this_month') {
      const firstDay = new Date(y, m, 1);
      const lastDay = new Date(y, m + 1, 0);
      setTemplateStartDate(formatDateStr(firstDay));
      setTemplateEndDate(formatDateStr(lastDay));
    } else if (preset === 'next_month') {
      const firstDay = new Date(y, m + 1, 1);
      const lastDay = new Date(y, m + 2, 0);
      setTemplateStartDate(formatDateStr(firstDay));
      setTemplateEndDate(formatDateStr(lastDay));
    }
  };

  // Open Template Modal & initialize employee selections
  const handleOpenTemplateModal = () => {
    // Default select all active employees
    if (selectedTemplateEmployeeNiks.length === 0 && karyawanList.length > 0) {
      setSelectedTemplateEmployeeNiks(karyawanList.map((k) => k.nik));
    }
    setTemplateEmployeeSearch('');
    setTemplateDeptFilter('all');
    setIsTemplateModalOpen(true);
  };

  // Generate Array Baris Template Jadwal Shift
  const generateTemplateRecords = (): Array<{
    nik: string;
    nama: string;
    tanggal: string;
    shift: string;
    jam_masuk: string;
    jam_pulang: string;
    keterangan: string;
  }> => {
    const dates = getDatesInRange(templateStartDate, templateEndDate);
    const selectedEmployees = karyawanList.filter((k) => selectedTemplateEmployeeNiks.includes(k.nik));

    if (dates.length === 0 || selectedEmployees.length === 0) {
      return [];
    }

    const rows: Array<{
      nik: string;
      nama: string;
      tanggal: string;
      shift: string;
      jam_masuk: string;
      jam_pulang: string;
      keterangan: string;
    }> = [];

    const defaultPreset = DEFAULT_SHIFTS[templateDefaultShift] || { masuk: '08:00', pulang: '17:00' };

    dates.forEach((dStr, dIdx) => {
      const dateObj = new Date(dStr);
      const dayOfWeek = dateObj.getDay(); // 0 = Minggu, 6 = Sabtu

      selectedEmployees.forEach((emp, empIdx) => {
        // Cek apakah karyawan memiliki cuti/izin/sakit yang sudah disetujui pada tanggal ini
        const activeLeave = cutiList.find(
          (c) =>
            c.status === 'Disetujui' &&
            c.nik === emp.nik &&
            c.tgl_mulai <= dStr &&
            c.tgl_selesai >= dStr
        );

        if (activeLeave) {
          const jUpper = (activeLeave.jenis || '').toUpperCase();
          const leaveShift = jUpper.includes('SAKIT')
            ? 'Sakit'
            : jUpper.includes('CUTI')
            ? 'Cuti'
            : 'Izin';
          rows.push({
            nik: emp.nik,
            nama: emp.nama,
            tanggal: dStr,
            shift: leaveShift,
            jam_masuk: '',
            jam_pulang: '',
            keterangan: `[${activeLeave.jenis || leaveShift}] ${activeLeave.alasan || ''}`.trim(),
          });
          return;
        }

        let shiftName = templateDefaultShift;
        let jamMasuk = defaultPreset.masuk || '08:00';
        let jamPulang = defaultPreset.pulang || '17:00';
        let ket = templateDefaultKeterangan || 'Jadwal Reguler';

        if (templatePattern === '5_2_WEEKEND_OFF') {
          // Sabtu & Minggu Libur
          if (dayOfWeek === 0 || dayOfWeek === 6) {
            shiftName = 'Libur';
            ket = 'Off Akhir Pekan';
          }
        } else if (templatePattern === '6_1_SUNDAY_OFF') {
          // Hanya Minggu Libur
          if (dayOfWeek === 0) {
            shiftName = 'Libur';
            ket = 'Off Mingguan';
          }
        } else if (templatePattern === 'ROTATING') {
          // Rotasi Shift 1 & Shift 2
          if (dayOfWeek === 0) {
            shiftName = 'Libur';
            ket = 'Off Mingguan';
          } else {
            const isShift2 = (empIdx + dIdx) % 2 === 1;
            shiftName = isShift2 ? 'Shift 2' : 'Shift 1';
            ket = isShift2 ? 'Rotasi Shift Siang' : 'Rotasi Shift Pagi';
          }
        } else if (templateDefaultShift === 'Kosong') {
          shiftName = '';
        }

        // Sinkronisasi otomatis jam kerja sesuai aturan Shift (Shift Rules)
        const resolved = resolveShiftHours(shiftName);
        jamMasuk = shiftName ? resolved.jamMasuk : '';
        jamPulang = shiftName ? resolved.jamPulang : '';

        rows.push({
          nik: emp.nik,
          nama: emp.nama || '',
          tanggal: dStr,
          shift: shiftName,
          jam_masuk: jamMasuk,
          jam_pulang: jamPulang,
          keterangan: ket,
        });
      });
    });

    return rows;
  };

  // Download CSV Template hasil generate range tanggal & karyawan terpilih
  const handleDownloadGeneratedTemplate = () => {
    const rows = generateTemplateRecords();
    if (rows.length === 0) {
      onShowToast('Pilih setidaknya 1 rentang tanggal valid dan 1 karyawan', 'warning');
      return;
    }

    // Template ringkas & praktis: cukup NIK, Nama, Tanggal, Shift, dan Keterangan (Jam kerja diselaraskan otomatis oleh sistem)
    const headers = ['NIK', 'Nama Staf', 'Tanggal (YYYY-MM-DD)', 'Shift', 'Keterangan'];
    const csvContent = [
      headers.join(','),
      ...rows.map((r) =>
        [r.nik, r.nama, r.tanggal, r.shift, r.keterangan]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ].join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Template_Jadwal_Shift_${templateStartDate}_sd_${templateEndDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast(`Template CSV berhasil diunduh (${rows.length} baris jadwal untuk ${selectedTemplateEmployeeNiks.length} karyawan)`, 'success');
  };

  // Terapkan Langsung Template ke Database (Batch Save & Auto Sync Presensi)
  const handleApplyTemplateDirectlyToDatabase = async () => {
    if (!userIsAdmin) {
      onShowToast('Hanya Admin yang dapat menerapkan jadwal shift ke database', 'warning');
      return;
    }
    const rows = generateTemplateRecords();
    if (rows.length === 0) {
      onShowToast('Pilih setidaknya 1 rentang tanggal valid dan 1 karyawan', 'warning');
      return;
    }

    if (!window.confirm(`Konfirmasi pembuatan ${rows.length} jadwal shift untuk ${selectedTemplateEmployeeNiks.length} karyawan (${templateStartDate} s/d ${templateEndDate})? Jadwal yang sudah ada pada tanggal tersebut akan diperbarui.`)) {
      return;
    }

    setIsApplyingTemplate(true);
    try {
      const recordsToSave: Partial<RosterShiftRecord>[] = rows.map((r) => ({
        nik: r.nik,
        tanggal: r.tanggal,
        shift: r.shift || 'Shift 1',
        jam_masuk: r.jam_masuk || '08:00',
        jam_pulang: r.jam_pulang || '17:00',
        keterangan: r.keterangan || 'Generate Template Massal',
      }));

      const res = await batchSaveRosterShifts(recordsToSave);
      onShowToast(`Berhasil menyimpan ${res.success} jadwal shift ke database & menyinkronkan presensi!`, 'success');
      await loadData();
      setIsTemplateModalOpen(false);
    } catch (err: any) {
      console.error('Error applying template batch save:', err);
      onShowToast(`Gagal menerapkan jadwal: ${err.message || String(err)}`, 'error');
    } finally {
      setIsApplyingTemplate(false);
    }
  };

  // Download CSV Template Quick (Standard 8-row fallback)
  const handleDownloadCsvTemplate = () => {
    handleOpenTemplateModal();
  };

  // Export Filtered / All Roster Data to CSV
  const handleExportCsv = () => {
    const listToExport = filteredRoster.length > 0 ? filteredRoster : rosterList;
    if (listToExport.length === 0) {
      onShowToast('Tidak ada data jadwal shift untuk diekspor', 'warning');
      return;
    }

    const headers = ['No', 'Tanggal', 'NIK', 'Nama Staf', 'Divisi', 'Shift Kerja', 'Jam Masuk', 'Jam Pulang', 'Keterangan'];
    const rows = listToExport.map((r, idx) => {
      const emp = empMap[r.nik];
      return [
        String(idx + 1),
        r.tanggal,
        r.nik,
        emp?.nama || r.nik,
        emp?.divisi || 'Warehouse',
        r.shift,
        r.jam_masuk || '-',
        r.jam_pulang || '-',
        r.keterangan || '-',
      ];
    });

    const titleRow = `REKAPITULASI JADWAL ROSTER SHIFT GUDANG`;
    const filterInfo = selectedDate ? `Tanggal: ${selectedDate}` : `Semua Tanggal`;
    const shiftInfo = selectedShift !== 'all' ? `Shift: ${selectedShift}` : `Semua Shift`;

    const csvContent = [
      `"${titleRow}"`,
      `"${filterInfo} | ${shiftInfo} | Total: ${listToExport.length} Data"`,
      '',
      headers.join(','),
      ...rows.map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const dateTag = selectedDate || new Date().toISOString().slice(0, 10);
    link.setAttribute('download', `Jadwal_Roster_Shift_${dateTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast(`Berhasil mengekspor ${listToExport.length} data jadwal roster shift ke CSV`, 'success');
  };

  // Parse CSV File
  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!userIsAdmin) {
      onShowToast('Akses ditolak: Hanya Admin yang dapat mengimpor jadwal shift', 'error');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        if (!text) throw new Error('File kosong');

        const lines = text
          .split(/\r\n|\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);

        if (lines.length <= 1) {
          throw new Error('File CSV tidak memiliki baris data');
        }

        const delimiter = lines[0].includes(';') ? ';' : ',';
        const parseLine = (line: string): string[] => {
          const result: string[] = [];
          let cur = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
              if (inQuotes && line[i + 1] === '"') {
                cur += '"';
                i++;
              } else {
                inQuotes = !inQuotes;
              }
            } else if (char === delimiter && !inQuotes) {
              result.push(cur.trim());
              cur = '';
            } else {
              cur += char;
            }
          }
          result.push(cur.trim());
          return result;
        };

        const headerCols = parseLine(lines[0]).map((h) => h.toLowerCase());
        const nikIdx = headerCols.findIndex((h) => h.includes('nik'));
        const namaIdx = headerCols.findIndex((h) => h.includes('nama'));
        const tglIdx = headerCols.findIndex((h) => h.includes('tanggal') || h.includes('tgl') || h.includes('date'));
        const shiftIdx = headerCols.findIndex((h) => h.includes('shift'));
        const jmIdx = headerCols.findIndex((h) => h.includes('masuk') || h.includes('in'));
        const jpIdx = headerCols.findIndex((h) => h.includes('pulang') || h.includes('out'));
        const ketIdx = headerCols.findIndex((h) => h.includes('keterangan') || h.includes('ket') || h.includes('catatan'));

        const parsed: typeof parsedCsvRows = [];

        for (let i = 1; i < lines.length; i++) {
          const cols = parseLine(lines[i]);
          if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

          let rawNik = nikIdx >= 0 ? cols[nikIdx] : cols[0] || '';
          let rawNama = namaIdx >= 0 ? cols[namaIdx] : cols[1] || '';
          let rawTgl = tglIdx >= 0 ? cols[tglIdx] : cols[2] || '';
          let rawShift = shiftIdx >= 0 ? cols[shiftIdx] : cols[3] || 'Shift 1';
          let rawJm = jmIdx >= 0 ? cols[jmIdx] : cols[4] || '';
          let rawJp = jpIdx >= 0 ? cols[jpIdx] : cols[5] || '';
          let rawKet = ketIdx >= 0 ? cols[ketIdx] : cols[6] || '';

          // Normalize NIK
          rawNik = rawNik.replace(/['"]/g, '').trim().toUpperCase();
          rawNama = rawNama.replace(/['"]/g, '').trim();

          // Try match employee if NIK missing
          if (!rawNik && rawNama) {
            const found = karyawanList.find((k) => k.nama.toLowerCase() === rawNama.toLowerCase());
            if (found) rawNik = found.nik;
          }

          // Date format normalize (YYYY-MM-DD)
          rawTgl = rawTgl.replace(/['"]/g, '').trim();
          let validDate = rawTgl;
          if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(rawTgl)) {
            const [d, m, y] = rawTgl.split('/');
            validDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
          } else if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(rawTgl)) {
            const [d, m, y] = rawTgl.split('-');
            validDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
          }

          // Otomatis sinkronkan Jam Kerja sesuai aturan Shift (Shift Rules)
          rawShift = rawShift.replace(/['"]/g, '').trim();
          const resolvedHours = resolveShiftHours(rawShift, rawJm, rawJp);
          rawJm = resolvedHours.jamMasuk;
          rawJp = resolvedHours.jamPulang;

          let isValid = true;
          let errorMsg = '';

          if (!rawNik) {
            isValid = false;
            errorMsg = 'NIK tidak ditemukan / tidak valid';
          } else if (!/^\d{4}-\d{2}-\d{2}$/.test(validDate)) {
            isValid = false;
            errorMsg = 'Format tanggal harus YYYY-MM-DD';
          } else if (!rawShift) {
            isValid = false;
            errorMsg = 'Pilihan shift wajib diisi';
          }

          parsed.push({
            nik: rawNik,
            nama: rawNama || empMap[rawNik]?.nama || rawNik,
            tanggal: validDate,
            shift: rawShift,
            jam_masuk: rawJm,
            jam_pulang: rawJp,
            keterangan: rawKet,
            isValid,
            errorMsg,
          });
        }

        setParsedCsvRows(parsed);
        setIsImportModalOpen(true);
      } catch (err: any) {
        onShowToast(`Gagal membaca file CSV: ${err.message || 'Format tidak dikenali'}`, 'error');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  // Execute Import Valid CSV Rows
  const handleExecuteImport = async () => {
    const validRows = parsedCsvRows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      onShowToast('Tidak ada data valid yang dapat diimpor', 'warning');
      return;
    }

    setImporting(true);
    try {
      const payload = validRows.map((r) => {
        const hours = resolveShiftHours(r.shift, r.jam_masuk, r.jam_pulang);
        return {
          nik: r.nik,
          tanggal: r.tanggal,
          shift: r.shift,
          jam_masuk: hours.jamMasuk || null,
          jam_pulang: hours.jamPulang || null,
          keterangan: r.keterangan || 'Import CSV',
        };
      });

      const result = await batchSaveRosterShifts(payload);
      onShowToast(
        `Berhasil mengimpor ${result.success} jadwal shift ke database! Presensi otomatis disinkronkan.`,
        'success'
      );
      if (result.failed > 0) {
        onShowToast(`${result.failed} data gagal disimpan. Periksa kembali format data.`, 'warning');
      }
      setIsImportModalOpen(false);
      setParsedCsvRows([]);
      await loadData();
    } catch (err: any) {
      console.error('Execute import error:', err);
      onShowToast(`Gagal mengimpor jadwal: ${err.message || 'Error'}`, 'error');
    } finally {
      setImporting(false);
    }
  };

  // Navigate weekly view
  const handlePrevWeek = () => {
    const d = new Date(weeklyAnchorDate);
    d.setDate(d.getDate() - 7);
    setWeeklyAnchorDate(d);
  };

  const handleNextWeek = () => {
    const d = new Date(weeklyAnchorDate);
    d.setDate(d.getDate() + 7);
    setWeeklyAnchorDate(d);
  };

  const handleTodayWeek = () => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    setWeeklyAnchorDate(new Date(d.setDate(diff)));
  };

  // Helper badge color
  const getShiftBadgeStyle = (shiftName?: string | null) => {
    const safeShift = String(shiftName || '').trim();
    const match = DEFAULT_SHIFTS[safeShift];
    if (match) {
      return { bg: match.badgeBg, text: match.badgeText };
    }
    const sLower = safeShift.toLowerCase();
    if (sLower.includes('bolos') || sLower.includes('alpha')) return { bg: DEFAULT_SHIFTS['Bolos'].badgeBg, text: DEFAULT_SHIFTS['Bolos'].badgeText };
    if (sLower.includes('3b')) return { bg: DEFAULT_SHIFTS['Shift 3b'].badgeBg, text: DEFAULT_SHIFTS['Shift 3b'].badgeText };
    if (sLower.includes('3a') || sLower.includes('3')) return { bg: DEFAULT_SHIFTS['Shift 3a'].badgeBg, text: DEFAULT_SHIFTS['Shift 3a'].badgeText };
    if (sLower.includes('1')) return { bg: DEFAULT_SHIFTS['Shift 1'].badgeBg, text: DEFAULT_SHIFTS['Shift 1'].badgeText };
    if (sLower.includes('2')) return { bg: DEFAULT_SHIFTS['Shift 2'].badgeBg, text: DEFAULT_SHIFTS['Shift 2'].badgeText };
    if (sLower.includes('libur') || sLower.includes('off')) return { bg: DEFAULT_SHIFTS['Libur'].badgeBg, text: DEFAULT_SHIFTS['Libur'].badgeText };
    if (sLower.includes('cuti')) return { bg: DEFAULT_SHIFTS['Cuti'].badgeBg, text: DEFAULT_SHIFTS['Cuti'].badgeText };
    if (sLower.includes('izin') || sLower.includes('ijin')) return { bg: DEFAULT_SHIFTS['Izin'].badgeBg, text: DEFAULT_SHIFTS['Izin'].badgeText };
    if (sLower.includes('sakit')) return { bg: DEFAULT_SHIFTS['Sakit'].badgeBg, text: DEFAULT_SHIFTS['Sakit'].badgeText };
    return { bg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700', text: 'text-slate-700 dark:text-slate-300' };
  };

  // Computed helper for Template Modal employee filtering
  const filteredEmployeesForTemplate = useMemo(() => {
    return karyawanList.filter((k) => {
      if (templateDeptFilter !== 'all' && k.divisi !== templateDeptFilter) {
        return false;
      }
      if (templateEmployeeSearch.trim()) {
        const q = templateEmployeeSearch.toLowerCase().trim();
        const text = `${k.nik} ${k.nama || ''} ${k.divisi || ''} ${k.jabatan || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [karyawanList, templateDeptFilter, templateEmployeeSearch]);

  const templateDatesCount = useMemo(() => {
    return getDatesInRange(templateStartDate, templateEndDate).length;
  }, [templateStartDate, templateEndDate]);

  const templateTotalRowsCount = useMemo(() => {
    return templateDatesCount * selectedTemplateEmployeeNiks.length;
  }, [templateDatesCount, selectedTemplateEmployeeNiks]);

  return (
    <div className="space-y-4 sm:space-y-6 pb-12">
      {/* TOP STATS & ACTIONS BAR */}
      <div className="bg-white dark:bg-[#131d31] rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="p-2 rounded-xl bg-primary-500/10 text-primary-500 dark:text-primary-400">
                <Calendar className="w-5 h-5" />
              </span>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                {rosterMode === 'jadwal' ? 'Jadwal Roster Shift Gudang' : 'Roster Hasil Absensi Karyawan'}
              </h2>
              <PageInfoButton title={rosterMode === 'jadwal' ? 'Info Jadwal Roster' : 'Info Hasil Absensi'}>
                <p>
                  {rosterMode === 'jadwal'
                    ? 'Menampilkan & mengatur jadwal shift kerja murni (Shift 1/2/3/Libur) tanpa tertumpuk status absensi.'
                    : 'Menampilkan & mengedit hasil presensi aktual (Tepat Waktu, Telat, Cuti/Sakit/Izin, Bolos) tanpa mengubah Jadwal Shift.'}
                </p>
              </PageInfoButton>
              {userIsAdmin ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <Shield className="w-3 h-3" /> Admin Mode
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                  <Lock className="w-3 h-3" /> Mode Tinjau
                </span>
              )}
            </div>

            {/* 2 Opsi Tampilan Roster Terpisah: Jadwal Shift vs Hasil Absensi */}
            <div className="inline-flex items-center gap-1 p-1 mt-3 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRosterMode('jadwal')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                  rosterMode === 'jadwal'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Jadwal Shift</span>
              </button>
              <button
                type="button"
                onClick={() => setRosterMode('absensi')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                  rosterMode === 'absensi'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Hasil Absensi</span>
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Top Save Button when Monthly Matrix has unsaved drafts (Admin Only) */}
            {userIsAdmin && Object.keys(matrixDrafts).length > 0 && (
              <button
                type="button"
                onClick={() => handleSaveAllMatrixDrafts()}
                disabled={isSavingMatrixDrafts}
                className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/25 flex items-center gap-1.5 cursor-pointer animate-pulse"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isSavingMatrixDrafts
                    ? 'Menyimpan...'
                    : `💾 Simpan Data Shift (${Object.keys(matrixDrafts).length})`}
                </span>
              </button>
            )}

            {/* Generator & Download Template CSV (Admin Only) */}
            {userIsAdmin && (
              <button
                type="button"
                onClick={handleOpenTemplateModal}
                className="px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                title="Buat template jadwal shift dengan pilihan range tanggal & daftar karyawan"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-500" />
                <span>Template Jadwal Shift</span>
              </button>
            )}

            {/* Export Roster CSV */}
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Ekspor daftar jadwal roster saat ini ke file CSV"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>

            {/* Import CSV (Admin Only) */}
            {userIsAdmin && (
              <>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleCsvFileUpload}
                  accept=".csv,text/csv"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Upload jadwal shift massal via CSV"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Import CSV</span>
                </button>

                {/* Add Shift Button */}
                <button
                  type="button"
                  onClick={() => handleOpenEdit()}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-primary-600 hover:bg-primary-500 text-white shadow-sm shadow-primary-500/20 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Shift</span>
                </button>
              </>
            )}

            {/* Refresh Button */}
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              title="Segarkan Data"
            >
              <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* SUMMARY STATS TILES (Terpisah sesuai Mode Aktif) */}
        {rosterMode === 'jadwal' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-0.5">
                Total Jadwal
              </span>
              <span className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-100">
                {summaryStats.total} <span className="text-[11px] font-normal text-slate-400">entri</span>
              </span>
            </div>

            <div className="bg-blue-50/50 dark:bg-blue-950/30 p-3 rounded-2xl border border-blue-100 dark:border-blue-900/40">
              <span className="text-[10px] font-black text-blue-500 uppercase tracking-wider block mb-0.5">
                Shift 1 (08:00)
              </span>
              <span className="text-base sm:text-lg font-black text-blue-700 dark:text-blue-300">
                {summaryStats.s1}
              </span>
            </div>

            <div className="bg-indigo-50/50 dark:bg-indigo-950/30 p-3 rounded-2xl border border-indigo-100 dark:border-indigo-900/40">
              <span className="text-[10px] font-black text-indigo-500 uppercase tracking-wider block mb-0.5">
                Shift 2 (09:00)
              </span>
              <span className="text-base sm:text-lg font-black text-indigo-700 dark:text-indigo-300">
                {summaryStats.s2}
              </span>
            </div>

            <div className="bg-purple-50/50 dark:bg-purple-950/30 p-3 rounded-2xl border border-purple-100 dark:border-purple-900/40">
              <span className="text-[10px] font-black text-purple-500 uppercase tracking-wider block mb-0.5">
                Shift 3a (12:00)
              </span>
              <span className="text-base sm:text-lg font-black text-purple-700 dark:text-purple-300">
                {summaryStats.s3a}
              </span>
            </div>

            <div className="bg-teal-50/50 dark:bg-teal-950/30 p-3 rounded-2xl border border-teal-100 dark:border-teal-900/40">
              <span className="text-[10px] font-black text-teal-500 uppercase tracking-wider block mb-0.5">
                Shift 3b (11:00)
              </span>
              <span className="text-base sm:text-lg font-black text-teal-700 dark:text-teal-300">
                {summaryStats.s3b}
              </span>
            </div>

            <div className="bg-rose-50/50 dark:bg-rose-950/30 p-3 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              <span className="text-[10px] font-black text-rose-500 uppercase tracking-wider block mb-0.5">
                Libur (Off)
              </span>
              <span className="text-base sm:text-lg font-black text-rose-700 dark:text-rose-300">
                {summaryStats.libur}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="bg-emerald-50/60 dark:bg-emerald-950/30 p-3 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50">
              <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider block mb-0.5">
                Tepat Waktu ({selectedMonthYear})
              </span>
              <span className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-300">
                {attendanceSummaryStats.tepatWaktu}
              </span>
            </div>

            <div className="bg-amber-50/70 dark:bg-amber-950/30 p-3 rounded-2xl border border-amber-200 dark:border-amber-900/50">
              <span className="text-[10px] font-black text-amber-600 uppercase tracking-wider block mb-0.5">
                Terlambat
              </span>
              <span className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-300">
                {attendanceSummaryStats.terlambat}
              </span>
            </div>

            <div className="bg-orange-50/70 dark:bg-orange-950/30 p-3 rounded-2xl border border-orange-200 dark:border-orange-900/50">
              <span className="text-[10px] font-black text-orange-600 uppercase tracking-wider block mb-0.5">
                Tak Absen Pulang
              </span>
              <span className="text-base sm:text-lg font-black text-orange-700 dark:text-orange-300">
                {attendanceSummaryStats.takPulang}
              </span>
            </div>

            <div className="bg-teal-50/60 dark:bg-teal-950/30 p-3 rounded-2xl border border-teal-200 dark:border-teal-900/50">
              <span className="text-[10px] font-black text-teal-600 uppercase tracking-wider block mb-0.5">
                Cuti / Izin / Sakit
              </span>
              <span className="text-base sm:text-lg font-black text-teal-700 dark:text-teal-300">
                {attendanceSummaryStats.cutiIzinSakit}
              </span>
            </div>

            <div className="bg-red-50/80 dark:bg-red-950/50 p-3 rounded-2xl border border-red-200 dark:border-red-900/60">
              <span className="text-[10px] font-black text-red-600 dark:text-red-400 uppercase tracking-wider block mb-0.5">
                Bolos (Alpha)
              </span>
              <span className="text-base sm:text-lg font-black text-red-700 dark:text-red-300">
                {attendanceSummaryStats.bolos}
              </span>
            </div>

            <div className="bg-rose-50/50 dark:bg-rose-950/30 p-3 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              <span className="text-[10px] font-black text-rose-500 uppercase tracking-wider block mb-0.5">
                Libur (Off)
              </span>
              <span className="text-base sm:text-lg font-black text-rose-700 dark:text-rose-300">
                {attendanceSummaryStats.libur}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* FILTER & VIEW CONTROLS */}
      <div className="bg-white dark:bg-[#131d31] rounded-3xl p-3.5 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        {/* Left: Search & Filter dropdowns */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 flex-1">
          {/* Primary Mobile Row: Search Box + Filter Toggle Button */}
          <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari NIK, Nama staf, Divisi..."
                className="w-full pl-9 pr-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-medium"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsMobileFilterOpen((prev) => !prev)}
              className={`sm:hidden px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                isMobileFilterOpen || selectedShift !== 'all' || selectedDepartment !== 'all'
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter</span>
              {(selectedShift !== 'all' || selectedDepartment !== 'all') && (
                <span className="w-2 h-2 rounded-full bg-indigo-600" />
              )}
            </button>
          </div>

          {/* Collapsible Secondary Filters on Mobile, Always Visible on Desktop (sm:flex) */}
          <div
            className={`${
              isMobileFilterOpen ? 'flex' : 'hidden sm:flex'
            } flex-wrap items-center gap-2 sm:gap-2.5 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800/80`}
          >
            {/* Date Picker & Quick Toggles */}
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-bold"
              />
              {selectedDate ? (
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="px-2.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  title="Tampilkan semua jadwal tanpa filter tanggal"
                >
                  Semua
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const y = now.getFullYear();
                    const m = String(now.getMonth() + 1).padStart(2, '0');
                    const d = String(now.getDate()).padStart(2, '0');
                    setSelectedDate(`${y}-${m}-${d}`);
                  }}
                  className="px-2.5 py-2 rounded-xl text-xs font-bold bg-primary-50 dark:bg-primary-950/50 text-primary-600 dark:text-primary-400 border border-primary-200 dark:border-primary-800 hover:bg-primary-100 transition-colors cursor-pointer"
                  title="Kembali ke hari ini"
                >
                  Hari Ini
                </button>
              )}
            </div>

            {/* Shift / Status Filter Dropdown */}
            {rosterMode === 'jadwal' ? (
              <select
                value={selectedShift}
                onChange={(e) => setSelectedShift(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-bold"
              >
                <option value="all">Semua Shift</option>
                <option value="Shift 1">Shift 1 (08:00 - 17:00)</option>
                <option value="Shift 2">Shift 2 (09:00 - 18:00)</option>
                <option value="Shift 3a">Shift 3a (12:00 - 21:00)</option>
                <option value="Shift 3b">Shift 3b (11:00 - 20:00)</option>
                <option value="Libur">Libur (Off)</option>
              </select>
            ) : (
              <select
                value={attendanceStatusFilter}
                onChange={(e) => setAttendanceStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-bold"
              >
                <option value="ALL">Semua Hasil Absensi</option>
                <option value="TEPAT_WAKTU">Tepat Waktu (Hadir)</option>
                <option value="TERLAMBAT">Terlambat</option>
                <option value="TAK_PULANG">Tak Absen Pulang</option>
                <option value="LEAVE">Cuti / Izin / Sakit</option>
                <option value="BOLOS">Bolos / Alpha</option>
                <option value="LIBUR">Libur / Pra-Join</option>
              </select>
            )}

            {/* Department Filter */}
            {departments.length > 0 && (
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-bold"
              >
                <option value="all">Semua Divisi</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            {/* Reset Filters */}
            {(searchQuery || selectedShift !== 'all' || selectedDepartment !== 'all' || attendanceStatusFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedShift('all');
                  setSelectedDepartment('all');
                  setAttendanceStatusFilter('ALL');
                }}
                className="p-2 rounded-xl text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: View Mode Toggle (Swipe Horizontal on Mobile, Never Stack Vertically) */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar whitespace-nowrap w-full md:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
              viewMode === 'monthly'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Matriks Sebulan (1–31)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('weekly')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
              viewMode === 'weekly'
                ? 'bg-white dark:bg-[#131d31] text-primary-600 dark:text-primary-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Mingguan</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white dark:bg-[#131d31] text-primary-600 dark:text-primary-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            <span>Tabel Harian</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
              viewMode === 'cards'
                ? 'bg-white dark:bg-[#131d31] text-primary-600 dark:text-primary-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Kartu</span>
          </button>
        </div>
      </div>

      {/* MAIN VIEW CONTENTS */}
      {loading ? (
        <div className="bg-white dark:bg-[#131d31] rounded-3xl p-12 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center">
          <RotateCcw className="w-8 h-8 text-primary-500 animate-spin mb-3" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Memuat Jadwal Roster Shift...</p>
        </div>
      ) : viewMode === 'table' && rosterMode === 'absensi' ? (
        /* TABLE VIEW — HASIL ABSENSI HARIAN */
        (() => {
          const targetDate =
            selectedDate ||
            `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
              new Date().getDate()
            ).padStart(2, '0')}`;
          const rows = matrixEmployees
            .map((emp) => ({ emp, att: resolveAttendanceCell(emp, targetDate) }))
            .filter(({ att }) => matchesAttendanceFilter(att.code));
          return (
            <div className="bg-white dark:bg-[#131d31] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-indigo-50/50 dark:bg-indigo-950/30 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-indigo-800 dark:text-indigo-200">
                  Hasil Absensi Tanggal <span className="font-mono">{targetDate}</span> ({rows.length} Staf)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mengedit hasil absensi hanya memperbarui log presensi &amp; tidak mengubah Jadwal Shift.
                </span>
              </div>
              {/* MOBILE APP LIST (< md) */}
              <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {rows.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Tidak ada data hasil absensi yang cocok dengan filter.
                  </div>
                ) : (
                  rows.map(({ emp, att }) => {
                    const shiftBadge = getShiftBadgeStyle(att.rosterShift);
                    return (
                      <div key={`m_att_${emp.nik}`} className="px-3.5 py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">{emp.nama}</div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {emp.nik} · <span className="font-sans">{emp.divisi || 'Warehouse'}</span>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10.5px] font-extrabold border shrink-0 ${att.badgeBg} ${att.badgeText}`}
                          >
                            {att.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                                att.rosterShift !== '-'
                                  ? `${shiftBadge.bg} ${shiftBadge.text}`
                                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                              }`}
                            >
                              {att.rosterShift}
                            </span>
                            <span className="font-mono text-slate-600 dark:text-slate-300">
                              {att.jamMasuk || att.jamPulang ? `${att.jamMasuk || '-'} – ${att.jamPulang || '-'}` : '-'}
                            </span>
                          </div>

                          {userIsAdmin && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditAbsensi(emp, targetDate)}
                              className="h-8 px-2.5 rounded-lg text-[11px] font-bold border border-indigo-200 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                        </div>

                        {att.presensiRec?.catatan && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{att.presensiRec.catatan}</div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* DESKTOP TABLE (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px] font-black tracking-wider">
                      <th className="py-3 px-4">Karyawan / Staf</th>
                      <th className="py-3 px-4">Jadwal Shift</th>
                      <th className="py-3 px-4">Hasil Absensi</th>
                      <th className="py-3 px-4">Jam Aktual</th>
                      <th className="py-3 px-4">Catatan</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map(({ emp, att }) => {
                      const shiftBadge = getShiftBadgeStyle(att.rosterShift);
                      return (
                        <tr key={emp.nik} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900 dark:text-white">{emp.nama}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {emp.nik} · {emp.divisi || 'Warehouse'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border inline-block ${
                                att.rosterShift !== '-'
                                  ? `${shiftBadge.bg} ${shiftBadge.text}`
                                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                              }`}
                            >
                              {att.rosterShift}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border inline-flex items-center gap-1 ${att.badgeBg} ${att.badgeText}`}
                            >
                              {att.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                            {att.jamMasuk || att.jamPulang
                              ? `${att.jamMasuk || '-'} – ${att.jamPulang || '-'}`
                              : '-'}
                          </td>
                          <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                            {att.presensiRec?.catatan || '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {userIsAdmin ? (
                              <button
                                type="button"
                                onClick={() => handleOpenEditAbsensi(emp, targetDate)}
                                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 cursor-pointer inline-flex items-center gap-1"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit Absensi</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Read-only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          Tidak ada data hasil absensi yang cocok dengan filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()
      ) : viewMode === 'table' ? (
        /* TABLE VIEW — JADWAL SHIFT */
        <div className="bg-white dark:bg-[#131d31] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          {/* MOBILE APP LIST (< md) */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredRoster.slice(0, rosterVisibleCount).map((r, rowIdx) => {
              const emp = empMap[r.nik];
              const badgeStyle = getShiftBadgeStyle(r.shift);
              return (
                <div key={`m_ros_${r.id ?? `${r.nik}_${r.tanggal}_${rowIdx}`}`} className="px-3.5 py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        {emp?.nama || r.nik}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {r.tanggal} · {r.nik} · <span className="font-sans">{emp?.divisi || 'Warehouse'}</span>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border shrink-0 inline-flex items-center gap-1 ${badgeStyle.bg} ${badgeStyle.text}`}
                    >
                      <Clock className="w-3 h-3 opacity-70" />
                      {r.shift}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="text-slate-500 min-w-0 truncate">
                      {r.jam_masuk && r.jam_pulang ? (
                        <span className="font-mono mr-2">{r.jam_masuk}–{r.jam_pulang}</span>
                      ) : null}
                      {r.keterangan && <span>{r.keterangan}</span>}
                    </div>
                    {userIsAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(r)}
                          className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer"
                          title="Edit Jadwal Shift"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteShift(r.id)}
                          disabled={deletingId === r.id}
                          className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-rose-500 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                          title="Hapus Jadwal"
                        >
                          {deletingId === r.id ? (
                            <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* DESKTOP TABLE (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px] font-black tracking-wider">
                  <th className="py-3.5 px-4">Tanggal</th>
                  <th className="py-3.5 px-4">Karyawan / Staf</th>
                  <th className="py-3.5 px-4">Divisi & Jabatan</th>
                  <th className="py-3.5 px-4">Shift & Jam Kerja</th>
                  <th className="py-3.5 px-4">Catatan / Tugas</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                {filteredRoster.slice(0, rosterVisibleCount).map((r, rowIdx) => {
                  const emp = empMap[r.nik];
                  const badgeStyle = getShiftBadgeStyle(r.shift);
                  const isInlineOpen = inlineOpenRowId === r.id;
                  const isInlineSaving = inlineSavingRowId === r.id;

                  return (
                    <tr
                      key={r.id ?? `${r.nik}_${r.tanggal}_${rowIdx}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      {/* Tanggal */}
                      <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {r.tanggal}
                      </td>

                      {/* Karyawan */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-primary-500/10 text-primary-600 dark:text-primary-400 font-black flex items-center justify-center text-xs shrink-0">
                            {emp?.nama ? emp.nama.slice(0, 2).toUpperCase() : (r.nik || '-').slice(0, 2)}
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {emp?.nama || r.nik}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              NIK: {r.nik}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Divisi & Jabatan */}
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold">
                          {emp?.divisi || 'Warehouse'}
                        </span>
                        {emp?.jabatan && (
                          <div className="text-[10px] text-slate-400 mt-0.5">{emp.jabatan}</div>
                        )}
                      </td>

                      {/* Shift & Quick Inline Droplist */}
                      <td className="py-3 px-4 relative">
                        {userIsAdmin ? (
                          <div className="relative inline-block">
                            <button
                              type="button"
                              onClick={() => setInlineOpenRowId(isInlineOpen ? null : r.id)}
                              disabled={isInlineSaving}
                              className={`px-2.5 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${badgeStyle.bg} ${badgeStyle.text} hover:opacity-85 shadow-2xs`}
                              title="Klik untuk ubah shift cepat"
                            >
                              {isInlineSaving ? (
                                <RotateCcw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Clock className="w-3 h-3 opacity-70" />
                              )}
                              <span>{r.shift}</span>
                              <ChevronDown className="w-3 h-3 opacity-60" />
                            </button>

                            {/* Dropdown Menu for Quick Change */}
                            {isInlineOpen && (
                              <div className="absolute left-0 top-full mt-1.5 z-40 w-48 bg-white dark:bg-[#131d31] rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 animate-in fade-in zoom-in-95 duration-100">
                                <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                                  Pilih Shift Cepat
                                </div>
                                {allShiftOptions.map((opt) => (
                                  <button
                                    key={opt.name}
                                    type="button"
                                    onClick={() => handleQuickInlineShiftChange(r, opt.name)}
                                    className={`w-full px-3 py-2 text-left text-xs font-bold flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                                      r.shift === opt.name
                                        ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/30'
                                        : 'text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <div>
                                      <div className="font-extrabold">{opt.name}</div>
                                      <div className="text-[10px] font-normal text-slate-400">
                                        {opt.masuk ? `${opt.masuk} - ${opt.pulang}` : 'Non-Aktif'}
                                      </div>
                                    </div>
                                    {r.shift === opt.name && <Check className="w-3.5 h-3.5 text-primary-500" />}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 ${badgeStyle.bg} ${badgeStyle.text}`}
                          >
                            <Clock className="w-3 h-3 opacity-70" />
                            <span>{r.shift}</span>
                          </span>
                        )}

                        {r.jam_masuk && r.jam_pulang && (
                          <div className="text-[10px] font-mono text-slate-400 mt-1">
                            {r.jam_masuk} - {r.jam_pulang}
                          </div>
                        )}
                      </td>

                      {/* Catatan */}
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                        {r.keterangan || '-'}
                      </td>

                      {/* Aksi (Admin Only) */}
                      <td className="py-3 px-4 text-right">
                        {userIsAdmin ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(r)}
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-primary-50 hover:text-primary-600 dark:hover:bg-primary-950 dark:hover:text-primary-400 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                              title="Edit Jadwal Shift Lengkap"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteShift(r.id)}
                              disabled={deletingId === r.id}
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                              title="Hapus Jadwal"
                            >
                              {deletingId === r.id ? (
                                <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-[10px] italic">
                            Read-only
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredRoster.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center">
                        <Calendar className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          Tidak ada jadwal roster shift yang sesuai kriteria pencarian
                        </p>
                        {userIsAdmin && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit()}
                            className="mt-3 px-3.5 py-1.5 rounded-xl bg-primary-500/10 text-primary-600 dark:text-primary-400 font-bold text-xs hover:bg-primary-500/20 cursor-pointer"
                          >
                            + Tambah Jadwal Shift Baru
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredRoster.length > rosterVisibleCount && (
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Menampilkan {rosterVisibleCount} dari {filteredRoster.length} jadwal shift</span>
              <button
                type="button"
                onClick={() => setRosterVisibleCount((prev) => prev + 100)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Tampilkan Lebih Banyak (+100)
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'cards' && rosterMode === 'absensi' ? (
        /* CARDS VIEW — HASIL ABSENSI HARIAN */
        (() => {
          const targetDate =
            selectedDate ||
            `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
              new Date().getDate()
            ).padStart(2, '0')}`;
          const rows = matrixEmployees
            .map((emp) => ({ emp, att: resolveAttendanceCell(emp, targetDate) }))
            .filter(({ att }) => matchesAttendanceFilter(att.code));
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {rows.map(({ emp, att }) => {
                const shiftBadge = getShiftBadgeStyle(att.rosterShift);
                return (
                  <div
                    key={emp.nik}
                    className="bg-white dark:bg-[#131d31] rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">
                            {emp.nama}
                          </h4>
                          <span className="text-[10px] font-mono text-slate-400">
                            {emp.nik} · {emp.divisi || 'Warehouse'}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border shrink-0 ${att.badgeBg} ${att.badgeText}`}
                        >
                          {att.shortCode}
                        </span>
                      </div>
                      <div className="space-y-1.5 text-xs py-2 border-y border-slate-100 dark:border-slate-800">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Tanggal:</span>
                          <span className="font-mono font-bold">{targetDate}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">Jadwal Shift:</span>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${shiftBadge.bg} ${shiftBadge.text}`}>
                            {att.rosterShift}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Hasil Absensi:</span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">{att.label}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Jam Aktual:</span>
                          <span className="font-mono font-bold">
                            {att.jamMasuk || att.jamPulang ? `${att.jamMasuk || '-'} – ${att.jamPulang || '-'}` : '-'}
                          </span>
                        </div>
                      </div>
                    </div>
                    {userIsAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditAbsensi(emp, targetDate)}
                        className="w-full py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold hover:bg-indigo-100 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Edit Hasil Absensi</span>
                      </button>
                    )}
                  </div>
                );
              })}
              {rows.length === 0 && (
                <div className="col-span-full bg-white dark:bg-[#131d31] rounded-3xl p-12 text-center text-slate-400 border border-slate-200/80 dark:border-slate-800">
                  Tidak ada data hasil absensi yang ditemukan
                </div>
              )}
            </div>
          );
        })()
      ) : viewMode === 'cards' ? (
        /* CARDS VIEW — JADWAL SHIFT */
        <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {filteredRoster.slice(0, rosterVisibleCount).map((r, cardIdx) => {
            const emp = empMap[r.nik];
            const badgeStyle = getShiftBadgeStyle(r.shift);

            return (
              <div
                key={r.id ?? `${r.nik}_${r.tanggal}_${cardIdx}`}
                className="bg-white dark:bg-[#131d31] rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-primary-500/10 text-primary-600 dark:text-primary-400 font-black flex items-center justify-center text-sm">
                        {emp?.nama ? emp.nama.slice(0, 2).toUpperCase() : (r.nik || '-').slice(0, 2)}
                      </div>
                      <div>
                        <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white leading-tight">
                          {emp?.nama || r.nik}
                        </h4>
                        <span className="text-[10px] font-mono text-slate-400 block">
                          NIK: {r.nik}
                        </span>
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {emp?.divisi || 'Warehouse'}
                    </span>
                  </div>

                  <div className="space-y-2 py-2 border-y border-slate-100 dark:border-slate-800/80 my-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Tanggal:</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                        {r.tanggal}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Shift:</span>
                      <span
                        className={`px-2 py-0.5 rounded-lg font-extrabold border ${badgeStyle.bg} ${badgeStyle.text}`}
                      >
                        {r.shift}
                      </span>
                    </div>

                    {r.jam_masuk && r.jam_pulang && (
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-slate-400 font-sans">Jam Kerja:</span>
                        <span className="text-slate-600 dark:text-slate-300 font-bold">
                          {r.jam_masuk} - {r.jam_pulang}
                        </span>
                      </div>
                    )}

                    {r.keterangan && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 italic bg-slate-50 dark:bg-slate-900/60 p-2 rounded-xl">
                        "{r.keterangan}"
                      </div>
                    )}
                  </div>
                </div>

                {userIsAdmin && (
                  <div className="flex items-center justify-end gap-2 pt-2 mt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(r)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-primary-50 hover:text-primary-600 dark:hover:bg-primary-950 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteShift(r.id)}
                      disabled={deletingId === r.id}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {filteredRoster.length === 0 && (
            <div className="col-span-full bg-white dark:bg-[#131d31] rounded-3xl p-12 text-center text-slate-400 border border-slate-200/80 dark:border-slate-800">
              Tidak ada data shift yang ditemukan
            </div>
          )}
        </div>
        {filteredRoster.length > rosterVisibleCount && (
          <div className="p-4 bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>Menampilkan {rosterVisibleCount} dari {filteredRoster.length} jadwal shift</span>
            <button
              type="button"
              onClick={() => setRosterVisibleCount((prev) => prev + 100)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Tampilkan Lebih Banyak (+100)
            </button>
          </div>
        )}
        </div>
      ) : viewMode === 'monthly' ? (
        /* INTERACTIVE MONTHLY SPREADSHEET MATRIX (1 BULAN PENUH x BANYAK KARYAWAN) */
        <div className="bg-white dark:bg-[#131d31] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-2.5 sm:p-5 space-y-3 sm:space-y-4 overflow-hidden select-none relative">
          {/* Row 1: Month Selector, Display Style Switcher & Unsaved Drafts Action Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => handleChangeMonth(-1)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="Bulan Sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={selectedMonthYear}
                  onChange={(e) => e.target.value && setSelectedMonthYear(e.target.value)}
                  className="px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 font-mono cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => handleChangeMonth(1)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="Bulan Berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setSelectedMonthYear(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Bulan Ini
                </button>
              </div>

              {/* Dual Monthly Display Style Switcher: Tabel Geser vs Kalender per Staf (Sangat Nyaman di HP) */}
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMonthlyDisplayStyle('grid')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                    monthlyDisplayStyle === 'grid'
                      ? 'bg-white dark:bg-[#131d31] text-indigo-600 dark:text-indigo-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Tabel Matriks 1–31 (Kolom nama kompak di HP)"
                >
                  <TableIcon className="w-3 h-3" />
                  <span>Tabel Geser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyDisplayStyle('staff_calendar')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
                    monthlyDisplayStyle === 'staff_calendar'
                      ? 'bg-white dark:bg-[#131d31] text-indigo-600 dark:text-indigo-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Kalender Bulanan per Staf (7 Kolom Sen–Min, 100% terbaca di layar HP tanpa geser samping)"
                >
                  <CalendarDays className="w-3 h-3" />
                  <span>Kalender Staf</span>
                </button>
              </div>

              <span className="hidden sm:inline text-xs font-bold text-slate-500 dark:text-slate-400">
                ({monthlyDays.length} Hari × {matrixEmployees.length} Staf)
              </span>
            </div>

            {/* Save / Reset Drafts + Mobile Generator Toggle (Hanya untuk Mode Jadwal Shift) */}
            {rosterMode === 'jadwal' && (
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                {userIsAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsMobileGeneratorOpen((prev) => !prev)}
                    className={`lg:hidden px-3 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isMobileGeneratorOpen
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isMobileGeneratorOpen ? 'Tutup Generator Massal' : '⚡ Generator Massal & Info Pola'}</span>
                  </button>
                )}

                {userIsAdmin && (
                  <div className="flex flex-wrap items-center gap-2 ml-auto sm:ml-0">
                    {Object.keys(matrixDrafts).length > 0 && (
                      <>
                        <span className="hidden sm:inline-flex px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-extrabold">
                          ⚡ {Object.keys(matrixDrafts).length} Belum Disimpan
                        </span>
                        <button
                          type="button"
                          onClick={() => setMatrixDrafts({})}
                          disabled={isSavingMatrixDrafts}
                          className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          Reset Draft
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSaveAllMatrixDrafts()}
                      disabled={isSavingMatrixDrafts || Object.keys(matrixDrafts).length === 0}
                      className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black text-white shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-all ${
                        Object.keys(matrixDrafts).length > 0
                          ? 'bg-emerald-600 hover:bg-emerald-500 ring-2 ring-emerald-400/50'
                          : 'bg-indigo-600 hover:bg-indigo-500'
                      }`}
                    >
                      {isSavingMatrixDrafts ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                          <span>Menyimpan ({Object.keys(matrixDrafts).length})...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>💾 Simpan ({Object.keys(matrixDrafts).length})</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapsible on Mobile (<1024px), Always Visible on Desktop (lg:block): Pola Reguler Banner + Bulk Month Generator (Hanya Mode Jadwal Shift) */}
          {rosterMode === 'jadwal' && (
          <div className={`${isMobileGeneratorOpen ? 'block' : 'hidden lg:block'} space-y-3`}>
            {/* Pola Reguler Information Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/60 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 dark:text-slate-200">
                <span className="font-black text-indigo-700 dark:text-indigo-300">📋 Aturan Pola Reguler Bulanan:</span>
                <span className="font-bold">• Libur Rutin: <strong className="text-rose-600 dark:text-rose-400">Hari Minggu (OFF)</strong></span>
                <span className="font-mono font-bold text-blue-700 dark:text-blue-300">• Shift 1: 08:00 - 17:00</span>
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">• Shift 2: 09:00 - 18:00</span>
                <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                  • Shift 3: <span className="underline">3a</span> 12:00 - 21:00 (Senin–Jumat) &amp; <span className="underline text-teal-700 dark:text-teal-300">3b</span> 11:00 - 20:00 (Sabtu)
                </span>
              </div>
              {!userIsAdmin && (
                <span className="text-[11px] font-bold text-slate-500 italic">
                  🔒 Pengaturan jadwal dikunci khusus Admin / Superadmin
                </span>
              )}
            </div>

            {userIsAdmin && (
              <div className="bg-slate-50/90 dark:bg-slate-900/70 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>1. Atur Shift Bulanan Massal ({selectedMatrixNiks.length} Staf Tercentang)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedMatrixNiks(matrixEmployees.map((k) => k.nik))}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400 cursor-pointer"
                    >
                      Centang Semua ({matrixEmployees.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMatrixNiks([])}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-500 cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkMonthShiftPattern}
                    onChange={(e) => setBulkMonthShiftPattern(e.target.value)}
                    className="w-full sm:w-auto px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    title="Pilih Pola Shift Bulanan"
                  >
                    <option value="Shift 1">Pola Reguler: Shift 1 (08:00 - 17:00)</option>
                    <option value="Shift 2">Pola Reguler: Shift 2 (09:00 - 18:00)</option>
                    <option value="Shift 3">Pola Reguler: Shift 3 (Sen-Jum 3a 12-21 | Sabtu 3b 11-20)</option>
                    <option value="Shift 3a">Khusus: Full Shift 3a (12:00 - 21:00)</option>
                    <option value="Shift 3b">Khusus: Full Shift 3b (11:00 - 20:00)</option>
                    <option value="ROTASI_MINGGUAN">Pola: Rotasi Mingguan (Minggu 1 S1, Minggu 2 S2)</option>
                    <option value="SPLIT_TIM_1_2">Pola: Bagi 2 Tim Otomatis (50% Shift 1, 50% Shift 2)</option>
                  </select>

                  <select
                    value={bulkMonthOffRule}
                    onChange={(e) => setBulkMonthOffRule(e.target.value)}
                    className="w-full sm:w-auto px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    title="Pilih Aturan Hari Libur Rutin"
                  >
                    <option value="OFF_0">Libur Setiap Hari Minggu (Pola Reguler)</option>
                    <option value="OFF_WEEKEND">Libur Sabtu &amp; Minggu (5 Hari Kerja)</option>
                    <option value="ROTATING_OFF">⚡ Libur Bergilir Otomatis (Sen–Min Merata)</option>
                    <option value="OFF_1">Libur Setiap Senin</option>
                    <option value="OFF_2">Libur Setiap Selasa</option>
                    <option value="OFF_3">Libur Setiap Rabu</option>
                    <option value="OFF_4">Libur Setiap Kamis</option>
                    <option value="OFF_5">Libur Setiap Jumat</option>
                    <option value="OFF_6">Libur Setiap Sabtu</option>
                    <option value="NO_OFF">Tanpa Libur (Full Sebulan)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => handleBulkFillMonthlyMatrix(undefined, false)}
                    className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    title="Isi ke tabel matriks untuk ditinjau/diedit sebelum disimpan"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Isi ke Tabel Sebulan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBulkFillMonthlyMatrix(undefined, true)}
                    disabled={isSavingMatrixDrafts}
                    className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                    title="Isi jadwal sebulan penuh dan langsung simpan ke database"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Isi &amp; Langsung Simpan</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Always-Accessible Compact Bar: Kuas Shift (Jadwal) ATAU Filter Status Absensi + Rentang Tanggal */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5 bg-slate-50/90 dark:bg-slate-900/70 p-2.5 sm:p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800">
            {rosterMode === 'jadwal' ? (
              userIsAdmin ? (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap pb-0.5 xl:pb-0">
                  <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 shrink-0 mr-1">
                    🖌️ Kuas Shift:
                  </span>
                  {[
                    { key: 'Shift 1', code: 'S1 (08-17)' },
                    { key: 'Shift 2', code: 'S2 (09-18)' },
                    { key: 'Shift 3', code: 'S3 Auto' },
                    { key: 'Shift 3a', code: 'S3a (12-21)' },
                    { key: 'Shift 3b', code: 'S3b (11-20)' },
                    { key: 'Libur', code: 'OFF (Libur)' },
                    { key: 'MODAL', code: '🔍 Detail' },
                  ].map((b) => {
                    const isActive = activeBrushShift === b.key;
                    const bStyle = getShiftBadgeStyle(b.key === 'Shift 3' ? 'Shift 3a' : b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => setActiveBrushShift(b.key)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border shrink-0 transition-all cursor-pointer ${
                          isActive
                            ? 'ring-2 ring-indigo-500 border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : b.key === 'MODAL'
                            ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            : `${bStyle.bg} ${bStyle.text} opacity-85 hover:opacity-100`
                        }`}
                      >
                        {b.code}
                      </button>
                    );
                  })}
                  <select
                    value={activeBrushWarehouseId}
                    onChange={(e) => setActiveBrushWarehouseId(e.target.value)}
                    title="Lokasi gedung harian saat mengecat shift (opsional override)"
                    className="ml-1 px-2 py-1 rounded-xl text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Gedung: Default</option>
                    {WORK_BUILDING_OPTIONS.map((w) => (
                      <option key={w.id} value={w.id}>
                        Gedung: {w.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 font-semibold">
                  Jadwal shift kerja murni per tanggal.
                </div>
              )
            ) : (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap pb-0.5 xl:pb-0">
                <span className="text-[11px] font-black text-indigo-700 dark:text-indigo-300 shrink-0 mr-1">
                  Hasil Absensi (Klik sel untuk edit):
                </span>
                {[
                  { id: 'ALL', label: 'Semua', cls: 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200' },
                  { id: 'TEPAT_WAKTU', label: 'HADIR', cls: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' },
                  { id: 'TERLAMBAT', label: 'TELAT', cls: 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200' },
                  { id: 'TAK_PULANG', label: 'NO-OUT', cls: 'bg-orange-100 dark:bg-orange-950/70 border-orange-300 dark:border-orange-700 text-orange-800 dark:text-orange-200' },
                  { id: 'LEAVE', label: 'CT / SKT / IZN', cls: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300' },
                  { id: 'BOLOS', label: 'BOLOS', cls: 'bg-red-100 dark:bg-red-950/80 border-red-400 dark:border-red-700 text-red-800 dark:text-red-200' },
                  { id: 'LIBUR', label: 'OFF / PRA', cls: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAttendanceStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border shrink-0 transition-all cursor-pointer ${
                      attendanceStatusFilter === f.id
                        ? 'ring-2 ring-indigo-500 border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : f.cls
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Date-Range Filter for Tabel Geser (Memudahkan Baca per Minggu di HP tanpa Scroll Panjang) */}
            {monthlyDisplayStyle === 'grid' && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                  Rentang:
                </span>
                {[
                  { id: 'ALL' as const, label: `Semua (1–${monthlyDays.length})` },
                  { id: 'W1' as const, label: 'Tgl 1–7' },
                  { id: 'W2' as const, label: 'Tgl 8–14' },
                  { id: 'W3' as const, label: 'Tgl 15–21' },
                  { id: 'W4' as const, label: `Tgl 22–${monthlyDays.length}` },
                ].map((rng) => (
                  <button
                    key={rng.id}
                    type="button"
                    onClick={() => setMonthlyDayRangeFilter(rng.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-colors cursor-pointer ${
                      monthlyDayRangeFilter === rng.id
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    {rng.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Row 3A: MONTHLY STAFF CALENDAR CARDS (7-Column Sen..Min Full Month per Employee — 100% Terbaca di HP Tanpa Geser Samping) */}
          {monthlyDisplayStyle === 'staff_calendar' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              {matrixEmployees.map((k, empIdx) => {
                const isSelected = selectedMatrixNiks.includes(k.nik);
                const currentOffPref = employeeOffDayPref[k.nik] || 'OFF_0';

                // Calculate monthly stats for this employee (terpisah sesuai rosterMode)
                let countS1 = 0;
                let countS2 = 0;
                let countS3 = 0;
                let countOff = 0;
                let countHadir = 0;
                let countTelat = 0;
                let countNoOut = 0;
                let countLeave = 0;
                let countBolos = 0;
                monthlyDays.forEach((d) => {
                  if (rosterMode === 'jadwal') {
                    const ck = `${k.nik}_${d.dateStr}`;
                    const eff = matrixDrafts[ck]?.shift ?? rosterByNikDate.get(ck)?.shift ?? '';
                    const sc = getShortShiftCode(eff);
                    if (sc === 'S1') countS1++;
                    else if (sc === 'S2') countS2++;
                    else if (sc === 'S3a' || sc === 'S3b') countS3++;
                    else if (sc === 'OFF') countOff++;
                  } else {
                    const att = resolveAttendanceCell(k, d.dateStr);
                    if (att.code === 'TEPAT_WAKTU' || att.code === 'MASUK') countHadir++;
                    else if (att.code === 'TERLAMBAT') countTelat++;
                    else if (att.code === 'TAK_PULANG') countNoOut++;
                    else if (att.code === 'CUTI' || att.code === 'SAKIT' || att.code === 'IZIN') countLeave++;
                    else if (att.code === 'BOLOS') countBolos++;
                    else if (att.code === 'LIBUR') countOff++;
                  }
                });

                return (
                  <div
                    key={k.nik}
                    className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 sm:p-3.5 shadow-2xs flex flex-col gap-2.5"
                  >
                    {/* Employee Card Header */}
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        {userIsAdmin && rosterMode === 'jadwal' && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedMatrixNiks((prev) => [...prev, k.nik]);
                              } else {
                                setSelectedMatrixNiks((prev) => prev.filter((id) => id !== k.nik));
                              }
                            }}
                            className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700 cursor-pointer shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                            {k.nama}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {k.nik} • {k.divisi || 'Warehouse'}
                          </div>
                        </div>
                      </label>

                      {/* Mini Stats Badges (Jadwal Shift vs Hasil Absensi) */}
                      <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                        {rosterMode === 'jadwal' ? (
                          <>
                            {countS1 > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                S1:{countS1}
                              </span>
                            )}
                            {countS2 > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                S2:{countS2}
                              </span>
                            )}
                            {countS3 > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                S3:{countS3}
                              </span>
                            )}
                            {countOff > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                OFF:{countOff}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            {countHadir > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                HADIR:{countHadir}
                              </span>
                            )}
                            {countTelat > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                                TELAT:{countTelat}
                              </span>
                            )}
                            {countNoOut > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-orange-100 dark:bg-orange-950/70 text-orange-800 dark:text-orange-200 border border-orange-300 dark:border-orange-700">
                                NO-OUT:{countNoOut}
                              </span>
                            )}
                            {countLeave > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                                CT/SKT:{countLeave}
                              </span>
                            )}
                            {countOff > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                OFF:{countOff}
                              </span>
                            )}
                            {countBolos > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-700">
                                BOLOS:{countBolos}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Quick 1-Month Fill Row for Admin (Hanya di Mode Jadwal Shift) */}
                    {userIsAdmin && rosterMode === 'jadwal' && (
                      <div className="flex items-center justify-between gap-1.5 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-xl">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          Isi 1 Bulan:
                        </span>
                        <div className="flex items-center gap-1">
                          {[
                            { label: 'Full S1', pattern: 'Shift 1' },
                            { label: 'Full S2', pattern: 'Shift 2' },
                            { label: 'Full S3', pattern: 'Shift 3' },
                          ].map((sOpt) => (
                            <button
                              key={sOpt.pattern}
                              type="button"
                              onClick={() => fillSingleEmployeeMonth(k.nik, empIdx, sOpt.pattern)}
                              className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-indigo-600 hover:text-white text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                            >
                              {sOpt.label}
                            </button>
                          ))}
                          <select
                            value={currentOffPref}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEmployeeOffDayPref((prev) => ({ ...prev, [k.nik]: val }));
                              fillSingleEmployeeMonth(k.nik, empIdx, bulkMonthShiftPattern, val);
                            }}
                            className="px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <option value="OFF_0">Off Min</option>
                            <option value="OFF_1">Off Sen</option>
                            <option value="OFF_2">Off Sel</option>
                            <option value="OFF_3">Off Rab</option>
                            <option value="OFF_4">Off Kam</option>
                            <option value="OFF_5">Off Jum</option>
                            <option value="OFF_6">Off Sab</option>
                            <option value="OFF_WEEKEND">Sab-Min</option>
                            <option value="NO_OFF">Full</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* 7-Column Calendar Grid (Sen .. Min) */}
                    <div>
                      <div className="grid grid-cols-7 gap-1 mb-1 text-center">
                        {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((dn, idx) => (
                          <div
                            key={dn}
                            className={`text-[9px] font-black uppercase py-0.5 ${
                              idx >= 5 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {dn}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {Array.from({ length: monthlyLeadingEmptySlots }).map((_, emptyIdx) => (
                          <div key={`empty_${emptyIdx}`} className="h-11 rounded-lg bg-slate-50/40 dark:bg-slate-900/20" />
                        ))}
                        {monthlyDays.map((day) => {
                          if (rosterMode === 'absensi') {
                            const att = resolveAttendanceCell(k, day.dateStr);
                            const isDimmed = !matchesAttendanceFilter(att.code);
                            return (
                              <button
                                key={day.dateStr}
                                type="button"
                                title={`${att.tooltip}${userIsAdmin ? ' — Klik untuk edit hasil absensi' : ''}`}
                                onClick={() => {
                                  if (!userIsAdmin) return;
                                  handleOpenEditAbsensi(k, day.dateStr);
                                }}
                                className={`h-11 rounded-lg border p-1 flex flex-col items-center justify-between transition-all ${att.badgeBg} ${att.badgeText} ${
                                  userIsAdmin ? 'cursor-pointer active:scale-95 hover:ring-1 hover:ring-indigo-400' : 'cursor-default'
                                } ${isDimmed ? 'opacity-25' : ''}`}
                              >
                                <span
                                  className={`text-[9px] font-mono leading-none self-start ${
                                    day.isWeekend ? 'font-black text-rose-600 dark:text-rose-400' : 'opacity-75'
                                  }`}
                                >
                                  {String(day.dayNum).padStart(2, '0')}
                                </span>
                                <span
                                  className={`font-black leading-none ${
                                    att.shortCode.length >= 5 ? 'text-[8px] tracking-tighter' : 'text-[9.5px]'
                                  }`}
                                >
                                  {att.shortCode}
                                </span>
                              </button>
                            );
                          }

                          const cellKey = `${k.nik}_${day.dateStr}`;
                          const draft = matrixDrafts[cellKey];
                          const savedRec = rosterByNikDate.get(cellKey);
                          const effectiveShift = draft ? draft.shift : savedRec?.shift || '';
                          const effectiveWarehouseId =
                            draft && draft.warehouse_id !== undefined
                              ? draft.warehouse_id
                              : savedRec?.warehouse_id || null;
                          const shortCode = getShortShiftCode(effectiveShift);
                          const badgeStyle = getShiftBadgeStyle(effectiveShift);
                          const isDraft = Boolean(draft);

                          return (
                            <button
                              key={day.dateStr}
                              type="button"
                              title={`${k.nama} (${day.dateStr}): ${effectiveShift || 'Belum diatur'}${
                                effectiveWarehouseId ? ` · Gedung: ${getBuildingShortLabel(effectiveWarehouseId)}` : ''
                              }${savedRec?.keterangan ? ` — ${savedRec.keterangan}` : ''}${
                                isDraft ? ' [Draft Belum Disimpan]' : ''
                              }`}
                              onClick={() => {
                                if (!userIsAdmin) return;
                                paintMatrixCell(k.nik, day.dateStr);
                              }}
                              className={`h-11 rounded-lg border p-1 flex flex-col items-center justify-between transition-all ${
                                effectiveShift
                                  ? `${badgeStyle.bg} ${badgeStyle.text}`
                                  : 'bg-slate-50/60 dark:bg-slate-800/40 border-dashed border-slate-200 dark:border-slate-800 text-slate-400'
                              } ${userIsAdmin ? 'cursor-pointer active:scale-95' : 'cursor-default'} ${
                                isDraft ? 'ring-2 ring-amber-400 dark:ring-amber-500' : ''
                              }`}
                            >
                              <div className="w-full flex items-center justify-between leading-none">
                                <span
                                  className={`text-[9px] font-mono ${
                                    day.isWeekend ? 'font-black text-rose-600 dark:text-rose-400' : 'opacity-75'
                                  }`}
                                >
                                  {String(day.dayNum).padStart(2, '0')}
                                </span>
                                {effectiveWarehouseId && (
                                  <span className="text-[7px] font-black px-0.5 rounded bg-black/10 dark:bg-white/15">
                                    {getBuildingShortLabel(effectiveWarehouseId).replace(/\s+/g, '')}
                                  </span>
                                )}
                              </div>
                              <span
                                className={`font-black leading-none ${
                                  shortCode === 'BOLOS' ? 'text-[8.5px] tracking-tighter' : 'text-[10px]'
                                }`}
                              >
                                {shortCode}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Row 3B: Spreadsheet Table 1..31 (With Compact 112px Sticky Column on Mobile so 6–7 Day Columns Are Visible at Once!) */
            <div className="overflow-x-auto overscroll-x-contain border border-slate-200/80 dark:border-slate-800 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    {/* Sticky Left Column: Compact 112px on Mobile (<640px), Full 310px on Desktop (sm:) */}
                    <th className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-900 py-2 px-2 sm:py-2.5 sm:px-3 font-black text-slate-600 dark:text-slate-300 uppercase text-[10px] w-[112px] min-w-[112px] max-w-[112px] sm:w-auto sm:min-w-[310px] sm:max-w-none border-r border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">Staf ({matrixEmployees.length})</span>
                        <span className="hidden sm:inline text-[9px] text-slate-400 font-normal">
                          Klik S1 / S2 / S3 (Minggu Off)
                        </span>
                      </div>
                    </th>

                    {/* Columns 1..31 (or selected week slice) */}
                    {visibleMonthlyDays.map((d) => {
                      const isToday = d.dateStr === new Date().toISOString().slice(0, 10);
                      return (
                        <th
                          key={d.dateStr}
                          onClick={() => userIsAdmin && rosterMode === 'jadwal' && handleFillDayColumn(d.dateStr)}
                          title={
                            userIsAdmin && rosterMode === 'jadwal'
                              ? `Klik tanggal ${d.dayNum} untuk mengisi "${activeBrushShift}" ke seluruh staf terpilih pada hari ini`
                              : d.dateStr
                          }
                          className={`py-2 px-1 text-center min-w-[40px] sm:min-w-[38px] border-r border-slate-100 dark:border-slate-800/70 transition-colors ${
                            userIsAdmin && rosterMode === 'jadwal' ? 'cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/40' : ''
                          } ${
                            isToday
                              ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-black'
                              : d.isWeekend
                              ? 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-extrabold'
                              : 'text-slate-600 dark:text-slate-400 font-bold'
                          }`}
                        >
                          <div className="text-[9px] uppercase opacity-75">{d.shortDay}</div>
                          <div className="text-[11px] font-mono">{String(d.dayNum).padStart(2, '0')}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                  {matrixEmployees.map((k, empIdx) => {
                    const isSelected = selectedMatrixNiks.includes(k.nik);
                    // Default Pola Reguler: Libur Hari Minggu ('OFF_0')
                    const currentOffPref = employeeOffDayPref[k.nik] || 'OFF_0';

                    return (
                      <tr
                        key={k.nik}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        {/* Sticky Left Employee & Row Quick-Fill Controls (Compact 112px on Mobile, Full 310px on Desktop) */}
                        <td className="sticky left-0 z-10 bg-white dark:bg-[#131d31] py-1.5 px-1.5 sm:py-2 sm:px-2.5 w-[112px] min-w-[112px] max-w-[112px] sm:w-auto sm:min-w-[310px] sm:max-w-none border-r border-slate-200 dark:border-slate-800 shadow-2xs">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
                            <label className="flex items-start sm:items-center gap-1.5 sm:gap-2 min-w-0 cursor-pointer">
                              {userIsAdmin && rosterMode === 'jadwal' && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedMatrixNiks((prev) => [...prev, k.nik]);
                                    } else {
                                      setSelectedMatrixNiks((prev) => prev.filter((id) => id !== k.nik));
                                    }
                                  }}
                                  className="w-3.5 h-3.5 mt-0.5 sm:mt-0 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700 cursor-pointer shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="font-extrabold text-[11px] sm:text-xs text-slate-900 dark:text-white truncate leading-tight">
                                  {k.nama}
                                </div>
                                <div className="text-[9px] sm:text-[10px] font-mono text-slate-400 truncate leading-tight">
                                  {k.nik} <span className="hidden sm:inline">• {k.divisi || 'Warehouse'}</span>
                                </div>
                              </div>
                            </label>

                            {/* Per-Employee 1-Click Full Month Fill Buttons (Hanya Mode Jadwal Shift) */}
                            {userIsAdmin && rosterMode === 'jadwal' && (
                              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                {[
                                  { label: 'S1', pattern: 'Shift 1', desc: 'Set 1 bulan penuh Shift 1 (08:00-17:00, Minggu Libur)' },
                                  { label: 'S2', pattern: 'Shift 2', desc: 'Set 1 bulan penuh Shift 2 (09:00-18:00, Minggu Libur)' },
                                  { label: 'S3', pattern: 'Shift 3', desc: 'Set 1 bulan penuh Shift 3 (Sen-Jum 3a 12:00-21:00, Sabtu 3b 11:00-20:00, Minggu Libur)' },
                                ].map((sOpt) => (
                                  <button
                                    key={sOpt.pattern}
                                    type="button"
                                    onClick={() => fillSingleEmployeeMonth(k.nik, empIdx, sOpt.pattern)}
                                    title={`${k.nama}: ${sOpt.desc}`}
                                    className="px-1 sm:px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                  >
                                    {sOpt.label}
                                  </button>
                                ))}
                                <select
                                  value={currentOffPref}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEmployeeOffDayPref((prev) => ({ ...prev, [k.nik]: val }));
                                    fillSingleEmployeeMonth(k.nik, empIdx, bulkMonthShiftPattern, val);
                                  }}
                                  title={`Pilih hari libur rutin untuk ${k.nama} (Default: Hari Minggu)`}
                                  className="hidden sm:inline-block px-1 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 cursor-pointer"
                                >
                                  <option value="OFF_0">Off Min</option>
                                  <option value="OFF_1">Off Sen</option>
                                  <option value="OFF_2">Off Sel</option>
                                  <option value="OFF_3">Off Rab</option>
                                  <option value="OFF_4">Off Kam</option>
                                  <option value="OFF_5">Off Jum</option>
                                  <option value="OFF_6">Off Sab</option>
                                  <option value="OFF_WEEKEND">Sab-Min</option>
                                  <option value="NO_OFF">Full</option>
                                </select>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Day Cells (Terpisah: Jadwal Shift vs Hasil Absensi) */}
                        {visibleMonthlyDays.map((day) => {
                          if (rosterMode === 'absensi') {
                            const att = resolveAttendanceCell(k, day.dateStr);
                            const isDimmed = !matchesAttendanceFilter(att.code);
                            return (
                              <td
                                key={day.dateStr}
                                onClick={() => {
                                  if (!userIsAdmin) return;
                                  handleOpenEditAbsensi(k, day.dateStr);
                                }}
                                className={`p-1 text-center border-r border-slate-100 dark:border-slate-800/50 ${
                                  day.isWeekend ? 'bg-rose-50/20 dark:bg-rose-950/10' : ''
                                }`}
                              >
                                <div
                                  title={`${att.tooltip}${userIsAdmin ? ' — Klik untuk edit hasil absensi' : ''}`}
                                  className={`w-full py-1.5 px-0.5 rounded-lg font-black border transition-all relative ${
                                    att.shortCode.length >= 5 ? 'text-[8px] sm:text-[8.5px] tracking-tighter' : 'text-[9.5px]'
                                  } ${att.badgeBg} ${att.badgeText} ${
                                    userIsAdmin ? 'cursor-pointer hover:scale-105' : ''
                                  } ${isDimmed ? 'opacity-25' : ''}`}
                                >
                                  {att.shortCode}
                                </div>
                              </td>
                            );
                          }

                          const cellKey = `${k.nik}_${day.dateStr}`;
                          const draft = matrixDrafts[cellKey];
                          const savedRec = rosterByNikDate.get(cellKey);
                          const effectiveShift = draft ? draft.shift : savedRec?.shift || '';
                          const shortCode = getShortShiftCode(effectiveShift);
                          const badgeStyle = getShiftBadgeStyle(effectiveShift);
                          const isDraft = Boolean(draft);

                          return (
                            <td
                              key={day.dateStr}
                              onPointerDown={(e) => {
                                if (!userIsAdmin) return;
                                if (e.pointerType === 'mouse') {
                                  lastPaintedByPointerRef.current = true;
                                  setIsMousePainting(true);
                                  paintMatrixCell(k.nik, day.dateStr);
                                }
                              }}
                              onClick={() => {
                                if (!userIsAdmin) return;
                                if (lastPaintedByPointerRef.current) {
                                  lastPaintedByPointerRef.current = false;
                                  return;
                                }
                                paintMatrixCell(k.nik, day.dateStr);
                              }}
                              onMouseEnter={() => {
                                if (isMousePainting && userIsAdmin && activeBrushShift !== 'MODAL') {
                                  paintMatrixCell(k.nik, day.dateStr);
                                }
                              }}
                              className={`p-1 text-center border-r border-slate-100 dark:border-slate-800/50 ${
                                day.isWeekend ? 'bg-rose-50/20 dark:bg-rose-950/10' : ''
                              }`}
                            >
                              <div
                                title={`${k.nama} (${day.dateStr}): ${effectiveShift || 'Belum diatur'}${
                                  (draft?.warehouse_id ?? savedRec?.warehouse_id)
                                    ? ` · Gedung: ${getBuildingShortLabel(draft?.warehouse_id ?? savedRec?.warehouse_id)}`
                                    : ''
                                }${savedRec?.keterangan ? ` — ${savedRec.keterangan}` : ''}${
                                  isDraft ? ' [Draft Belum Disimpan]' : ''
                                }`}
                                className={`w-full py-1.5 px-0.5 rounded-lg font-black border transition-all relative ${
                                  shortCode === 'BOLOS' ? 'text-[8.5px] sm:text-[9px] tracking-tighter' : 'text-[10px]'
                                } ${
                                  effectiveShift
                                    ? `${badgeStyle.bg} ${badgeStyle.text}`
                                    : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-300 dark:text-slate-600 hover:border-indigo-400'
                                } ${userIsAdmin ? 'cursor-pointer hover:scale-105' : ''} ${
                                  isDraft ? 'ring-2 ring-amber-400 dark:ring-amber-500' : ''
                                }`}
                              >
                                {shortCode}
                                {(draft?.warehouse_id ?? savedRec?.warehouse_id) && (
                                  <span
                                    className={`block text-[7.5px] leading-tight mt-0.5 px-0.5 rounded border font-extrabold ${getBuildingBadgeClass(
                                      draft?.warehouse_id ?? savedRec?.warehouse_id
                                    )}`}
                                  >
                                    {getBuildingShortLabel(draft?.warehouse_id ?? savedRec?.warehouse_id)}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Bottom Save Footer inside Card (Hanya Mode Jadwal Shift) */}
          {userIsAdmin && rosterMode === 'jadwal' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {Object.keys(matrixDrafts).length > 0 ? (
                  <span className="font-extrabold text-amber-600 dark:text-amber-400">
                    ⚡ Terdapat {Object.keys(matrixDrafts).length} jadwal yang sudah diatur di tabel dan siap disimpan ke database.
                  </span>
                ) : (
                  <span>
                    Pilih tombol <strong>S1 / S2 / S3</strong> pada baris karyawan atau ketuk kotak tanggal dengan <strong>Kuas Shift</strong>, lalu klik <strong>Simpan Data Shift</strong>.
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                {Object.keys(matrixDrafts).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMatrixDrafts({})}
                    disabled={isSavingMatrixDrafts}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    Batal / Reset Draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveAllMatrixDrafts()}
                  disabled={isSavingMatrixDrafts || Object.keys(matrixDrafts).length === 0}
                  className="px-5 py-2.5 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer disabled:opacity-40 transition-all"
                >
                  {isSavingMatrixDrafts ? (
                    <>
                      <RotateCcw className="w-4 h-4 animate-spin" />
                      <span>Menyimpan {Object.keys(matrixDrafts).length} Jadwal ke Database...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>💾 Simpan Data Shift ke Database ({Object.keys(matrixDrafts).length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STICKY FLOATING SAVE BAR AT BOTTOM OF SCREEN WHEN DRAFTS EXIST (Hanya Mode Jadwal Shift) */}
          {userIsAdmin && rosterMode === 'jadwal' && Object.keys(matrixDrafts).length > 0 && (
            <div className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-4 left-1/2 -translate-x-1/2 z-[45] w-[94%] max-w-2xl bg-slate-900/95 dark:bg-slate-950/95 text-white px-4 py-3 rounded-2xl shadow-2xl border border-emerald-500/50 flex flex-wrap items-center justify-between gap-3 backdrop-blur-sm">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
                <div className="text-xs">
                  <div className="font-black text-emerald-300">
                    {Object.keys(matrixDrafts).length} Jadwal Shift Bulanan Siap Disimpan
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Klik tombol Simpan di samping untuk menyimpan permanen ke database
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setMatrixDrafts({})}
                  disabled={isSavingMatrixDrafts}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 border border-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveAllMatrixDrafts()}
                  disabled={isSavingMatrixDrafts}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg flex items-center gap-1.5 cursor-pointer"
                >
                  {isSavingMatrixDrafts ? (
                    <>
                      <RotateCcw className="w-4 h-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>💾 SIMPAN DATA SHIFT ({Object.keys(matrixDrafts).length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* WEEKLY MATRIX VIEW */
        <div className="bg-white dark:bg-[#131d31] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-3 sm:p-5 overflow-hidden">
          {/* Weekly Header Navigator */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 cursor-pointer"
                title="Minggu Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTodayWeek}
                className="px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Minggu Ini
              </button>
              <button
                type="button"
                onClick={handleNextWeek}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 cursor-pointer"
                title="Minggu Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <span className="text-xs font-black text-slate-700 dark:text-slate-300">
              Periode: {weeklyDays[0]?.formattedDate} s/d {weeklyDays[6]?.formattedDate}
            </span>
          </div>

          {/* Weekly Matrix Grid */}
          <div className="overflow-x-auto overscroll-x-contain border border-slate-200/80 dark:border-slate-800 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <th className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-900 py-2.5 px-2.5 sm:px-3 font-black text-slate-500 uppercase text-[10px] w-[112px] min-w-[112px] max-w-[112px] sm:w-auto sm:min-w-[150px] sm:max-w-none border-r border-slate-200 dark:border-slate-800 shadow-2xs">
                    Staf Karyawan
                  </th>
                  {weeklyDays.map((d) => (
                    <th
                      key={d.dateStr}
                      className={`py-2.5 px-1.5 sm:px-2 text-center min-w-[76px] sm:min-w-[100px] border-r border-slate-100 dark:border-slate-800/70 ${
                        d.dateStr === new Date().toISOString().slice(0, 10)
                          ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400 font-black'
                          : 'text-slate-500 font-bold'
                      }`}
                    >
                      <div className="text-[11px]">{d.dayName}</div>
                      <div className="text-[10px] font-mono opacity-70">{d.formattedDate}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                {matrixEmployees.map((k) => (
                  <tr key={k.nik} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                    <td className="sticky left-0 z-10 bg-white dark:bg-[#131d31] py-2 px-2.5 sm:px-3 w-[112px] min-w-[112px] max-w-[112px] sm:w-auto sm:min-w-[150px] sm:max-w-none border-r border-slate-200 dark:border-slate-800 shadow-2xs">
                      <div className="font-extrabold text-[11px] sm:text-xs text-slate-900 dark:text-white truncate">
                        {k.nama}
                      </div>
                      <div className="text-[9px] sm:text-[10px] font-mono text-slate-400 truncate">{k.nik}</div>
                    </td>

                    {weeklyDays.map((day) => {
                      if (rosterMode === 'absensi') {
                        const att = resolveAttendanceCell(k, day.dateStr);
                        const isDimmed = !matchesAttendanceFilter(att.code);
                        return (
                          <td key={day.dateStr} className="py-2 px-1 sm:px-1.5 text-center border-r border-slate-100 dark:border-slate-800/50">
                            <button
                              type="button"
                              onClick={() => userIsAdmin && handleOpenEditAbsensi(k, day.dateStr)}
                              title={`${att.tooltip}${userIsAdmin ? ' — Klik untuk edit hasil absensi' : ''}`}
                              className={`w-full py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] font-extrabold border transition-all block ${att.badgeBg} ${att.badgeText} ${
                                userIsAdmin ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                              } ${isDimmed ? 'opacity-25' : ''}`}
                            >
                              <div className="truncate">{att.label}</div>
                              {(att.jamMasuk || att.jamPulang) && (
                                <div className="text-[9px] font-mono opacity-80 truncate">
                                  {att.jamMasuk || '-'}–{att.jamPulang || '-'}
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      }

                      const shiftRec = rosterByNikDate.get(`${k.nik}_${day.dateStr}`);
                      const sName = shiftRec?.shift || '-';
                      const badgeStyle = getShiftBadgeStyle(sName);

                      return (
                        <td key={day.dateStr} className="py-2 px-1 sm:px-1.5 text-center border-r border-slate-100 dark:border-slate-800/50">
                          {shiftRec ? (
                            <button
                              type="button"
                              onClick={() => userIsAdmin && handleOpenEdit(shiftRec)}
                              className={`w-full py-1.5 px-1 rounded-xl text-[10px] sm:text-[11px] font-extrabold border transition-all truncate block ${badgeStyle.bg} ${badgeStyle.text} ${
                                userIsAdmin ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
                              }`}
                              title={
                                userIsAdmin
                                  ? `Klik untuk edit shift ${k.nama} pada ${day.dateStr}`
                                  : undefined
                              }
                            >
                              {sName}
                            </button>
                          ) : userIsAdmin ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShift({
                                  nik: k.nik,
                                  tanggal: day.dateStr,
                                  shift: 'Shift 1',
                                  jam_masuk: '08:00',
                                  jam_pulang: '17:00',
                                  keterangan: '',
                                });
                                setIsEditModalOpen(true);
                              }}
                              className="w-full py-1 px-1 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-slate-300 dark:text-slate-600 hover:border-primary-400 hover:text-primary-500 text-[10px] font-bold cursor-pointer"
                              title={`Atur shift untuk ${k.nama} (${day.dateStr})`}
                            >
                              + Shift
                            </button>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EDIT / TAMBAH SHIFT MODAL WITH DROPSEARCH / DROPLIST */}
      {isEditModalOpen && editingShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-white dark:bg-[#131d31] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-500/10 flex items-center justify-center text-primary-500">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    {editingShift.id ? 'Edit Jadwal Shift' : 'Tambah Jadwal Shift'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-primary-500" />
                    Kalkulasi keterlambatan & presensi diperbarui otomatis
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingShift(null);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveShift} className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Employee DropSearch Selection */}
              <div ref={employeeDropdownRef} className="relative">
                <label className="block text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Karyawan / Staf Gudang (DropSearch)
                </label>
                
                {/* Trigger Button */}
                <button
                  type="button"
                  onClick={() => setIsEmployeeDropdownOpen(!isEmployeeDropdownOpen)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-left font-bold text-slate-800 dark:text-white hover:border-primary-500 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 truncate">
                    <Users className="w-3.5 h-3.5 text-primary-500 shrink-0" />
                    {editingShift.nik ? (
                      <span>
                        <strong className="text-primary-600 dark:text-primary-400">
                          {empMap[editingShift.nik]?.nama || editingShift.nik}
                        </strong>{' '}
                        <span className="text-slate-400 font-mono text-[11px]">
                          ({editingShift.nik}) - {empMap[editingShift.nik]?.divisi || 'Warehouse'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">Pilih Karyawan / Staf...</span>
                    )}
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                {/* DropSearch Popup */}
                {isEmployeeDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white dark:bg-[#131d31] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 max-h-60 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-100">
                    <div className="relative mb-2">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={employeeSearchText}
                        onChange={(e) => setEmployeeSearchText(e.target.value)}
                        placeholder="Ketik NIK atau Nama Staf..."
                        autoFocus
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-medium"
                      />
                    </div>

                    <div className="overflow-y-auto space-y-1 flex-1 max-h-48 pr-1">
                      {filteredEmployeesForModal.map((k) => (
                        <button
                          key={k.nik}
                          type="button"
                          onClick={() => {
                            setEditingShift({ ...editingShift, nik: k.nik });
                            setIsEmployeeDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                            editingShift.nik === k.nik
                              ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400 border border-primary-500/30'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div>
                            <div className="font-extrabold">{k.nama}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {k.nik} • {k.divisi || 'Warehouse'} {k.jabatan ? `• ${k.jabatan}` : ''}
                            </div>
                          </div>
                          {editingShift.nik === k.nik && <Check className="w-4 h-4 text-primary-500" />}
                        </button>
                      ))}
                      {filteredEmployeesForModal.length === 0 && (
                        <div className="p-3 text-center text-xs text-slate-400 font-normal">
                          Karyawan tidak ditemukan
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Date Input */}
              <div>
                <label className="block text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Tanggal Shift
                </label>
                <input
                  type="date"
                  value={editingShift.tanggal || ''}
                  onChange={(e) => setEditingShift({ ...editingShift, tanggal: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 dark:text-white font-mono font-bold"
                />
              </div>

              {/* Shift Selection: DropSearch / Droplist */}
              <div ref={shiftDropdownRef} className="relative">
                <label className="block text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Pilihan Shift (Droplist & DropSearch)
                </label>

                {/* Trigger Button */}
                <button
                  type="button"
                  onClick={() => setIsShiftDropdownOpen(!isShiftDropdownOpen)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-left font-bold text-slate-800 dark:text-white hover:border-primary-500 transition-colors cursor-pointer mb-2"
                >
                  <div className="flex items-center gap-2 truncate">
                    <Clock className="w-3.5 h-3.5 text-primary-500 shrink-0" />
                    <span>
                      <strong className="text-primary-600 dark:text-primary-400 font-black">
                        {editingShift.shift || 'Pilih Shift'}
                      </strong>
                      {editingShift.jam_masuk && editingShift.jam_pulang && (
                        <span className="text-slate-400 font-mono text-[11px] ml-2">
                          ({editingShift.jam_masuk} - {editingShift.jam_pulang})
                        </span>
                      )}
                    </span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                {/* DropSearch Popup */}
                {isShiftDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white dark:bg-[#131d31] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 max-h-60 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-100">
                    <div className="relative mb-2">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={shiftSearchText}
                        onChange={(e) => setShiftSearchText(e.target.value)}
                        placeholder="Cari Shift (Shift 1, Shift 2, Libur, Cuti...)"
                        autoFocus
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-primary-500 text-slate-800 dark:text-slate-100 font-medium"
                      />
                    </div>

                    <div className="overflow-y-auto space-y-1 flex-1 max-h-48 pr-1">
                      {filteredShiftsForModal.map((opt) => (
                        <button
                          key={opt.name}
                          type="button"
                          onClick={() => handleSelectShift(opt.name)}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                            editingShift.shift === opt.name
                              ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400 border border-primary-500/30'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div>
                            <div className="font-extrabold">{opt.name}</div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {opt.masuk ? `${opt.masuk} - ${opt.pulang}` : 'Non-Aktif / Hari Libur'}
                            </div>
                          </div>
                          {editingShift.shift === opt.name && <Check className="w-4 h-4 text-primary-500" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick Shift Pills for Instant 1-Click Select */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {Object.keys(DEFAULT_SHIFTS).map((key) => {
                    const preset = DEFAULT_SHIFTS[key];
                    const isSelected = editingShift.shift === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectShift(key)}
                        className={`p-2 rounded-xl text-left border text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-primary-500/10 border-primary-500 text-primary-600 dark:text-primary-400 ring-2 ring-primary-500/20'
                            : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                        }`}
                      >
                        <div className="font-extrabold text-[11px] truncate">{key}</div>
                        <div className="text-[9px] text-slate-400 font-mono">
                          {preset.masuk ? `${preset.masuk}-${preset.pulang}` : 'Off'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Working Hours (Jam Masuk & Pulang) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Jam Masuk (Otomatis dari Shift)
                  </label>
                  <input
                    type="time"
                    value={editingShift.jam_masuk || ''}
                    onChange={(e) => setEditingShift({ ...editingShift, jam_masuk: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Jam Pulang (Otomatis dari Shift)
                  </label>
                  <input
                    type="time"
                    value={editingShift.jam_pulang || ''}
                    onChange={(e) => setEditingShift({ ...editingShift, jam_pulang: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              {/* Auto Sync Presensi Info Callout */}
              <div className="p-3 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 text-[11px] text-blue-700 dark:text-blue-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <strong>Sinkronisasi Presensi Otomatis:</strong> Mengubah shift ini akan langsung memperbarui kalkulasi keterlambatan presensi karyawan pada tanggal tersebut.
                </div>
              </div>

              {/* Lokasi Kerja Harian (Override Gedung) */}
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Lokasi Gedung Harian (Opsional Override)
                </label>
                <select
                  value={editingShift.warehouse_id || ''}
                  onChange={(e) =>
                    setEditingShift({
                      ...editingShift,
                      warehouse_id: e.target.value ? e.target.value : null,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 dark:text-white font-semibold"
                >
                  <option value="">Ikuti Gedung Default Karyawan</option>
                  {WORK_BUILDING_OPTIONS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  Gunakan jika karyawan diperbantukan sementara ke gedung lain tanpa mengubah master karyawan.
                </p>
              </div>

              {/* Keterangan */}
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Keterangan / Catatan Tambahan
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Piket Stock Opname, Lembur Siang, Backup"
                  value={editingShift.keterangan || ''}
                  onChange={(e) => setEditingShift({ ...editingShift, keterangan: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-primary-500 dark:text-white"
                />
              </div>

              {/* Form Actions */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                {editingShift.id ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteShift(editingShift.id!)}
                    disabled={savingShift || deletingId === editingShift.id}
                    className="px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Shift</span>
                  </button>
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditModalOpen(false);
                      setEditingShift(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingShift}
                    className="px-5 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingShift && <RotateCcw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingShift.id ? 'Simpan & Hitung Ulang' : 'Tambah Jadwal'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IMPORT CSV PREVIEW MODAL (ADMIN ONLY) */}
      {isImportModalOpen && userIsAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-3xl bg-white dark:bg-[#131d31] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Preview Import Jadwal Shift CSV
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Periksa data sebelum menyimpan ke sistem roster shift
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setParsedCsvRows([]);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary Bar */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-4">
                <span className="text-slate-600 dark:text-slate-300 font-bold">
                  Total Baris: <strong className="text-slate-900 dark:text-white">{parsedCsvRows.length}</strong>
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valid: {parsedCsvRows.filter((r) => r.isValid).length}
                </span>
                {parsedCsvRows.some((r) => !r.isValid) && (
                  <span className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Error: {parsedCsvRows.filter((r) => !r.isValid).length}
                  </span>
                )}
              </div>
            </div>

            {/* Table Preview */}
            <div className="p-5 overflow-y-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-black uppercase text-[10px]">
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">NIK</th>
                    <th className="py-2.5 px-3">Nama</th>
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Shift</th>
                    <th className="py-2.5 px-3">Jam Kerja</th>
                    <th className="py-2.5 px-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  {parsedCsvRows.map((row, idx) => (
                    <tr
                      key={idx}
                      className={
                        row.isValid
                          ? 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                          : 'bg-rose-50/50 dark:bg-rose-950/20'
                      }
                    >
                      <td className="py-2.5 px-3">
                        {row.isValid ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Valid
                          </span>
                        ) : (
                          <span
                            className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold"
                            title={row.errorMsg}
                          >
                            {row.errorMsg || 'Error'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200">{row.nik || '-'}</td>
                      <td className="py-2.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                        {row.nama || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{row.tanggal}</td>
                      <td className="py-2.5 px-3 font-sans font-bold">{row.shift}</td>
                      <td className="py-2.5 px-3 text-slate-500">
                        {row.jam_masuk && row.jam_pulang ? `${row.jam_masuk}-${row.jam_pulang}` : '-'}
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-400 italic max-w-xs truncate">
                        {row.keterangan || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Modal Actions */}
            <div className="p-5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setParsedCsvRows([]);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={importing || parsedCsvRows.filter((r) => r.isValid).length === 0}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {importing ? (
                  <>
                    <RotateCcw className="w-4 h-4 animate-spin" />
                    <span>Menyimpan ke Database...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Import {parsedCsvRows.filter((r) => r.isValid).length} Jadwal Shift</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TEMPLATE JADWAL SHIFT GENERATOR MODAL (PILIH RANGE TANGGAL & PILIH KARYAWAN) */}
      {isTemplateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-3xl bg-white dark:bg-[#131d31] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-50/50 via-white to-white dark:from-indigo-950/20 dark:via-[#131d31] dark:to-[#131d31]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/60 shadow-xs">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Template & Generator Jadwal Shift</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      Range & Staff
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pilih rentang tanggal dan karyawan untuk mengunduh template CSV atau menerapkan jadwal secara massal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
              {/* STEP 1: PILIH RENTANG TANGGAL */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>1. Pilih Rentang Tanggal</span>
                  </label>
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {templateDatesCount} Hari Terpilih
                  </span>
                </div>

                {/* Quick Date Range Preset Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetTemplatePresetDates('today')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetTemplatePresetDates('this_week')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Minggu Ini (Sen - Min)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetTemplatePresetDates('next_week')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Minggu Depan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetTemplatePresetDates('this_month')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 transition-colors cursor-pointer"
                  >
                    Bulan Ini (Tgl 01 s/d Akhir)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetTemplatePresetDates('next_month')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Bulan Depan
                  </button>
                </div>

                {/* Date Inputs Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Tanggal Mulai (Start Date)
                    </label>
                    <input
                      type="date"
                      value={templateStartDate}
                      onChange={(e) => setTemplateStartDate(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-indigo-500 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Tanggal Selesai (End Date)
                    </label>
                    <input
                      type="date"
                      value={templateEndDate}
                      min={templateStartDate}
                      onChange={(e) => setTemplateEndDate(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-indigo-500 dark:text-white font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* STEP 2: PILIH KARYAWAN */}
              <div className="space-y-3 pt-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <label className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>2. Pilih Karyawan</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">
                      <strong>{selectedTemplateEmployeeNiks.length}</strong> dari {karyawanList.length} Staf Terpilih
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const filteredNiks = filteredEmployeesForTemplate.map((k) => k.nik);
                        setSelectedTemplateEmployeeNiks((prev) => {
                          const set = new Set([...prev, ...filteredNiks]);
                          return Array.from(set);
                        });
                      }}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTemplateEmployeeNiks([])}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Filter and Search Employee Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Cari nama, NIK, atau jabatan..."
                      value={templateEmployeeSearch}
                      onChange={(e) => setTemplateEmployeeSearch(e.target.value)}
                      className="w-full pl-8.5 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-indigo-500 dark:text-white"
                    />
                  </div>
                  <select
                    value={templateDeptFilter}
                    onChange={(e) => setTemplateDeptFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-indigo-500 dark:text-white font-bold"
                  >
                    <option value="all">Semua Divisi / Departemen ({karyawanList.length})</option>
                    {departments.map((dept) => (
                      <option key={dept} value={dept}>
                        Divisi: {dept} ({karyawanList.filter((k) => k.divisi === dept).length})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Employee Checklist Box */}
                <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 p-2 space-y-1.5 bg-slate-50/50 dark:bg-slate-900/40 divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredEmployeesForTemplate.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400 font-medium">
                      Tidak ditemukan karyawan yang cocok dengan pencarian / divisi.
                    </div>
                  ) : (
                    filteredEmployeesForTemplate.map((emp) => {
                      const isChecked = selectedTemplateEmployeeNiks.includes(emp.nik);
                      return (
                        <label
                          key={emp.nik}
                          className={`pt-1.5 first:pt-0 flex items-center justify-between p-2 rounded-xl cursor-pointer transition-colors ${
                            isChecked
                              ? 'bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-100'
                              : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedTemplateEmployeeNiks((prev) => [...prev, emp.nik]);
                                } else {
                                  setSelectedTemplateEmployeeNiks((prev) => prev.filter((nik) => nik !== emp.nik));
                                }
                              }}
                              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700 cursor-pointer"
                            />
                            <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-black text-[11px] flex items-center justify-center shrink-0">
                              {(emp.nama || emp.nik).charAt(0).toUpperCase()}
                            </div>
                            <div className="truncate">
                              <div className="text-xs font-bold truncate flex items-center gap-1.5">
                                <span>{emp.nama || 'Tanpa Nama'}</span>
                                <span className="font-mono text-[10px] text-slate-400">({emp.nik})</span>
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {emp.divisi || 'Warehouse'} {emp.jabatan ? `• ${emp.jabatan}` : ''}
                              </div>
                            </div>
                          </div>

                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                            emp.status_aktif === false
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          }`}>
                            {emp.divisi || 'Warehouse'}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* STEP 3: PENGATURAN POLA / DEFAULT SHIFT */}
              <div className="space-y-3 pt-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>3. Pengaturan Pola / Default Shift</span>
                  </label>
                  <span className="text-[11px] text-slate-400">Otomatisasi pengisian jadwal</span>
                </div>

                {/* Banner Info: Auto Shift Rule */}
                <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/60 text-[11px] text-indigo-800 dark:text-indigo-300 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-black">Jam Kerja 100% Otomatis dari Sistem:</strong> Anda cukup mengisi nama shift (misal: <em>Shift 1, Shift 2, Shift 3, Shift 3a,</em> atau <em>Libur</em>). Sistem web akan langsung menyelaraskan jam masuk & pulang serta kalkulasi keterlambatan secara otomatis.
                  </div>
                </div>

                {/* Pattern Selector Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('DEFAULT');
                      setTemplateDefaultShift('Shift 1');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === 'DEFAULT' && templateDefaultShift === 'Shift 1'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">Shift 1 Reguler</div>
                    <div className="text-[10px] text-slate-400 font-mono">08:00 - 17:00 (Setiap Hari)</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('DEFAULT');
                      setTemplateDefaultShift('Shift 2');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === 'DEFAULT' && templateDefaultShift === 'Shift 2'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">Shift 2 Siang</div>
                    <div className="text-[10px] text-slate-400 font-mono">09:00 - 18:00 (Setiap Hari)</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('5_2_WEEKEND_OFF');
                      setTemplateDefaultShift('Shift 1');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === '5_2_WEEKEND_OFF'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">5 Hari Kerja (Sabtu-Min Off)</div>
                    <div className="text-[10px] text-slate-400">Sen-Jum Shift 1, Weekend Libur</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('6_1_SUNDAY_OFF');
                      setTemplateDefaultShift('Shift 1');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === '6_1_SUNDAY_OFF'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">6 Hari Kerja (Minggu Off)</div>
                    <div className="text-[10px] text-slate-400">Sen-Sab Shift 1, Minggu Libur</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('ROTATING');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === 'ROTATING'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">Rotasi Shift Bergantian</div>
                    <div className="text-[10px] text-slate-400">Shift 1 & 2 bergantian otomatis</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePattern('DEFAULT');
                      setTemplateDefaultShift('Kosong');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                      templatePattern === 'DEFAULT' && templateDefaultShift === 'Kosong'
                        ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">Dikosongkan (Isi Manual)</div>
                    <div className="text-[10px] text-slate-400">Kolom shift kosong di Excel</div>
                  </button>
                </div>

                {/* Default Keterangan input */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Keterangan Default
                  </label>
                  <input
                    type="text"
                    value={templateDefaultKeterangan}
                    onChange={(e) => setTemplateDefaultKeterangan(e.target.value)}
                    placeholder="Contoh: Jadwal Reguler, Piket Gudang, dll."
                    className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-indigo-500 dark:text-white"
                  />
                </div>
              </div>

              {/* SUMMARY OUTPUT METRIC CARD */}
              <div className="pt-4">
                <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-blue-500/10 border border-indigo-200 dark:border-indigo-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-indigo-500 text-white flex items-center justify-center font-black text-xs shadow-sm">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900 dark:text-white">
                        Estimasi Output Template:
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                        {templateDatesCount} Hari ({templateStartDate} s/d {templateEndDate}) × {selectedTemplateEmployeeNiks.length} Karyawan
                      </div>
                    </div>
                  </div>

                  <div className="flex items-baseline gap-1 text-right self-end sm:self-auto">
                    <span className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400">
                      {templateTotalRowsCount.toLocaleString()}
                    </span>
                    <span className="text-xs font-bold text-slate-500">Baris Jadwal</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-slate-50/60 dark:bg-slate-900/40">
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 cursor-pointer"
              >
                Tutup
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {/* Download Template CSV Button */}
                <button
                  type="button"
                  onClick={handleDownloadGeneratedTemplate}
                  disabled={templateTotalRowsCount === 0}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-2 shadow-sm shadow-indigo-500/20 cursor-pointer disabled:opacity-50 transition-all"
                  title="Unduh file CSV terisi untuk diedit atau disimpan"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Template CSV ({templateTotalRowsCount} Baris)</span>
                </button>

                {/* Apply Directly to DB (Admin Only) */}
                {userIsAdmin && (
                  <button
                    type="button"
                    onClick={handleApplyTemplateDirectlyToDatabase}
                    disabled={isApplyingTemplate || templateTotalRowsCount === 0}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-2 shadow-sm shadow-emerald-500/20 cursor-pointer disabled:opacity-50 transition-all"
                    title="Simpan langsung jadwal ini ke database tanpa download & upload"
                  >
                    {isApplyingTemplate ? (
                      <>
                        <RotateCcw className="w-4 h-4 animate-spin" />
                        <span>Menerapkan ke Database...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Terapkan Langsung ke Jadwal</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDIT HASIL ABSENSI (Hanya mengubah presensi, TIDAK menyentuh jadwal shift) */}
      {isAbsensiModalOpen && editingAbsensi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white dark:bg-[#131d31] rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Edit Hasil Absensi
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {editingAbsensi.nama} ({editingAbsensi.nik}) · {editingAbsensi.tanggal}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAbsensiModalOpen(false);
                  setEditingAbsensi(null);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAbsensiEdit} className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300 uppercase">
                    Jadwal Shift (Tetap Terjaga)
                  </div>
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {editingAbsensi.rosterShift}
                  </div>
                </div>
                <span className="text-[10px] text-indigo-600 dark:text-indigo-300 font-semibold">
                  Tidak ikut terubah
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Status Hasil Absensi
                </label>
                <select
                  value={editingAbsensi.status}
                  onChange={(e) =>
                    setEditingAbsensi({
                      ...editingAbsensi,
                      status: e.target.value as any,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Hadir">Tepat Waktu / Hadir Penuh</option>
                  <option value="Terlambat">Terlambat (Masuk &amp; Pulang Lengkap)</option>
                  <option value="TakPulang">Datang, Tidak Absen Pulang</option>
                  <option value="Cuti">Cuti (Unpaid)</option>
                  <option value="Izin">Izin (Unpaid)</option>
                  <option value="Sakit">Sakit (Unpaid)</option>
                  <option value="Alpha">Bolos / Alpha</option>
                  <option value="Libur">Libur / Off</option>
                </select>
              </div>

              {(editingAbsensi.status === 'Hadir' ||
                editingAbsensi.status === 'Terlambat' ||
                editingAbsensi.status === 'TakPulang') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Jam Masuk Aktual
                    </label>
                    <input
                      type="time"
                      value={editingAbsensi.jam_masuk}
                      onChange={(e) =>
                        setEditingAbsensi({ ...editingAbsensi, jam_masuk: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  {editingAbsensi.status !== 'TakPulang' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Jam Pulang Aktual
                      </label>
                      <input
                        type="time"
                        value={editingAbsensi.jam_pulang}
                        onChange={(e) =>
                          setEditingAbsensi({ ...editingAbsensi, jam_pulang: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Catatan Absensi
                </label>
                <input
                  type="text"
                  value={editingAbsensi.catatan}
                  onChange={(e) =>
                    setEditingAbsensi({ ...editingAbsensi, catatan: e.target.value })
                  }
                  placeholder="Contoh: Koreksi jam tap, surat dokter, dll."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
                {editingAbsensi.presensiId ? (
                  <button
                    type="button"
                    onClick={handleDeleteAbsensiLog}
                    disabled={savingAbsensi}
                    className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold hover:bg-rose-100 cursor-pointer flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Log</span>
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAbsensiModalOpen(false);
                      setEditingAbsensi(null);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingAbsensi}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black shadow-sm cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingAbsensi ? 'Menyimpan...' : 'Simpan Absensi'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
