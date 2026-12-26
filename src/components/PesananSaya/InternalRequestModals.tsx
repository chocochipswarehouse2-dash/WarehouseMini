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
} from 'lucide-react';
import { UserSession } from '../../types';
import {
  cancelInternalRequestShipment,
  confirmInternalReturnReceivedWarehouse,
  DEFAULT_INTERNAL_COURIERS,
  flagInternalShipmentReturnNotice,
  INTERNAL_REQUEST_STATUS_META,
  InternalRequestCourierType,
  InternalRequestPendingChange,
  InternalRequestReturnNotice,
  InternalRequestShipment,
  InternalRequestStockInfo,
  InternalRequestWmsStatus,
  resolveMarketingChangeRequest,
  submitMarketingChangeRequest,
  updateInternalRequestShipment,
  updateInternalShipmentResiAndCourier,
  updateInternalShipmentSjDealposBatch,
  updateInternalShipmentSjDealposIndividual,
} from '../../services/internalRequestService';
import { canProcessInternalRequestWarehouse } from '../../services/permissions';

// =========================================================================
// 1. DETAIL, EDIT (LOCK RULE), CHANGE REQUEST & ADMIN PROCESS MODAL
// =========================================================================

interface InternalRequestDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: InternalRequestShipment | null;
  session: UserSession | null;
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
  stockMap,
  onUpdated,
  onOpenReturnModal,
  onShowToast,
}) => {
  const isAdmin = canProcessInternalRequestWarehouse(session);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCourier, setEditCourier] = useState('');
  const [editResi, setEditResi] = useState('');
  const [editStatus, setEditStatus] = useState<InternalRequestWmsStatus>('submitted');
  const [changeType, setChangeType] = useState<InternalRequestPendingChange['type']>('edit_item');
  const [changeReason, setChangeReason] = useState('');
  const [changeDetail, setChangeDetail] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!isOpen || !shipment) return;
    setEditName(shipment.recipient_name);
    setEditPhone(shipment.recipient_phone);
    setEditAddress(shipment.recipient_address);
    setEditCourier(shipment.courier_name);
    setEditResi(shipment.tracking_no || '');
    setEditStatus(shipment.wms_status);
    setShowChangeForm(false);
    setChangeReason('');
    setChangeDetail('');
    setAdminNote('');
  }, [isOpen, shipment]);

  if (!isOpen || !shipment) return null;

  const canDirectEdit = isAdmin || shipment.wms_status === 'submitted';
  const statusMeta = INTERNAL_REQUEST_STATUS_META[shipment.wms_status];

  const handleSaveBasicEdit = async () => {
    setSaving(true);
    try {
      const foundCourier = DEFAULT_INTERNAL_COURIERS.find((c) => c.label === editCourier);
      await updateInternalRequestShipment(
        shipment.id,
        {
          recipient_name: editName.trim(),
          recipient_phone: editPhone.trim(),
          recipient_address: editAddress.trim(),
          courier_name: editCourier,
          courier_type: (foundCourier?.type || shipment.courier_type) as InternalRequestCourierType,
        },
        session,
        'edited',
        'Detail penerima diperbarui.'
      );
      onUpdated('Perubahan detail penerima tersimpan.');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan perubahan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAdminProcess = async () => {
    setSaving(true);
    try {
      if (editResi.trim() !== (shipment.tracking_no || '').trim()) {
        await updateInternalShipmentResiAndCourier(
          shipment.id,
          {
            tracking_no: editResi.trim(),
            courier_name: editCourier,
            markShipped: Boolean(editResi.trim()) && ['ready_pickup', 'processing', 'ready'].includes(shipment.wms_status),
          },
          session
        );
      } else if (editStatus !== shipment.wms_status) {
        await updateInternalRequestShipment(
          shipment.id,
          { wms_status: editStatus },
          session,
          'status_updated',
          `Status diubah ke ${INTERNAL_REQUEST_STATUS_META[editStatus]?.label || editStatus}.`
        );
      } else {
        await handleSaveBasicEdit();
        return;
      }
      onUpdated('Status & resi paket diperbarui.');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal memperbarui status.', 'error');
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
      <div className="flex flex-col w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl bg-white dark:bg-slate-900 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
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
          {/* Pending Change Banner */}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nama Penerima</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">No. HP / WhatsApp</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Alamat Lengkap</label>
              <input
                type="text"
                disabled={!canDirectEdit}
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jasa Kirim</label>
              <select
                disabled={!canDirectEdit}
                value={editCourier}
                onChange={(e) => setEditCourier(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
              >
                {DEFAULT_INTERNAL_COURIERS.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            {isAdmin ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">No. Resi Pengiriman</label>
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
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">No. Resi</label>
                <div className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center text-xs font-mono text-slate-700 dark:text-slate-200">
                  {shipment.tracking_no || 'Belum ada resi'}
                </div>
              </div>
            )}
            {isAdmin && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status Proses Gudang</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as InternalRequestWmsStatus)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {(Object.keys(INTERNAL_REQUEST_STATUS_META) as InternalRequestWmsStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {INTERNAL_REQUEST_STATUS_META[k].label}
                    </option>
                  ))}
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

          {/* Daftar Produk */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
              Daftar Produk ({shipment.items.length} baris)
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Jenis</th>
                    <th className="px-3 py-2 text-left font-semibold">SKU / Produk</th>
                    <th className="px-3 py-2 text-center font-semibold">Qty</th>
                    {isAdmin && <th className="px-3 py-2 text-left font-semibold">Stok WH / Store</th>}
                    <th className="px-3 py-2 text-left font-semibold">SJ DealPOS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shipment.items.map((it) => {
                    const stk = isAdmin && it.item_type === 'catalog' ? stockMap.get(it.sku) : undefined;
                    return (
                      <tr key={it.id}>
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
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900 dark:text-white">{it.nama_produk}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {it.item_type === 'catalog' ? `${it.sku}${it.size && it.size !== '-' ? ` · ${it.size}` : ''}` : (it.notes || 'Tanpa stok gudang')}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-bold">
                          {it.qty} {it.unit || 'pcs'}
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
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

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
            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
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
            {['shipped', 'delivered'].includes(shipment.wms_status) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReturnModal(shipment);
                }}
                className="h-9 px-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Tandai Retur / Kembali
              </button>
            )}
            {canDirectEdit && shipment.wms_status === 'submitted' && (
              <button
                type="button"
                disabled={saving}
                onClick={handleCancelDirect}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
              >
                Batalkan Paket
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Tutup
            </button>
            {(canDirectEdit || isAdmin) && (
              <button
                type="button"
                disabled={saving}
                onClick={isAdmin ? handleSaveAdminProcess : handleSaveBasicEdit}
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
// 2. MODAL INPUT SJ MUTASI DEALPOS (BATCH GABUNGAN & TERPISAH SENDIRI-SENDIRI)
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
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
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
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
// 3. MODAL NOTIFIKASI RETUR / BARANG KEMBALI & KONFIRMASI GUDANG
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

  // Admin receive fields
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
          {/* Pilih Item */}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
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
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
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

          {/* Section Admin Warehouse: Konfirmasi Diterima */}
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
