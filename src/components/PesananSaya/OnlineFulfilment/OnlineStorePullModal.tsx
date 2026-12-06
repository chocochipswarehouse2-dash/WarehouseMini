import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  PackageX,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { ProductItem } from '../../../types';
import {
  autoAssignOptimalStores,
  extractStorePullLines,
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
  onOpenStorePrioritySetup?: () => void;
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
  onOpenStorePrioritySetup,
  onShowToast,
}) => {
  const hasSelectedOrders = Boolean(selectedOrderIds && selectedOrderIds.size > 0);
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>(() =>
    hasSelectedOrders ? 'selected' : 'all'
  );
  const [manualOverrides, setManualOverrides] = useState<Record<string, string>>({});
  const [excludedLineKeys, setExcludedLineKeys] = useState<Set<string>>(() => new Set());
  const [editedWordings, setEditedWordings] = useState<Record<string, string>>({});
  const [activeStoreFilter, setActiveStoreFilter] = useState<string>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setScopeMode(selectedOrderIds && selectedOrderIds.size > 0 ? 'selected' : 'all');
    setActiveStoreFilter('ALL');
    setCopiedKey(null);
    setEditedWordings({});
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

  const summary = useMemo(
    () => autoAssignOptimalStores(includedLines, storePriority, manualOverrides),
    [includedLines, storePriority, manualOverrides]
  );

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

  const clearEditedWordingForStores = (stores: string[]) => {
    setEditedWordings((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      stores.forEach((s) => delete next[s]);
      return next;
    });
  };

  const handleToggleInclude = (key: string) => {
    const currentLine = assignedByKey.get(key);
    setExcludedLineKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    if (currentLine?.selectedStore) clearEditedWordingForStores([currentLine.selectedStore]);
    else setEditedWordings({});
  };

  const handleStoreChange = (lineKey: string, prevStore: string | null, nextStore: string) => {
    setManualOverrides((prev) => ({
      ...prev,
      [lineKey]: nextStore,
    }));
    clearEditedWordingForStores([prevStore || '', nextStore].filter(Boolean));
  };

  const handleResetAutoAssign = () => {
    setManualOverrides({});
    setExcludedLineKeys(new Set());
    setEditedWordings({});
    setActiveStoreFilter('ALL');
    onShowToast?.('Alokasi Store dikelompokkan ulang otomatis mengikuti prioritas Store.', 'info');
  };

  const getActiveWording = (group: StorePullGroup): string => {
    if (editedWordings[group.store] !== undefined) return editedWordings[group.store];
    return generateStorePullWording(group, channelLabel);
  };

  const handleCopyGroup = async (group: StorePullGroup) => {
    const text = getActiveWording(group);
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
    const text = targets
      .map((g) => getActiveWording(g))
      .join('\n\n━━━━━━━━━━━━━━━━━━━━\n\n');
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
  const cleanPriorityList = storePriority
    .map((s) => String(s || '').trim().toUpperCase())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-pull-modal-title"
    >
      <div className="w-full sm:max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden">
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
              Otomatis mengumpulkan item dengan stok Gudang 0 menjadi wording siap salin per Store, mengutamakan Store Prioritas dan mencantumkan No. Pesanan tiap item.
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
              {onOpenStorePrioritySetup && (
                <button
                  type="button"
                  onClick={onOpenStorePrioritySetup}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 inline-flex items-center gap-1.5"
                  title="Atur urutan prioritas Store untuk ambil stok kosong"
                >
                  <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Atur Urutan Store</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleResetAutoAssign}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 inline-flex items-center gap-1.5"
                title="Kelompokkan ulang semua item agar masuk ke sesedikit mungkin Store Prioritas"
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

          {/* Active Priority Sequence & Store Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {cleanPriorityList.length > 0 && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Prioritas aktif:</span>
                <span className="font-mono text-indigo-700 dark:text-indigo-300 font-semibold">
                  {cleanPriorityList.join(' → ')}
                </span>
              </div>
            )}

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
              {visibleGroups.map((group) => {
                const defaultWording = generateStorePullWording(group, channelLabel);
                const activeWording = getActiveWording(group);
                const isEdited = editedWordings[group.store] !== undefined && editedWordings[group.store] !== defaultWording;
                const isCopied = copiedKey === group.store;
                const isGroupPriority = cleanPriorityList.includes(group.store);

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
                        {isGroupPriority && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-semibold">
                            Prioritas
                          </span>
                        )}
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

                    {/* Two-Column Responsive Body: Items Left | Side-by-Side Wording Right */}
                    <div className="grid grid-cols-1 lg:grid-cols-12">
                      {/* Left Column: Items & Store Selector */}
                      <div className="lg:col-span-7 divide-y divide-slate-100 dark:divide-slate-800 lg:max-h-[420px] lg:overflow-y-auto">
                        {group.items.map((item) => {
                          const assigned = assignedByKey.get(item.key) || item;
                          const currentOpt = item.storeOptions.find(
                            (o) => o.store === assigned.selectedStore
                          );
                          const hasTightStock =
                            currentOpt !== undefined && currentOpt.qty < item.qtyNeeded;
                          const priorityOpts = item.storeOptions.filter((o) => o.isPriority);
                          const nonPriorityOpts = item.storeOptions.filter((o) => !o.isPriority);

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
                                  onChange={(e) =>
                                    handleStoreChange(item.key, assigned.selectedStore, e.target.value)
                                  }
                                  aria-label={`Pilih Store untuk ${item.sku} pesanan ${item.orderNo}`}
                                  className={`min-h-[36px] max-w-full sm:max-w-[230px] px-2.5 py-1 rounded-lg text-xs font-medium border bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 ${
                                    hasTightStock
                                      ? 'border-amber-400 dark:border-amber-600'
                                      : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {priorityOpts.length > 0 && nonPriorityOpts.length > 0 ? (
                                    <>
                                      <optgroup label="Store Prioritas">
                                        {priorityOpts.map((opt) => (
                                          <option key={opt.store} value={opt.store}>
                                            {opt.store} — {opt.storeFullName} (stok {opt.qty})
                                          </option>
                                        ))}
                                      </optgroup>
                                      <optgroup label="Store Lain (Luar Prioritas)">
                                        {nonPriorityOpts.map((opt) => (
                                          <option key={opt.store} value={opt.store}>
                                            {opt.store} — {opt.storeFullName} (stok {opt.qty})
                                          </option>
                                        ))}
                                      </optgroup>
                                    </>
                                  ) : (
                                    item.storeOptions.map((opt) => (
                                      <option key={opt.store} value={opt.store}>
                                        {opt.store} — {opt.storeFullName} (stok {opt.qty})
                                      </option>
                                    ))
                                  )}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Right Column: Live Side-by-Side Ready-to-Copy Wording */}
                      <div className="lg:col-span-5 p-3.5 bg-slate-50/80 dark:bg-slate-950/60 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 flex flex-col">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                            Wording Siap Kirim ({group.store})
                          </span>
                          {isEdited && (
                            <button
                              type="button"
                              onClick={() => clearEditedWordingForStores([group.store])}
                              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reset Teks
                            </button>
                          )}
                        </div>
                        <textarea
                          value={activeWording}
                          onChange={(e) =>
                            setEditedWordings((prev) => ({
                              ...prev,
                              [group.store]: e.target.value,
                            }))
                          }
                          rows={10}
                          className="w-full flex-1 min-h-[210px] text-xs leading-relaxed text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                          Teks dapat langsung diedit jika diperlukan sebelum klik <b>Salin Wording</b>.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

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

              {(summary.outOfStockLines.length > 0 || summary.unallocatedLines.length > 0) && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-4">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-xs sm:text-sm mb-2">
                    <PackageX className="w-4 h-4 shrink-0" />
                    <span>
                      Kosong Total di Gudang &amp; Semua Store ({summary.outOfStockLines.length + summary.unallocatedLines.length} item)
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
