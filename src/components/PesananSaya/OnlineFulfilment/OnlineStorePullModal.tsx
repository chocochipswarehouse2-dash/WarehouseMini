import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  PackageX,
  RefreshCw,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import {
  autoAssignOptimalStores,
  extractStorePullLines,
  generateAllStoresPullWording,
  generateStorePullWording,
  StorePullGroup,
  StorePullLine,
  StorePullOrderInput,
  StorePullStockLike,
} from '../../../utils/storePullRequestUtils';

interface OnlineStorePullModalProps {
  isOpen: boolean;
  onClose: () => void;
  channelLabel: string;
  orders: StorePullOrderInput[];
  selectedOrderIds?: Set<string>;
  stockMap: Map<string, StorePullStockLike>;
  productCatalog: ProductItem[];
  storePriority?: string[];
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const OnlineStorePullModal: React.FC<OnlineStorePullModalProps> = ({
  isOpen,
  onClose,
  channelLabel,
  orders,
  selectedOrderIds,
  stockMap,
  productCatalog,
  storePriority = [],
  onShowToast,
}) => {
  const hasSelectedOrders = Boolean(selectedOrderIds && selectedOrderIds.size > 0);
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>(() =>
    hasSelectedOrders ? 'selected' : 'all'
  );
  const [manualOverrides, setManualOverrides] = useState<Record<string, string>>({});
  const [excludedLineKeys, setExcludedLineKeys] = useState<Set<string>>(() => new Set());
  const [activeStoreFilter, setActiveStoreFilter] = useState<string>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setScopeMode(selectedOrderIds && selectedOrderIds.size > 0 ? 'selected' : 'all');
    setActiveStoreFilter('ALL');
    setCopiedKey(null);
  }, [isOpen, selectedOrderIds]);

  const scopedOrders = useMemo(() => {
    if (scopeMode === 'selected' && selectedOrderIds && selectedOrderIds.size > 0) {
      return orders.filter((o) => selectedOrderIds.has(o.id));
    }
    return orders;
  }, [orders, scopeMode, selectedOrderIds]);

  const rawLines = useMemo(
    () => extractStorePullLines(scopedOrders, stockMap, productCatalog, storePriority),
    [scopedOrders, stockMap, productCatalog, storePriority]
  );

  const includedLines = useMemo(
    () => rawLines.filter((l) => !excludedLineKeys.has(l.key)),
    [rawLines, excludedLineKeys]
  );

  // Hitung summary menggunakan seluruh item yang dicentang untuk alokasi & wording,
  // namun tetap tampilkan rawLines agar admin bisa mencentang ulang item yang tidak dicentang.
  const summary = useMemo(
    () => autoAssignOptimalStores(includedLines, storePriority, manualOverrides),
    [includedLines, storePriority, manualOverrides]
  );

  // Map baris teralokasi untuk menampilkan select Store di baris yang dicentang
  const assignedByKey = useMemo(() => {
    const map = new Map<string, StorePullLine>();
    for (const g of summary.groups) {
      for (const item of g.items) map.set(item.key, item);
    }
    return map;
  }, [summary.groups]);

  const visibleGroups = useMemo(() => {
    if (activeStoreFilter === 'ALL') return summary.groups;
    return summary.groups.filter((g) => g.store === activeStoreFilter);
  }, [summary.groups, activeStoreFilter]);

  const excludedPullableLines = useMemo(
    () => rawLines.filter((l) => excludedLineKeys.has(l.key) && !l.isOutOfStockAll),
    [rawLines, excludedLineKeys]
  );

  if (!isOpen) return null;

  const handleToggleInclude = (key: string) => {
    setExcludedLineKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleStoreChange = (lineKey: string, nextStore: string) => {
    setManualOverrides((prev) => ({
      ...prev,
      [lineKey]: nextStore,
    }));
  };

  const handleResetAutoAssign = () => {
    setManualOverrides({});
    setExcludedLineKeys(new Set());
    setActiveStoreFilter('ALL');
    onShowToast?.('Alokasi Store dikelompokkan ulang otomatis ke sesedikit mungkin Store.', 'info');
  };

  const handleCopyGroup = async (group: StorePullGroup) => {
    const text = generateStorePullWording(group, channelLabel);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(group.store);
      setTimeout(() => setCopiedKey((prev) => (prev === group.store ? null : prev)), 2000);
      onShowToast?.(
        `Wording permintaan stok untuk ${group.storeFullName} (${group.store}) disalin.`,
        'success'
      );
    } else {
      onShowToast?.('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const handleCopyAll = async () => {
    const targets = visibleGroups;
    if (targets.length === 0) return;
    const text = generateAllStoresPullWording(targets, channelLabel);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey('__ALL__');
      setTimeout(() => setCopiedKey((prev) => (prev === '__ALL__' ? null : prev)), 2000);
      onShowToast?.(`Semua wording (${targets.length} Store) berhasil disalin.`, 'success');
    } else {
      onShowToast?.('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const hasOverrides = Object.keys(manualOverrides).length > 0 || excludedLineKeys.size > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-pull-modal-title"
    >
      <div className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 flex items-start justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/50">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                <Store className="w-4 h-4" />
              </span>
              <h2
                id="store-pull-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Permintaan Stok Store — {channelLabel}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Otomatis mengumpulkan item dengan stok Gudang 0 menjadi wording siap salin per Store, lengkap dengan No. Pesanan masing-masing item.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Controls */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex flex-col gap-2.5 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {hasSelectedOrders && (
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setScopeMode('selected')}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      scopeMode === 'selected'
                        ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Terpilih ({selectedOrderIds?.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setScopeMode('all')}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      scopeMode === 'all'
                        ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Semua di Tab ({orders.length})
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold tabular-nums">
                  {summary.needsStorePullOrderCount} pesanan tarik Store
                </span>
                <span className="px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold tabular-nums">
                  {summary.groups.length} Store tujuan
                </span>
                {summary.outOfStockLines.length > 0 && (
                  <span className="px-2 py-1 rounded-md bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold tabular-nums">
                    {summary.outOfStockLines.length} item kosong total
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleResetAutoAssign}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 inline-flex items-center gap-1.5"
                title="Kelompokkan ulang semua item agar masuk ke sesedikit mungkin Store"
              >
                {hasOverrides ? <RefreshCw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5 text-indigo-500" />}
                <span>{hasOverrides ? 'Reset & Gabung Otomatis' : 'Otomatis Gabung Store'}</span>
              </button>

              {visibleGroups.length >= 2 && (
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 shadow-sm"
                >
                  {copiedKey === '__ALL__' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Semua Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Semua Store ({visibleGroups.length})</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Store filter pills */}
          {summary.groups.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setActiveStoreFilter('ALL')}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 transition-colors ${
                  activeStoreFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Semua Store ({summary.groups.length})
              </button>
              {summary.groups.map((g) => (
                <button
                  key={g.store}
                  type="button"
                  onClick={() => setActiveStoreFilter(g.store)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                    activeStoreFilter === g.store
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="font-mono">{g.store}</span>
                  <span className="opacity-80 tabular-nums">
                    ({g.totalPcs} pcs · {g.distinctOrders} ord)
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/40">
          {rawLines.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <Store className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Tidak ada item stok Gudang 0 pada cakupan pesanan ini
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Pastikan stok live sudah termuat atau pilih pesanan yang memiliki indikator stok Gudang Kosong [0].
              </p>
            </div>
          ) : (
            <>
              {/* Grouped Stores */}
              {visibleGroups.map((group) => {
                const wording = generateStorePullWording(group, channelLabel);
                const isCopied = copiedKey === group.store;
                return (
                  <div
                    key={group.store}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
                  >
                    {/* Store Card Header */}
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 font-mono text-xs font-bold">
                          {group.store}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {group.storeFullName}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {group.totalPcs} pcs · {group.distinctOrders} pesanan
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyGroup(group)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : visibleGroups.length === 1
                            ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            : 'border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Wording ({group.store})</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Items inside this Store */}
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {group.items.map((item) => {
                        const assigned = assignedByKey.get(item.key) || item;
                        const currentOpt = item.storeOptions.find(
                          (o) => o.store === assigned.selectedStore
                        );
                        const hasTightStock =
                          currentOpt !== undefined && currentOpt.qty < item.qtyNeeded;

                        return (
                          <div
                            key={item.key}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                          >
                            <label className="flex items-start gap-2.5 min-w-0 cursor-pointer flex-1">
                              <input
                                type="checkbox"
                                checked={!excludedLineKeys.has(item.key)}
                                onChange={() => handleToggleInclude(item.key)}
                                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {item.dailySeqNo !== null && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[11px] font-bold">
                                      #{item.dailySeqNo}
                                    </span>
                                  )}
                                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {item.orderNo}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    · {item.recipientName} ({item.courierName})
                                  </span>
                                </div>
                                <div className="text-xs text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold">{item.namaProduk}</span>
                                  {item.size && item.size !== '-' && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                                      Size {item.size}
                                    </span>
                                  )}
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {item.sku}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-mono text-[11px] font-bold">
                                    × {item.qtyNeeded} pcs
                                  </span>
                                </div>
                              </div>
                            </label>

                            <div className="flex items-center gap-2 sm:shrink-0 pl-6 sm:pl-0">
                              <select
                                value={assigned.selectedStore || ''}
                                onChange={(e) => handleStoreChange(item.key, e.target.value)}
                                aria-label={`Pilih Store untuk ${item.sku} pesanan ${item.orderNo}`}
                                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium border bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 ${
                                  hasTightStock
                                    ? 'border-amber-400 dark:border-amber-600'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {item.storeOptions.map((opt) => (
                                  <option key={opt.store} value={opt.store}>
                                    {opt.store} — {opt.storeFullName} (stok {opt.qty})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Ready-to-copy Wording Preview */}
                    <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Pratinjau Wording Siap Kirim
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Setiap item mencantumkan No. Pesanan terkait
                        </span>
                      </div>
                      <pre className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words font-sans bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 select-all">
                        {wording}
                      </pre>
                    </div>
                  </div>
                );
              })}

              {/* Excluded / unchecked items (if any) */}
              {excludedPullableLines.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Item Tidak Disertakan dalam Wording ({excludedPullableLines.length})
                  </div>
                  <div className="space-y-1.5">
                    {excludedPullableLines.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={false}
                          onChange={() => handleToggleInclude(item.key)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <span className="font-mono font-semibold">{item.orderNo}</span>
                        <span>· {item.namaProduk} ({item.size})</span>
                        <span className="font-mono">({item.sku} × {item.qtyNeeded})</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Out of Stock Everywhere (Gudang = 0 AND Semua Store = 0) */}
              {(summary.outOfStockLines.length > 0 || summary.unallocatedLines.length > 0) && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-4">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-xs sm:text-sm mb-2">
                    <PackageX className="w-4 h-4 shrink-0" />
                    <span>
                      Kosong Total di Gudang & Semua Store ({summary.outOfStockLines.length + summary.unallocatedLines.length} item)
                    </span>
                  </div>
                  <p className="text-xs text-rose-700/90 dark:text-rose-300/90 mb-2.5 font-semibold">
                    Item berikut tidak memiliki stok di Gudang maupun seluruh Store. Perlu konfirmasi ke pembeli (ganti SKU / ajukan batal).
                  </p>
                  <div className="space-y-1.5">
                    {[...summary.outOfStockLines, ...summary.unallocatedLines].map((item) => (
                      <div
                        key={item.key}
                        className="px-3 py-2 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900/60 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          {item.dailySeqNo !== null && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white font-mono text-[11px] font-bold">
                              #{item.dailySeqNo}
                            </span>
                          )}
                          <span className="font-mono font-bold text-rose-800 dark:text-rose-200">
                            {item.orderNo}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {item.namaProduk} {item.size && item.size !== '-' ? `(${item.size})` : ''}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {item.sku}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-mono font-bold">
                          × {item.qtyNeeded} pcs · Stok 0
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Menampilkan {rawLines.length} item dengan stok Gudang 0
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
