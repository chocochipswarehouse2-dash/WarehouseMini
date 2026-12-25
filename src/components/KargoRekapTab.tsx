import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Table as TableIcon,
  Trash2,
  Truck,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { UserSession } from '../types';
import { canManageJneRekap } from '../services/permissions';
import { getUserPersonName } from '../utils/userResolver';
import { MobileExpandingTabs } from './common/MobileExpandingTabs';
import { PageInfoButton } from './common/PageInfoButton';
import {
  batchMarkKargoPaid,
  deleteKargoRecords,
  exportKargoToExcel,
  exportKargoToPdf,
  fetchKargoRecords,
  formatRupiahKargo,
  getCachedKargoRecords,
  KARGO_VENDOR_CONFIG,
  KargoBillingRecord,
  KargoVendor,
  normalizeKargoResiKey,
  updateKargoRecord,
  uploadKargoSjPhoto,
  upsertKargoRecords,
} from '../services/kargoRekapService';
import { parseKargoFileAuto } from '../services/kargoRekapParser';

interface KargoRekapTabProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

interface StagedImportRow {
  tempId: string;
  vendor: KargoVendor;
  no_resi: string;
  tanggal_kirim: string;
  rute_asal: string;
  rute_tujuan: string;
  pengirim: string;
  penerima: string;
  store_code: string;
  koli: number;
  berat_kg: number;
  rincian_kg: string;
  keterangan: string;
  biaya_kirim: number;
  ppn: number;
  total_biaya: number;
  tanggal_bayar: string;
  catatan: string;
  source_file?: string;
  sourceImageKey?: string;
}

const VIEW_MODE_KEY = 'wms_kargo_rekap_view_mode';
const ACTIVE_VENDOR_KEY = 'wms_kargo_rekap_vendor';
const PHOTO_ROTATIONS_KEY = 'wms_kargo_photo_rotations_v1';

function loadSavedPhotoRotations(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PHOTO_ROTATIONS_KEY);
    if (raw) return JSON.parse(raw) || {};
  } catch {}
  return {};
}

export const KargoRekapTab: React.FC<KargoRekapTabProps> = ({ session, onShowToast }) => {
  const canManage = useMemo(() => canManageJneRekap(session), [session]);
  const actorName = useMemo(
    () => session?.name || getUserPersonName(session?.username) || session?.username || 'Admin',
    [session]
  );

  const [activeVendor, setActiveVendor] = useState<KargoVendor>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_VENDOR_KEY);
      if (saved === 'scm' || saved === 'mps') return saved;
    } catch {}
    return 'scm';
  });

  const [viewMode, setViewMode] = useState<'table' | 'card'>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'table' || saved === 'card') return saved;
    } catch {}
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 'card';
    return 'table';
  });

  const [records, setRecords] = useState<KargoBillingRecord[]>([]);
  const [otherVendorRecords, setOtherVendorRecords] = useState<KargoBillingRecord[]>([]);
  const [vendorCounts, setVendorCounts] = useState<{ scm: number; mps: number }>({ scm: 0, mps: 0 });
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'belum_bayar' | 'lunas'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selection & Bulk payment
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPayDate, setBulkPayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  // Per-row saving & photo upload
  const [savingRowIds, setSavingRowIds] = useState<Set<string>>(new Set());
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoTargetRef = useRef<KargoBillingRecord | null>(null);

  // Import / Manual Add Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalTab, setAddModalTab] = useState<'import' | 'manual'>('import');
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [parseProgressText, setParseProgressText] = useState('');
  const [stagedRows, setStagedRows] = useState<StagedImportRow[]>([]);
  const [stagedImageFiles, setStagedImageFiles] = useState<Map<string, File>>(new Map());
  const [stagedImageRotations, setStagedImageRotations] = useState<Map<string, number>>(new Map());
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [isSavingImport, setIsSavingImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual single form
  const [manualForm, setManualForm] = useState({
    no_resi: '',
    tanggal_kirim: new Date().toISOString().slice(0, 10),
    rute_asal: 'JKT',
    rute_tujuan: '',
    store_code: '',
    pengirim: 'CHOCOCHIPS HEAD OFFICE',
    penerima: '',
    koli: 1,
    berat_kg: 0,
    rincian_kg: '',
    keterangan: 'KARUNG',
    biaya_kirim: 0,
    ppn: 0,
    total_biaya: 0,
    tanggal_bayar: '',
    catatan: '',
  });
  const [manualPhotoFiles, setManualPhotoFiles] = useState<File[]>([]);
  const [isSavingManual, setIsSavingManual] = useState(false);

  // Edit Modal
  const [editingRecord, setEditingRecord] = useState<KargoBillingRecord | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Export Finance Modal (PDF dengan Lampiran Foto SJ / Excel + Filter Cakupan, Periode, Status, Store)
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'excel'>('pdf');
  const [exportScope, setExportScope] = useState<'all_period' | 'active_filter' | 'selected'>('all_period');
  const [exportDateFrom, setExportDateFrom] = useState('');
  const [exportDateTo, setExportDateTo] = useState('');
  const [exportStatus, setExportStatus] = useState<'all' | 'belum_bayar' | 'lunas'>('all');
  const [exportStore, setExportStore] = useState<string>('all');
  const [exportAttachPhotos, setExportAttachPhotos] = useState<boolean>(true);
  const [exportPhotosPerPage, setExportPhotosPerPage] = useState<1 | 2>(1);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgressText, setExportProgressText] = useState('');

  const availableStores = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.store_code) set.add(r.store_code);
    }
    return Array.from(set).sort();
  }, [records]);

  const openExportModal = (
    format: 'pdf' | 'excel' = 'pdf',
    preferredScope?: 'all_period' | 'active_filter' | 'selected'
  ) => {
    setExportFormat(format);
    if (preferredScope) {
      setExportScope(preferredScope);
    } else if (selectedIds.size > 0) {
      setExportScope('selected');
    } else if (searchQuery || statusFilter !== 'all' || dateFrom || dateTo) {
      setExportScope('active_filter');
    } else {
      setExportScope('all_period');
    }
    setExportDateFrom(dateFrom);
    setExportDateTo(dateTo);
    setExportStatus(statusFilter);
    setExportStore('all');
    setIsExportModalOpen(true);
  };

  const applyExportPreset = (preset: 'this_month' | 'last_month' | '14d' | '7d' | 'all') => {
    const now = new Date();
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === 'all') {
      setExportDateFrom('');
      setExportDateTo('');
    } else if (preset === 'this_month') {
      setExportDateFrom(fmt(new Date(now.getFullYear(), now.getMonth(), 1)));
      setExportDateTo(fmt(now));
    } else if (preset === 'last_month') {
      setExportDateFrom(fmt(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setExportDateTo(fmt(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (preset === '14d') {
      const s = new Date(now);
      s.setDate(s.getDate() - 13);
      setExportDateFrom(fmt(s));
      setExportDateTo(fmt(now));
    } else if (preset === '7d') {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      setExportDateFrom(fmt(s));
      setExportDateTo(fmt(now));
    }
  };

  // Photo Lightbox + Rotate & Zoom
  const [lightboxState, setLightboxState] = useState<{
    record: KargoBillingRecord;
    index: number;
  } | null>(null);
  const [photoRotations, setPhotoRotations] = useState<Record<string, number>>(loadSavedPhotoRotations);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);

  const rotatePhotoUrl = (url: string, deltaDeg: number) => {
    if (!url) return;
    setPhotoRotations((prev) => {
      const current = prev[url] || 0;
      const nextDeg = (((current + deltaDeg) % 360) + 360) % 360;
      const nextMap = { ...prev, [url]: nextDeg };
      try {
        localStorage.setItem(PHOTO_ROTATIONS_KEY, JSON.stringify(nextMap));
      } catch {}
      return nextMap;
    });
  };

  const rotateCurrentLightboxPhoto = (deltaDeg: number) => {
    if (!lightboxState) return;
    const url = lightboxState.record.foto_sj_urls[lightboxState.index];
    if (url) rotatePhotoUrl(url, deltaDeg);
  };

  const vendorConfig = KARGO_VENDOR_CONFIG[activeVendor];

  const loadVendorData = useCallback(
    async (vendor: KargoVendor, forceRefresh = false) => {
      setIsLoading(true);
      try {
        if (!forceRefresh) {
          const cached = await getCachedKargoRecords(vendor);
          if (cached.length > 0) {
            setRecords(cached);
            setVendorCounts((prev) => ({ ...prev, [vendor]: cached.length }));
          }
        }
        const fresh = await fetchKargoRecords(vendor, forceRefresh);
        setRecords(fresh);
        setVendorCounts((prev) => ({ ...prev, [vendor]: fresh.length }));
      } catch (err: any) {
        onShowToast(err?.message || `Gagal memuat data ${KARGO_VENDOR_CONFIG[vendor].label}.`, 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    void loadVendorData(activeVendor, false);
    // Ambil data vendor pasangan dari cache lokal tanpa egress untuk deteksi duplikat lintas vendor
    const other: KargoVendor = activeVendor === 'scm' ? 'mps' : 'scm';
    getCachedKargoRecords(other)
      .then((list) => {
        setOtherVendorRecords(list);
        if (list.length > 0) setVendorCounts((prev) => ({ ...prev, [other]: list.length }));
      })
      .catch(() => {});
  }, [activeVendor, loadVendorData]);

  // Pastikan data vendor pasangan terhidrasi saat modal Import dibuka agar deteksi duplikat akurat
  useEffect(() => {
    if (!isAddModalOpen) return;
    const other: KargoVendor = activeVendor === 'scm' ? 'mps' : 'scm';
    fetchKargoRecords(other, false)
      .then((list) => {
        setOtherVendorRecords(list);
        setVendorCounts((prev) => ({ ...prev, [other]: list.length }));
      })
      .catch(() => {});
  }, [isAddModalOpen, activeVendor]);

  // Indeks O(1) resi yang sudah ada di database (per vendor)
  const existingResiMap = useMemo(() => {
    const map = new Map<string, KargoBillingRecord>();
    const all = [...records, ...otherVendorRecords];
    for (const r of all) {
      const k = normalizeKargoResiKey(r.no_resi);
      if (k) map.set(`${r.vendor}::${k}`, r);
    }
    return map;
  }, [records, otherVendorRecords]);

  // Deteksi duplikat real-time pada hasil baca impor (terhadap DB & ganda dalam 1 batch)
  const stagedDupInfo = useMemo(() => {
    const statusByTempId = new Map<string, 'new' | 'existing_db' | 'dup_in_batch'>();
    const existingByTempId = new Map<string, KargoBillingRecord>();
    const seenInBatch = new Set<string>();
    let newCount = 0;
    let existingCount = 0;
    let batchDupCount = 0;

    for (const row of stagedRows) {
      const key = normalizeKargoResiKey(row.no_resi);
      const composite = key ? `${row.vendor}::${key}` : '';
      if (composite && seenInBatch.has(composite)) {
        statusByTempId.set(row.tempId, 'dup_in_batch');
        batchDupCount++;
        continue;
      }
      if (composite) seenInBatch.add(composite);

      const existing = composite ? existingResiMap.get(composite) : undefined;
      if (existing) {
        statusByTempId.set(row.tempId, 'existing_db');
        existingByTempId.set(row.tempId, existing);
        existingCount++;
      } else {
        statusByTempId.set(row.tempId, 'new');
        newCount++;
      }
    }

    const effectiveSaveCount = skipDuplicates ? newCount : newCount + existingCount;
    return {
      statusByTempId,
      existingByTempId,
      newCount,
      existingCount,
      batchDupCount,
      effectiveSaveCount,
    };
  }, [stagedRows, existingResiMap, skipDuplicates]);

  // Deteksi duplikat real-time pada form Input Satuan
  const manualDuplicateMatch = useMemo(() => {
    const key = normalizeKargoResiKey(manualForm.no_resi);
    if (!key) return undefined;
    return existingResiMap.get(`${activeVendor}::${key}`);
  }, [manualForm.no_resi, activeVendor, existingResiMap]);

  const handleSwitchVendor = (v: KargoVendor) => {
    setActiveVendor(v);
    setSelectedIds(new Set());
    try {
      localStorage.setItem(ACTIVE_VENDOR_KEY, v);
    } catch {}
  };

  const handleSetViewMode = (mode: 'table' | 'card') => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {}
  };

  // Filtered records
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.status_bayar !== statusFilter) return false;
      if (dateFrom && r.tanggal_kirim && r.tanggal_kirim < dateFrom) return false;
      if (dateTo && r.tanggal_kirim && r.tanggal_kirim > dateTo) return false;
      if (q) {
        const hay = [
          r.no_resi,
          r.tanggal_kirim,
          r.rute_asal,
          r.rute_tujuan,
          r.store_code,
          r.pengirim,
          r.penerima,
          r.keterangan,
          r.catatan,
          r.tanggal_bayar,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, searchQuery, statusFilter, dateFrom, dateTo]);

  const exportTargetRecords = useMemo(() => {
    let base: KargoBillingRecord[] =
      exportScope === 'selected'
        ? records.filter((r) => selectedIds.has(r.id))
        : exportScope === 'active_filter'
          ? filteredRecords
          : records;

    if (exportScope === 'all_period') {
      base = base.filter((r) => {
        if (exportDateFrom && r.tanggal_kirim && r.tanggal_kirim < exportDateFrom) return false;
        if (exportDateTo && r.tanggal_kirim && r.tanggal_kirim > exportDateTo) return false;
        if (exportStatus !== 'all' && r.status_bayar !== exportStatus) return false;
        if (exportStore !== 'all' && r.store_code !== exportStore) return false;
        return true;
      });
    } else {
      base = base.filter((r) => {
        if (exportStatus !== 'all' && r.status_bayar !== exportStatus) return false;
        if (exportStore !== 'all' && r.store_code !== exportStore) return false;
        return true;
      });
    }
    return base;
  }, [records, filteredRecords, selectedIds, exportScope, exportDateFrom, exportDateTo, exportStatus, exportStore]);

  const exportPreviewStats = useMemo(() => {
    const totalAmount = exportTargetRecords.reduce((s, r) => s + (r.total_biaya || 0), 0);
    const photoItems: Array<{ url: string; resis: string[] }> = [];
    const byUrl = new Map<string, { url: string; resis: string[] }>();
    for (const r of exportTargetRecords) {
      for (const u of r.foto_sj_urls) {
        const clean = String(u || '').trim();
        if (!clean) continue;
        const ex = byUrl.get(clean);
        if (ex) ex.resis.push(r.no_resi || '-');
        else {
          const item = { url: clean, resis: [r.no_resi || '-'] };
          byUrl.set(clean, item);
          photoItems.push(item);
        }
      }
    }
    return {
      count: exportTargetRecords.length,
      totalAmount,
      photoCount: photoItems.length,
      photoItems,
    };
  }, [exportTargetRecords]);

  const handleRunExport = async () => {
    if (exportTargetRecords.length === 0) {
      onShowToast('Tidak ada data yang cocok untuk diekspor.', 'warning');
      return;
    }
    setIsExporting(true);
    setExportProgressText('Menyiapkan dokumen...');
    try {
      const label =
        exportScope === 'selected'
          ? `${exportTargetRecords.length} Baris Terpilih`
          : exportDateFrom && exportDateTo
            ? `${exportDateFrom} s/d ${exportDateTo}`
            : exportDateFrom
              ? `Mulai ${exportDateFrom}`
              : exportDateTo
                ? `Sampai ${exportDateTo}`
                : periodLabel;

      if (exportFormat === 'excel') {
        await exportKargoToExcel(exportTargetRecords, activeVendor, label);
        onShowToast(`Excel (${exportTargetRecords.length} resi) berhasil diunduh.`, 'success');
      } else {
        const res = await exportKargoToPdf(exportTargetRecords, activeVendor, {
          periodLabel: label,
          attachPhotos: exportAttachPhotos,
          photosPerPage: exportPhotosPerPage,
          photoRotations,
          onProgress: (msg) => setExportProgressText(msg),
        });
        onShowToast(
          exportAttachPhotos
            ? `PDF diunduh (${exportTargetRecords.length} resi · ${res.attachedPhotos} foto SJ ditempel${
                res.failedPhotos > 0 ? `, ${res.failedPhotos} foto sebagai link` : ''
              }).`
            : `PDF (${exportTargetRecords.length} resi) berhasil diunduh.`,
          'success'
        );
      }
      setIsExportModalOpen(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengekspor dokumen tagihan.', 'error');
    } finally {
      setIsExporting(false);
      setExportProgressText('');
    }
  };

  // KPI metrics
  const kpi = useMemo(() => {
    let totalTagihan = 0;
    let totalKoli = 0;
    let totalKg = 0;
    let lunasCount = 0;
    let lunasAmount = 0;
    let belumCount = 0;
    let belumAmount = 0;

    for (const r of filteredRecords) {
      totalTagihan += r.total_biaya || 0;
      totalKoli += r.koli || 0;
      totalKg += r.berat_kg || 0;
      if (r.status_bayar === 'lunas') {
        lunasCount++;
        lunasAmount += r.total_biaya || 0;
      } else {
        belumCount++;
        belumAmount += r.total_biaya || 0;
      }
    }
    return {
      totalCount: filteredRecords.length,
      totalTagihan,
      totalKoli,
      totalKg: Number(totalKg.toFixed(1)),
      lunasCount,
      lunasAmount,
      belumCount,
      belumAmount,
    };
  }, [filteredRecords]);

  // Inline update tanggal bayar
  const handleInlineDatePaidChange = async (record: KargoBillingRecord, newDate: string) => {
    setSavingRowIds((prev) => new Set(prev).add(record.id));
    try {
      const updated = await updateKargoRecord(
        activeVendor,
        record.id,
        { tanggal_bayar: newDate },
        actorName
      );
      setRecords(updated);
      onShowToast(
        newDate
          ? `Resi ${record.no_resi} ditandai Lunas (${newDate}).`
          : `Tanggal bayar resi ${record.no_resi} dikosongkan.`,
        'success'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan tanggal bayar.', 'error');
    } finally {
      setSavingRowIds((prev) => {
        const n = new Set(prev);
        n.delete(record.id);
        return n;
      });
    }
  };

  // Bulk mark paid
  const handleBulkMarkPaid = async () => {
    if (selectedIds.size === 0 || !bulkPayDate) return;
    setIsBulkSaving(true);
    try {
      const ids = Array.from(selectedIds);
      const updated = await batchMarkKargoPaid(activeVendor, ids, bulkPayDate, actorName);
      setRecords(updated);
      setSelectedIds(new Set());
      onShowToast(`${ids.length} tagihan ditandai Lunas pada ${bulkPayDate}.`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memperbarui status bayar massal.', 'error');
    } finally {
      setIsBulkSaving(false);
    }
  };

  // Bulk delete
  const handleBulkDelete = async () => {
    if (!canManage || selectedIds.size === 0) return;
    const count = selectedIds.size;
    if (!window.confirm(`Hapus permanen ${count} data tagihan ${vendorConfig.label}?`)) return;
    setIsBulkSaving(true);
    try {
      const updated = await deleteKargoRecords(activeVendor, Array.from(selectedIds), actorName);
      setRecords(updated);
      setVendorCounts((prev) => ({ ...prev, [activeVendor]: updated.length }));
      setSelectedIds(new Set());
      onShowToast(`${count} data tagihan dihapus.`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menghapus data.', 'error');
    } finally {
      setIsBulkSaving(false);
    }
  };

  // Quick attach Foto SJ to existing row
  const handleTriggerRowPhotoUpload = (rec: KargoBillingRecord) => {
    rowPhotoTargetRef.current = rec;
    rowPhotoInputRef.current?.click();
  };

  const handleRowPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const target = rowPhotoTargetRef.current;
    if (!target || files.length === 0) return;

    setUploadingRowId(target.id);
    try {
      const uploadedUrls: string[] = [];
      for (const f of files.slice(0, 4)) {
        const url = await uploadKargoSjPhoto(f, activeVendor, target.no_resi);
        uploadedUrls.push(url);
      }
      const nextPhotos = Array.from(new Set([...target.foto_sj_urls, ...uploadedUrls]));
      const updated = await updateKargoRecord(
        activeVendor,
        target.id,
        { foto_sj_urls: nextPhotos },
        actorName
      );
      setRecords(updated);
      onShowToast(`${uploadedUrls.length} foto SJ terlampir pada ${target.no_resi}.`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengunggah foto SJ.', 'error');
    } finally {
      setUploadingRowId(null);
      rowPhotoTargetRef.current = null;
    }
  };

  // Parse multiple files (Foto / Excel / CSV) in Import modal
  const handleImportFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setIsParsingImport(true);
      const newRows: StagedImportRow[] = [];
      const newImgMap = new Map(stagedImageFiles);
      const newRotMap = new Map(stagedImageRotations);
      let failCount = 0;

      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setParseProgressText(`Memproses file ${i + 1}/${files.length}: ${f.name}...`);
        const isImg =
          f.type.startsWith('image/') ||
          /\.(jpe?g|png|webp)$/i.test(f.name);
        const imgKey = isImg ? `img_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}` : undefined;
        if (imgKey) newImgMap.set(imgKey, f);

        const res = await parseKargoFileAuto(f, activeVendor, (msg) => setParseProgressText(msg));
        if (imgKey && res.rotationDeg) {
          newRotMap.set(imgKey, res.rotationDeg);
        }
        if (res.success && res.records.length > 0) {
          res.records.forEach((rec, idx) => {
            newRows.push({
              tempId: `stg_${Date.now()}_${i}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
              vendor: rec.vendor || activeVendor,
              no_resi: rec.no_resi || '',
              tanggal_kirim: rec.tanggal_kirim || '',
              rute_asal: rec.rute_asal || '',
              rute_tujuan: rec.rute_tujuan || '',
              pengirim: rec.pengirim || '',
              penerima: rec.penerima || '',
              store_code: rec.store_code || '',
              koli: rec.koli || 0,
              berat_kg: rec.berat_kg || 0,
              rincian_kg: rec.rincian_kg || '',
              keterangan: rec.keterangan || '',
              biaya_kirim: rec.biaya_kirim || 0,
              ppn: rec.ppn || 0,
              total_biaya: rec.total_biaya || 0,
              tanggal_bayar: rec.tanggal_bayar || '',
              catatan: rec.catatan || '',
              source_file: f.name,
              sourceImageKey: imgKey,
            });
          });
        } else {
          failCount++;
          onShowToast(res.error || `Gagal membaca ${f.name}`, 'warning');
        }
      }

      setStagedImageFiles(newImgMap);
      setStagedImageRotations(newRotMap);
      setStagedRows((prev) => [...prev, ...newRows]);
      setIsParsingImport(false);
      setParseProgressText('');
      if (newRows.length > 0) {
        onShowToast(
          `Berhasil membaca ${newRows.length} data tagihan dari ${files.length - failCount} file.`,
          'success'
        );
      }
    },
    [activeVendor, stagedImageFiles, onShowToast]
  );

  // Ctrl+V paste screenshot when Import modal is open
  useEffect(() => {
    if (!isAddModalOpen || addModalTab !== 'import') return;
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgFiles: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            imgFiles.push(
              new File([blob], `Paste_SJ_${Date.now()}.png`, { type: blob.type || 'image/png' })
            );
          }
        }
      }
      if (imgFiles.length > 0) {
        e.preventDefault();
        void handleImportFiles(imgFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isAddModalOpen, addModalTab, handleImportFiles]);

  // Save staged import rows (auto-upload Foto SJ to Google Drive + group by vendor)
  const handleSaveStagedImport = async () => {
    if (stagedRows.length === 0) return;

    const rowsToSave = stagedRows.filter((r) => {
      const st = stagedDupInfo.statusByTempId.get(r.tempId) || 'new';
      if (st === 'dup_in_batch') return false;
      if (skipDuplicates && st === 'existing_db') return false;
      return true;
    });

    const skippedCount = stagedRows.length - rowsToSave.length;
    if (rowsToSave.length === 0) {
      onShowToast(
        'Semua resi di daftar pratinjau sudah pernah ada. Matikan opsi "Lewati duplikat" jika ingin memperbarui data lama.',
        'warning'
      );
      return;
    }

    setIsSavingImport(true);
    try {
      // 1. Upload unique source images ONLY for rows that will be saved
      const uploadedUrlByImgKey = new Map<string, string>();
      const neededKeys = Array.from(
        new Set(rowsToSave.map((r) => r.sourceImageKey).filter((k): k is string => Boolean(k)))
      );
      for (let i = 0; i < neededKeys.length; i++) {
        const key = neededKeys[i];
        const file = stagedImageFiles.get(key);
        if (!file) continue;
        setParseProgressText(`Mengunggah foto SJ ${i + 1}/${neededKeys.length} ke Google Drive...`);
        const firstRow = rowsToSave.find((r) => r.sourceImageKey === key);
        try {
          // Jangan auto-rotate dari tebakan AI agar foto tidak pernah salah putar;
          // pengguna dapat memutar presisi lewat tombol Putar Kiri / Putar Kanan di Lightbox (otomatis ikut ke PDF).
          const url = await uploadKargoSjPhoto(
            file,
            firstRow?.vendor || activeVendor,
            firstRow?.no_resi || file.name,
            0
          );
          uploadedUrlByImgKey.set(key, url);
        } catch (upErr: any) {
          onShowToast(
            `Foto ${file.name} gagal diunggah ke Google Drive (${upErr?.message || 'error'}), data tetap disimpan.`,
            'warning'
          );
        }
      }

      // 2. Group staged rows by vendor (scm vs mps)
      const byVendor: Record<KargoVendor, Array<Partial<KargoBillingRecord>>> = {
        scm: [],
        mps: [],
      };
      for (const r of rowsToSave) {
        const fotoUrl = r.sourceImageKey ? uploadedUrlByImgKey.get(r.sourceImageKey) : undefined;
        byVendor[r.vendor].push({
          vendor: r.vendor,
          no_resi: r.no_resi,
          tanggal_kirim: r.tanggal_kirim,
          rute_asal: r.rute_asal,
          rute_tujuan: r.rute_tujuan,
          pengirim: r.pengirim,
          penerima: r.penerima,
          store_code: r.store_code,
          koli: r.koli,
          berat_kg: r.berat_kg,
          rincian_kg: r.rincian_kg,
          keterangan: r.keterangan,
          biaya_kirim: r.biaya_kirim,
          ppn: r.ppn,
          total_biaya: r.total_biaya,
          tanggal_bayar: r.tanggal_bayar,
          foto_sj_urls: fotoUrl ? [fotoUrl] : [],
          catatan: r.catatan,
          source_file: r.source_file,
        });
      }

      let totalInserted = 0;
      let totalUpdated = 0;
      for (const v of ['scm', 'mps'] as KargoVendor[]) {
        if (byVendor[v].length === 0) continue;
        const res = await upsertKargoRecords(v, byVendor[v], actorName);
        totalInserted += res.insertedCount;
        totalUpdated += res.updatedCount;
        setVendorCounts((prev) => ({ ...prev, [v]: res.records.length }));
        if (v === activeVendor) setRecords(res.records);
        else setOtherVendorRecords(res.records);
      }

      onShowToast(
        `Tersimpan: ${totalInserted} baru${totalUpdated > 0 ? `, ${totalUpdated} diperbarui` : ''}${
          skippedCount > 0 ? `, ${skippedCount} duplikat dilewati` : ''
        }.`,
        'success'
      );
      setStagedRows([]);
      setStagedImageFiles(new Map());
      setStagedImageRotations(new Map());
      setIsAddModalOpen(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan data impor kargo.', 'error');
    } finally {
      setIsSavingImport(false);
      setParseProgressText('');
    }
  };

  // Save single manual entry
  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.no_resi.trim() && manualForm.total_biaya <= 0) {
      onShowToast('Isi minimal No. Resi atau Total Biaya.', 'warning');
      return;
    }
    setIsSavingManual(true);
    try {
      const fotoUrls: string[] = [];
      for (const f of manualPhotoFiles.slice(0, 4)) {
        const url = await uploadKargoSjPhoto(f, activeVendor, manualForm.no_resi);
        fotoUrls.push(url);
      }
      const res = await upsertKargoRecords(
        activeVendor,
        [
          {
            ...manualForm,
            vendor: activeVendor,
            foto_sj_urls: fotoUrls,
          },
        ],
        actorName
      );
      setRecords(res.records);
      setVendorCounts((prev) => ({ ...prev, [activeVendor]: res.records.length }));
      onShowToast(`Tagihan ${manualForm.no_resi || 'baru'} berhasil disimpan.`, 'success');
      setManualForm((prev) => ({
        ...prev,
        no_resi: '',
        penerima: '',
        store_code: '',
        koli: 1,
        berat_kg: 0,
        rincian_kg: '',
        biaya_kirim: 0,
        ppn: 0,
        total_biaya: 0,
        tanggal_bayar: '',
        catatan: '',
      }));
      setManualPhotoFiles([]);
      setIsAddModalOpen(false);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan tagihan.', 'error');
    } finally {
      setIsSavingManual(false);
    }
  };

  // Save edit modal
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setIsSavingEdit(true);
    try {
      const updated = await updateKargoRecord(
        activeVendor,
        editingRecord.id,
        editingRecord,
        actorName
      );
      setRecords(updated);
      onShowToast(`Perubahan resi ${editingRecord.no_resi} tersimpan.`, 'success');
      setEditingRecord(null);
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memperbarui data.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isAllFilteredSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => selectedIds.has(r.id));

  const toggleSelectAll = () => {
    if (isAllFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredRecords.map((r) => r.id)));
    }
  };

  const periodLabel = useMemo(() => {
    if (dateFrom && dateTo) return `${dateFrom} s/d ${dateTo}`;
    if (dateFrom) return `Mulai ${dateFrom}`;
    if (dateTo) return `Sampai ${dateTo}`;
    return 'Semua Periode';
  }, [dateFrom, dateTo]);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Hidden per-row photo input */}
      <input
        ref={rowPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleRowPhotoSelected}
      />

      {/* 1. Sub-Tab Kargo (SCM Kargo | MPS Kargo) + Primary Actions */}
      <div className="bg-white dark:bg-slate-900 border-b sm:border border-slate-200 dark:border-slate-800 sm:rounded-2xl px-3 py-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <MobileExpandingTabs<KargoVendor>
              ariaLabel="Sub-Tab Vendor Kargo"
              activeId={activeVendor}
              onChange={handleSwitchVendor}
              expandOnMobile={false}
              items={[
                {
                  id: 'scm',
                  label: 'SCM Kargo',
                  shortLabel: 'SCM Kargo',
                  icon: Truck,
                  badge: vendorCounts.scm > 0 ? vendorCounts.scm.toLocaleString('id-ID') : undefined,
                },
                {
                  id: 'mps',
                  label: 'MPS Kargo',
                  shortLabel: 'MPS Kargo',
                  icon: Truck,
                  badge: vendorCounts.mps > 0 ? vendorCounts.mps.toLocaleString('id-ID') : undefined,
                },
              ]}
            />
            <PageInfoButton title={`Info ${vendorConfig.label}`}>
              <p>{vendorConfig.description}.</p>
              <p className="mt-1">
                Import foto SJ/resi (bisa beberapa lembar sekaligus dalam 1 foto), CSV, atau Excel. Foto SJ otomatis diunggah ke Google Drive dan tanggal bayar dapat diisi langsung per baris.
              </p>
            </PageInfoButton>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setAddModalTab('import');
                setIsAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-colors cursor-pointer min-h-[38px] sm:min-h-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Import / Tambah</span>
            </button>

            <button
              type="button"
              onClick={() => void loadVendorData(activeVendor, true)}
              disabled={isLoading}
              title="Muat ulang data dari server"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 cursor-pointer disabled:opacity-50 min-h-[38px] sm:min-h-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-indigo-600' : ''}`} />
              <span className="hidden sm:inline">Sinkron</span>
            </button>

            <button
              type="button"
              onClick={() => openExportModal('pdf')}
              disabled={records.length === 0}
              title="Export Rekap Tagihan (PDF dengan Lampiran Foto SJ / Excel)"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 cursor-pointer disabled:opacity-40 min-h-[38px] sm:min-h-0 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600" />
              <span>Export Tagihan</span>
            </button>

            {/* 2-Mode Switcher */}
            <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => handleSetViewMode('table')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 sm:py-1 rounded-md text-xs font-bold cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode('card')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 sm:py-1 rounded-md text-xs font-bold cursor-pointer ${
                  viewMode === 'card'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
            </div>
          </div>
        </div>

        {/* 2. KPI Summary Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 bg-slate-50/50 dark:bg-slate-800/30">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Kiriman</div>
            <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {kpi.totalCount.toLocaleString('id-ID')} resi
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {kpi.totalKoli.toLocaleString('id-ID')} koli · {kpi.totalKg.toLocaleString('id-ID')} kg
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 bg-slate-50/50 dark:bg-slate-800/30">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Tagihan</div>
            <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
              {formatRupiahKargo(kpi.totalTagihan)}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">{vendorConfig.label}</div>
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'belum_bayar' ? 'all' : 'belum_bayar')}
            className={`text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
              statusFilter === 'belum_bayar'
                ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-amber-300'
            }`}
          >
            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Belum Dibayar</span>
            </div>
            <div className="text-base sm:text-lg font-extrabold text-amber-700 dark:text-amber-300 font-mono tabular-nums mt-0.5">
              {formatRupiahKargo(kpi.belumAmount)}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {kpi.belumCount.toLocaleString('id-ID')} resi
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'lunas' ? 'all' : 'lunas')}
            className={`text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
              statusFilter === 'lunas'
                ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-emerald-300'
            }`}
          >
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              <span>Sudah Dibayar</span>
            </div>
            <div className="text-base sm:text-lg font-extrabold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-0.5">
              {formatRupiahKargo(kpi.lunasAmount)}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {kpi.lunasCount.toLocaleString('id-ID')} resi
            </div>
          </button>
        </div>

        {/* 3. Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. resi, toko (CWS/PMS/DPM/SPM), rute, pengirim/penerima..."
              className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'belum_bayar' | 'lunas')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="all">Semua Status</option>
            <option value="belum_bayar">Belum Dibayar</option>
            <option value="lunas">Sudah Dibayar (Lunas)</option>
          </select>

          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Dari tanggal kirim"
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-700 dark:text-slate-200"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Sampai tanggal kirim"
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-700 dark:text-slate-200"
            />
            {(dateFrom || dateTo || statusFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
            {selectedIds.size} tagihan dipilih
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Tgl Dibayar:</span>
              <input
                type="date"
                value={bulkPayDate}
                onChange={(e) => setBulkPayDate(e.target.value)}
                className="px-2 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </label>
            <button
              type="button"
              onClick={() => openExportModal('pdf', 'selected')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF ({selectedIds.size})</span>
            </button>
            <button
              type="button"
              onClick={() => void handleBulkMarkPaid()}
              disabled={isBulkSaving || !bulkPayDate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Tandai Dibayar ({selectedIds.size})</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => void handleBulkDelete()}
                disabled={isBulkSaving}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* 4. Data List (Empty / Table / Card) */}
      {filteredRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <Truck className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {records.length === 0
              ? `Belum ada data tagihan ${vendorConfig.label}`
              : 'Tidak ada tagihan yang cocok dengan filter'}
          </div>
          {records.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setAddModalTab('import');
                setIsAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Foto SJ / Excel / CSV</span>
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
          {/* Desktop Fluid Table */}
          <div className="hidden md:block w-full">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[10.5px] uppercase font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-2 w-[3.5%] text-center">
                    <input
                      type="checkbox"
                      checked={isAllFilteredSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-2 w-[14%]">Tgl &amp; No. Resi</th>
                  <th className="py-2.5 px-2 w-[10.5%]">Rute &amp; Toko</th>
                  <th className="py-2.5 px-2 w-[20%]">Pengirim &amp; Penerima</th>
                  <th className="py-2.5 px-2 w-[9%] text-center">Koli / Kg</th>
                  <th className="py-2.5 px-2 w-[11.5%] text-right">Total Biaya</th>
                  <th className="py-2.5 px-2 w-[14.5%]">Tgl Dibayar</th>
                  <th className="py-2.5 px-2 w-[10%] text-center">Foto SJ</th>
                  <th className="py-2.5 px-2 w-[7%] text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((r) => {
                  const isRowSaving = savingRowIds.has(r.id);
                  const isUploadingPhoto = uploadingRowId === r.id;
                  const ruteLabel = [r.rute_asal, r.rute_tujuan].filter(Boolean).join(' → ') || '-';

                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-2.5 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleSelectRow(r.id)}
                          className="rounded border-slate-300 text-indigo-600 cursor-pointer mt-0.5"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-mono font-bold text-slate-900 dark:text-white break-all leading-tight">
                          {r.no_resi || '-'}
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {r.tanggal_kirim || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-100 break-words leading-tight">
                          {ruteLabel}
                        </div>
                        {r.store_code && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono text-[10px] font-bold">
                            {r.store_code}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 break-words leading-snug">
                          {r.penerima || '-'}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 break-words mt-0.5">
                          Dari: {r.pengirim || '-'}
                        </div>
                        {r.keterangan && (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 break-words mt-0.5">
                            {r.keterangan}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                          {r.koli} koli
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {r.berat_kg} kg
                        </div>
                        {r.rincian_kg && (
                          <div
                            className="text-[9.5px] text-slate-400 break-words leading-tight mt-0.5"
                            title={r.rincian_kg}
                          >
                            {r.rincian_kg}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {formatRupiahKargo(r.total_biaya)}
                        </div>
                        {r.ppn > 0 && (
                          <div className="text-[10px] text-slate-400">
                            PPN {formatRupiahKargo(r.ppn)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <input
                              type="date"
                              value={r.tanggal_bayar || ''}
                              disabled={isRowSaving}
                              onChange={(e) => void handleInlineDatePaidChange(r, e.target.value)}
                              className="w-full min-w-0 px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                            />
                            {r.tanggal_bayar && (
                              <button
                                type="button"
                                onClick={() => void handleInlineDatePaidChange(r, '')}
                                title="Kosongkan tanggal bayar"
                                className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div>
                            {isRowSaving ? (
                              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-600 font-semibold">
                                <Loader2 className="w-2.5 h-2.5 animate-spin" /> Menyimpan...
                              </span>
                            ) : r.status_bayar === 'lunas' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Lunas
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-bold">
                                <Clock className="w-2.5 h-2.5" /> Belum Bayar
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {r.foto_sj_urls.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setLightboxState({ record: r, index: 0 })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10.5px] font-bold hover:bg-indigo-100 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3 shrink-0" />
                              <span>{r.foto_sj_urls.length} Foto</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isUploadingPhoto}
                            onClick={() => handleTriggerRowPhotoUpload(r)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer disabled:opacity-50"
                            title="Lampirkan foto SJ ke Google Drive"
                          >
                            {isUploadingPhoto ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Camera className="w-3 h-3" />
                            )}
                            <span>{r.foto_sj_urls.length > 0 ? '+ Foto' : 'Upload SJ'}</span>
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingRecord({ ...r })}
                            title="Edit detail tagihan"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Hapus tagihan resi ${r.no_resi}?`)) return;
                                const updated = await deleteKargoRecords(activeVendor, [r.id], actorName);
                                setRecords(updated);
                                setVendorCounts((prev) => ({ ...prev, [activeVendor]: updated.length }));
                                onShowToast(`Resi ${r.no_resi} dihapus.`, 'success');
                              }}
                              title="Hapus tagihan"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Table (< md) */}
          <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredRecords.map((r) => (
              <div key={r.id} className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-slate-900 dark:text-white break-all">
                      {r.no_resi || '-'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {r.tanggal_kirim || '-'} · {[r.rute_asal, r.rute_tujuan].filter(Boolean).join('→') || '-'}
                      {r.store_code ? ` · ${r.store_code}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                      {formatRupiahKargo(r.total_biaya)}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {r.koli} koli · {r.berat_kg} kg
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                    {r.penerima || '-'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {r.foto_sj_urls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLightboxState({ record: r, index: 0 })}
                        className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold"
                      >
                        {r.foto_sj_urls.length} Foto
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingRecord({ ...r })}
                      className="px-2 py-0.5 rounded border border-slate-200 text-[10px] font-bold text-slate-600"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Card View */
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredRecords.map((r) => {
            const isRowSaving = savingRowIds.has(r.id);
            const isUploadingPhoto = uploadingRowId === r.id;
            return (
              <div
                key={r.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-2xs space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => toggleSelectRow(r.id)}
                        className="rounded border-slate-300 text-indigo-600 mt-1 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white break-all">
                          {r.no_resi || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {r.tanggal_kirim || '-'} · {[r.rute_asal, r.rute_tujuan].filter(Boolean).join(' → ') || '-'}
                        </div>
                      </div>
                    </div>
                    {r.store_code && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono text-[10px] font-bold shrink-0">
                        {r.store_code}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
                    <div className="font-semibold">{r.penerima || '-'}</div>
                    <div className="text-[11px] text-slate-500">Pengirim: {r.pengirim || '-'}</div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                      <b>{r.koli}</b> koli · <b>{r.berat_kg}</b> kg
                    </div>
                    <div className="font-mono text-sm font-black text-slate-900 dark:text-white">
                      {formatRupiahKargo(r.total_biaya)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-slate-500">Tgl Dibayar:</span>
                    <input
                      type="date"
                      value={r.tanggal_bayar || ''}
                      disabled={isRowSaving}
                      onChange={(e) => void handleInlineDatePaidChange(r, e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {r.foto_sj_urls.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setLightboxState({ record: r, index: 0 })}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{r.foto_sj_urls.length} Foto SJ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isUploadingPhoto}
                        onClick={() => handleTriggerRowPhotoUpload(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{isUploadingPhoto ? 'Upload...' : '+ Foto'}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingRecord({ ...r })}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================
          MODAL: IMPORT FOTO SJ / EXCEL / CSV & INPUT SATUAN
          ======================================================== */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => !isSavingImport && !isSavingManual && setIsAddModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Tambah &amp; Import Tagihan {vendorConfig.label}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="shrink-0 px-4 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAddModalTab('import')}
                className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  addModalTab === 'import'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Import Foto SJ / Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setAddModalTab('manual')}
                className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  addModalTab === 'manual'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Input Satuan
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {addModalTab === 'import' ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (files.length > 0) void handleImportFiles(files);
                    }}
                  />

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const files = Array.from(e.dataTransfer.files || []);
                      if (files.length > 0) void handleImportFiles(files);
                    }}
                    onClick={() => !isParsingImport && fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 rounded-xl p-6 text-center space-y-2 cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    {isParsingImport ? (
                      <div className="flex flex-col items-center gap-2 text-indigo-600 dark:text-indigo-400">
                        <Loader2 className="w-7 h-7 animate-spin" />
                        <div className="text-xs font-bold">{parseProgressText || 'Membaca file...'}</div>
                      </div>
                    ) : (
                      <>
                        <Upload className="w-7 h-7 text-indigo-500 mx-auto" />
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Klik atau tarik file Foto SJ/Resi (JPG/PNG), Excel (.xlsx), atau CSV ke sini
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Bisa pilih banyak foto sekaligus atau tempel langsung dengan{' '}
                          <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[10px]">
                            Ctrl+V
                          </kbd>
                          . Foto SJ otomatis tersimpan di Google Drive.
                        </div>
                      </>
                    )}
                  </div>

                  {/* Preview Table of Parsed Rows */}
                  {stagedRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Hasil Baca ({stagedRows.length} tagihan · {stagedDupInfo.newCount} baru)
                        </span>
                        <div className="flex items-center gap-3">
                          {(stagedDupInfo.existingCount > 0 || stagedDupInfo.batchDupCount > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                setStagedRows((prev) =>
                                  prev.filter((r) => stagedDupInfo.statusByTempId.get(r.tempId) === 'new')
                                )
                              }
                              className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              Hapus Duplikat dari Daftar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setStagedRows([]);
                              setStagedImageFiles(new Map());
                            }}
                            className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Bersihkan Daftar
                          </button>
                        </div>
                      </div>

                      {(stagedDupInfo.existingCount > 0 || stagedDupInfo.batchDupCount > 0) && (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-semibold">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                            <span>
                              Terdeteksi{' '}
                              {stagedDupInfo.existingCount > 0
                                ? `${stagedDupInfo.existingCount} resi sudah pernah ada`
                                : ''}
                              {stagedDupInfo.existingCount > 0 && stagedDupInfo.batchDupCount > 0 ? ' & ' : ''}
                              {stagedDupInfo.batchDupCount > 0
                                ? `${stagedDupInfo.batchDupCount} ganda dalam batch ini`
                                : ''}
                              .
                            </span>
                          </div>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-100 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={skipDuplicates}
                              onChange={(e) => setSkipDuplicates(e.target.checked)}
                              className="rounded border-amber-400 text-indigo-600 cursor-pointer"
                            />
                            <span>Lewati resi duplikat (hanya simpan baru)</span>
                          </label>
                        </div>
                      )}

                      <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-slate-50 dark:bg-slate-800 text-[10.5px] uppercase text-slate-600 dark:text-slate-300">
                            <tr>
                              <th className="p-2 text-left">Status</th>
                              <th className="p-2 text-left">Vendor</th>
                              <th className="p-2 text-left">No. Resi</th>
                              <th className="p-2 text-left">Tgl Kirim</th>
                              <th className="p-2 text-left">Rute / Toko</th>
                              <th className="p-2 text-left">Penerima</th>
                              <th className="p-2 text-center">Koli / Kg</th>
                              <th className="p-2 text-right">Total Biaya</th>
                              <th className="p-2 text-left">Tgl Bayar</th>
                              <th className="p-2 text-center">Hapus</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {stagedRows.map((row) => {
                              const dupStatus = stagedDupInfo.statusByTempId.get(row.tempId) || 'new';
                              const existingRec = stagedDupInfo.existingByTempId.get(row.tempId);
                              const willSkip =
                                dupStatus === 'dup_in_batch' ||
                                (skipDuplicates && dupStatus === 'existing_db');
                              return (
                              <tr
                                key={row.tempId}
                                className={
                                  willSkip
                                    ? 'bg-amber-50/40 dark:bg-amber-950/20 opacity-60'
                                    : dupStatus === 'existing_db'
                                      ? 'bg-amber-50/50 dark:bg-amber-950/25'
                                      : ''
                                }
                              >
                                <td className="p-1.5 whitespace-nowrap">
                                  {dupStatus === 'existing_db' ? (
                                    <span
                                      title={
                                        existingRec
                                          ? `Sudah tersimpan: ${existingRec.tanggal_kirim || '-'} · ${formatRupiahKargo(
                                              existingRec.total_biaya
                                            )} · ${existingRec.status_bayar === 'lunas' ? `Lunas (${existingRec.tanggal_bayar})` : 'Belum Bayar'}`
                                          : 'Resi sudah ada di database'
                                      }
                                      className="inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[10px] font-bold"
                                    >
                                      {skipDuplicates ? 'Sudah Ada (Lewati)' : 'Sudah Ada (Update)'}
                                    </span>
                                  ) : dupStatus === 'dup_in_batch' ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-bold">
                                      Ganda di Batch
                                    </span>
                                  ) : (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                                      Baru
                                    </span>
                                  )}
                                </td>
                                <td className="p-1.5">
                                  <select
                                    value={row.vendor}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId
                                            ? { ...x, vendor: e.target.value as KargoVendor }
                                            : x
                                        )
                                      )
                                    }
                                    className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-bold"
                                  >
                                    <option value="scm">SCM</option>
                                    <option value="mps">MPS</option>
                                  </select>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.no_resi}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId ? { ...x, no_resi: e.target.value } : x
                                        )
                                      )
                                    }
                                    className="w-32 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="date"
                                    value={row.tanggal_kirim}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId
                                            ? { ...x, tanggal_kirim: e.target.value }
                                            : x
                                        )
                                      )
                                    }
                                    className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={row.rute_asal}
                                      placeholder="Asal"
                                      onChange={(e) =>
                                        setStagedRows((prev) =>
                                          prev.map((x) =>
                                            x.tempId === row.tempId ? { ...x, rute_asal: e.target.value } : x
                                          )
                                        )
                                      }
                                      className="w-12 px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10.5px]"
                                    />
                                    <span>→</span>
                                    <input
                                      type="text"
                                      value={row.rute_tujuan}
                                      placeholder="Tuj"
                                      onChange={(e) =>
                                        setStagedRows((prev) =>
                                          prev.map((x) =>
                                            x.tempId === row.tempId ? { ...x, rute_tujuan: e.target.value } : x
                                          )
                                        )
                                      }
                                      className="w-12 px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10.5px]"
                                    />
                                    <input
                                      type="text"
                                      value={row.store_code}
                                      placeholder="Toko"
                                      onChange={(e) =>
                                        setStagedRows((prev) =>
                                          prev.map((x) =>
                                            x.tempId === row.tempId ? { ...x, store_code: e.target.value } : x
                                          )
                                        )
                                      }
                                      className="w-12 px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10.5px]"
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.penerima}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId ? { ...x, penerima: e.target.value } : x
                                        )
                                      )
                                    }
                                    className="w-36 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                                  />
                                </td>
                                <td className="p-1.5 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <input
                                      type="number"
                                      value={row.koli}
                                      onChange={(e) =>
                                        setStagedRows((prev) =>
                                          prev.map((x) =>
                                            x.tempId === row.tempId
                                              ? { ...x, koli: Number(e.target.value) || 0 }
                                              : x
                                          )
                                        )
                                      }
                                      className="w-10 px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px] text-center"
                                    />
                                    <input
                                      type="number"
                                      step="0.1"
                                      value={row.berat_kg}
                                      onChange={(e) =>
                                        setStagedRows((prev) =>
                                          prev.map((x) =>
                                            x.tempId === row.tempId
                                              ? { ...x, berat_kg: Number(e.target.value) || 0 }
                                              : x
                                          )
                                        )
                                      }
                                      className="w-14 px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px] text-center"
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5 text-right">
                                  <input
                                    type="number"
                                    value={row.total_biaya}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId
                                            ? { ...x, total_biaya: Number(e.target.value) || 0 }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-24 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px] text-right font-bold"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="date"
                                    value={row.tanggal_bayar}
                                    onChange={(e) =>
                                      setStagedRows((prev) =>
                                        prev.map((x) =>
                                          x.tempId === row.tempId
                                            ? { ...x, tanggal_bayar: e.target.value }
                                            : x
                                        )
                                      )
                                    }
                                    className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                                  />
                                </td>
                                <td className="p-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStagedRows((prev) => prev.filter((x) => x.tempId !== row.tempId))
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* Manual Input Form */
                <form id="kargo-manual-form" onSubmit={handleSaveManual} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">No. Resi / SPB</label>
                    <input
                      type="text"
                      value={manualForm.no_resi}
                      onChange={(e) => setManualForm({ ...manualForm, no_resi: e.target.value })}
                      placeholder={activeVendor === 'scm' ? 'Contoh: 2026-00244997' : 'Contoh: 5205-26-001097'}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    {manualDuplicateMatch && (
                      <div className="mt-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>
                          Resi sudah ada ({manualDuplicateMatch.tanggal_kirim || '-'} ·{' '}
                          {formatRupiahKargo(manualDuplicateMatch.total_biaya)}) — simpan akan memperbarui data.
                        </span>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Tanggal Kirim</label>
                    <input
                      type="date"
                      value={manualForm.tanggal_kirim}
                      onChange={(e) => setManualForm({ ...manualForm, tanggal_kirim: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Asal</label>
                      <input
                        type="text"
                        value={manualForm.rute_asal}
                        onChange={(e) => setManualForm({ ...manualForm, rute_asal: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Tujuan</label>
                      <input
                        type="text"
                        value={manualForm.rute_tujuan}
                        onChange={(e) => setManualForm({ ...manualForm, rute_tujuan: e.target.value })}
                        placeholder="MDN / SBY"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Store</label>
                      <input
                        type="text"
                        value={manualForm.store_code}
                        onChange={(e) => setManualForm({ ...manualForm, store_code: e.target.value })}
                        placeholder="CWS / SPM"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Pengirim</label>
                    <input
                      type="text"
                      value={manualForm.pengirim}
                      onChange={(e) => setManualForm({ ...manualForm, pengirim: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Penerima</label>
                    <input
                      type="text"
                      value={manualForm.penerima}
                      onChange={(e) => setManualForm({ ...manualForm, penerima: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Koli</label>
                      <input
                        type="number"
                        value={manualForm.koli}
                        onChange={(e) => setManualForm({ ...manualForm, koli: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Berat (Kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={manualForm.berat_kg}
                        onChange={(e) => setManualForm({ ...manualForm, berat_kg: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Total Biaya (Rp)</label>
                    <input
                      type="number"
                      value={manualForm.total_biaya}
                      onChange={(e) =>
                        setManualForm({
                          ...manualForm,
                          total_biaya: Number(e.target.value) || 0,
                          biaya_kirim: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal Dibayar (opsional)
                    </label>
                    <input
                      type="date"
                      value={manualForm.tanggal_bayar}
                      onChange={(e) => setManualForm({ ...manualForm, tanggal_bayar: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Lampirkan Foto SJ (opsional)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => setManualPhotoFiles(Array.from(e.target.files || []))}
                      className="w-full text-xs text-slate-600 dark:text-slate-300"
                    />
                  </div>
                </form>
              )}
            </div>

            {/* Modal Footer */}
            <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900">
              <div className="text-[11px] text-slate-500">
                {isSavingImport && parseProgressText ? parseProgressText : ''}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Tutup
                </button>
                {addModalTab === 'import' ? (
                  <button
                    type="button"
                    disabled={stagedDupInfo.effectiveSaveCount === 0 || isSavingImport || isParsingImport}
                    onClick={() => void handleSaveStagedImport()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingImport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Simpan {stagedDupInfo.effectiveSaveCount} Data</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="kargo-manual-form"
                    disabled={isSavingManual}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingManual ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Simpan Tagihan</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: EDIT RECORD
          ======================================================== */}
      {editingRecord && (
        <div
          className="fixed inset-0 z-[125] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => !isSavingEdit && setEditingRecord(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Edit Tagihan · {editingRecord.no_resi}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">No. Resi / SPB</label>
                <input
                  type="text"
                  value={editingRecord.no_resi}
                  onChange={(e) => setEditingRecord({ ...editingRecord, no_resi: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Tanggal Kirim</label>
                <input
                  type="date"
                  value={editingRecord.tanggal_kirim}
                  onChange={(e) => setEditingRecord({ ...editingRecord, tanggal_kirim: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Rute Asal</label>
                <input
                  type="text"
                  value={editingRecord.rute_asal}
                  onChange={(e) => setEditingRecord({ ...editingRecord, rute_asal: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Rute Tujuan</label>
                <input
                  type="text"
                  value={editingRecord.rute_tujuan}
                  onChange={(e) => setEditingRecord({ ...editingRecord, rute_tujuan: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Kode Store</label>
                <input
                  type="text"
                  value={editingRecord.store_code}
                  onChange={(e) => setEditingRecord({ ...editingRecord, store_code: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Pengirim</label>
                <input
                  type="text"
                  value={editingRecord.pengirim}
                  onChange={(e) => setEditingRecord({ ...editingRecord, pengirim: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Penerima</label>
                <input
                  type="text"
                  value={editingRecord.penerima}
                  onChange={(e) => setEditingRecord({ ...editingRecord, penerima: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Koli</label>
                <input
                  type="number"
                  value={editingRecord.koli}
                  onChange={(e) => setEditingRecord({ ...editingRecord, koli: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Berat (Kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={editingRecord.berat_kg}
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, berat_kg: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Total Biaya (Rp)</label>
                <input
                  type="number"
                  value={editingRecord.total_biaya}
                  onChange={(e) =>
                    setEditingRecord({ ...editingRecord, total_biaya: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Tanggal Dibayar</label>
                <input
                  type="date"
                  value={editingRecord.tanggal_bayar}
                  onChange={(e) => setEditingRecord({ ...editingRecord, tanggal_bayar: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Keterangan / Catatan</label>
                <input
                  type="text"
                  value={editingRecord.keterangan}
                  onChange={(e) => setEditingRecord({ ...editingRecord, keterangan: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================
          MODAL: EXPORT TAGIHAN KARGO (FILTER + TEMPEL FOTO SJ DI PDF)
          ======================================================== */}
      {isExportModalOpen && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => !isExporting && setIsExportModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[92vh]"
          >
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Export Tagihan {vendorConfig.label}
                </h3>
              </div>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setIsExportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Format */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">Format Dokumen</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExportFormat('pdf')}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
                      exportFormat === 'pdf'
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                    <div>
                      <div>PDF (A4 Landscape)</div>
                      <div className="text-[10px] font-normal opacity-80">Bisa tempel Foto SJ</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportFormat('excel')}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
                      exportFormat === 'excel'
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div>Excel (.xlsx)</div>
                      <div className="text-[10px] font-normal opacity-80">Rumus SUM + Link SJ</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Cakupan Data */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">Pilih Data</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportScope('all_period')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      exportScope === 'all_period'
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Filter Periode
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope('active_filter')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      exportScope === 'active_filter'
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Ikuti Filter Tabel ({filteredRecords.length})
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => setExportScope('selected')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                      exportScope === 'selected'
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Baris Tercentang ({selectedIds.size})
                  </button>
                </div>
              </div>

              {/* Periode Tanggal (untuk Filter Periode) */}
              {exportScope === 'all_period' && (
                <div className="space-y-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">Periode Tanggal Kirim</label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'this_month', label: 'Bulan Ini' },
                      { id: 'last_month', label: 'Bulan Lalu' },
                      { id: '14d', label: '14 Hari' },
                      { id: '7d', label: '7 Hari' },
                      { id: 'all', label: 'Semua' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyExportPreset(p.id as any)}
                        className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={exportDateFrom}
                      onChange={(e) => setExportDateFrom(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                    <input
                      type="date"
                      value={exportDateTo}
                      onChange={(e) => setExportDateTo(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Filter Status & Store */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Status Pembayaran</label>
                  <select
                    value={exportStatus}
                    onChange={(e) => setExportStatus(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="all">Semua Status</option>
                    <option value="belum_bayar">Belum Dibayar Saja</option>
                    <option value="lunas">Sudah Dibayar (Lunas)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Filter Toko / Store</label>
                  <select
                    value={exportStore}
                    onChange={(e) => setExportStore(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="all">Semua Toko</option>
                    {availableStores.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Opsi Tempel Foto SJ ke PDF + Tata Letak + Quick Rotate Preview */}
              {exportFormat === 'pdf' && (
                <div className="space-y-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportAttachPhotos}
                      onChange={(e) => setExportAttachPhotos(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 cursor-pointer"
                    />
                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-100">
                        Tempel Foto SJ langsung ke halaman lampiran PDF
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Bisa langsung putar foto yang miring di pratinjau bawah sebelum unduh PDF.
                      </div>
                    </div>
                  </label>

                  {exportAttachPhotos && (
                    <>
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setExportPhotosPerPage(1)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            exportPhotosPerPage === 1
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          1 Foto / Halaman (Penuh &amp; Rapi)
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportPhotosPerPage(2)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            exportPhotosPerPage === 2
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          2 Foto / Halaman (Hemat Kertas)
                        </button>
                      </div>

                      {exportPreviewStats.photoItems.length > 0 && (
                        <div className="pt-1.5 space-y-1.5">
                          <div className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                            Cek orientasi foto ({exportPreviewStats.photoItems.length} foto) — klik Putar bila miring:
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                            {exportPreviewStats.photoItems.map((p, idx) => {
                              const deg = photoRotations[p.url] || 0;
                              return (
                                <div
                                  key={p.url}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 flex flex-col gap-1"
                                >
                                  <div className="h-24 rounded bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                                    <img
                                      src={p.url}
                                      alt={p.resis.join(', ')}
                                      style={{ transform: `rotate(${deg}deg)` }}
                                      className="max-w-full max-h-full object-contain transition-transform"
                                    />
                                  </div>
                                  <div className="text-[9.5px] font-mono text-slate-600 dark:text-slate-300 truncate">
                                    #{idx + 1} {p.resis.join(', ')}
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <button
                                      type="button"
                                      onClick={() => rotatePhotoUrl(p.url, -90)}
                                      className="flex-1 inline-flex items-center justify-center gap-0.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Kiri</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => rotatePhotoUrl(p.url, 90)}
                                      className="flex-1 inline-flex items-center justify-center gap-0.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                      <RotateCw className="w-3 h-3" />
                                      <span>Kanan</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Ringkasan Preview */}
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-slate-500">Ringkasan yang akan diekspor</div>
                  <div className="font-mono font-extrabold text-slate-900 dark:text-white text-sm">
                    {exportPreviewStats.count} resi · {formatRupiahKargo(exportPreviewStats.totalAmount)}
                  </div>
                </div>
                {exportFormat === 'pdf' && exportAttachPhotos && (
                  <span className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-mono text-[11px] font-bold">
                    {exportPreviewStats.photoCount} Foto SJ
                  </span>
                )}
              </div>
            </div>

            <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold truncate">
                {isExporting ? exportProgressText : ''}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setIsExportModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isExporting || exportPreviewStats.count === 0}
                  onClick={() => void handleRunExport()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                  <span>{exportFormat === 'pdf' ? 'Unduh PDF' : 'Unduh Excel'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          LIGHTBOX: PREVIEW FOTO SJ TERLAMPIR
          ======================================================== */}
      {lightboxState && (() => {
        const activePhotoUrl = lightboxState.record.foto_sj_urls[lightboxState.index];
        const activeDeg = photoRotations[activePhotoUrl] || 0;
        const isSideways = activeDeg === 90 || activeDeg === 270;
        return (
        <div
          className="fixed inset-0 z-[135] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3"
          onClick={() => {
            setLightboxZoom(1);
            setLightboxState(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col max-h-[94vh]"
          >
            <div className="shrink-0 px-3 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  Foto SJ · {lightboxState.record.no_resi} ({lightboxState.index + 1}/
                  {lightboxState.record.foto_sj_urls.length})
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {lightboxState.record.penerima} · {formatRupiahKargo(lightboxState.record.total_biaya)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => rotateCurrentLightboxPhoto(-90)}
                    title="Putar Kiri 90°"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Putar Kiri</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateCurrentLightboxPhoto(90)}
                    title="Putar Kanan 90°"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Putar Kanan</span>
                  </button>
                </div>
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLightboxZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                    title="Perkecil"
                    className="p-1 rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxZoom(1)}
                    title="Reset Zoom"
                    className="px-1.5 text-[10.5px] font-mono font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {Math.round(lightboxZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    title="Perbesar"
                    className="p-1 rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
                <a
                  href={activePhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Buka Asli</span>
                </a>
                {canManage && (
                  <button
                    type="button"
                    onClick={async () => {
                      const targetUrl = activePhotoUrl;
                      const nextUrls = lightboxState.record.foto_sj_urls.filter((u) => u !== targetUrl);
                      const updated = await updateKargoRecord(
                        activeVendor,
                        lightboxState.record.id,
                        { foto_sj_urls: nextUrls },
                        actorName
                      );
                      setRecords(updated);
                      if (nextUrls.length === 0) {
                        setLightboxZoom(1);
                        setLightboxState(null);
                      } else {
                        setLightboxState({
                          record: { ...lightboxState.record, foto_sj_urls: nextUrls },
                          index: Math.max(0, lightboxState.index - 1),
                        });
                      }
                      onShowToast('Foto SJ dihapus dari lampiran.', 'info');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Hapus</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLightboxZoom(1);
                    setLightboxState(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
              <img
                src={activePhotoUrl}
                alt={`Foto SJ ${lightboxState.record.no_resi}`}
                style={{
                  transform: `rotate(${activeDeg}deg) scale(${lightboxZoom})`,
                  transition: 'transform 180ms ease',
                }}
                className={`${
                  isSideways ? 'max-w-[66vh] max-h-[76vw]' : 'max-w-full max-h-[72vh]'
                } object-contain rounded-lg shadow-md`}
              />
            </div>

            {lightboxState.record.foto_sj_urls.length > 1 && (
              <div className="shrink-0 px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2">
                {lightboxState.record.foto_sj_urls.map((u, idx) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => {
                      setLightboxZoom(1);
                      setLightboxState({ ...lightboxState, index: idx });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      idx === lightboxState.index
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Foto {idx + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}
    </div>
  );
};
