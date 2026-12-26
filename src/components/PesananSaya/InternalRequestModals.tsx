import React, { useMemo, useState } from 'react';
import {
  X,
  Copy,
  Download,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  ExternalLink,
  Truck,
  Trash2,
  Send,
  Plus,
  Package,
  Gift,
  MessageSquareWarning,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { PhysicalScanInput } from '../PhysicalScanInput';
import { buildProductLookupMap, lookupProductBySku } from '../../utils/productLookup';
import {
  bulkApplyItemToDraftShipments,
  cancelInternalRequestShipment,
  confirmInternalReturnReceivedWarehouse,
  CUSTOM_COURIER_OPTION,
  DEFAULT_INTERNAL_COURIERS,
  findSameModelSizeVariants,
  flagInternalShipmentReturnNotice,
  flagShipmentOutOfStockToMarketing,
  INTERNAL_REQUEST_STATUS_META,
  InternalRequestCourierType,
  InternalRequestItem,
  InternalRequestPendingChange,
  InternalRequestReturnNotice,
  InternalRequestShipment,
  InternalRequestStockInfo,
  InternalRequestWmsStatus,
  resolveMarketingChangeRequest,
  resubmitShipmentAfterRevision,
  submitDraftShipmentsToWarehouse,
  submitMarketingChangeRequest,
  updateInternalRequestShipment,
  updateInternalShipmentResiAndCourier,
  updateInternalShipmentSjDealposBatch,
  updateInternalShipmentSjDealposIndividual,
} from '../../services/internalRequestService';
import { canProcessInternalRequestWarehouse } from '../../services/permissions';

// =========================================================================
// 1. DETAIL, EDIT INLINE (DRAFT / SIAP / PERLU KONFIRMASI) & ADMIN PROCESS MODAL
// =========================================================================

interface InternalRequestDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: InternalRequestShipment | null;
  session: UserSession | null;
  productCatalog: ProductItem[];
  stockMap: Map<string, InternalRequestStockInfo>;
  onUpdated: (msg: string) => void;
  onOpenReturnModal: (shipment: InternalRequestShipment) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const InternalRequestDetailModal: React.FC<InternalRequestDetailModalProps> = ({
  isOpen,
  onClose,
  shipment,
  session,
  productCatalog,
  stockMap,
  onUpdated,
  onOpenReturnModal,
  onShowToast,
}) => {
  const isAdmin = canProcessInternalRequestWarehouse(session);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editSender, setEditSender] = useState('');
  const [editPackageNotes, setEditPackageNotes] = useState('');
  const [editCourier, setEditCourier] = useState('');
  const [isCustomCourier, setIsCustomCourier] = useState(false);
  const [editResi, setEditResi] = useState('');
  const [editStatus, setEditStatus] = useState<InternalRequestWmsStatus>('ready');
  const [editItems, setEditItems] = useState<InternalRequestItem[]>([]);

  // Add item inline controls
  const [showAddItem, setShowAddItem] = useState(false);
  const [addItemMode, setAddItemMode] = useState<'catalog' | 'non_catalog'>('catalog');
  const [nonCatName, setNonCatName] = useState('');
  const [nonCatQty, setNonCatQty] = useState(1);
  const [nonCatUnit, setNonCatUnit] = useState('pcs');

  // Out-of-stock 2-way feedback (Admin -> Marketing)
  const [showStockIssueForm, setShowStockIssueForm] = useState(false);
  const [stockIssueNote, setStockIssueNote] = useState('');

  // Marketing change request (when locked)
  const [changeType, setChangeType] = useState<InternalRequestPendingChange['type']>('edit_item');
  const [changeReason, setChangeReason] = useState('');
  const [changeDetail, setChangeDetail] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const defaultCourierLabels = useMemo(
    () => new Set(DEFAULT_INTERNAL_COURIERS.map((c) => c.label)),
    []
  );

  const productLookupMap = useMemo(
    () => (isOpen ? buildProductLookupMap(productCatalog) : new Map<string, ProductItem>()),
    [isOpen, productCatalog]
  );

  React.useEffect(() => {
    if (!isOpen || !shipment) return;
    setEditName(shipment.recipient_name);
    setEditPhone(shipment.recipient_phone);
    setEditAddress(shipment.recipient_address);
    setEditSender(shipment.sender_name || '');
    setEditPackageNotes(shipment.package_notes || '');
    setEditCourier(shipment.courier_name);
    setIsCustomCourier(!defaultCourierLabels.has(shipment.courier_name));
    setEditResi(shipment.tracking_no || '');
    setEditStatus(shipment.wms_status);
    setEditItems(shipment.items ? shipment.items.map((it) => ({ ...it })) : []);
    setShowAddItem(shipment.wms_status === 'draft' && (shipment.items?.length || 0) === 0);
    setShowStockIssueForm(false);
    setStockIssueNote('');
    setShowChangeForm(false);
    setChangeReason('');
    setChangeDetail('');
    setAdminNote('');
  }, [isOpen, shipment, defaultCourierLabels]);

  if (!isOpen || !shipment) return null;

  const isEditableStatus = ['draft', 'submitted', 'ready', 'on_hold'].includes(shipment.wms_status);
  const canDirectEdit = isAdmin || isEditableStatus;
  const statusMeta = INTERNAL_REQUEST_STATUS_META[shipment.wms_status] || INTERNAL_REQUEST_STATUS_META.ready;

  const addCatalogSku = (rawSku: string) => {
    const cleanSku = String(rawSku || '').trim().toUpperCase();
    if (!cleanSku) return;
    const master = lookupProductBySku(cleanSku, productLookupMap);
    if (!master || !master.found) {
      onShowToast(`SKU "${cleanSku}" tidak ditemukan di Master Produk.`, 'warning');
      return;
    }
    const sku = String(master.sku || cleanSku).trim().toUpperCase();
    const namaProduk = String(master.nama_produk || sku).trim();
    const size = String(master.size || '-').trim();
    setEditItems((prev) => {
      const idx = prev.findIndex((it) => it.item_type === 'catalog' && it.sku.toUpperCase() === sku);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, qty: it.qty + 1 } : it));
      }
      return [
        ...prev,
        {
          id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          item_type: 'catalog',
          sku,
          nama_produk: namaProduk,
          size,
          qty: 1,
          unit: 'pcs',
          item_status: 'ready',
        },
      ];
    });
    onShowToast(`Ditambahkan: ${namaProduk}${size && size !== '-' ? ` (${size})` : ''}`, 'success');
  };

  const addNonCatalogInline = () => {
    const cleanName = nonCatName.trim();
    if (!cleanName) {
      onShowToast('Nama item non-jualan wajib diisi.', 'warning');
      return;
    }
    setEditItems((prev) => [
      ...prev,
      {
        id: `itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item_type: 'non_catalog',
        sku: 'NON-CATALOG',
        nama_produk: cleanName,
        size: '-',
        qty: Math.max(1, Math.floor(Number(nonCatQty) || 1)),
        unit: nonCatUnit.trim() || 'pcs',
        item_status: 'ready',
      },
    ]);
    setNonCatName('');
    setNonCatQty(1);
  };

  const resolveCourierType = (): InternalRequestCourierType => {
    const found = DEFAULT_INTERNAL_COURIERS.find((c) => c.label === editCourier);
    return (found?.type || 'expedition') as InternalRequestCourierType;
  };

  const handleSaveChanges = async () => {
    if (!editCourier.trim()) {
      onShowToast('Nama jasa kirim tidak boleh kosong.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const commonPatch = {
        recipient_name: editName.trim(),
        recipient_phone: editPhone.trim(),
        recipient_address: editAddress.trim(),
        sender_name: editSender.trim(),
        package_notes: editPackageNotes.trim(),
        courier_name: editCourier.trim(),
        courier_type: resolveCourierType(),
        items: editItems,
      };

      if (isAdmin && editResi.trim() !== (shipment.tracking_no || '').trim()) {
        await updateInternalRequestShipment(
          shipment.id,
          commonPatch,
          session,
          'edited',
          'Detail & produk diperbarui.'
        );
        await updateInternalShipmentResiAndCourier(
          shipment.id,
          {
            tracking_no: editResi.trim(),
            courier_name: editCourier.trim(),
            markShipped: Boolean(editResi.trim()) && ['ready_pickup', 'processing', 'ready', 'submitted'].includes(shipment.wms_status),
          },
          session
        );
      } else {
        await updateInternalRequestShipment(
          shipment.id,
          {
            ...commonPatch,
            ...(isAdmin ? { wms_status: editStatus } : {}),
          },
          session,
          'edited',
          'Detail & produk paket diperbarui.'
        );
      }
      onUpdated('Perubahan paket tersimpan.');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan perubahan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitDraftNow = async () => {
    if (editItems.length === 0) {
      onShowToast('Tambahkan minimal 1 produk sebelum mengirim ke Warehouse.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await updateInternalRequestShipment(
        shipment.id,
        {
          recipient_name: editName.trim(),
          recipient_phone: editPhone.trim(),
          recipient_address: editAddress.trim(),
          sender_name: editSender.trim(),
          package_notes: editPackageNotes.trim(),
          courier_name: editCourier.trim() || 'JNE',
          courier_type: resolveCourierType(),
          items: editItems,
        },
        session,
        'edited',
        'Draft dilengkapi sebelum kirim.'
      );
      await submitDraftShipmentsToWarehouse([shipment.id], session);
      onUpdated(`Paket ${shipment.shipment_no} dikirim ke antrean Siap Diproses Warehouse.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim Draft ke Warehouse.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResubmitRevision = async () => {
    setSaving(true);
    try {
      await resubmitShipmentAfterRevision(
        shipment.id,
        editItems,
        'Produk sudah diperbarui oleh Marketing sesuai konfirmasi stok.',
        session
      );
      onUpdated(`Paket ${shipment.shipment_no} dikirim ulang ke Siap Diproses Warehouse.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim ulang paket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFlagOutOfStock = async () => {
    if (!stockIssueNote.trim()) {
      onShowToast('Tuliskan item/size yang kosong untuk tim Marketing.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await flagShipmentOutOfStockToMarketing(shipment.id, stockIssueNote, session);
      onUpdated(`Paket ${shipment.shipment_no} dikembalikan ke status Perlu Konfirmasi Marketing.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim info stok kosong.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitChangeRequest = async () => {
    if (!changeReason.trim()) {
      onShowToast('Tuliskan alasan perubahan terlebih dahulu.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await submitMarketingChangeRequest(
        shipment.id,
        { type: changeType, reason: changeReason, detail: changeDetail },
        session
      );
      onUpdated('Pengajuan perubahan terkirim ke Admin/Warehouse.');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengirim pengajuan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResolveChange = async (decision: 'approve' | 'reject') => {
    setSaving(true);
    try {
      await resolveMarketingChangeRequest(shipment.id, decision, adminNote, session);
      onUpdated(`Pengajuan perubahan ${decision === 'approve' ? 'disetujui' : 'ditolak'}.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memproses pengajuan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelDirect = async () => {
    if (!window.confirm(`Batalkan paket ${shipment.shipment_no} untuk ${shipment.recipient_name}?`)) {
      return;
    }
    setSaving(true);
    try {
      await cancelInternalRequestShipment(shipment.id, 'Dibatalkan sebelum proses picking', session);
      onUpdated(`Paket ${shipment.shipment_no} dibatalkan.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal membatalkan paket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-3xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                {shipment.shipment_no}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusMeta.badgeClass}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-mono">
              Induk: {shipment.request_no}
              {shipment.batch_id ? ` · Batch: ${shipment.batch_id}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Banner Stok Kosong / Perlu Konfirmasi Marketing */}
          {shipment.wms_status === 'on_hold' && shipment.stock_issue_note && (
            <div className="p-3 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/30 space-y-1.5">
              <p className="text-xs font-bold text-orange-800 dark:text-orange-200 inline-flex items-center gap-1.5">
                <MessageSquareWarning className="w-4 h-4 shrink-0" />
                Catatan Stok Kosong dari Gudang (Perlu Ganti Produk/Size)
              </p>
              <p className="text-xs text-orange-900 dark:text-orange-100">{shipment.stock_issue_note}</p>
              <p className="text-[11px] text-orange-700 dark:text-orange-300">
                Silakan ganti item di bawah, lalu klik <strong>Simpan & Kirim Ulang ke Warehouse</strong>.
              </p>
            </div>
          )}

          {/* Banner Pengajuan Perubahan Marketing */}
          {shipment.pending_change_request?.status === 'pending' && (
            <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 space-y-2">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Pengajuan Perubahan dari {shipment.pending_change_request.requested_by}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-200">
                <strong>Alasan:</strong> {shipment.pending_change_request.reason}
              </p>
              {shipment.pending_change_request.detail && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  {shipment.pending_change_request.detail}
                </p>
              )}
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="Catatan tindak lanjut admin..."
                    className="flex-1 min-w-[180px] h-8 px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleResolveChange('approve')}
                    className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Setujui
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleResolveChange('reject')}
                    className="h-8 px-3 rounded-lg border border-rose-300 text-rose-600 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
                  >
                    Tolak
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Return Notice Banner */}
          {shipment.return_notice?.flagged && (
            <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-rose-800 dark:text-rose-200">
                <p className="font-bold">
                  {shipment.return_notice.status === 'received'
                    ? '✓ Barang Kembali Sudah Diterima Gudang'
                    : 'Notif: Ditandai Akan Diretur / Dikembalikan'}
                </p>
                <p className="text-[11px] opacity-90">
                  {shipment.return_notice.reason} · {shipment.return_notice.items_to_return.length} item
                  {shipment.return_notice.no_sj_return_dealpos
                    ? ` · SJ Balik: ${shipment.return_notice.no_sj_return_dealpos}`
                    : ''}
                  {shipment.return_notice.replacement_shipment_no
                    ? ` · Pengganti: ${shipment.return_notice.replacement_shipment_no}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReturnModal(shipment)}
                className="h-8 px-3 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
              >
                Kelola Retur
              </button>
            </div>
          )}

          {/* Sorotan Catatan Kartu Ucapan / Kemasan Khusus */}
          {(shipment.package_notes || shipment.sender_name) && !canDirectEdit && (
            <div className="p-3 rounded-xl border border-pink-200 dark:border-pink-800/70 bg-pink-50/60 dark:bg-pink-950/20 text-xs space-y-1">
              {shipment.sender_name && (
                <p className="text-pink-900 dark:text-pink-200">
                  <strong>Pengirim:</strong> {shipment.sender_name}
                </p>
              )}
              {shipment.package_notes && (
                <p className="text-pink-900 dark:text-pink-200">
                  <strong>Catatan Paket / Kartu Ucapan:</strong> {shipment.package_notes}
                </p>
              )}
            </div>
          )}

          {/* Lock notice for Marketing */}
          {!canDirectEdit && (
            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-slate-500" />
              <span>
                Paket sudah diproses gudang sehingga edit langsung dikunci. Gunakan tombol <strong>Ajukan Perubahan / Batal</strong> jika perlu revisi.
              </span>
            </div>
          )}

          {/* Data Penerima */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Nama Penerima</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">No. HP / WhatsApp</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Alamat Lengkap</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Nama Pengirim (Opsional)</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editSender}
                onChange={(e) => setEditSender(e.target.value)}
                placeholder="Default: Chocochips"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Catatan Paket / Kartu Ucapan</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editPackageNotes}
                onChange={(e) => setEditPackageNotes(e.target.value)}
                placeholder="Kartu ucapan / instruksi kemasan..."
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Jasa Kirim</label>
              <select
                disabled={!canDirectEdit}
                value={isCustomCourier ? CUSTOM_COURIER_OPTION : editCourier}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_COURIER_OPTION) {
                    setIsCustomCourier(true);
                    if (defaultCourierLabels.has(editCourier)) setEditCourier('');
                  } else {
                    setIsCustomCourier(false);
                    setEditCourier(val);
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              >
                {DEFAULT_INTERNAL_COURIERS.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
                <option value={CUSTOM_COURIER_OPTION}>Lainnya (Isi Manual)</option>
              </select>
            </div>
            {isCustomCourier ? (
              <div>
                <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Nama Jasa Kirim Manual</label>
                <input
                  type="text"
                  disabled={!canDirectEdit}
                  value={editCourier}
                  onChange={(e) => setEditCourier(e.target.value)}
                  placeholder="Ketik jasa kirim..."
                  className="w-full h-9 px-3 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100"
                />
              </div>
            ) : isAdmin ? (
              <div>
                <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">No. Resi Pengiriman</label>
                <input
                  type="text"
                  value={editResi}
                  onChange={(e) => setEditResi(e.target.value)}
                  placeholder="Input manual resi..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            ) : (
              <div>
                <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">No. Resi</label>
                <div className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center text-xs font-mono text-slate-700 dark:text-slate-200">
                  {shipment.tracking_no || 'Belum ada resi'}
                </div>
              </div>
            )}
            {isAdmin && (
              <div>
                <label className="block h-4 text-[11px] font-semibold text-slate-500 mb-1">Status Proses Gudang</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as InternalRequestWmsStatus)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="ready">Siap Diproses</option>
                  <option value="processing">Sedang Diproses</option>
                  <option value="on_hold">Perlu Konfirmasi</option>
                  <option value="shipped">Dalam Pengiriman</option>
                  <option value="delivered">Selesai</option>
                  <option value="cancelled">Batal</option>
                </select>
              </div>
            )}
            {shipment.maps_url && (
              <div className="flex items-end">
                <a
                  href={shipment.maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Titik Maps
                </a>
              </div>
            )}
          </div>

          {/* Daftar Produk (Editable inline bila Draft / Siap / Perlu Konfirmasi / Admin) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Daftar Produk ({editItems.length} baris)
              </h3>
              {canDirectEdit && (
                <button
                  type="button"
                  onClick={() => setShowAddItem((v) => !v)}
                  className="h-7 px-2.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  {showAddItem ? 'Tutup Form Tambah' : 'Tambah Produk / Freegift'}
                </button>
              )}
            </div>

            {canDirectEdit && showAddItem && (
              <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-2 overflow-visible">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAddItemMode('catalog')}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      addItemMode === 'catalog'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5" />
                    Produk Jualan
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddItemMode('non_catalog')}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      addItemMode === 'non_catalog'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Non-Jualan / Freegift
                  </button>
                </div>

                {addItemMode === 'catalog' ? (
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 overflow-visible">
                    <PhysicalScanInput
                      autoFocus={false}
                      onScan={addCatalogSku}
                      products={productCatalog}
                      placeholder="Ketik nama produk, SKU, atau scan barcode..."
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={nonCatName}
                      onChange={(e) => setNonCatName(e.target.value)}
                      placeholder="Nama item non-jualan"
                      className="sm:col-span-2 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={nonCatQty}
                      onChange={(e) => setNonCatQty(Math.max(1, Number(e.target.value) || 1))}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={addNonCatalogInline}
                      className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                    >
                      + Tambah
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Jenis</th>
                    <th className="px-3 py-2 text-left font-semibold">SKU / Produk</th>
                    <th className="px-3 py-2 text-center font-semibold">Qty</th>
                    {isAdmin && <th className="px-3 py-2 text-left font-semibold">Stok WH / Store</th>}
                    <th className="px-3 py-2 text-left font-semibold">SJ DealPOS</th>
                    {canDirectEdit && <th className="px-2 py-2 w-9" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {editItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center text-amber-600 dark:text-amber-400 font-semibold">
                        Belum ada produk. Tambahkan produk jualan atau freegift di atas.
                      </td>
                    </tr>
                  ) : (
                    editItems.map((it) => {
                      const stk = isAdmin && it.item_type === 'catalog' ? stockMap.get(it.sku) : undefined;
                      const variants =
                        canDirectEdit && it.item_type === 'catalog'
                          ? findSameModelSizeVariants(it.sku, productCatalog)
                          : [];
                      return (
                        <tr key={it.id} className="align-top">
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                it.item_type === 'catalog'
                                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              }`}
                            >
                              {it.item_type === 'catalog' ? 'Jualan' : 'Non-Jualan'}
                            </span>
                          </td>
                          <td className="px-3 py-2 space-y-1">
                            <div className="font-medium text-slate-900 dark:text-white">{it.nama_produk}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {it.item_type === 'catalog'
                                ? `${it.sku}${it.size && it.size !== '-' ? ` · ${it.size}` : ''}`
                                : (it.notes || 'Tanpa stok gudang')}
                            </div>
                            {variants.length > 1 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {variants.map((v) => (
                                  <button
                                    key={v.sku}
                                    type="button"
                                    onClick={() =>
                                      setEditItems((prev) =>
                                        prev.map((x) =>
                                          x.id === it.id
                                            ? { ...x, sku: v.sku, size: v.size, nama_produk: v.nama_produk }
                                            : x
                                        )
                                      )
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                                      v.sku === it.sku
                                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {v.size}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {canDirectEdit ? (
                              <input
                                type="number"
                                min={1}
                                value={it.qty}
                                onChange={(e) => {
                                  const q = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                  setEditItems((prev) =>
                                    prev.map((x) => (x.id === it.id ? { ...x, qty: q } : x))
                                  );
                                }}
                                className="w-14 h-7 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-center text-xs"
                              />
                            ) : (
                              <span className="font-mono font-bold">
                                {it.qty} {it.unit || 'pcs'}
                              </span>
                            )}
                          </td>
                          {isAdmin && (
                            <td className="px-3 py-2 text-[11px]">
                              {it.item_type !== 'catalog' ? (
                                <span className="text-slate-400">Non-stok</span>
                              ) : !stk ? (
                                <span className="text-slate-400">Klik Cek Stok</span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className={stk.warehouseTotalQty >= it.qty ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                                    WH: {stk.warehouseTotalQty} pcs
                                    {stk.locations[0] ? ` (${stk.locations[0].lokasi})` : ''}
                                  </div>
                                  {stk.warehouseTotalQty < it.qty && stk.storeStocks.length > 0 && (
                                    <div className="text-amber-700 dark:text-amber-300">
                                      Store: {stk.storeStocks.map((s) => `${s.store}:${s.qty}`).join(', ')}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          )}
                          <td className="px-3 py-2 font-mono text-[11px]">
                            {it.no_sj_dealpos || (it.item_type === 'catalog' ? <span className="text-amber-600">Belum diisi</span> : '-')}
                          </td>
                          {canDirectEdit && (
                            <td className="px-2 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => setEditItems((prev) => prev.filter((x) => x.id !== it.id))}
                                className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded cursor-pointer"
                                title="Hapus item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Admin: Form Info Stok Kosong ke Marketing */}
          {isAdmin && showStockIssueForm && (
            <div className="p-3 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50/60 dark:bg-orange-950/25 space-y-2">
              <p className="text-xs font-bold text-orange-800 dark:text-orange-200">
                Kirim Info Stok Kosong · Minta Ganti ke Marketing
              </p>
              <textarea
                rows={2}
                value={stockIssueNote}
                onChange={(e) => setStockIssueNote(e.target.value)}
                placeholder="Contoh: Size M habis di WH & semua Store. Ready Size L atau warna Ivory."
                className="w-full p-2.5 rounded-lg border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-900 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStockIssueForm(false)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleFlagOutOfStock}
                  className="h-8 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
                >
                  Kirim ke Marketing
                </button>
              </div>
            </div>
          )}

          {/* Form Pengajuan Perubahan untuk Marketing saat terkunci */}
          {showChangeForm && (
            <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2.5">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Ajukan Perubahan / Pembatalan ke Admin Gudang
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={changeType}
                  onChange={(e) => setChangeType(e.target.value as InternalRequestPendingChange['type'])}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="edit_item">Ganti Produk / Size</option>
                  <option value="change_address">Ubah Alamat Penerima</option>
                  <option value="change_courier">Ubah Jasa Kirim</option>
                  <option value="cancel_shipment">Batalkan Penerima Ini</option>
                </select>
                <input
                  type="text"
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Alasan singkat (wajib)"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <textarea
                value={changeDetail}
                onChange={(e) => setChangeDetail(e.target.value)}
                rows={2}
                placeholder="Rincian perubahan yang diinginkan..."
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowChangeForm(false)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSubmitChangeRequest}
                  className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                >
                  Kirim Pengajuan
                </button>
              </div>
            </div>
          )}

          {/* History Log */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Riwayat Aktivitas</h3>
            <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
              {[...(shipment.history_logs || [])].reverse().map((log, i) => (
                <div key={i} className="text-[11px] flex flex-wrap items-baseline gap-1.5 text-slate-600 dark:text-slate-400">
                  <span className="font-mono text-[10px] text-slate-400">
                    {new Date(log.at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{log.by}</span>
                  <span>— {log.note}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            {['shipped', 'delivered', 'ready_pickup'].includes(shipment.wms_status) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReturnModal(shipment);
                }}
                className="h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retur / Kembali
              </button>
            )}
            {isAdmin && ['ready', 'submitted'].includes(shipment.wms_status) && !showStockIssueForm && (
              <button
                type="button"
                onClick={() => setShowStockIssueForm(true)}
                className="h-9 px-3 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/30 text-xs font-semibold text-orange-800 dark:text-orange-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquareWarning className="w-3.5 h-3.5" />
                Stok Kosong · Minta Ganti
              </button>
            )}
            {canDirectEdit && ['ready', 'submitted'].includes(shipment.wms_status) && (
              <button
                type="button"
                disabled={saving}
                onClick={handleCancelDirect}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
              >
                Batalkan
              </button>
            )}
            {!canDirectEdit && !showChangeForm && (
              <button
                type="button"
                onClick={() => setShowChangeForm(true)}
                className="h-9 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
              >
                Ajukan Perubahan / Batal
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Tutup
            </button>
            {canDirectEdit && shipment.wms_status === 'draft' && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveChanges}
                  className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSubmitDraftNow}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Kirim ke Warehouse
                </button>
              </>
            )}
            {shipment.wms_status === 'on_hold' && canDirectEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={handleResubmitRevision}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Simpan & Kirim Ulang
              </button>
            )}
            {canDirectEdit && shipment.wms_status !== 'draft' && shipment.wms_status !== 'on_hold' && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveChanges}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Simpan Perubahan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. MODAL TERAPKAN PRODUK / FREEGIFT MASSAL KE DRAFT TERPILIH
// =========================================================================

interface InternalRequestBulkApplyItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipments: InternalRequestShipment[];
  productCatalog: ProductItem[];
  session: UserSession | null;
  onApplied: (msg: string) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const InternalRequestBulkApplyItemModal: React.FC<InternalRequestBulkApplyItemModalProps> = ({
  isOpen,
  onClose,
  shipments,
  productCatalog,
  session,
  onApplied,
  onShowToast,
}) => {
  const [itemMode, setItemMode] = useState<'catalog' | 'non_catalog'>('catalog');
  const [selectedCatalog, setSelectedCatalog] = useState<{ sku: string; nama_produk: string; size: string } | null>(null);
  const [nonCatName, setNonCatName] = useState('');
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState('pcs');
  const [saving, setSaving] = useState(false);

  const productLookupMap = useMemo(
    () => (isOpen ? buildProductLookupMap(productCatalog) : new Map<string, ProductItem>()),
    [isOpen, productCatalog]
  );

  if (!isOpen) return null;

  const handlePickSku = (rawSku: string) => {
    const master = lookupProductBySku(rawSku, productLookupMap);
    if (!master || !master.found) {
      onShowToast(`SKU "${rawSku}" tidak ditemukan di Master Produk.`, 'warning');
      return;
    }
    setSelectedCatalog({
      sku: String(master.sku || rawSku).trim().toUpperCase(),
      nama_produk: String(master.nama_produk || rawSku).trim(),
      size: String(master.size || '-').trim(),
    });
  };

  const handleApply = async () => {
    let template: Omit<InternalRequestItem, 'id'>;
    if (itemMode === 'catalog') {
      if (!selectedCatalog) {
        onShowToast('Pilih produk jualan terlebih dahulu.', 'warning');
        return;
      }
      template = {
        item_type: 'catalog',
        sku: selectedCatalog.sku,
        nama_produk: selectedCatalog.nama_produk,
        size: selectedCatalog.size,
        qty: Math.max(1, Math.floor(Number(qty) || 1)),
        unit: 'pcs',
        item_status: 'ready',
      };
    } else {
      if (!nonCatName.trim()) {
        onShowToast('Nama item non-jualan wajib diisi.', 'warning');
        return;
      }
      template = {
        item_type: 'non_catalog',
        sku: 'NON-CATALOG',
        nama_produk: nonCatName.trim(),
        size: '-',
        qty: Math.max(1, Math.floor(Number(qty) || 1)),
        unit: unit.trim() || 'pcs',
        item_status: 'ready',
      };
    }

    setSaving(true);
    try {
      const count = await bulkApplyItemToDraftShipments(
        shipments.map((s) => s.id),
        template,
        session
      );
      setSelectedCatalog(null);
      setNonCatName('');
      setQty(1);
      onApplied(`Berhasil menambahkan ${template.qty}x ${template.nama_produk} ke ${count} penerima Draft.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menerapkan produk massal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[88vh] sm:max-w-xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-visible">
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Terapkan Produk ke {shipments.length} Draft
            </h2>
            <p className="text-xs text-slate-500">
              Tambahkan produk yang sama sekaligus, lalu ubah size masing-masing bila perlu (1 klik).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-visible">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setItemMode('catalog')}
              className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                itemMode === 'catalog'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Produk Jualan (Master)
            </button>
            <button
              type="button"
              onClick={() => setItemMode('non_catalog')}
              className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                itemMode === 'non_catalog'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Gift className="w-3.5 h-3.5" />
              Non-Jualan / Freegift
            </button>
          </div>

          {itemMode === 'catalog' ? (
            <div className="space-y-2.5 overflow-visible">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-visible">
                <PhysicalScanInput
                  autoFocus={false}
                  onScan={handlePickSku}
                  products={productCatalog}
                  placeholder="Ketik nama produk, SKU, atau scan barcode..."
                />
              </div>
              {selectedCatalog && (
                <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{selectedCatalog.nama_produk}</p>
                    <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedCatalog.sku} · Size {selectedCatalog.size}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 h-8 px-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 font-mono text-center"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={nonCatName}
                onChange={(e) => setNonCatName(e.target.value)}
                placeholder="Nama item (mis. Box Hamper)"
                className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                placeholder="Qty"
              />
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                placeholder="Satuan"
              />
            </div>
          )}
        </div>

        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleApply}
            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Terapkan ke {shipments.length} Draft
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. MODAL INPUT SJ MUTASI DEALPOS (BATCH GABUNGAN & TERPISAH SENDIRI-SENDIRI)
// =========================================================================

interface InternalRequestSjDealposModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipments: InternalRequestShipment[];
  session: UserSession | null;
  onUpdated: (msg: string) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const InternalRequestSjDealposModal: React.FC<InternalRequestSjDealposModalProps> = ({
  isOpen,
  onClose,
  shipments,
  session,
  onUpdated,
  onShowToast,
}) => {
  const [mode, setMode] = useState<'batch' | 'individual'>('batch');
  const [sourceWarehouse, setSourceWarehouse] = useState<'Warehouse' | 'Marketplace'>('Warehouse');
  const [batchSjNo, setBatchSjNo] = useState('');
  const [itemSjInputs, setItemSjInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    const init: Record<string, string> = {};
    for (const s of shipments) {
      for (const it of s.items || []) {
        if (it.item_type === 'catalog') {
          init[`${s.id}::${it.id}`] = it.no_sj_dealpos || '';
        }
      }
    }
    setItemSjInputs(init);
    setBatchSjNo('');
  }, [isOpen, shipments]);

  const aggregatedSkus = useMemo(() => {
    if (!isOpen) return [];
    const map = new Map<string, { sku: string; nama_produk: string; size: string; qty: number }>();
    for (const s of shipments) {
      for (const it of s.items || []) {
        if (it.item_type !== 'catalog' || it.item_status === 'cancelled') continue;
        const key = it.sku.toUpperCase();
        const prev = map.get(key);
        if (prev) prev.qty += it.qty;
        else map.set(key, { sku: key, nama_produk: it.nama_produk, size: it.size, qty: it.qty });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sku.localeCompare(b.sku));
  }, [isOpen, shipments]);

  if (!isOpen) return null;

  const copySummaryText = async () => {
    const lines = [
      `Rekap SJ Mutasi DealPOS (${sourceWarehouse} -> Endorsement)`,
      ...aggregatedSkus.map((r) => `${r.sku}\t${r.qty}\t${r.nama_produk}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onShowToast('Rekap SKU berhasil disalin.', 'success');
    } catch {
      onShowToast('Gagal menyalin teks.', 'error');
    }
  };

  const downloadSummaryCsv = () => {
    const csv = [
      'SKU,Nama Produk,Size,Total Qty,Gudang Asal,Gudang Tujuan',
      ...aggregatedSkus.map(
        (r) => `"${r.sku}","${r.nama_produk.replace(/"/g, '""')}","${r.size}",${r.qty},"${sourceWarehouse}","Endorsement"`
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_SJ_Endorsement_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (mode === 'batch') {
        if (!batchSjNo.trim()) {
          onShowToast('Isi nomor SJ Mutasi DealPOS terlebih dahulu.', 'warning');
          setSaving(false);
          return;
        }
        await updateInternalShipmentSjDealposBatch(
          shipments.map((s) => s.id),
          batchSjNo.trim(),
          sourceWarehouse,
          session
        );
        onUpdated(`Nomor SJ ${batchSjNo.trim().toUpperCase()} diterapkan ke ${shipments.length} paket.`);
      } else {
        const updates: Array<{ shipmentId: string; itemId: string; no_sj_dealpos: string; source_warehouse: string }> = [];
        for (const s of shipments) {
          for (const it of s.items || []) {
            if (it.item_type !== 'catalog') continue;
            const key = `${s.id}::${it.id}`;
            updates.push({
              shipmentId: s.id,
              itemId: it.id,
              no_sj_dealpos: itemSjInputs[key] || '',
              source_warehouse: it.source_warehouse || sourceWarehouse,
            });
          }
        }
        await updateInternalShipmentSjDealposIndividual(updates, session);
        onUpdated('Nomor SJ Mutasi DealPOS per item berhasil disimpan.');
      }
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan SJ DealPOS.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Input SJ Mutasi DealPOS → Endorsement
            </h2>
            <p className="text-xs text-slate-500">
              {shipments.length} paket dipilih · {aggregatedSkus.length} SKU jualan unik
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('batch')}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                mode === 'batch'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              Mode A: Batch Gabungan (1 No. SJ)
            </button>
            <button
              type="button"
              onClick={() => setMode('individual')}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                mode === 'individual'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              Mode B: Terpisah per Penerima / Item
            </button>
          </div>

          {mode === 'batch' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block h-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Gudang Asal DealPOS
                  </label>
                  <select
                    value={sourceWarehouse}
                    onChange={(e) => setSourceWarehouse(e.target.value as 'Warehouse' | 'Marketplace')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="Warehouse">Warehouse → Endorsement</option>
                    <option value="Marketplace">Marketplace → Endorsement</option>
                  </select>
                </div>
                <div>
                  <label className="block h-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    No. SJ Mutasi DealPOS
                  </label>
                  <input
                    type="text"
                    value={batchSjNo}
                    onChange={(e) => setBatchSjNo(e.target.value)}
                    placeholder="Contoh: TO.2612.0088"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Rekap Total Qty per SKU (Produk Jualan)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={copySummaryText}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin
                  </button>
                  <button
                    type="button"
                    onClick={downloadSummaryCsv}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto max-h-60">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">SKU</th>
                      <th className="px-3 py-2 text-left font-semibold">Nama Produk</th>
                      <th className="px-3 py-2 text-center font-semibold">Size</th>
                      <th className="px-3 py-2 text-center font-semibold">Total Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {aggregatedSkus.map((r) => (
                      <tr key={r.sku}>
                        <td className="px-3 py-2 font-mono">{r.sku}</td>
                        <td className="px-3 py-2">{r.nama_produk}</td>
                        <td className="px-3 py-2 text-center font-mono">{r.size}</td>
                        <td className="px-3 py-2 text-center font-mono font-bold">{r.qty}</td>
                      </tr>
                    ))}
                    {aggregatedSkus.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                          Tidak ada produk jualan (semua item non-jualan/freegift).
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Paket / Penerima</th>
                    <th className="px-3 py-2 text-left font-semibold">SKU & Qty</th>
                    <th className="px-3 py-2 text-left font-semibold">No. SJ DealPOS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shipments.flatMap((s) =>
                    (s.items || [])
                      .filter((it) => it.item_type === 'catalog')
                      .map((it) => {
                        const key = `${s.id}::${it.id}`;
                        return (
                          <tr key={key}>
                            <td className="px-3 py-2">
                              <div className="font-mono text-[11px] font-bold">{s.shipment_no}</div>
                              <div className="text-[11px] text-slate-500">{s.recipient_name}</div>
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-mono">{it.sku}</span> ({it.qty} pcs)
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={itemSjInputs[key] || ''}
                                onChange={(e) =>
                                  setItemSjInputs((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                placeholder="No. SJ..."
                                className="w-40 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                              />
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Simpan No. SJ DealPOS
          </button>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. MODAL NOTIFIKASI RETUR / BARANG KEMBALI & KONFIRMASI GUDANG
// =========================================================================

interface InternalRequestReturnNoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: InternalRequestShipment | null;
  session: UserSession | null;
  onUpdated: (msg: string) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const InternalRequestReturnNoticeModal: React.FC<InternalRequestReturnNoticeModalProps> = ({
  isOpen,
  onClose,
  shipment,
  session,
  onUpdated,
  onShowToast,
}) => {
  const isAdmin = canProcessInternalRequestWarehouse(session);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('Sample KOL Event selesai / dikembalikan');
  const [returnMethod, setReturnMethod] = useState<InternalRequestReturnNotice['return_method']>('expedition');
  const [returnResi, setReturnResi] = useState('');
  const [needReplacement, setNeedReplacement] = useState(false);
  const [notes, setNotes] = useState('');

  const [receivedNotes, setReceivedNotes] = useState('');
  const [sjReturnDealpos, setSjReturnDealpos] = useState('');
  const [createReplacementNow, setCreateReplacementNow] = useState(false);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!isOpen || !shipment) return;
    if (shipment.return_notice?.flagged) {
      setSelectedIds(new Set(shipment.return_notice.items_to_return.map((x) => x.item_id)));
      setReason(shipment.return_notice.reason);
      setReturnMethod(shipment.return_notice.return_method);
      setReturnResi(shipment.return_notice.return_tracking_no || '');
      setNeedReplacement(Boolean(shipment.return_notice.need_replacement));
      setNotes(shipment.return_notice.notes || '');
      setCreateReplacementNow(Boolean(shipment.return_notice.need_replacement));
    } else {
      setSelectedIds(new Set((shipment.items || []).map((i) => i.id)));
      setReason('Sample KOL Event selesai / dikembalikan');
      setReturnMethod('expedition');
      setReturnResi('');
      setNeedReplacement(false);
      setNotes('');
      setCreateReplacementNow(false);
    }
    setReceivedNotes('');
    setSjReturnDealpos('');
  }, [isOpen, shipment]);

  if (!isOpen || !shipment) return null;

  const alreadyFlagged = Boolean(shipment.return_notice?.flagged);
  const alreadyReceived = shipment.return_notice?.status === 'received';

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFlagReturn = async () => {
    const itemsToReturn = (shipment.items || [])
      .filter((it) => selectedIds.has(it.id))
      .map((it) => ({
        item_id: it.id,
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty: it.qty,
      }));
    if (itemsToReturn.length === 0) {
      onShowToast('Pilih minimal 1 item yang akan diretur/dikembalikan.', 'warning');
      return;
    }
    if (!reason.trim()) {
      onShowToast('Alasan retur / pengembalian wajib diisi.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await flagInternalShipmentReturnNotice(
        shipment.id,
        {
          reason,
          return_method: returnMethod,
          return_tracking_no: returnResi,
          items_to_return: itemsToReturn,
          need_replacement: needReplacement,
          notes,
        },
        session
      );
      onUpdated(`Notifikasi retur untuk ${shipment.shipment_no} terkirim ke Admin/Warehouse.`);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menandai retur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReceived = async () => {
    setSaving(true);
    try {
      const res = await confirmInternalReturnReceivedWarehouse(
        shipment.id,
        {
          receivedNotes,
          noSjReturnDealpos: sjReturnDealpos,
          createReplacement: createReplacementNow,
        },
        session
      );
      onUpdated(
        res.replacement
          ? `Barang kembali diterima & paket pengganti ${res.replacement.shipment_no} dibuat.`
          : `Barang kembali ${shipment.shipment_no} dikonfirmasi diterima gudang.`
      );
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mengonfirmasi penerimaan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/60 p-0 sm:p-4">
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Notif Retur / Barang Kembali
            </h2>
            <p className="text-xs font-mono text-slate-500">
              {shipment.shipment_no} · {shipment.recipient_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
              Pilih Item yang Akan Diretur / Dikembalikan
            </p>
            <div className="space-y-1.5">
              {(shipment.items || []).map((it) => (
                <label
                  key={it.id}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={alreadyReceived}
                    checked={selectedIds.has(it.id)}
                    onChange={() => toggleItem(it.id)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                      {it.nama_produk}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {it.item_type === 'catalog' ? it.sku : 'Non-Jualan'} · {it.qty} {it.unit || 'pcs'}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Alasan Retur / Pengembalian
              </label>
              <input
                type="text"
                disabled={alreadyReceived}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div>
                <label className="block h-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Cara Pengembalian
                </label>
                <select
                  disabled={alreadyReceived}
                  value={returnMethod}
                  onChange={(e) =>
                    setReturnMethod(e.target.value as InternalRequestReturnNotice['return_method'])
                  }
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="expedition">Dikirim via Ekspedisi</option>
                  <option value="internal_courier">Minta Dijemput Kurir Internal</option>
                  <option value="self_drop">Diantar Langsung ke Gudang</option>
                </select>
              </div>
              <div>
                <label className="block h-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Resi Balik (Opsional)
                </label>
                <input
                  type="text"
                  disabled={alreadyReceived}
                  value={returnResi}
                  onChange={(e) => setReturnResi(e.target.value)}
                  placeholder="No. resi pengiriman balik..."
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            </div>
            {returnMethod === 'internal_courier' && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 shrink-0" />
                Permintaan jemput akan diteruskan ke antrean Admin/Warehouse (Modul Kurir Internal — Fase 3).
              </p>
            )}
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={alreadyReceived}
                checked={needReplacement}
                onChange={(e) => setNeedReplacement(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Butuh kirim barang pengganti (tukar size / model)
            </label>
            <textarea
              disabled={alreadyReceived}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Catatan tambahan..."
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          {isAdmin && alreadyFlagged && !alreadyReceived && (
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 space-y-2.5">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Konfirmasi Barang Kembali Diterima Gudang
              </p>
              <input
                type="text"
                value={sjReturnDealpos}
                onChange={(e) => setSjReturnDealpos(e.target.value)}
                placeholder="No. SJ Balik DealPOS (opsional jika masuk stok)"
                className="w-full h-9 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
              <input
                type="text"
                value={receivedNotes}
                onChange={(e) => setReceivedNotes(e.target.value)}
                placeholder="Catatan kondisi barang diterima..."
                className="w-full h-9 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-xs"
              />
              <label className="inline-flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createReplacementNow}
                  onChange={(e) => setCreateReplacementNow(e.target.checked)}
                  className="rounded border-emerald-400 text-emerald-600"
                />
                Buat otomatis paket pengganti (`{shipment.shipment_no}-T1`)
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmReceived}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Konfirmasi Diterima Gudang
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            Tutup
          </button>
          {!alreadyReceived && (
            <button
              type="button"
              disabled={saving}
              onClick={handleFlagReturn}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {alreadyFlagged ? 'Perbarui Notif Retur' : 'Kirim Notif Retur ke Gudang'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
