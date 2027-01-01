import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2, ArrowRightLeft, TrendingUp, History } from 'lucide-react';
import {
  BalancingRecommendation,
  BalancingSkuHistoryMap,
} from '../../utils/balancingAnalyticsEngine';
import {
  AnalyticsSnapshotMeta,
  fetchBalancingSkuHistory,
} from '../../services/balancingAnalyticsService';

interface BalancingSkuBasisModalProps {
  item: BalancingRecommendation | null;
  snapshotMeta: AnalyticsSnapshotMeta | null;
  showValue?: boolean;
  onClose: () => void;
}

const formatIdr = (v: unknown) => `Rp ${Math.round(Number(v) || 0).toLocaleString('id-ID')}`;

export const BalancingSkuBasisModal: React.FC<BalancingSkuBasisModalProps> = ({
  item,
  snapshotMeta,
  showValue = false,
  onClose,
}) => {
  const [historyMap, setHistoryMap] = useState<BalancingSkuHistoryMap | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);
  const [historyScope, setHistoryScope] = useState<'focused' | 'all'>('focused');

  useEffect(() => {
    setHistoryScope('focused');
  }, [item?.sku, item?.donor_outlet, item?.receiver_outlet]);

  useEffect(() => {
    if (!item || !snapshotMeta) return;
    let active = true;
    setLoadingHist(true);
    fetchBalancingSkuHistory(snapshotMeta, false)
      .then((map) => {
        if (active) setHistoryMap(map);
      })
      .catch(() => {
        if (active) setHistoryMap({});
      })
      .finally(() => {
        if (active) setLoadingHist(false);
      });
    return () => {
      active = false;
    };
  }, [item, snapshotMeta]);

  const hist = (historyMap && item && historyMap[item.sku]) || { t: [], s: [] };

  const focusedTransfers = useMemo(() => {
    if (!item) return [];
    const donor = item.donor_outlet;
    const recv = item.receiver_outlet;
    const includeRecv = Boolean(recv && recv !== 'Warehouse');
    return hist.t.filter((row) => {
      const src = String(row[1] || '');
      const dest = String(row[2] || '');
      if (src === donor || dest === donor) return true;
      if (includeRecv && (src === recv || dest === recv)) return true;
      return false;
    });
  }, [hist.t, item]);

  const focusedSales = useMemo(() => {
    if (!item) return [];
    const donor = item.donor_outlet;
    const recv = item.receiver_outlet;
    const includeRecv = Boolean(recv && recv !== 'Warehouse');
    return hist.s.filter((row) => {
      const out = String(row[1] || '');
      if (out === donor) return true;
      if (includeRecv && out === recv) return true;
      return false;
    });
  }, [hist.s, item]);

  if (!item) return null;

  const basis = item.basis || {};
  const kind = basis.kind || 'balancing';
  const kindLabel =
    kind === 'pull'
      ? 'Tarik ke WH 2 (Buffer)'
      : kind === 'replenish_wh1'
        ? 'Replenish WH 1 (Online)'
        : kind === 'replenish'
          ? 'Supply ke Store'
          : 'Mutasi Antar Toko';

  const formatHubNode = (name: string) => {
    if (name === 'Warehouse') return 'Warehouse (WH 2 · Buffer)';
    if (name === 'Marketplace') return 'Marketplace (WH 1 · Online)';
    return name;
  };

  const displayedTransfers = historyScope === 'focused' ? focusedTransfers : hist.t;
  const displayedSales = historyScope === 'focused' ? focusedSales : hist.s;
  const focusLabel =
    item.receiver_outlet && item.receiver_outlet !== 'Warehouse'
      ? `${item.donor_outlet} / ${item.receiver_outlet}`
      : item.donor_outlet;

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-extrabold uppercase">
                {kindLabel}
              </span>
              <span className="font-mono font-extrabold text-sm text-slate-900 dark:text-white">{item.sku}</span>
              <span className="text-xs font-bold text-slate-500">{item.variant}</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
              {item.product_name}
              {showValue && (
                <>
                  {' '}· <span className="font-mono">{formatIdr(item.price)}</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Route & Reason */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-extrabold text-slate-900 dark:text-white">
              <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
              <span>{formatHubNode(item.donor_outlet)}</span>
              <span className="text-slate-400">→</span>
              <span>{formatHubNode(item.receiver_outlet)}</span>
              <span className="ml-auto px-2 py-0.5 rounded-md bg-indigo-600 text-white font-mono">
                Rekomendasi: {item.quantity} pcs
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{item.reason}</p>
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {basis.donor && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2">
                  <span>Sumber: {formatHubNode(basis.donor.outlet)}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">{basis.donor.cluster}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>Stok Fisik: <b>{basis.donor.static_stock ?? basis.donor.stock ?? 0} pcs</b></div>
                  <div>Dispatched OTW: <b className={(basis.donor.dispatched_in || 0) > 0 ? 'text-indigo-600' : ''}>{basis.donor.dispatched_in || 0} pcs</b></div>
                  <div>Stok Efektif: <b>{basis.donor.effective_stock ?? basis.donor.stock ?? 0} pcs</b></div>
                  {basis.donor.target_stock != null && <div>Target 21 Hr: <b>{basis.donor.target_stock} pcs</b></div>}
                  {basis.donor.sales_30 != null && <div>Jual 30 Hr: <b>{basis.donor.sales_30} pcs</b></div>}
                  {basis.donor.sales_total != null && <div>Jual 12 Bln: <b>{basis.donor.sales_total} pcs</b></div>}
                  {basis.donor.days_since_movement != null && (
                    <div>
                      Umur Rak:{' '}
                      <b>
                        {basis.donor.age_estimated
                          ? `${basis.donor.age_capped_by_release ? '≤' : '>'} ${basis.donor.days_since_movement}`
                          : basis.donor.days_since_movement}{' '}hari
                      </b>
                    </div>
                  )}
                  {basis.donor.doi != null && <div>DOI: <b>{basis.donor.doi >= 999 ? '∞' : `${basis.donor.doi} hr`}</b></div>}
                </div>
                {(basis.donor.age_basis_text || basis.donor.last_inbound || basis.donor.last_sale) && (
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[10.5px] text-slate-500 space-y-0.5">
                    {basis.donor.age_estimated ? (
                      <div>
                        Dasar umur: <span className="font-semibold text-amber-700 dark:text-amber-400">{basis.donor.age_basis_text}</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>Masuk terakhir: <b className="font-mono text-slate-700 dark:text-slate-300">{basis.donor.last_inbound || '-'}</b></span>
                        <span>Jual terakhir: <b className="font-mono text-slate-700 dark:text-slate-300">{basis.donor.last_sale || '-'}</b></span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {basis.receiver && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2">
                  <span>Tujuan: {formatHubNode(basis.receiver.outlet)}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">{basis.receiver.cluster}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>Stok Fisik: <b>{basis.receiver.static_stock ?? basis.receiver.stock ?? 0} pcs</b></div>
                  <div>Dispatched OTW: <b className={(basis.receiver.dispatched_in || 0) > 0 ? 'text-indigo-600' : ''}>+{basis.receiver.dispatched_in || 0} pcs</b></div>
                  <div>Stok Efektif: <b>{basis.receiver.effective_stock ?? basis.receiver.stock ?? 0} pcs</b></div>
                  <div>Target 21 Hr: <b>{basis.receiver.target_stock ?? 0} pcs</b></div>
                  <div>Jual 30 Hr: <b>{basis.receiver.sales_30 ?? 0} pcs</b></div>
                  <div>Kekurangan: <b className="text-rose-600">+{Math.max(0, basis.receiver.net_need ?? 0)} pcs</b></div>
                  <div>Velocity/Hr: <b>{basis.receiver.daily_velocity ?? 0} pcs</b></div>
                  <div>Last Sale: <b>{basis.receiver.last_sale || '-'}</b></div>
                </div>
              </div>
            )}

            {(basis.wh1 || basis.wh2 || basis.online) && (() => {
              const wh1 = basis.wh1 || basis.online;
              const wh2 = basis.wh2;
              return (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 sm:col-span-2">
                  <div className="font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <span>Status Dual-Warehouse (WH 1 Online &amp; WH 2 Buffer)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    {wh1 && (
                      <div className="p-2.5 rounded-lg bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 space-y-1">
                        <div className="font-bold text-sky-800 dark:text-sky-300">WH 1 · Marketplace (Stok Online)</div>
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                          <div>Fisik: <b>{wh1.static_stock ?? wh1.marketplace_stock ?? wh1.stock ?? 0} pcs</b></div>
                          <div>OTW: <b>+{wh1.dispatched_in || 0} pcs</b></div>
                          <div>Efektif: <b>{wh1.effective_stock ?? wh1.stock ?? 0} pcs</b></div>
                          <div>Target 21 Hr: <b>{wh1.target_stock ?? 0} pcs</b></div>
                          <div>Jual 30/60 Hr: <b>{wh1.sales_30 ?? 0} / {wh1.sales_60 ?? 0}</b></div>
                          <div>DOI: <b>{wh1.doi >= 999 ? '∞' : `${wh1.doi} hr`}</b></div>
                        </div>
                      </div>
                    )}
                    {wh2 && (
                      <div className="p-2.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 space-y-1">
                        <div className="font-bold text-indigo-800 dark:text-indigo-300">WH 2 · Warehouse (Stok Buffer)</div>
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                          <div>Fisik Ready: <b>{wh2.static_stock ?? wh2.stock ?? 0} pcs</b></div>
                          <div>OTW Masuk: <b>+{wh2.dispatched_in || 0} pcs</b></div>
                          <div>Efektif: <b>{wh2.effective_stock ?? wh2.stock ?? 0} pcs</b></div>
                          <div>Last Inbound: <b>{wh2.last_inbound || '-'}</b></div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Lazy-Loaded Transfer & Sales Timeline */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <History className="w-4 h-4 text-slate-500" />
                <span>Riwayat Mutasi &amp; Penjualan SKU (12 Bln Terakhir)</span>
                {loadingHist && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 ml-1" />}
              </div>
              <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setHistoryScope('focused')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    historyScope === 'focused'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Fokus Outlet Terkait
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryScope('all')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    historyScope === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Semua Outlet ({hist.t.length + hist.s.length})
                </button>
              </div>
            </div>

            {!loadingHist && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 font-bold border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span>
                      Riwayat Transfer ({displayedTransfers.length}
                      {historyScope === 'focused' && hist.t.length !== displayedTransfers.length ? ` dari ${hist.t.length}` : ''})
                    </span>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedTransfers.length === 0 ? (
                      <div className="p-3 text-center text-slate-500 space-y-1.5">
                        <div>
                          {historyScope === 'focused'
                            ? `Tidak ada riwayat transfer untuk ${focusLabel} dalam 12 bulan terakhir.`
                            : 'Tidak ada riwayat transfer.'}
                        </div>
                        {historyScope === 'focused' && hist.t.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setHistoryScope('all')}
                            className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                          >
                            Lihat semua outlet ({hist.t.length})
                          </button>
                        )}
                      </div>
                    ) : (
                      displayedTransfers.slice(0, 40).map((row, idx) => {
                        const src = String(row[1] || '');
                        const dest = String(row[2] || '');
                        const isDonorIn = dest === item.donor_outlet;
                        const isDonorOut = src === item.donor_outlet;
                        const isRecvRelated = item.receiver_outlet !== 'Warehouse' && (src === item.receiver_outlet || dest === item.receiver_outlet);
                        return (
                          <div key={idx} className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono font-bold">{row[0]}</span>
                                {isDonorIn && (
                                  <span className="px-1 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                                    Masuk Sumber
                                  </span>
                                )}
                                {isDonorOut && (
                                  <span className="px-1 py-0.2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[9px] font-bold">
                                    Keluar Sumber
                                  </span>
                                )}
                                {!isDonorIn && !isDonorOut && isRecvRelated && (
                                  <span className="px-1 py-0.2 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[9px] font-bold">
                                    Tujuan
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-600 dark:text-slate-300 truncate">
                                {src} → {dest}
                              </div>
                              <div className="text-[10px] text-slate-400">{row[4]} · {row[5]}</div>
                            </div>
                            <span className="font-mono font-bold shrink-0">{row[3]} pcs</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 font-bold border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span>
                      Riwayat Penjualan ({displayedSales.length}
                      {historyScope === 'focused' && hist.s.length !== displayedSales.length ? ` dari ${hist.s.length}` : ''})
                    </span>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedSales.length === 0 ? (
                      <div className="p-3 text-center text-slate-500 space-y-1.5">
                        <div>
                          {historyScope === 'focused'
                            ? `Tidak ada penjualan di ${focusLabel} dalam 12 bulan terakhir.`
                            : 'Tidak ada riwayat penjualan.'}
                        </div>
                        {historyScope === 'focused' && hist.s.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setHistoryScope('all')}
                            className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                          >
                            Lihat semua outlet ({hist.s.length})
                          </button>
                        )}
                      </div>
                    ) : (
                      displayedSales.slice(0, 50).map((row, idx) => {
                        const out = String(row[1] || '');
                        const isDonor = out === item.donor_outlet;
                        const isRecv = item.receiver_outlet !== 'Warehouse' && out === item.receiver_outlet;
                        return (
                          <div key={idx} className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono font-bold mr-1.5">{row[0]}</span>
                              <span className="text-slate-600 dark:text-slate-300 truncate">{out}</span>
                              {historyScope === 'all' && isDonor && (
                                <span className="ml-1.5 px-1 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                                  Sumber
                                </span>
                              )}
                              {historyScope === 'all' && !isDonor && isRecv && (
                                <span className="ml-1.5 px-1 py-0.2 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[9px] font-bold">
                                  Tujuan
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {row[2]} pcs
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-xs cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
