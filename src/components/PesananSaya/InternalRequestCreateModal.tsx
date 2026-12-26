import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Copy,
  FileSpreadsheet,
  Upload,
  Download,
  Package,
  Gift,
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Search,
  UserPlus,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import { rankProductPartialMatches } from '../../utils/sortUtils';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import {
  createInternalRequestBatch,
  DEFAULT_INTERNAL_COURIERS,
  INTERNAL_REQUEST_CATEGORIES,
  InternalRequestCategory,
  InternalRequestCourierType,
  InternalRequestItem,
  InternalRequestRecipientInput,
} from '../../services/internalRequestService';
import {
  downloadInternalRequestExcelTemplate,
  InternalRequestExcelParseResult,
  parseInternalRequestExcelFile,
} from '../../utils/internalRequestExcel';

interface InternalRequestCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  productCatalog: ProductItem[];
  onCreated: (message: string) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function makeEmptyRecipient(): InternalRequestRecipientInput {
  return {
    recipient_name: '',
    social_handle: '',
    recipient_phone: '',
    recipient_address: '',
    recipient_city: '',
    maps_url: '',
    package_notes: '',
    expect_return: false,
    courier_type: 'expedition',
    courier_name: 'JNE',
    items: [],
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export const InternalRequestCreateModal: React.FC<InternalRequestCreateModalProps> = ({
  isOpen,
  onClose,
  session,
  productCatalog,
  onCreated,
  onShowToast,
}) => {
  const [mode, setMode] = useState<'manual' | 'excel'>('manual');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<InternalRequestCategory>('endorsement');
  const [targetShipDate, setTargetShipDate] = useState('');
  const [notes, setNotes] = useState('');

  const [recipients, setRecipients] = useState<InternalRequestRecipientInput[]>(() => [
    makeEmptyRecipient(),
  ]);
  const [activePickerRecIdx, setActivePickerRecIdx] = useState<number>(0);
  const [itemTab, setItemTab] = useState<'catalog' | 'non_catalog'>('catalog');

  // Master Produk picker — TANPA angka stok (sesuai keputusan final)
  const [skuSearch, setSkuSearch] = useState('');
  const deferredSkuSearch = useDeferredValue(skuSearch);

  // Non-catalog item inputs
  const [nonCatName, setNonCatName] = useState('');
  const [nonCatQty, setNonCatQty] = useState(1);
  const [nonCatUnit, setNonCatUnit] = useState('pcs');
  const [nonCatNote, setNonCatNote] = useState('');
  const [nonCatPhotoUrl, setNonCatPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Excel import state
  const [excelResult, setExcelResult] = useState<InternalRequestExcelParseResult | null>(null);
  const [excelFileName, setExcelFileName] = useState('');
  const [parsingExcel, setParsingExcel] = useState(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const matchedProducts = useMemo(() => {
    if (!isOpen) return [];
    const q = deferredSkuSearch.trim();
    if (!q || q.length < 2) return [];
    return rankProductPartialMatches(
      q,
      productCatalog,
      (p) => ({
        sku: String(p.k || ''),
        nama: String(p.n || p.p || p.k || ''),
        size: String(p.s || ''),
        kategori: String(p.category || p.c || ''),
      }),
      20
    );
  }, [isOpen, deferredSkuSearch, productCatalog]);

  if (!isOpen) return null;

  const updateRecipient = (idx: number, patch: Partial<InternalRequestRecipientInput>) => {
    setRecipients((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addCatalogItem = (recIdx: number, product: ProductItem) => {
    const sku = String(product.k || '').trim().toUpperCase();
    if (!sku) return;
    setRecipients((prev) =>
      prev.map((r, i) => {
        if (i !== recIdx) return r;
        const existIdx = r.items.findIndex(
          (it) => it.item_type === 'catalog' && it.sku === sku
        );
        if (existIdx >= 0) {
          const nextItems = r.items.map((it, j) =>
            j === existIdx ? { ...it, qty: it.qty + 1 } : it
          );
          return { ...r, items: nextItems };
        }
        const newItem: InternalRequestItem = {
          id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          item_type: 'catalog',
          sku,
          nama_produk: String(product.n || product.p || sku).trim(),
          size: String(product.s || '-').trim(),
          qty: 1,
          unit: 'pcs',
          item_status: 'ready',
        };
        return { ...r, items: [...r.items, newItem] };
      })
    );
  };

  const addNonCatalogItem = (recIdx: number) => {
    const cleanName = nonCatName.trim();
    if (!cleanName) {
      onShowToast('Nama item non-jualan wajib diisi.', 'warning');
      return;
    }
    const qty = Math.max(1, Math.floor(Number(nonCatQty) || 1));
    const newItem: InternalRequestItem = {
      id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      item_type: 'non_catalog',
      sku: 'NON-CATALOG',
      nama_produk: cleanName,
      size: '-',
      qty,
      unit: nonCatUnit.trim() || 'pcs',
      notes: nonCatNote.trim() || undefined,
      photo_url: nonCatPhotoUrl || undefined,
      item_status: 'ready',
    };
    setRecipients((prev) =>
      prev.map((r, i) => (i === recIdx ? { ...r, items: [...r.items, newItem] } : r))
    );
    setNonCatName('');
    setNonCatQty(1);
    setNonCatNote('');
    setNonCatPhotoUrl('');
  };

  const handleUploadNonCatPhoto = async (file?: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const b64 = await fileToBase64(file);
      const res = await uploadImageToGdrive(b64, `internal-req-${Date.now()}.jpg`, 'Internal Request');
      const url = String((res as any)?.url || (res as any)?.viewUrl || (res as any)?.fileUrl || '');
      if (url) {
        setNonCatPhotoUrl(url);
        onShowToast('Foto item berhasil diunggah.', 'success');
      } else {
        throw new Error('URL foto tidak dikembalikan server.');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengunggah foto item.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const duplicateItemsFromFirst = (targetIdx: number) => {
    const firstItems = recipients[0]?.items || [];
    if (firstItems.length === 0) {
      onShowToast('Penerima #1 belum memiliki item produk untuk disalin.', 'info');
      return;
    }
    const cloned = firstItems.map((it) => ({
      ...it,
      id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    }));
    updateRecipient(targetIdx, { items: cloned });
    onShowToast(`Menyalin ${cloned.length} item dari Penerima #1.`, 'success');
  };

  const handleExcelFileChange = async (file?: File | null) => {
    if (!file) return;
    setParsingExcel(true);
    setExcelFileName(file.name);
    try {
      const parsed = await parseInternalRequestExcelFile(file, productCatalog);
      setExcelResult(parsed);
      if (parsed.errors.length > 0) {
        onShowToast(`Ditemukan ${parsed.errors.length} catatan perbaikan pada file Excel.`, 'warning');
      } else {
        onShowToast(`Berhasil membaca ${parsed.recipients.length} penerima.`, 'success');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membaca file Excel.', 'error');
      setExcelResult(null);
    } finally {
      setParsingExcel(false);
    }
  };

  const resetAndClose = () => {
    setTitle('');
    setNotes('');
    setTargetShipDate('');
    setRecipients([makeEmptyRecipient()]);
    setSkuSearch('');
    setExcelResult(null);
    setExcelFileName('');
    setActivePickerRecIdx(0);
    onClose();
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      onShowToast('Judul permintaan wajib diisi.', 'warning');
      return;
    }

    const listToSubmit = mode === 'excel' ? excelResult?.recipients || [] : recipients;
    if (mode === 'excel') {
      if (!excelResult || excelResult.errors.length > 0) {
        onShowToast('Perbaiki terlebih dahulu kesalahan pada file Excel sebelum menyimpan.', 'warning');
        return;
      }
    }

    if (listToSubmit.length === 0) {
      onShowToast('Tambahkan minimal 1 penerima paket.', 'warning');
      return;
    }

    for (let i = 0; i < listToSubmit.length; i++) {
      const r = listToSubmit[i];
      if (!r.recipient_name.trim()) {
        onShowToast(`Nama penerima #${i + 1} wajib diisi.`, 'warning');
        return;
      }
      if (!r.items || r.items.length === 0) {
        onShowToast(`Penerima "${r.recipient_name}" belum memiliki produk.`, 'warning');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await createInternalRequestBatch(
        {
          title: cleanTitle,
          category,
          target_ship_date: targetShipDate,
          notes: notes.trim(),
        },
        listToSubmit,
        session
      );
      const fallbackNote = res.usedFallback
        ? ' (tersimpan sementara di penyimpanan cadangan — jalankan SQL Supabase B untuk tabel penuh)'
        : '';
      onCreated(
        `Permintaan ${res.header.request_no} (${res.shipments.length} penerima) berhasil dikirim ke antrean gudang${fallbackNote}.`
      );
      resetAndClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan permintaan.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPenerimaPreview = mode === 'excel' ? excelResult?.recipients.length || 0 : recipients.length;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              Buat Internal Request
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Satu permintaan dapat berisi banyak penerima, alamat, & campuran produk jualan maupun non-jualan.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Header Kampanye */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Judul Permintaan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: PR Package Koleksi Raya — 20 KOL"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InternalRequestCategory)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                  >
                    {INTERNAL_REQUEST_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Kirim
                  </label>
                  <input
                    type="date"
                    value={targetShipDate}
                    onChange={(e) => setTargetShipDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Catatan Umum (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan singkat untuk tim gudang..."
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Mode Tabs */}
          <MobileExpandingTabs
            ariaLabel="Metode Input Permintaan"
            variant="lens"
            fullWidth
            activeId={mode}
            onChange={(id) => setMode(id as 'manual' | 'excel')}
            items={[
              { id: 'manual', label: 'Form Multi-Penerima', shortLabel: 'Manual', icon: UserPlus },
              { id: 'excel', label: 'Upload Excel Massal', shortLabel: 'Excel', icon: FileSpreadsheet },
            ]}
          />

          {/* MODE 1: FORM MANUAL */}
          {mode === 'manual' && (
            <div className="space-y-3">
              {recipients.map((rec, idx) => {
                const isPickerActive = activePickerRecIdx === idx;
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Penerima #{idx + 1}
                        {rec.recipient_name ? ` — ${rec.recipient_name}` : ''}
                        <span className="ml-2 font-normal text-slate-500">
                          ({rec.items.reduce((a, b) => a + b.qty, 0)} pcs)
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => duplicateItemsFromFirst(idx)}
                            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            title="Salin daftar produk dari Penerima #1"
                          >
                            <Copy className="w-3 h-3" />
                            Salin Produk #1
                          </button>
                        )}
                        {recipients.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecipients((prev) => prev.filter((_, i) => i !== idx));
                              if (activePickerRecIdx >= idx && activePickerRecIdx > 0) {
                                setActivePickerRecIdx(activePickerRecIdx - 1);
                              }
                            }}
                            className="h-7 w-7 rounded-lg border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 flex items-center justify-center cursor-pointer"
                            title="Hapus penerima"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Nama Penerima <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={rec.recipient_name}
                            onChange={(e) => updateRecipient(idx, { recipient_name: e.target.value })}
                            placeholder="Nama lengkap"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Username Sosmed (Opsional)
                          </label>
                          <input
                            type="text"
                            value={rec.social_handle || ''}
                            onChange={(e) => updateRecipient(idx, { social_handle: e.target.value })}
                            placeholder="@instagram / @tiktok"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            No. HP / WhatsApp
                          </label>
                          <input
                            type="tel"
                            value={rec.recipient_phone || ''}
                            onChange={(e) => updateRecipient(idx, { recipient_phone: e.target.value })}
                            placeholder="0812xxxxxxxx"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Alamat Lengkap
                          </label>
                          <input
                            type="text"
                            value={rec.recipient_address || ''}
                            onChange={(e) => updateRecipient(idx, { recipient_address: e.target.value })}
                            placeholder="Jalan, nomor, RT/RW, kelurahan, kecamatan, kode pos"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            Jasa Kirim
                          </label>
                          <select
                            value={rec.courier_name}
                            onChange={(e) => {
                              const found = DEFAULT_INTERNAL_COURIERS.find(
                                (c) => c.label === e.target.value
                              );
                              updateRecipient(idx, {
                                courier_name: e.target.value,
                                courier_type: (found?.type || 'expedition') as InternalRequestCourierType,
                              });
                            }}
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          >
                            {DEFAULT_INTERNAL_COURIERS.map((c) => (
                              <option key={c.label} value={c.label}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                        <div>
                          <input
                            type="text"
                            value={rec.recipient_city || ''}
                            onChange={(e) => updateRecipient(idx, { recipient_city: e.target.value })}
                            placeholder="Kota / Kecamatan (opsional)"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <input
                            type="text"
                            value={rec.maps_url || ''}
                            onChange={(e) => updateRecipient(idx, { maps_url: e.target.value })}
                            placeholder="Link Google Maps (opsional)"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(rec.expect_return)}
                            onChange={(e) => updateRecipient(idx, { expect_return: e.target.checked })}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          Kemungkinan barang kembali
                        </label>
                      </div>

                      {/* Daftar item terpilih */}
                      {rec.items.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {rec.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      it.item_type === 'catalog'
                                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                    }`}
                                  >
                                    {it.item_type === 'catalog' ? 'Produk Jualan' : 'Non-Jualan'}
                                  </span>
                                  {it.item_type === 'catalog' && (
                                    <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                                      {it.sku}
                                    </span>
                                  )}
                                  <span className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                    {it.nama_produk}
                                  </span>
                                  {it.size && it.size !== '-' && (
                                    <span className="text-[11px] font-mono text-slate-500">
                                      ({it.size})
                                    </span>
                                  )}
                                </div>
                                {it.photo_url && (
                                  <a
                                    href={it.photo_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] text-indigo-600 dark:text-indigo-400 underline"
                                  >
                                    Lihat foto item
                                  </a>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="number"
                                  min={1}
                                  value={it.qty}
                                  onChange={(e) => {
                                    const nextQty = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                    updateRecipient(idx, {
                                      items: rec.items.map((x) =>
                                        x.id === it.id ? { ...x, qty: nextQty } : x
                                      ),
                                    });
                                  }}
                                  className="w-16 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-center"
                                />
                                <span className="text-[11px] text-slate-500">{it.unit || 'pcs'}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRecipient(idx, {
                                      items: rec.items.filter((x) => x.id !== it.id),
                                    })
                                  }
                                  className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded cursor-pointer"
                                  title="Hapus item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Tambah item panel */}
                      {!isPickerActive ? (
                        <button
                          type="button"
                          onClick={() => setActivePickerRecIdx(idx)}
                          className="h-8 px-3 rounded-lg border border-dashed border-indigo-300 dark:border-indigo-700 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-900/20 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Tambah Produk / Freegift
                        </button>
                      ) : (
                        <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setItemTab('catalog')}
                              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                itemTab === 'catalog'
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Package className="w-3.5 h-3.5" />
                              Produk Jualan (Master)
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemTab('non_catalog')}
                              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                                itemTab === 'non_catalog'
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Gift className="w-3.5 h-3.5" />
                              Non-Jualan / Freegift
                            </button>
                          </div>

                          {itemTab === 'catalog' ? (
                            <div className="space-y-2">
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={skuSearch}
                                  onChange={(e) => setSkuSearch(e.target.value)}
                                  placeholder="Cari nama produk atau SKU (minimal 2 karakter)..."
                                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                                />
                              </div>
                              {matchedProducts.length > 0 && (
                                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                                  {matchedProducts.map((p) => {
                                    const skuCode = String(p.k || '').trim();
                                    const prodName = String(p.n || p.p || skuCode).trim();
                                    const prodSize = String(p.s || '').trim();
                                    return (
                                      <button
                                        key={skuCode}
                                        type="button"
                                        onClick={() => addCatalogItem(idx, p)}
                                        className="w-full px-3 py-2 text-left hover:bg-indigo-50/70 dark:hover:bg-indigo-900/20 flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <div className="min-w-0">
                                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                            {prodName}
                                          </p>
                                          <p className="text-[11px] font-mono text-slate-500">
                                            {skuCode} {prodSize && prodSize !== '-' ? `· Size ${prodSize}` : ''}
                                          </p>
                                        </div>
                                        <span className="shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                          + Tambah
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              {deferredSkuSearch.trim().length >= 2 && matchedProducts.length === 0 && (
                                <p className="text-[11px] text-slate-500">
                                  Produk tidak ditemukan di Master Produk. Untuk freegift/produk luar, gunakan tab &quot;Non-Jualan / Freegift&quot;.
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input
                                  type="text"
                                  value={nonCatName}
                                  onChange={(e) => setNonCatName(e.target.value)}
                                  placeholder="Nama item (mis. Box Hamper / Parfum)"
                                  className="sm:col-span-2 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  value={nonCatQty}
                                  onChange={(e) => setNonCatQty(Math.max(1, Number(e.target.value) || 1))}
                                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                                  placeholder="Qty"
                                />
                                <input
                                  type="text"
                                  value={nonCatUnit}
                                  onChange={(e) => setNonCatUnit(e.target.value)}
                                  placeholder="Satuan (pcs/box)"
                                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="file"
                                  ref={photoInputRef}
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleUploadNonCatPhoto(e.target.files?.[0])}
                                />
                                <button
                                  type="button"
                                  disabled={uploadingPhoto}
                                  onClick={() => photoInputRef.current?.click()}
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  {uploadingPhoto ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ImagePlus className="w-3.5 h-3.5" />
                                  )}
                                  {nonCatPhotoUrl ? 'Ganti Foto' : 'Foto Opsional'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addNonCatalogItem(idx)}
                                  className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Tambahkan Item
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  const nextIdx = recipients.length;
                  setRecipients((prev) => [...prev, makeEmptyRecipient()]);
                  setActivePickerRecIdx(nextIdx);
                }}
                className="w-full h-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Penerima Baru
              </button>
            </div>
          )}

          {/* MODE 2: UPLOAD EXCEL */}
          {mode === 'excel' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-white">
                    Upload Template Excel Multi-Penerima
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    1 baris = 1 item produk per penerima. Baris tanpa SKU otomatis dianggap Non-Jualan (freegift/hamper).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadInternalRequestExcelTemplate}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Template
                  </button>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      handleExcelFileChange(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={parsingExcel}
                    onClick={() => excelInputRef.current?.click()}
                    className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {parsingExcel ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Pilih File Excel
                  </button>
                </div>
              </div>

              {excelResult && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200">
                      File: {excelFileName}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {excelResult.recipients.length} Penerima
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/30 font-semibold text-indigo-800 dark:text-indigo-300">
                      {excelResult.totalCatalogPcs} pcs Produk Jualan
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/30 font-semibold text-amber-800 dark:text-amber-300">
                      {excelResult.totalNonCatalogPcs} pcs Non-Jualan
                    </span>
                  </div>

                  {excelResult.errors.length > 0 && (
                    <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 space-y-1">
                      <p className="text-xs font-bold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4" />
                        Perbaiki {excelResult.errors.length} kesalahan sebelum menyimpan:
                      </p>
                      <ul className="list-disc list-inside text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5 max-h-32 overflow-y-auto">
                        {excelResult.errors.slice(0, 20).map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {excelResult.recipients.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto max-h-64">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0">
                          <tr>
                            <th className="px-3 py-2 text-left font-semibold">#</th>
                            <th className="px-3 py-2 text-left font-semibold">Penerima</th>
                            <th className="px-3 py-2 text-left font-semibold">Alamat</th>
                            <th className="px-3 py-2 text-left font-semibold">Kurir</th>
                            <th className="px-3 py-2 text-left font-semibold">Isi Paket</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {excelResult.recipients.map((r, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-mono text-slate-500">{i + 1}</td>
                              <td className="px-3 py-2">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {r.recipient_name}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {r.social_handle ? `${r.social_handle} · ` : ''}
                                  {r.recipient_phone || '-'}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                                {r.recipient_address || '-'}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">{r.courier_name}</td>
                              <td className="px-3 py-2">
                                {r.items.map((it) => `${it.qty}x ${it.item_type === 'catalog' ? it.sku : it.nama_produk}`).join(', ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Total: <strong className="text-slate-900 dark:text-white">{totalPenerimaPreview}</strong> penerima
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Kirim Permintaan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
