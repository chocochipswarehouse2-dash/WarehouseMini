import React, { useState, useMemo } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Camera,
  Trash2,
  Plus,
  Minus,
  Search,
  RefreshCw,
  Mail,
  Loader2,
  ShieldAlert,
  Package,
  Video,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import { compressImage } from '../../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../../services/gdriveUpload';
import { lookupProductBySku } from '../../../utils/productLookup';
import {
  OnlineReturnCase,
  ReturnQcItemResult,
  QcMatchStatus,
  QcConditionStatus,
  QcFollowUpAction,
  SaveQcInspectionInput,
  QC_MATCH_LABELS,
  QC_CONDITION_LABELS,
  QC_FOLLOW_UP_LABELS,
} from '../../../services/onlineReturnsService';

interface OnlineReturnQcModalProps {
  returnCase: OnlineReturnCase;
  productCatalog: ProductItem[];
  actorName: string;
  saving: boolean;
  onClose: () => void;
  onSave: (qcInput: SaveQcInspectionInput, openEmailAfter: boolean) => Promise<void>;
  onRefreshComparison?: () => Promise<void>;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function suggestFollowUp(
  items: ReturnQcItemResult[],
  caseType: OnlineReturnCase['case_type']
): QcFollowUpAction {
  const hasForeignOrMismatch = items.some(
    (it) =>
      it.match_status === 'bukan_produk_kami' ||
      it.match_status === 'salah_sku_produk' ||
      it.match_status === 'qty_kurang' ||
      it.condition_status === 'bekas_pakai' ||
      it.condition_status === 'kosong_hilang'
  );
  if (hasForeignOrMismatch) {
    return caseType === 'failed_delivery' ? 'klaim_kurir' : 'ajukan_banding';
  }
  const hasDefectPerm = items.some((it) => it.condition_status === 'reject_permanen');
  if (hasDefectPerm) return 'masuk_defect';
  const hasRepair = items.some((it) => it.condition_status === 'reject_bisa_perbaikan');
  if (hasRepair) return 'masuk_perbaikan';
  return 'setujui_masuk_stok';
}

export const OnlineReturnQcModal: React.FC<OnlineReturnQcModalProps> = ({
  returnCase,
  productCatalog,
  actorName,
  saving,
  onClose,
  onSave,
  onRefreshComparison,
  onShowToast,
}) => {
  const [checkerName, setCheckerName] = useState(
    returnCase.qc_checker_name || actorName || 'QC Gudang'
  );
  const [receivedBy, setReceivedBy] = useState(returnCase.received_by || actorName || 'Admin');
  const [qcNotes, setQcNotes] = useState(returnCase.qc_notes || '');
  const [videoUrl, setVideoUrl] = useState(returnCase.unboxing_video_url || '');
  const [photoUrls, setPhotoUrls] = useState<string[]>(
    Array.isArray(returnCase.qc_photo_urls) ? returnCase.qc_photo_urls : []
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [refreshingCompare, setRefreshingCompare] = useState(false);

  const initialItems: ReturnQcItemResult[] = useMemo(() => {
    if (Array.isArray(returnCase.qc_items) && returnCase.qc_items.length > 0) {
      return returnCase.qc_items.map((it) => ({ ...it }));
    }
    return (returnCase.return_items || []).map((ri, idx) => ({
      id: `qc_${idx}_${ri.sku}`,
      expected_sku: ri.sku,
      expected_nama_produk: ri.nama_produk,
      expected_size: ri.size || '-',
      expected_qty: Math.max(1, Number(ri.qty_return) || 1),
      received_qty: Math.max(1, Number(ri.qty_return) || 1),
      match_status: 'sesuai' as QcMatchStatus,
      condition_status: 'baik_layak_jual' as QcConditionStatus,
      actual_sku: '',
      actual_nama_produk: '',
      actual_size: '',
      foreign_item_desc: '',
      item_note: '',
      is_extra_unexpected: false,
    }));
  }, [returnCase]);

  const [qcItems, setQcItems] = useState<ReturnQcItemResult[]>(initialItems);
  const [followUp, setFollowUp] = useState<QcFollowUpAction>(
    returnCase.qc_follow_up || suggestFollowUp(initialItems, returnCase.case_type)
  );
  const [followUpEditedManually, setFollowUpEditedManually] = useState(
    Boolean(returnCase.qc_follow_up)
  );
  const [skuSearchQueries, setSkuSearchQueries] = useState<Record<string, string>>({});

  const updateQcItem = (id: string, patch: Partial<ReturnQcItemResult>) => {
    setQcItems((prev) => {
      const next = prev.map((it) => (it.id === id ? { ...it, ...patch } : it));
      if (!followUpEditedManually) {
        setFollowUp(suggestFollowUp(next, returnCase.case_type));
      }
      return next;
    });
  };

  const handleQtyChange = (item: ReturnQcItemResult, newQty: number) => {
    const cleanQty = Math.max(0, Math.round(newQty || 0));
    let nextMatch = item.match_status;
    if (
      item.match_status === 'sesuai' ||
      item.match_status === 'qty_kurang' ||
      item.match_status === 'qty_lebih'
    ) {
      if (item.is_extra_unexpected) {
        nextMatch = 'qty_lebih';
      } else if (cleanQty < item.expected_qty) {
        nextMatch = 'qty_kurang';
      } else if (cleanQty > item.expected_qty) {
        nextMatch = 'qty_lebih';
      } else {
        nextMatch = 'sesuai';
      }
    }
    const nextCondition: QcConditionStatus =
      cleanQty === 0 ? 'kosong_hilang' : item.condition_status === 'kosong_hilang' ? 'baik_layak_jual' : item.condition_status;

    updateQcItem(item.id, {
      received_qty: cleanQty,
      match_status: nextMatch,
      condition_status: nextCondition,
    });
  };

  const handleAddUnexpectedItem = () => {
    const newId = `extra_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setQcItems((prev) => {
      const next: ReturnQcItemResult[] = [
        ...prev,
        {
          id: newId,
          expected_sku: '-',
          expected_nama_produk: 'Barang Tambahan Tidak Tertera di Pesanan',
          expected_size: '-',
          expected_qty: 0,
          received_qty: 1,
          match_status: 'salah_sku_produk',
          condition_status: 'baik_layak_jual',
          actual_sku: '',
          actual_nama_produk: '',
          actual_size: '',
          foreign_item_desc: '',
          item_note: '',
          is_extra_unexpected: true,
        },
      ];
      if (!followUpEditedManually) {
        setFollowUp(suggestFollowUp(next, returnCase.case_type));
      }
      return next;
    });
  };

  const handleRemoveUnexpectedItem = (id: string) => {
    setQcItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const compressed = await compressImage(file, 1024, 0.65);
        const safeName = `QC_${returnCase.order_no}_${Date.now()}_${Math.floor(100 + Math.random() * 900)}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, safeName, 'Pengembalian_QC');
        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          onShowToast(res.error || 'Sebagian foto gagal diunggah ke Google Drive', 'warning');
        }
      }
      if (uploadedUrls.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploadedUrls]);
        onShowToast(`${uploadedUrls.length} foto bukti QC berhasil diunggah ke Google Drive`, 'success');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses unggahan foto', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const getCatalogMatches = (query: string) => {
    const q = String(query || '').trim().toLowerCase();
    if (!q || q.length < 2) return [];
    const exact = lookupProductBySku(q.toUpperCase(), productCatalog);
    const matches: ProductItem[] = [];
    if (exact.found && exact.masterItem) matches.push(exact.masterItem);
    for (const p of productCatalog) {
      if (matches.length >= 8) break;
      const sku = String(p.k || '').toLowerCase();
      const name = String(p.n || p.p || '').toLowerCase();
      if ((sku.includes(q) || name.includes(q)) && !matches.some((m) => m.k === p.k)) {
        matches.push(p);
      }
    }
    return matches;
  };

  const handleSubmit = async (openEmailAfter: boolean) => {
    if (!checkerName.trim()) {
      onShowToast('Isi nama petugas QC terlebih dahulu', 'warning');
      return;
    }
    for (const it of qcItems) {
      if (it.match_status === 'bukan_produk_kami' && !String(it.foreign_item_desc || '').trim()) {
        onShowToast('Isi keterangan barang asing yang diterima pada item "Bukan Produk Kita"', 'warning');
        return;
      }
    }
    await onSave(
      {
        qc_checker_name: checkerName.trim(),
        qc_items: qcItems,
        qc_follow_up: followUp,
        qc_notes: qcNotes.trim(),
        qc_photo_urls: photoUrls,
        unboxing_video_url: videoUrl.trim(),
        received_by: receivedBy.trim() || actorName,
        received_at: returnCase.received_at || new Date().toISOString(),
      },
      openEmailAfter
    );
  };

  const snap = returnCase.original_order_snapshot;
  const totalExpectedReturnQty = (returnCase.return_items || []).reduce(
    (s, it) => s + (Number(it.qty_return) || 0),
    0
  );
  const totalReceivedQty = qcItems.reduce((s, it) => s + (Number(it.received_qty) || 0), 0);
  const hasAnyProblem = qcItems.some(
    (it) => it.match_status !== 'sesuai' || it.condition_status !== 'baik_layak_jual' || it.is_extra_unexpected
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                Unboxing & Pengecekan QC Paket
              </h3>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                {returnCase.order_no}
              </span>
              {returnCase.return_no && returnCase.return_no !== `RTS-${returnCase.order_no}` && (
                <span className="font-mono text-[11px] text-slate-500">
                  ({returnCase.return_no})
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {returnCase.recipient_name || returnCase.buyer_username || '-'} · Resi:{' '}
              <span className="font-mono font-semibold">
                {returnCase.return_tracking_no || returnCase.forward_tracking_no || '-'}
              </span>{' '}
              · Alasan: {returnCase.return_reason || '-'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs">
          {/* Komparasi Pesanan Asli vs Pengajuan Kembali */}
          <div className="p-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/60 dark:border-indigo-900 dark:bg-indigo-950/30 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-extrabold text-indigo-900 dark:text-indigo-200">
                <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Komparasi Pesanan Asli vs Pengajuan Kembali</span>
              </div>
              {onRefreshComparison && (
                <button
                  type="button"
                  disabled={refreshingCompare}
                  onClick={async () => {
                    setRefreshingCompare(true);
                    try {
                      await onRefreshComparison();
                    } finally {
                      setRefreshingCompare(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshingCompare ? 'animate-spin' : ''}`} />
                  Segarkan Komparasi
                </button>
              )}
            </div>

            {snap?.found_in_wms ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-indigo-800 dark:text-indigo-300">
                  <span>
                    Pesanan Asli di WMS: <b>{snap.total_qty} pcs</b> ({snap.items.length} SKU)
                  </span>
                  <span>·</span>
                  <span>
                    Diajukan Kembali: <b>{totalExpectedReturnQty} pcs</b>
                  </span>
                  {snap.total_qty > totalExpectedReturnQty && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 font-bold">
                      Retur Sebagian ({totalExpectedReturnQty}/{snap.total_qty} pcs)
                    </span>
                  )}
                  {snap.batch_id && (
                    <span className="font-mono text-[10.5px]">· Batch: {snap.batch_id}</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {snap.items.map((oi, idx) => {
                    const isReturned = returnCase.return_items.some(
                      (ri) => ri.sku.toUpperCase() === oi.sku.toUpperCase()
                    );
                    return (
                      <div
                        key={`${oi.sku}-${idx}`}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                          isReturned
                            ? 'bg-white dark:bg-slate-900 border-indigo-300 dark:border-indigo-700'
                            : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 opacity-75'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {oi.sku}
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-300">
                            · {oi.nama_produk} ({oi.size})
                          </span>
                        </div>
                        <span className="font-mono font-bold shrink-0">
                          ×{oi.qty}{' '}
                          {!isReturned && (
                            <span className="text-[9.5px] text-slate-400">(Tidak diretur)</span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-indigo-800/90 dark:text-indigo-300/90">
                Data pesanan asli belum ditemukan di riwayat Pesanan WMS (mungkin pesanan lama sebelum impor WMS). Tipe pengajuan:{' '}
                <b>{returnCase.return_type || '-'}</b> · Diajukan kembali: <b>{totalExpectedReturnQty} pcs</b>.
              </div>
            )}
          </div>

          {/* Petugas & Penerima */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Nama Petugas QC (Wajib)
              </label>
              <input
                type="text"
                value={checkerName}
                onChange={(e) => setCheckerName(e.target.value)}
                placeholder="Misal: QC Rina / Budi"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Admin Penerima Paket di Lapangan
              </label>
              <input
                type="text"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder="Nama admin penerima paket"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Checklist Item Unboxing QC */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Hasil Pengecekan Fisik Per Produk</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  Diterima: {totalReceivedQty} / Diajukan: {totalExpectedReturnQty} pcs
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddUnexpectedItem}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Barang Lain di Paket
              </button>
            </div>

            {qcItems.map((item, idx) => {
              const query = skuSearchQueries[item.id] ?? '';
              const catalogMatches =
                item.match_status === 'salah_sku_produk' ? getCatalogMatches(query) : [];

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border space-y-3 ${
                    item.match_status !== 'sesuai' ||
                    item.condition_status !== 'baik_layak_jual' ||
                    item.is_extra_unexpected
                      ? 'border-rose-300 bg-rose-50/40 dark:border-rose-800 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-extrabold text-slate-500">
                          #{idx + 1}
                        </span>
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {item.expected_sku}
                        </span>
                        {item.expected_size && item.expected_size !== '-' && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-[10px] font-bold">
                            Size {item.expected_size}
                          </span>
                        )}
                        {item.is_extra_unexpected && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 text-[10px] font-bold">
                            Barang Tambahan / Tak Terduga
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                        {item.expected_nama_produk}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-[11px] text-slate-500">
                        Diajukan: <b className="font-mono">{item.expected_qty}</b>
                      </div>
                      <div className="inline-flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item, item.received_qty - 1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={item.received_qty}
                          onChange={(e) => handleQtyChange(item, Number(e.target.value))}
                          className="w-11 text-center font-mono font-extrabold text-xs bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item, item.received_qty + 1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {item.is_extra_unexpected && (
                        <button
                          type="button"
                          onClick={() => handleRemoveUnexpectedItem(item.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/60"
                          title="Hapus baris"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Kesesuaian Produk
                      </label>
                      <select
                        value={item.match_status}
                        onChange={(e) =>
                          updateQcItem(item.id, { match_status: e.target.value as QcMatchStatus })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {(Object.keys(QC_MATCH_LABELS) as QcMatchStatus[]).map((k) => (
                          <option key={k} value={k}>
                            {QC_MATCH_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Kondisi Fisik QC
                      </label>
                      <select
                        value={item.condition_status}
                        onChange={(e) =>
                          updateQcItem(item.id, {
                            condition_status: e.target.value as QcConditionStatus,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {(Object.keys(QC_CONDITION_LABELS) as QcConditionStatus[]).map((k) => (
                          <option key={k} value={k}>
                            {QC_CONDITION_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Produk Aktual bila Salah Produk / Size */}
                  {item.match_status === 'salah_sku_produk' && (
                    <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 space-y-2">
                      <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200">
                        Cari Produk Chocochips Aktual yang Diterima (Master Produk)
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={query}
                          onChange={(e) =>
                            setSkuSearchQueries((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Ketik SKU atau nama produk yang sebenarnya diterima..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      {item.actual_sku && (
                        <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Terpilih: <span className="font-mono font-bold">{item.actual_sku}</span> —{' '}
                          {item.actual_nama_produk} ({item.actual_size || '-'})
                        </div>
                      )}
                      {catalogMatches.length > 0 && (
                        <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                          {catalogMatches.map((m) => {
                            const skuStr = String(m.k || '');
                            const nameStr = String(m.n || m.p || skuStr);
                            const sizeStr = String(m.s || '-');
                            return (
                              <button
                                key={skuStr}
                                type="button"
                                onClick={() => {
                                  updateQcItem(item.id, {
                                    actual_sku: skuStr,
                                    actual_nama_produk: nameStr,
                                    actual_size: sizeStr,
                                  });
                                  setSkuSearchQueries((prev) => ({ ...prev, [item.id]: '' }));
                                }}
                                className="w-full px-2.5 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="truncate">
                                  <b className="font-mono">{skuStr}</b> · {nameStr}
                                </span>
                                <span className="font-mono text-slate-500 shrink-0">{sizeStr}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Deskripsi Barang Asing bila Bukan Produk Kita */}
                  {item.match_status === 'bukan_produk_kami' && (
                    <div>
                      <label className="block text-[11px] font-bold text-rose-700 dark:text-rose-300 mb-1">
                        Deskripsi Barang Asing / Bukan Produk Kita (Wajib)
                      </label>
                      <input
                        type="text"
                        value={item.foreign_item_desc || ''}
                        onChange={(e) =>
                          updateQcItem(item.id, { foreign_item_desc: e.target.value })
                        }
                        placeholder="Misal: Kemeja merk lain warna hitam / batu / paket kosong..."
                        className="w-full px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  )}

                  <div>
                    <input
                      type="text"
                      value={item.item_note || ''}
                      onChange={(e) => updateQcItem(item.id, { item_note: e.target.value })}
                      placeholder="Catatan detail item (misal: noda di kerah, tag lepas, kancing patah)..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tindak Lanjut & Dokumentasi Foto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Rekomendasi Tindak Lanjut
              </label>
              <select
                value={followUp}
                onChange={(e) => {
                  setFollowUpEditedManually(true);
                  setFollowUp(e.target.value as QcFollowUpAction);
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {(Object.keys(QC_FOLLOW_UP_LABELS) as Array<Exclude<QcFollowUpAction, ''>>).map(
                  (k) => (
                    <option key={k} value={k}>
                      {QC_FOLLOW_UP_LABELS[k]}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Link Video Unboxing / CCTV (Opsional)
              </label>
              <div className="relative">
                <Video className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Catatan Umum Hasil Unboxing & QC
            </label>
            <textarea
              rows={2}
              value={qcNotes}
              onChange={(e) => setQcNotes(e.target.value)}
              placeholder="Ringkasan kondisi paket luar, segel kurir, atau kronologi untuk banding..."
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Foto Bukti Google Drive */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-slate-700 dark:text-slate-200">
                Foto Bukti Unboxing / Reject (Disimpan ke Google Drive)
              </label>
              <label className="px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer flex items-center gap-1.5">
                {uploadingPhoto ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengunggah...
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5" /> Tambah Foto Bukti
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPhoto}
                  onChange={handleUploadPhotos}
                  className="hidden"
                />
              </label>
            </div>
            {photoUrls.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {photoUrls.map((url, pIdx) => (
                  <div
                    key={`${url}-${pIdx}`}
                    className="relative w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800"
                  >
                    <a href={url} target="_blank" rel="noreferrer">
                      <img src={url} alt={`Bukti ${pIdx + 1}`} className="w-full h-full object-cover" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== pIdx))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center text-[10px]"
                      title="Hapus foto"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <div className="flex items-center gap-1.5 text-[11px]">
            {hasAnyProblem ? (
              <span className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" /> Terdeteksi Ketidaksesuaian / Reject
              </span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Produk Sesuai & Kondisi Baik
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || uploadingPhoto}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving || uploadingPhoto}
              onClick={() => handleSubmit(false)}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold disabled:opacity-50"
            >
              Simpan Hasil QC
            </button>
            <button
              type="button"
              disabled={saving || uploadingPhoto}
              onClick={() => handleSubmit(true)}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menyimpan...
                </>
              ) : (
                <>
                  <Mail className="w-3.5 h-3.5" /> Simpan & Kirim Email Laporan
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
