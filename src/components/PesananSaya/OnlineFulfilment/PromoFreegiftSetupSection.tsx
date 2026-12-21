import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Gift,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pencil,
  Check,
  X,
  Search,
  AlertCircle,
  ClipboardPaste,
  Upload,
} from 'lucide-react';
import type { ProductItem } from '../../../types';
import type {
  PromoFreegiftChannel,
  PromoFreegiftRule,
} from '../../../services/onlineFulfilmentService';
import { lookupProductBySku } from '../../../utils/productLookup';
import {
  formatPromoIdr,
  getPromoScheduleStatus,
  getTodayWibYmd,
  parsePromoSkuSpreadsheetBuffer,
  parsePromoSkuTokenList,
  resolveBulkPromoTokens,
} from '../../../utils/promoFreegiftUtils';

export interface PromoFlushResult {
  ok: boolean;
  nextRules?: PromoFreegiftRule[];
}

interface PromoFreegiftSetupSectionProps {
  rules: PromoFreegiftRule[];
  productCatalog: ProductItem[];
  onChange: (nextRules: PromoFreegiftRule[]) => void;
  onShowToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  flushPendingRef?: React.MutableRefObject<(() => PromoFlushResult) | null>;
}

interface CatalogSearchMatch {
  sku: string;
  name: string;
  size: string;
}

const createEmptyDraft = (): PromoFreegiftRule => {
  const today = getTodayWibYmd();
  return {
    id: `promo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    enabled: true,
    channels: ['website', 'woocommerce'],
    startDate: today,
    endDate: today,
    minPurchaseAmount: 1200000,
    isMultiple: true,
    applyToAllProducts: false,
    eligibleSkus: [],
    giftSkus: [],
  };
};

function useDebouncedValue(value: string, delayMs = 150): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

function searchCatalogMatches(
  catalog: ProductItem[],
  query: string,
  limit = 12
): { items: CatalogSearchMatch[]; nameGroups: Array<{ name: string; skus: string[] }> } {
  const q = query.trim().toLowerCase();
  if (q.length < 2 || catalog.length === 0) {
    return { items: [], nameGroups: [] };
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const items: CatalogSearchMatch[] = [];
  const byName = new Map<string, string[]>();

  for (let i = 0; i < catalog.length; i++) {
    const row = catalog[i];
    if (!row) continue;
    const sku = String(row.k || '').trim().toUpperCase();
    const name = String(row.p || '').trim();
    const size = String(row.s || '-').trim();
    if (!sku || !name) continue;
    const skuLower = sku.toLowerCase();
    const nameLower = name.toLowerCase();
    const allMatch = tokens.every((tk) => skuLower.includes(tk) || nameLower.includes(tk));
    if (!allMatch) continue;

    if (items.length < limit) {
      items.push({ sku, name, size });
    }
    const groupKey = name;
    const list = byName.get(groupKey);
    if (list) {
      if (list.length < 30 && !list.includes(sku)) list.push(sku);
    } else if (byName.size < 4) {
      byName.set(groupKey, [sku]);
    }
    if (items.length >= limit && byName.size >= 4) {
      // Hentikan scan setelah cukup hasil agar anti-lag pada 28rb SKU
      break;
    }
  }

  const nameGroups = Array.from(byName.entries())
    .filter(([, skus]) => skus.length > 1)
    .map(([name, skus]) => ({ name, skus }));

  return { items, nameGroups };
}

export const PromoFreegiftSetupSection: React.FC<PromoFreegiftSetupSectionProps> = ({
  rules,
  productCatalog,
  onChange,
  onShowToast,
  flushPendingRef,
}) => {
  const [editingRule, setEditingRule] = useState<PromoFreegiftRule | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);

  const [eligibleQuery, setEligibleQuery] = useState('');
  const [giftQuery, setGiftQuery] = useState('');
  const [showBulkEligible, setShowBulkEligible] = useState(false);
  const [bulkEligibleText, setBulkEligibleText] = useState('');
  const [showBulkGift, setShowBulkGift] = useState(false);
  const [bulkGiftText, setBulkGiftText] = useState('');
  const eligibleFileRef = useRef<HTMLInputElement>(null);
  const giftFileRef = useRef<HTMLInputElement>(null);
  const debouncedEligibleQ = useDebouncedValue(eligibleQuery, 150);
  const debouncedGiftQ = useDebouncedValue(giftQuery, 150);

  const eligibleMatches = useMemo(
    () => (editingRule ? searchCatalogMatches(productCatalog, debouncedEligibleQ, 12) : { items: [], nameGroups: [] }),
    [editingRule, productCatalog, debouncedEligibleQ]
  );

  const giftMatches = useMemo(
    () => (editingRule ? searchCatalogMatches(productCatalog, debouncedGiftQ, 12) : { items: [], nameGroups: [] }),
    [editingRule, productCatalog, debouncedGiftQ]
  );

  const startCreate = () => {
    setIsCreatingNew(true);
    setEditingRule(createEmptyDraft());
    setEligibleQuery('');
    setGiftQuery('');
  };

  const startEdit = (rule: PromoFreegiftRule) => {
    setIsCreatingNew(false);
    setEditingRule({
      ...rule,
      channels: [...rule.channels],
      eligibleSkus: [...rule.eligibleSkus],
      giftSkus: [...rule.giftSkus],
    });
    setEligibleQuery('');
    setGiftQuery('');
  };

  const cancelEdit = () => {
    setEditingRule(null);
    setIsCreatingNew(false);
    setEligibleQuery('');
    setGiftQuery('');
    setShowBulkEligible(false);
    setBulkEligibleText('');
    setShowBulkGift(false);
    setBulkGiftText('');
  };

  const toggleRuleEnabled = (id: string) => {
    onChange(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const deleteRule = (id: string) => {
    onChange(rules.filter((r) => r.id !== id));
    if (editingRule?.id === id) cancelEdit();
  };

  const toggleChannel = (ch: PromoFreegiftChannel) => {
    if (!editingRule) return;
    const has = editingRule.channels.includes(ch);
    const next = has
      ? editingRule.channels.filter((c) => c !== ch)
      : [...editingRule.channels, ch];
    if (next.length === 0) {
      onShowToast('Pilih minimal 1 kanal (Website atau WooCommerce).', 'warning');
      return;
    }
    setEditingRule({ ...editingRule, channels: next });
  };

  const addEligibleTokens = (rawTokens: string[]) => {
    if (!editingRule || rawTokens.length === 0) return;
    const set = new Set(editingRule.eligibleSkus);
    let added = 0;
    for (const tk of rawTokens) {
      const clean = tk.trim().toUpperCase();
      if (!clean || set.has(clean)) continue;
      set.add(clean);
      added++;
    }
    if (added > 0) {
      setEditingRule({ ...editingRule, eligibleSkus: Array.from(set) });
      setEligibleQuery('');
    }
  };

  const addGiftTokens = (rawTokens: string[]) => {
    if (!editingRule || rawTokens.length === 0) return;
    const set = new Set(editingRule.giftSkus);
    let added = 0;
    for (const tk of rawTokens) {
      const clean = tk.trim().toUpperCase();
      if (!clean || set.has(clean)) continue;
      set.add(clean);
      added++;
    }
    if (added > 0) {
      setEditingRule({ ...editingRule, giftSkus: Array.from(set) });
      setGiftQuery('');
    }
  };

  const applyBulkTokens = (target: 'eligible' | 'gift', rawTokens: string[], sourceLabel: string) => {
    if (!editingRule) return;
    if (rawTokens.length === 0) {
      onShowToast(`Tidak ada SKU atau nama produk yang terbaca dari ${sourceLabel}.`, 'warning');
      return;
    }
    const resolved = resolveBulkPromoTokens(rawTokens, productCatalog);
    const currentList = target === 'eligible' ? editingRule.eligibleSkus : editingRule.giftSkus;
    const set = new Set(currentList);
    let addedCount = 0;
    for (const sku of resolved.skus) {
      if (!set.has(sku)) {
        set.add(sku);
        addedCount++;
      }
    }
    if (addedCount > 0) {
      const nextList = Array.from(set);
      setEditingRule(
        target === 'eligible'
          ? { ...editingRule, eligibleSkus: nextList }
          : { ...editingRule, giftSkus: nextList }
      );
    }

    const parts: string[] = [`${addedCount} SKU ditambahkan`];
    if (resolved.expandedNameCount > 0) {
      parts.push(`${resolved.expandedNameCount} nama produk diperluas ke semua size`);
    }
    if (resolved.unmappedTokens.length > 0) {
      parts.push(`${resolved.unmappedTokens.length} belum ada di Master Produk`);
    }
    const dupCount = resolved.skus.length - addedCount;
    if (dupCount > 0) {
      parts.push(`${dupCount} sudah ada (dilewati)`);
    }
    onShowToast(
      `${sourceLabel}: ${parts.join(' · ')}.`,
      resolved.unmappedTokens.length > 0 ? 'warning' : addedCount > 0 ? 'success' : 'info'
    );
  };

  const handleBulkPasteInput = (
    target: 'eligible' | 'gift',
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    const text = e.clipboardData?.getData('text') || '';
    if (!text || (!/[\r\n\t]/.test(text) && !text.includes(','))) return;
    e.preventDefault();
    const tokens = parsePromoSkuTokenList(text);
    applyBulkTokens(target, tokens, 'Tempel Massal');
  };

  const handleImportCsvFile = async (
    target: 'eligible' | 'gift',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parsePromoSkuSpreadsheetBuffer(buf, file.name);
      applyBulkTokens(
        target,
        parsed.tokens,
        `Impor ${file.name} (${parsed.detectedColumn})`
      );
    } catch (err: any) {
      onShowToast(err?.message || `Gagal membaca file ${file.name}`, 'error');
    }
  };

  const moveGiftSku = (idx: number, dir: -1 | 1) => {
    if (!editingRule) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= editingRule.giftSkus.length) return;
    const arr = [...editingRule.giftSkus];
    const [picked] = arr.splice(idx, 1);
    arr.splice(nextIdx, 0, picked);
    setEditingRule({ ...editingRule, giftSkus: arr });
  };

  const validateAndBuildDraft = (): { ok: true; rule: PromoFreegiftRule } | { ok: false } => {
    if (!editingRule) return { ok: false };
    const name = editingRule.name.trim();
    if (!name) {
      onShowToast('Nama promo wajib diisi.', 'warning');
      return { ok: false };
    }
    if (editingRule.channels.length === 0) {
      onShowToast('Pilih minimal 1 kanal berlaku.', 'warning');
      return { ok: false };
    }
    if (!editingRule.startDate || !editingRule.endDate) {
      onShowToast('Tanggal mulai dan berakhir promo wajib diisi.', 'warning');
      return { ok: false };
    }
    if (editingRule.startDate > editingRule.endDate) {
      onShowToast('Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.', 'warning');
      return { ok: false };
    }
    if (!(editingRule.minPurchaseAmount > 0)) {
      onShowToast('Minimal pembelian harus lebih dari Rp0.', 'warning');
      return { ok: false };
    }
    if (!editingRule.applyToAllProducts && editingRule.eligibleSkus.length === 0) {
      onShowToast(
        'Pilih opsi "Semua Produk" atau tambahkan minimal 1 SKU/produk syarat pembelian.',
        'warning'
      );
      return { ok: false };
    }
    if (editingRule.giftSkus.length === 0) {
      onShowToast('Tambahkan minimal 1 SKU freegift.', 'warning');
      return { ok: false };
    }
    return {
      ok: true,
      rule: {
        ...editingRule,
        name,
        applyToAllProducts: Boolean(editingRule.applyToAllProducts),
      },
    };
  };

  const commitDraftToRules = (cleaned: PromoFreegiftRule): PromoFreegiftRule[] => {
    return isCreatingNew
      ? [cleaned, ...rules]
      : rules.map((r) => (r.id === cleaned.id ? cleaned : r));
  };

  useEffect(() => {
    if (!flushPendingRef) return;
    flushPendingRef.current = () => {
      if (!editingRule) return { ok: true, nextRules: rules };
      const res = validateAndBuildDraft();
      if (!res.ok) return { ok: false };
      const nextRules = commitDraftToRules(res.rule);
      onChange(nextRules);
      cancelEdit();
      return { ok: true, nextRules };
    };
    return () => {
      flushPendingRef.current = null;
    };
  });

  const saveRuleDraft = () => {
    const res = validateAndBuildDraft();
    if (!res.ok) return;
    const nextRules = commitDraftToRules(res.rule);
    onChange(nextRules);
    onShowToast(
      isCreatingNew
        ? `Promo "${res.rule.name}" ditambahkan. Klik Simpan Pengaturan agar tersimpan ke Supabase.`
        : `Promo "${res.rule.name}" diperbarui. Klik Simpan Pengaturan agar tersimpan ke Supabase.`,
      'info'
    );
    cancelEdit();
  };

  const todayYmd = getTodayWibYmd();

  const statusMeta = (status: ReturnType<typeof getPromoScheduleStatus>) => {
    if (status === 'active') {
      return {
        label: 'Aktif',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    }
    if (status === 'upcoming') {
      return {
        label: 'Akan Datang',
        cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      };
    }
    if (status === 'ended') {
      return {
        label: 'Berakhir',
        cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
      };
    }
    return {
      label: 'Nonaktif',
      cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div>
          <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Gift className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            Promo Freegift (Khusus Website &amp; WooCommerce)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Saat impor pesanan baru, sistem menghitung subtotal <b>produk syarat saja</b> (sebelum ongkir) dalam rentang tanggal promo, lalu membaca stok gudang aktif (Warehouse, Koli, Blok F) dikurangi reservasi picking berjalan untuk memilih <b>1 SKU freegift tersedia</b> dari urutan teratas. Item freegift otomatis ikut Tugas Picking &amp; wajib scan packing.
          </p>
        </div>
        {!editingRule && (
          <button
            type="button"
            onClick={startCreate}
            className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Promo
          </button>
        )}
      </div>

      {/* Form Tambah / Edit Promo */}
      {editingRule && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/30 dark:bg-indigo-950/20 p-3.5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900 dark:text-white min-w-0">
              {isCreatingNew ? 'Promo Freegift Baru' : `Edit Promo: ${editingRule.name || '-'}`}
            </div>
            <button
              type="button"
              onClick={cancelEdit}
              aria-label="Batal edit promo"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Promo
              </label>
              <input
                type="text"
                value={editingRule.name}
                onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                placeholder="Mis. Freegift Akhir Tahun"
                className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kanal Berlaku
              </label>
              <div className="flex items-center gap-3 py-1.5">
                {([
                  { id: 'website' as const, label: 'Website' },
                  { id: 'woocommerce' as const, label: 'WooCommerce' },
                ]).map((ch) => (
                  <label
                    key={ch.id}
                    className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <input
                      type="checkbox"
                      checked={editingRule.channels.includes(ch.id)}
                      onChange={() => toggleChannel(ch.id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    {ch.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tanggal Mulai (WIB)
              </label>
              <input
                type="date"
                value={editingRule.startDate}
                onChange={(e) => setEditingRule({ ...editingRule, startDate: e.target.value })}
                className="w-full py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tanggal Berakhir (WIB)
              </label>
              <input
                type="date"
                value={editingRule.endDate}
                onChange={(e) => setEditingRule({ ...editingRule, endDate: e.target.value })}
                className="w-full py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Minimal Beli Produk Syarat ({formatPromoIdr(editingRule.minPurchaseAmount)})
              </label>
              <input
                type="number"
                min={1}
                step={50000}
                value={editingRule.minPurchaseAmount}
                onChange={(e) =>
                  setEditingRule({
                    ...editingRule,
                    minPurchaseAmount: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
          </div>

          {editingRule.startDate &&
            editingRule.endDate &&
            editingRule.startDate > editingRule.endDate && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.
              </div>
            )}

          <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 cursor-pointer">
            <input
              type="checkbox"
              checked={editingRule.isMultiple}
              onChange={(e) => setEditingRule({ ...editingRule, isMultiple: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Berlaku kelipatan{' '}
              <span className="font-normal text-slate-500 dark:text-slate-400">
                (contoh: pembelian {formatPromoIdr(editingRule.minPurchaseAmount * 2)} mendapat 2× freegift)
              </span>
            </span>
          </label>

          {/* Cakupan Produk Syarat Pembelian */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
            <div>
              <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                Cakupan Produk Syarat Pembelian
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    !editingRule.applyToAllProducts
                      ? 'border-indigo-400 bg-indigo-50/70 dark:border-indigo-600 dark:bg-indigo-950/40'
                      : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name={`promo-scope-${editingRule.id}`}
                    checked={!editingRule.applyToAllProducts}
                    onChange={() =>
                      setEditingRule({ ...editingRule, applyToAllProducts: false })
                    }
                    className="mt-0.5 text-indigo-600"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                      Produk Tertentu Saja
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      Hanya subtotal SKU/produk di daftar bawah yang dihitung.
                    </div>
                  </div>
                </label>
                <label
                  className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    editingRule.applyToAllProducts
                      ? 'border-indigo-400 bg-indigo-50/70 dark:border-indigo-600 dark:bg-indigo-950/40'
                      : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name={`promo-scope-${editingRule.id}`}
                    checked={Boolean(editingRule.applyToAllProducts)}
                    onChange={() =>
                      setEditingRule({ ...editingRule, applyToAllProducts: true })
                    }
                    className="mt-0.5 text-indigo-600"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                      Semua Produk
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      Pembelian produk apa pun minimal {formatPromoIdr(editingRule.minPurchaseAmount)} (sebelum ongkir) dapat freegift.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {editingRule.applyToAllProducts ? (
              <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30 text-[11px] text-emerald-800 dark:text-emerald-200">
                Promo ini berlaku untuk <b>semua produk jual</b> (sebelum ongkir) — tidak perlu mengisi daftar SKU syarat.
              </div>
            ) : (
            <div className="space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  Daftar Produk / SKU Syarat Pembelian ({editingRule.eligibleSkus.length})
                </label>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Cari produk, tempel daftar dari Excel/WA, atau impor CSV/Excel. Hanya subtotal daftar ini yang dihitung.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBulkEligible((v) => !v)}
                  className="py-1 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  Copas Massal
                </button>
                <button
                  type="button"
                  onClick={() => eligibleFileRef.current?.click()}
                  className="py-1 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Impor CSV
                </button>
                <input
                  ref={eligibleFileRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.txt,.tsv"
                  className="hidden"
                  onChange={(e) => void handleImportCsvFile('eligible', e)}
                />
                {editingRule.eligibleSkus.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setEditingRule({ ...editingRule, eligibleSkus: [] })}
                    className="py-1 px-2 rounded-md text-[10.5px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    Hapus Semua
                  </button>
                )}
              </div>
            </div>
            {showBulkEligible && (
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2">
                <textarea
                  rows={4}
                  value={bulkEligibleText}
                  onChange={(e) => setBulkEligibleText(e.target.value)}
                  placeholder={'Tempel SKU atau Nama Produk (1 per baris, koma, atau kolom Excel):\nCF26LTN65BUC\nCF26LTN65BUD\nAnmei Top'}
                  className="w-full py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-[11px] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Terbaca: <b>{parsePromoSkuTokenList(bulkEligibleText).length}</b> baris unik (nama produk otomatis diperluas ke semua size).
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBulkEligible(false);
                        setBulkEligibleText('');
                      }}
                      className="py-1 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Tutup
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyBulkTokens(
                          'eligible',
                          parsePromoSkuTokenList(bulkEligibleText),
                          'Copas Massal Syarat'
                        );
                        setBulkEligibleText('');
                        setShowBulkEligible(false);
                      }}
                      className="py-1 px-2.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold cursor-pointer"
                    >
                      Tambahkan
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eligibleQuery}
                  onChange={(e) => setEligibleQuery(e.target.value)}
                  onPaste={(e) => handleBulkPasteInput('eligible', e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addEligibleTokens(parsePromoSkuTokenList(eligibleQuery));
                    }
                  }}
                  placeholder="Cari nama produk atau ketik/paste SKU syarat..."
                  className="w-full py-2 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <button
                type="button"
                onClick={() => addEligibleTokens(parsePromoSkuTokenList(eligibleQuery))}
                className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>

            {(eligibleMatches.nameGroups.length > 0 || eligibleMatches.items.length > 0) && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto">
                {eligibleMatches.nameGroups.map((grp) => (
                  <button
                    key={`grp-${grp.name}`}
                    type="button"
                    onClick={() => addEligibleTokens(grp.skus)}
                    className="w-full px-3 py-2 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                      {grp.name}
                    </span>
                    <span className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                      + Semua Size ({grp.skus.length} SKU)
                    </span>
                  </button>
                ))}
                {eligibleMatches.items.map((m) => (
                  <button
                    key={`el-${m.sku}`}
                    type="button"
                    onClick={() => addEligibleTokens([m.sku])}
                    className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{m.sku}</span>
                      <span className="text-slate-500 dark:text-slate-400"> · {m.name}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                      {m.size}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {editingRule.eligibleSkus.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pt-0.5">
                {editingRule.eligibleSkus.map((tok) => {
                  const isName = tok.startsWith('NAME:');
                  const look = isName ? null : lookupProductBySku(tok, productCatalog);
                  return (
                    <span
                      key={tok}
                      title={look?.found ? `${look.nama_produk} (${look.size})` : tok}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px]"
                    >
                      <span className="font-mono font-semibold">{isName ? tok.slice(5) : tok}</span>
                      {look?.found && (
                        <span className="text-slate-400 max-w-[110px] truncate">
                          {look.nama_produk} {look.size !== '-' ? `(${look.size})` : ''}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditingRule({
                            ...editingRule,
                            eligibleSkus: editingRule.eligibleSkus.filter((s) => s !== tok),
                          })
                        }
                        aria-label={`Hapus ${tok}`}
                        className="hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            </div>
            )}
          </div>

          {/* List SKU Freegift (Urutan Prioritas) */}
          <div className="space-y-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  Daftar SKU Freegift — Urutan Prioritas ({editingRule.giftSkus.length})
                </label>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Sistem memilih 1 SKU dari urutan teratas yang stok fisiknya masih tersedia (ikut Tugas Picking &amp; wajib scan packing).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBulkGift((v) => !v)}
                  className="py-1 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  Copas Massal
                </button>
                <button
                  type="button"
                  onClick={() => giftFileRef.current?.click()}
                  className="py-1 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Impor CSV
                </button>
                <input
                  ref={giftFileRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.txt,.tsv"
                  className="hidden"
                  onChange={(e) => void handleImportCsvFile('gift', e)}
                />
                {editingRule.giftSkus.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setEditingRule({ ...editingRule, giftSkus: [] })}
                    className="py-1 px-2 rounded-md text-[10.5px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    Hapus Semua
                  </button>
                )}
              </div>
            </div>
            {showBulkGift && (
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2">
                <textarea
                  rows={4}
                  value={bulkGiftText}
                  onChange={(e) => setBulkGiftText(e.target.value)}
                  placeholder={'Tempel SKU Freegift sesuai urutan prioritas (#1 paling atas):\nGF-01\nGF-02\nGF-03'}
                  className="w-full py-2 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-[11px] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Terbaca: <b>{parsePromoSkuTokenList(bulkGiftText).length}</b> baris unik (urutan dipertahankan).
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBulkGift(false);
                        setBulkGiftText('');
                      }}
                      className="py-1 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Tutup
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyBulkTokens(
                          'gift',
                          parsePromoSkuTokenList(bulkGiftText),
                          'Copas Massal Freegift'
                        );
                        setBulkGiftText('');
                        setShowBulkGift(false);
                      }}
                      className="py-1 px-2.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold cursor-pointer"
                    >
                      Tambahkan
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={giftQuery}
                  onChange={(e) => setGiftQuery(e.target.value)}
                  onPaste={(e) => handleBulkPasteInput('gift', e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addGiftTokens(parsePromoSkuTokenList(giftQuery));
                    }
                  }}
                  placeholder="Cari nama produk atau ketik/paste SKU freegift..."
                  className="w-full py-2 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
              </div>
              <button
                type="button"
                onClick={() => addGiftTokens(parsePromoSkuTokenList(giftQuery))}
                className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>

            {giftMatches.items.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
                {giftMatches.items.map((m) => (
                  <button
                    key={`gf-${m.sku}`}
                    type="button"
                    onClick={() => addGiftTokens([m.sku])}
                    className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{m.sku}</span>
                      <span className="text-slate-500 dark:text-slate-400"> · {m.name}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                      {m.size}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {editingRule.giftSkus.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
                {editingRule.giftSkus.map((sku, idx) => {
                  const look = lookupProductBySku(sku, productCatalog);
                  return (
                    <div
                      key={sku}
                      className="px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                          {sku}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 truncate">
                          {look.found ? `${look.nama_produk}${look.size !== '-' ? ` (${look.size})` : ''}` : 'Belum terdaftar di Master Produk'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveGiftSku(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Naikkan prioritas freegift"
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveGiftSku(idx, 1)}
                          disabled={idx === editingRule.giftSkus.length - 1}
                          aria-label="Turunkan prioritas freegift"
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRule({
                              ...editingRule,
                              giftSkus: editingRule.giftSkus.filter((s) => s !== sku),
                            })
                          }
                          aria-label="Hapus SKU freegift"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={cancelEdit}
              className="py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={saveRuleDraft}
              className="py-1.5 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {isCreatingNew ? 'Tambahkan ke Daftar' : 'Terapkan Perubahan'}
            </button>
          </div>
        </div>
      )}

      {/* Daftar Promo Tersimpan */}
      {rules.length === 0 ? (
        !editingRule && (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-8 px-4 text-center text-slate-500 dark:text-slate-400">
            Belum ada aturan promo freegift untuk Website / WooCommerce.
          </div>
        )
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
          {rules.map((rule) => {
            const st = getPromoScheduleStatus(rule, todayYmd);
            const badge = statusMeta(st);
            return (
              <div
                key={rule.id}
                className="p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900 dark:text-white">{rule.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {rule.channels
                        .map((c) => (c === 'website' ? 'Website' : 'WooCommerce'))
                        .join(' & ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                    {rule.startDate || '-'} s/d {rule.endDate || '-'} · Min.{' '}
                    {formatPromoIdr(rule.minPurchaseAmount)} ·{' '}
                    <span className="font-sans">
                      {rule.isMultiple ? 'Berlaku kelipatan' : 'Maks. 1×/pesanan'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Syarat:{' '}
                    <b>
                      {rule.applyToAllProducts
                        ? 'Semua produk'
                        : `${rule.eligibleSkus.length} SKU/produk`}
                    </b>{' '}
                    · Freegift:{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {rule.giftSkus.join(' → ')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleRuleEnabled(rule.id)}
                    className="py-1.5 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {rule.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(rule)}
                    aria-label="Edit promo"
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteRule(rule.id)}
                    aria-label="Hapus promo"
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
