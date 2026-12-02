import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Send,
  ScanBarcode,
  Plus,
  Trash2,
  Copy,
  RefreshCw,
  ShieldAlert,
  Loader2,
  PackageCheck,
  Search,
  Settings,
  Database,
  ExternalLink,
  Clock,
  User,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import { lookupProductBySku } from '../../../utils/productLookup';
import {
  OnlineOrder,
  searchOnlineOrdersByTrackingOrOrderNo,
} from '../../../services/onlineFulfilmentService';
import { sendTestNotificationEmail } from '../../../services/returBarangService';
import {
  OnlineReturnCase,
  ReturnCaseType,
  ReturnMarketplace,
  ReturnExpectedItem,
  OnlineReturnEmailSettings,
  RETURN_MARKETPLACE_LABELS,
  QC_MATCH_LABELS,
  QC_CONDITION_LABELS,
  QC_FOLLOW_UP_LABELS,
  analyzeCaseAlerts,
  buildReturnReportDefaultSubject,
  buildReturnReportEmailHtml,
  fetchOnlineReturnEmailSettings,
  saveOnlineReturnEmailSettings,
} from '../../../services/onlineReturnsService';

function formatRp(n: number): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  const sign = num < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(Math.round(num)).toLocaleString('id-ID')}`;
}

export const SQL_RETURNS_DDL_TEXT = `-- Jalankan di SQL Editor Supabase B (Fulfilment Online)
CREATE TABLE IF NOT EXISTS public.online_returns (
  id TEXT PRIMARY KEY,
  case_type TEXT NOT NULL DEFAULT 'refund',
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  return_no TEXT NOT NULL DEFAULT '',
  order_no TEXT NOT NULL,
  wms_stage TEXT NOT NULL DEFAULT 'menunggu_paket',
  marketplace_status TEXT DEFAULT '',
  return_type TEXT DEFAULT '',
  return_solution TEXT DEFAULT '',
  return_reason TEXT DEFAULT '',
  buyer_return_note TEXT DEFAULT '',
  return_shipping_status TEXT DEFAULT '',
  return_courier TEXT DEFAULT '',
  return_tracking_no TEXT DEFAULT '',
  forward_courier TEXT DEFAULT '',
  forward_tracking_no TEXT DEFAULT '',
  order_created_at TEXT DEFAULT '',
  return_requested_at TEXT DEFAULT '',
  return_delivered_at TEXT DEFAULT '',
  refund_completed_at TEXT DEFAULT '',
  appeal_deadline TEXT DEFAULT '',
  rejection_reason TEXT DEFAULT '',
  seller_appeal_note TEXT DEFAULT '',
  refund_amount NUMERIC DEFAULT 0,
  order_total_amount NUMERIC DEFAULT 0,
  compensation_amount NUMERIC DEFAULT 0,
  fund_release_amount NUMERIC DEFAULT 0,
  shipping_fee_forward NUMERIC DEFAULT 0,
  shipping_fee_return NUMERIC DEFAULT 0,
  payment_method TEXT DEFAULT '',
  buyer_username TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  province TEXT DEFAULT '',
  return_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  original_order_snapshot JSONB,
  physical_receipt_status TEXT NOT NULL DEFAULT 'belum_diterima',
  received_at TEXT DEFAULT '',
  received_by TEXT DEFAULT '',
  receipt_note TEXT DEFAULT '',
  qc_checked_at TEXT DEFAULT '',
  qc_checker_name TEXT DEFAULT '',
  qc_overall_result TEXT DEFAULT '',
  qc_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  qc_follow_up TEXT DEFAULT '',
  qc_notes TEXT DEFAULT '',
  qc_photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  unboxing_video_url TEXT DEFAULT '',
  email_sent_at TEXT DEFAULT '',
  email_sent_by TEXT DEFAULT '',
  email_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_send_count INTEGER NOT NULL DEFAULT 0,
  internal_notes TEXT DEFAULT '',
  history_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_imported_at TIMESTAMPTZ DEFAULT now(),
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_online_returns_case_stage ON public.online_returns(case_type, wms_stage);
CREATE INDEX IF NOT EXISTS idx_online_returns_order_no ON public.online_returns(order_no);
CREATE INDEX IF NOT EXISTS idx_online_returns_tracking_no ON public.online_returns(return_tracking_no);
CREATE INDEX IF NOT EXISTS idx_online_returns_updated_at ON public.online_returns(updated_at DESC);
ALTER TABLE public.online_returns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access online_returns" ON public.online_returns;
CREATE POLICY "Allow public all access online_returns" ON public.online_returns FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.online_return_import_jobs (
  id TEXT PRIMARY KEY,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  file_name TEXT DEFAULT '',
  detected_types TEXT DEFAULT '',
  total_rows INTEGER NOT NULL DEFAULT 0,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.online_return_import_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public all access online_return_import_jobs" ON public.online_return_import_jobs;
CREATE POLICY "Allow public all access online_return_import_jobs" ON public.online_return_import_jobs FOR ALL USING (true) WITH CHECK (true);`;

// =========================================================================
// 1. DETAIL MODAL
// =========================================================================

interface OnlineReturnDetailModalProps {
  returnCase: OnlineReturnCase;
  busy: boolean;
  onClose: () => void;
  onMarkReceived: () => Promise<void>;
  onMarkDispute: (note: string) => Promise<void>;
  onOpenQc: () => void;
  onOpenEmail: () => void;
  onRefreshComparison: () => Promise<void>;
  onDelete: () => Promise<void>;
  onCopy: (text: string, label: string) => void;
}

export const OnlineReturnDetailModal: React.FC<OnlineReturnDetailModalProps> = ({
  returnCase,
  busy,
  onClose,
  onMarkReceived,
  onMarkDispute,
  onOpenQc,
  onOpenEmail,
  onRefreshComparison,
  onDelete,
  onCopy,
}) => {
  const [disputeMode, setDisputeMode] = useState(false);
  const [disputeNote, setDisputeNote] = useState(
    returnCase.receipt_note || 'Status kurir terkirim ke penjual, namun paket fisik belum diterima gudang.'
  );
  const alerts = analyzeCaseAlerts(returnCase);
  const snap = returnCase.original_order_snapshot;
  const totalReturnQty = (returnCase.return_items || []).reduce((s, it) => s + it.qty_return, 0);

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800">
                {RETURN_MARKETPLACE_LABELS[returnCase.marketplace] || returnCase.marketplace}
              </span>
              <span className="font-mono font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                {returnCase.order_no}
              </span>
              {returnCase.return_no && returnCase.return_no !== `RTS-${returnCase.order_no}` && (
                <span className="font-mono text-xs text-slate-500">· {returnCase.return_no}</span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Status Marketplace: <b>{returnCase.marketplace_status || '-'}</b> · Pengiriman Balik:{' '}
              <b>{returnCase.return_shipping_status || '-'}</b>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs">
          {/* Smart Alerts */}
          {alerts.length > 0 && (
            <div className="space-y-1.5">
              {alerts.map((al) => (
                <div
                  key={al.code}
                  className={`p-2.5 rounded-xl border flex items-start gap-2 ${
                    al.severity === 'critical'
                      ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                      : al.severity === 'warning'
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold">{al.label}:</span> {al.detail}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Grid Info Utama */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" /> Customer & Alasan
              </div>
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                {returnCase.recipient_name || '-'}{' '}
                {returnCase.buyer_username ? `(@${returnCase.buyer_username})` : ''}
              </div>
              {returnCase.recipient_phone && (
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  {returnCase.recipient_phone}
                </div>
              )}
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                <b>Tipe / Solusi:</b> {returnCase.return_type || '-'} · {returnCase.return_solution || '-'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                <b>Alasan:</b> {returnCase.return_reason || '-'}
              </div>
              {returnCase.buyer_return_note && (
                <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] italic text-slate-700 dark:text-slate-200">
                  “{returnCase.buyer_return_note}”
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" /> Resi, Nilai Refund & Progres Gudang
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  Resi Kembali:{' '}
                  <b className="font-mono">{returnCase.return_tracking_no || '-'}</b> (
                  {returnCase.return_courier || '-'})
                </span>
                {returnCase.return_tracking_no && (
                  <button
                    type="button"
                    onClick={() => onCopy(returnCase.return_tracking_no, 'Resi Pengembalian')}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px] font-semibold flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" /> Salin
                  </button>
                )}
              </div>
              <div>
                Resi Kirim Awal: <span className="font-mono">{returnCase.forward_tracking_no || '-'}</span> (
                {returnCase.forward_courier || '-'})
              </div>
              <div>
                Nilai Refund: <b className="font-mono text-rose-700 dark:text-rose-300">{formatRp(returnCase.refund_amount)}</b>
                {returnCase.order_total_amount > 0 && (
                  <span className="text-slate-500"> / Order: {formatRp(returnCase.order_total_amount)}</span>
                )}
              </div>
              {returnCase.appeal_deadline && (
                <div className="text-amber-700 dark:text-amber-300 font-bold">
                  Batas Banding: {returnCase.appeal_deadline}
                </div>
              )}
              <div className="pt-1 border-t border-slate-200 dark:border-slate-700 space-y-0.5 text-[11px]">
                <div>
                  <b>Penerimaan Fisik:</b>{' '}
                  {returnCase.received_at
                    ? `Diterima ${new Date(returnCase.received_at).toLocaleString('id-ID')} (${returnCase.received_by})`
                    : returnCase.physical_receipt_status === 'sengketa_belum_terima'
                      ? 'Sengketa Belum Terima Fisik'
                      : 'Belum diterima di gudang'}
                </div>
                <div>
                  <b>Cek QC:</b>{' '}
                  {returnCase.qc_checked_at
                    ? `${returnCase.qc_overall_result === 'bermasalah' ? 'Bermasalah' : 'Sesuai & Baik'} (${returnCase.qc_checker_name})`
                    : 'Belum unboxing QC'}
                </div>
                <div>
                  <b>Laporan Email:</b>{' '}
                  {returnCase.email_send_count > 0
                    ? `Terkirim ${returnCase.email_send_count}× (${new Date(returnCase.email_sent_at).toLocaleString('id-ID')})`
                    : 'Belum dikirim'}
                </div>
              </div>
            </div>
          </div>

          {/* Komparasi Pesanan Asli vs Pengajuan */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900 dark:text-white">
                Daftar Produk Diajukan ({totalReturnQty} pcs) & Komparasi Pesanan WMS
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onRefreshComparison}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Segarkan Komparasi Order
              </button>
            </div>
            {snap?.found_in_wms && (
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 px-2.5 py-1.5 rounded-lg">
                Pesanan Asli WMS: <b>{snap.total_qty} pcs</b> ({snap.items.map((x) => `${x.sku} ×${x.qty}`).join(', ')})
                {snap.batch_id ? ` · Batch ${snap.batch_id}` : ''}
              </div>
            )}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {returnCase.return_items.map((it, idx) => (
                <div key={`${it.sku}-${idx}`} className="p-2.5 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {it.nama_produk}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {it.sku} {it.size && it.size !== '-' ? `· Size ${it.size}` : ''}{' '}
                      {it.unit_price > 0 ? `· ${formatRp(it.unit_price)}` : ''}
                    </div>
                  </div>
                  <span className="font-mono font-extrabold text-sm shrink-0">×{it.qty_return}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Hasil Pengecekan QC */}
          {returnCase.qc_checked_at && (
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between">
                <span>Hasil Unboxing & QC ({returnCase.qc_checker_name})</span>
                {returnCase.qc_follow_up && (
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {QC_FOLLOW_UP_LABELS[returnCase.qc_follow_up] || returnCase.qc_follow_up}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {returnCase.qc_items.map((qi) => (
                  <div
                    key={qi.id}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <span className="font-mono font-bold">{qi.expected_sku}</span> — {qi.expected_nama_produk}
                      {qi.actual_sku && (
                        <div className="text-rose-700 dark:text-rose-300 font-semibold">
                          Aktual diterima: {qi.actual_sku} ({qi.actual_nama_produk})
                        </div>
                      )}
                      {qi.foreign_item_desc && (
                        <div className="text-rose-700 dark:text-rose-300 font-semibold">
                          Barang asing: {qi.foreign_item_desc}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold">
                        Diterima: {qi.received_qty} / {qi.expected_qty}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {QC_MATCH_LABELS[qi.match_status]} · {QC_CONDITION_LABELS[qi.condition_status]}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {returnCase.qc_notes && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  <b>Catatan QC:</b> {returnCase.qc_notes}
                </div>
              )}
              {returnCase.qc_photo_urls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {returnCase.qc_photo_urls.map((url, idx) => (
                    <a
                      key={`${url}-${idx}`}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400"
                    >
                      <ExternalLink className="w-3 h-3" /> Foto Bukti #{idx + 1}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Form Sengketa Belum Terima */}
          {disputeMode && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 space-y-2">
              <div className="font-bold text-rose-800 dark:text-rose-200">
                Catat Sengketa: Kurir Terkirim Tapi Paket Belum Diterima Gudang
              </div>
              <textarea
                rows={2}
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
                className="w-full p-2 rounded-lg border border-rose-200 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDisputeMode(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onMarkDispute(disputeNote);
                    setDisputeMode(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                >
                  Simpan Status Sengketa
                </button>
              </div>
            </div>
          )}

          {/* Riwayat Log */}
          {returnCase.history_logs.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-bold text-slate-700 dark:text-slate-200">Riwayat Aktivitas</div>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {[...returnCase.history_logs].reverse().map((lg) => (
                  <div
                    key={lg.id}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 text-[11px] flex items-start justify-between gap-2"
                  >
                    <div>
                      <b>{lg.action}</b> — {lg.details}
                    </div>
                    <span className="text-slate-400 shrink-0 font-mono text-[10px]">
                      {lg.actor} · {new Date(lg.timestamp).toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            className="h-9 px-3 rounded-xl border border-rose-200 text-rose-600 dark:border-rose-800 dark:text-rose-400 text-xs font-semibold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Hapus
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {returnCase.physical_receipt_status !== 'diterima_fisik' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDisputeMode((v) => !v)}
                  className="h-9 px-3 rounded-xl border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> Belum Terima
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onMarkReceived}
                  className="h-9 px-3.5 rounded-xl border border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1"
                >
                  <PackageCheck className="w-3.5 h-3.5" /> Tandai Diterima
                </button>
              </>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onOpenEmail}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5" />
              {returnCase.email_send_count > 0 ? 'Kirim Ulang Email' : 'Kirim Email'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onOpenQc}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Unboxing & Cek QC
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. EMAIL REPORT PREVIEW & SEND MODAL
// =========================================================================

interface OnlineReturnEmailModalProps {
  cases: OnlineReturnCase[];
  actorName: string;
  sending: boolean;
  onClose: () => void;
  onSend: (opts: { to: string[]; cc: string[]; subject: string }) => Promise<void>;
}

export const OnlineReturnEmailModal: React.FC<OnlineReturnEmailModalProps> = ({
  cases,
  actorName,
  sending,
  onClose,
  onSend,
}) => {
  const [toText, setToText] = useState('chocochips.warehouse2@gmail.com');
  const [ccText, setCcText] = useState('');
  const [subject, setSubject] = useState(() => buildReturnReportDefaultSubject(cases));
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    fetchOnlineReturnEmailSettings()
      .then((cfg) => {
        if (cfg.recipient_emails?.length) setToText(cfg.recipient_emails.join(', '));
        if (cfg.cc_emails?.length) setCcText(cfg.cc_emails.join(', '));
      })
      .catch(() => {});
  }, []);

  const previewHtml = buildReturnReportEmailHtml(cases, actorName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const to = toText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const cc = ccText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await onSend({ to, cc, subject });
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Kirim Email Hasil Penerimaan & Cek QC ({cases.length} Kasus)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Dikirim melalui layanan email Google Apps Script resmi WMS Chocochips.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Kepada (To, pisahkan dengan koma)
              </label>
              <input
                type="text"
                required
                value={toText}
                onChange={(e) => setToText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                CC (Opsional, pisahkan dengan koma)
              </label>
              <input
                type="text"
                value={ccText}
                onChange={(e) => setCcText(e.target.value)}
                placeholder="email1@..., email2@..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">Subjek Email</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-slate-700 dark:text-slate-200">Pratinjau Isi Email</span>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400"
              >
                {showPreview ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            </div>
            {showPreview && (
              <div
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 max-h-80 overflow-y-auto"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengirim Email...
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" /> Kirim Email Sekarang
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

// =========================================================================
// 3. QUICK SCAN / RECEIVE & MANUAL ENTRY MODAL
// =========================================================================

interface OnlineReturnQuickScanModalProps {
  defaultCaseType: ReturnCaseType;
  allCases: OnlineReturnCase[];
  productCatalog: ProductItem[];
  busy: boolean;
  onClose: () => void;
  onReceiveExisting: (c: OnlineReturnCase, openQcAfter: boolean) => Promise<void>;
  onCreateManual: (input: {
    case_type: ReturnCaseType;
    marketplace: ReturnMarketplace | string;
    order_no: string;
    return_no?: string;
    return_tracking_no?: string;
    forward_tracking_no?: string;
    return_courier?: string;
    recipient_name?: string;
    recipient_phone?: string;
    return_reason?: string;
    refund_amount?: number;
    items: ReturnExpectedItem[];
    matchedWmsOrder?: OnlineOrder | null;
    markReceivedNow?: boolean;
  }, openQcAfter: boolean) => Promise<void>;
}

export const OnlineReturnQuickScanModal: React.FC<OnlineReturnQuickScanModalProps> = ({
  defaultCaseType,
  allCases,
  productCatalog,
  busy,
  onClose,
  onReceiveExisting,
  onCreateManual,
}) => {
  const [tab, setTab] = useState<'scan' | 'manual'>('scan');
  const [scanQuery, setScanQuery] = useState('');
  const [searchingOrder, setSearchingOrder] = useState(false);
  const [matchedReturn, setMatchedReturn] = useState<OnlineReturnCase | null>(null);
  const [matchedWmsOrders, setMatchedWmsOrders] = useState<OnlineOrder[]>([]);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  // Manual form state
  const [caseType, setCaseType] = useState<ReturnCaseType>(defaultCaseType);
  const [marketplace, setMarketplace] = useState<ReturnMarketplace>('shopee');
  const [orderNo, setOrderNo] = useState('');
  const [returnNo, setReturnNo] = useState('');
  const [returnResi, setReturnResi] = useState('');
  const [courier, setCourier] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [reason, setReason] = useState('');
  const [markReceivedNow, setMarkReceivedNow] = useState(true);
  const [selectedOrderRef, setSelectedOrderRef] = useState<OnlineOrder | null>(null);
  const [skuInput, setSkuInput] = useState('');
  const [manualItems, setManualItems] = useState<ReturnExpectedItem[]>([]);

  useEffect(() => {
    scanRef.current?.focus();
  }, []);

  const handleScanSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = scanQuery.trim();
    if (!q) return;
    const qUpper = q.toUpperCase();
    setMatchedReturn(null);
    setMatchedWmsOrders([]);
    setScanFeedback(null);

    const foundCase = allCases.find(
      (c) =>
        c.return_tracking_no.toUpperCase() === qUpper ||
        c.forward_tracking_no.toUpperCase() === qUpper ||
        c.order_no.toUpperCase() === qUpper ||
        c.return_no.toUpperCase() === qUpper
    );

    if (foundCase) {
      setMatchedReturn(foundCase);
      return;
    }

    setSearchingOrder(true);
    try {
      const orders = await searchOnlineOrdersByTrackingOrOrderNo(q);
      if (orders.length > 0) {
        setMatchedWmsOrders(orders);
      } else {
        setScanFeedback(
          `Resi / No. Pesanan "${q}" belum ditemukan di data Pengembalian maupun Pesanan Online. Gunakan tab "Input Manual" untuk mencatat.`
        );
        setReturnResi(q);
      }
    } finally {
      setSearchingOrder(false);
    }
  };

  const prefillFromWmsOrder = (ord: OnlineOrder) => {
    setSelectedOrderRef(ord);
    setCaseType(defaultCaseType);
    setMarketplace((ord.marketplace as ReturnMarketplace) || 'shopee');
    setOrderNo(ord.order_no);
    setReturnResi(ord.tracking_no || '');
    setCourier(ord.courier_name || '');
    setRecipientName(ord.recipient_name || ord.buyer_username || '');
    setRecipientPhone(ord.recipient_phone || '');
    setReason(
      defaultCaseType === 'failed_delivery'
        ? 'Pengiriman gagal (paket kembali ke gudang)'
        : 'Pengembalian barang dari customer'
    );
    setManualItems(
      (ord.items || [])
        .filter((it) => it.item_type !== 'packaging')
        .map((it) => ({
          sku: it.sku,
          sku_raw: it.sku_raw || it.sku,
          nama_produk: it.nama_produk,
          size: it.size || '-',
          variation_raw: it.variation_raw || '',
          qty_return: it.qty,
          unit_price: Number(it.discounted_price || it.original_price || 0),
          is_master_mapped: it.is_master_mapped,
        }))
    );
    setTab('manual');
  };

  const skuMatches =
    skuInput.trim().length >= 2
      ? productCatalog
          .filter((p) => {
            const q = skuInput.trim().toLowerCase();
            const sku = String(p.k || '').toLowerCase();
            const name = String(p.n || p.p || '').toLowerCase();
            return sku.includes(q) || name.includes(q);
          })
          .slice(0, 6)
      : [];

  const handleAddManualSku = (p: ProductItem) => {
    const rawSku = String(p.k || '').trim();
    const rawName = String(p.n || p.p || rawSku).trim();
    const rawSize = String(p.s || '-').trim();
    const lk = lookupProductBySku(rawSku, productCatalog);
    setManualItems((prev) => [
      ...prev,
      {
        sku: lk.found ? lk.sku : rawSku,
        sku_raw: rawSku,
        nama_produk: lk.found ? lk.nama_produk : rawName,
        size: lk.found ? lk.size || '-' : rawSize,
        variation_raw: '',
        qty_return: 1,
        unit_price: 0,
        is_master_mapped: lk.found,
      },
    ]);
    setSkuInput('');
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                Scan / Terima Paket Masuk & Input Manual
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Scan resi kembali/awal untuk tandai diterima, atau catat manual untuk TikTok, Website, dll.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pt-3 flex gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`px-3 py-1.5 rounded-lg font-bold ${
              tab === 'scan'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Scan Resi / Cari Order
          </button>
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`px-3 py-1.5 rounded-lg font-bold ${
              tab === 'manual'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Input Manual Multi-Marketplace
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {tab === 'scan' ? (
            <>
              <form onSubmit={handleScanSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={scanRef}
                    type="text"
                    value={scanQuery}
                    onChange={(e) => setScanQuery(e.target.value)}
                    placeholder="Scan Resi Pengembalian, Resi Awal, atau No. Pesanan lalu Enter..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingOrder}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  {searchingOrder ? 'Mencari...' : 'Cari'}
                </button>
              </form>

              {matchedReturn && (
                <div className="p-4 rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">
                        {matchedReturn.order_no}{' '}
                        {matchedReturn.return_no ? `(${matchedReturn.return_no})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {matchedReturn.recipient_name || matchedReturn.buyer_username} · Resi:{' '}
                        <span className="font-mono">{matchedReturn.return_tracking_no || matchedReturn.forward_tracking_no}</span>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                      Ditemukan di {matchedReturn.case_type === 'failed_delivery' ? 'Gagal Kirim' : 'Pengembalian'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 dark:text-slate-200">
                    Produk: {matchedReturn.return_items.map((it) => `${it.sku} (×${it.qty_return})`).join(', ')}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReceiveExisting(matchedReturn, false)}
                      className="px-3.5 py-2 rounded-xl border border-emerald-400 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 font-bold"
                    >
                      Tandai Diterima Saja
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReceiveExisting(matchedReturn, true)}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                    >
                      Tandai Diterima & Buka Cek QC
                    </button>
                  </div>
                </div>
              )}

              {matchedWmsOrders.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold text-indigo-700 dark:text-indigo-300">
                    Ditemukan di Data Pesanan WMS (belum tercatat di Pengembalian/Gagal Kirim):
                  </div>
                  {matchedWmsOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          [{RETURN_MARKETPLACE_LABELS[ord.marketplace] || ord.marketplace}] {ord.order_no}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {ord.recipient_name} · Resi: <span className="font-mono">{ord.tracking_no || '-'}</span> ·{' '}
                          {ord.items.length} SKU
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => prefillFromWmsOrder(ord)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold shrink-0"
                      >
                        Catat Paket Masuk
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {scanFeedback && (
                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>{scanFeedback}</span>
                  <button
                    type="button"
                    onClick={() => setTab('manual')}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold shrink-0"
                  >
                    Isi Manual
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Jenis Kasus</label>
                  <select
                    value={caseType}
                    onChange={(e) => setCaseType(e.target.value as ReturnCaseType)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="refund">Pengembalian Dana</option>
                    <option value="failed_delivery">Pengiriman Gagal (RTS)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Channel / Marketplace</label>
                  <select
                    value={marketplace}
                    onChange={(e) => setMarketplace(e.target.value as ReturnMarketplace)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="shopee">Shopee</option>
                    <option value="tiktok">TikTok/Tokopedia</option>
                    <option value="website">Website</option>
                    <option value="woocommerce">WooCommerce</option>
                    <option value="lazada">Lazada</option>
                    <option value="lainnya">Lainnya</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-bold mb-1">No. Pesanan (Wajib)</label>
                  <input
                    type="text"
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="No. Pesanan"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">No. Pengembalian (Opsional)</label>
                  <input
                    type="text"
                    value={returnNo}
                    onChange={(e) => setReturnNo(e.target.value)}
                    placeholder="Auto jika kosong"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">No. Resi Paket Masuk</label>
                  <input
                    type="text"
                    value={returnResi}
                    onChange={(e) => setReturnResi(e.target.value)}
                    placeholder="Resi paket kembali"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Ekspedisi</label>
                  <input
                    type="text"
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    placeholder="JNE / SPX / J&T"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Nama Customer</label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Alasan / Keterangan</label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Kebesaran / Alamat tidak ditemukan / dll."
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Tambah SKU Produk */}
              <div className="space-y-2">
                <label className="block font-bold">Daftar Produk (Dari Master Produk)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={skuInput}
                    onChange={(e) => setSkuInput(e.target.value)}
                    placeholder="Cari SKU atau nama produk untuk ditambahkan..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                {skuMatches.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                    {skuMatches.map((m) => (
                      <button
                        key={m.k}
                        type="button"
                        onClick={() => handleAddManualSku(m)}
                        className="w-full px-3 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate">
                          <b className="font-mono">{m.k}</b> · {String(m.n || m.p || '')}
                        </span>
                        <Plus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {manualItems.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {manualItems.map((it, idx) => (
                      <div key={`${it.sku}-${idx}`} className="p-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-bold">{it.sku}</span> · {it.nama_produk} ({it.size})
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            min={1}
                            value={it.qty_return}
                            onChange={(e) =>
                              setManualItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, qty_return: Math.max(1, Number(e.target.value) || 1) } : x
                                )
                              )
                            }
                            className="w-14 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-center font-mono font-bold"
                          />
                          <button
                            type="button"
                            onClick={() => setManualItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markReceivedNow}
                  onChange={(e) => setMarkReceivedNow(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="font-semibold">Langsung tandai paket diterima fisik di gudang</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy || !orderNo.trim()}
                  onClick={() =>
                    onCreateManual(
                      {
                        case_type: caseType,
                        marketplace,
                        order_no: orderNo,
                        return_no: returnNo,
                        return_tracking_no: returnResi,
                        return_courier: courier,
                        recipient_name: recipientName,
                        recipient_phone: recipientPhone,
                        return_reason: reason,
                        items: manualItems,
                        matchedWmsOrder: selectedOrderRef,
                        markReceivedNow,
                      },
                      false
                    )
                  }
                  className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold disabled:opacity-50"
                >
                  Simpan Saja
                </button>
                <button
                  type="button"
                  disabled={busy || !orderNo.trim()}
                  onClick={() =>
                    onCreateManual(
                      {
                        case_type: caseType,
                        marketplace,
                        order_no: orderNo,
                        return_no: returnNo,
                        return_tracking_no: returnResi,
                        return_courier: courier,
                        recipient_name: recipientName,
                        recipient_phone: recipientPhone,
                        return_reason: reason,
                        items: manualItems,
                        matchedWmsOrder: selectedOrderRef,
                        markReceivedNow: true,
                      },
                      true
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  Simpan & Buka Cek QC
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. SETTINGS & SQL SETUP MODAL
// =========================================================================

interface OnlineReturnSettingsModalProps {
  storageMode: 'table' | 'system_docs';
  actorName: string;
  onClose: () => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const OnlineReturnSettingsModal: React.FC<OnlineReturnSettingsModalProps> = ({
  storageMode,
  actorName,
  onClose,
  onShowToast,
}) => {
  const [settings, setSettings] = useState<OnlineReturnEmailSettings | null>(null);
  const [toText, setToText] = useState('');
  const [ccText, setCcText] = useState('');
  const [fromName, setFromName] = useState('Chocochips - Pusat Resolusi');
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  useEffect(() => {
    fetchOnlineReturnEmailSettings().then((cfg) => {
      setSettings(cfg);
      setToText(cfg.recipient_emails.join(', '));
      setCcText(cfg.cc_emails.join(', '));
      setFromName(cfg.from_name);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const next: OnlineReturnEmailSettings = {
        ...settings,
        recipient_emails: toText
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter((s) => s.includes('@')),
        cc_emails: ccText
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter((s) => s.includes('@')),
        from_name: fromName.trim() || 'Chocochips - Pusat Resolusi',
      };
      await saveOnlineReturnEmailSettings(next, actorName);
      onShowToast('Pengaturan email laporan tersimpan', 'success');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan pengaturan', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SQL_RETURNS_DDL_TEXT);
      onShowToast('SQL Setup Supabase B berhasil disalin', 'success');
    } catch {
      onShowToast('Gagal menyalin SQL ke clipboard', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <form
        onSubmit={handleSave}
        className="w-full sm:max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Pengaturan Email & Database Pengembalian
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <div className="font-bold text-slate-800 dark:text-slate-100">
                  Mode Penyimpanan:{' '}
                  {storageMode === 'table' ? 'Tabel Khusus Supabase B (Optimal)' : 'Penyimpanan Cloud Cadangan'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {storageMode === 'table'
                    ? 'Tabel public.online_returns aktif di Supabase B.'
                    : 'Jalankan SQL DDL di Supabase B agar memakai tabel terindeks berkapasitas besar.'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] shrink-0 flex items-center gap-1"
            >
              <Copy className="w-3 h-3" /> Salin SQL
            </button>
          </div>

          <div>
            <label className="block font-bold mb-1">Email Penerima Default (To, pisahkan koma)</label>
            <input
              type="text"
              value={toText}
              onChange={(e) => setToText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">CC Default (Opsional)</label>
            <input
              type="text"
              value={ccText}
              onChange={(e) => setCcText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Nama Pengirim Email</label>
            <input
              type="text"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="pt-1">
            <button
              type="button"
              disabled={testingEmail}
              onClick={async () => {
                const first = toText.split(',')[0]?.trim();
                if (!first) {
                  onShowToast('Isi minimal 1 email penerima untuk tes', 'warning');
                  return;
                }
                setTestingEmail(true);
                try {
                  const res = await sendTestNotificationEmail(first, fromName);
                  onShowToast(res.message, res.success ? 'success' : 'error');
                } finally {
                  setTestingEmail(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold"
            >
              {testingEmail ? 'Mengirim Tes...' : 'Kirim Email Uji Coba'}
            </button>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </form>
    </div>
  );
};
