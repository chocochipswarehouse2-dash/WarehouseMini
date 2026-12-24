import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  ClipboardCheck,
  ScanLine,
  Camera,
  Printer,
  Check,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Minus,
  Plus,
  Send,
  Package,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { ChannelStockItem, ProductItem, UserSession } from '../../types';
import { PhysicalScanInput } from '../PhysicalScanInput';
import { CameraScanner } from '../CameraScanner';
import { buildProductLookupMap, lookupProductBySku } from '../../utils/productLookup';
import { cleanProductName } from '../../utils/sortUtils';
import { playSuccessBeep, playErrorBeep } from '../../services/audio';
import { processStockOpnameCsvImport } from '../../services/supabase';
import {
  LIVE_DISPLAY_CATEGORY_ORDER,
  LIVE_DISPLAY_STUDIOS,
  LiveDisplayCampaign,
  LiveDisplayCategoryGroup,
  LiveDisplayStudio,
  LiveDisplayType,
  StudioTakeoutItem,
  normalizeDisplayProductKey,
  resolveDisplayCategoryGroup,
  studioSupportsDisplayStock,
} from '../../services/liveDisplayService';

const STUDIO_LABELS: Record<LiveDisplayStudio, string> = {
  SHOPEE: 'Shopee',
  TIKTOK: 'TikTok',
  IGLIVE: 'IG Live',
  STUDIO: 'Studio',
};

const CATEGORY_ORDER_INDEX = new Map<LiveDisplayCategoryGroup, number>(
  LIVE_DISPLAY_CATEGORY_ORDER.map((c, idx) => [c, idx])
);

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface LiveDisplayChecklistPrintRow {
  productName: string;
  normalizedKey: string;
  displayTypeLabel?: string;
  categoryGroup: LiveDisplayCategoryGroup;
  systemQty: number;
  sizesSummary?: string;
  actionHint?: string;
}

export interface LiveDisplayChecklistPrintOptions {
  mode: 'display' | 'takeout';
  format: 'a4' | 'thermal80';
  studio: LiveDisplayStudio;
  campaignName: string;
  subtitle?: string;
  rows: LiveDisplayChecklistPrintRow[];
  checkedKeys?: Set<string>;
}

/**
 * Mencetak Lembar Ceklis Display / Daftar Takeout untuk Helper LIVE dalam format A4 atau Struk Thermal 80mm.
 * Seluruh item dikelompokkan berdasarkan Kategori agar pemeriksaan rak/gantungan lebih cepat.
 */
export function printLiveDisplayChecklist(options: LiveDisplayChecklistPrintOptions): boolean {
  if (typeof window === 'undefined') return false;
  const printWindow = window.open('', '_blank', 'width=960,height=720');
  if (!printWindow) return false;

  const studioLabel = STUDIO_LABELS[options.studio] || options.studio;
  const title =
    options.mode === 'takeout'
      ? `DAFTAR TAKEOUT / RETUR GUDANG — ${studioLabel.toUpperCase()}`
      : `LEMBAR CEKLIS DISPLAY LIVE — ${studioLabel.toUpperCase()}`;

  const sortedRows = [...options.rows].sort((a, b) => {
    const ca = CATEGORY_ORDER_INDEX.get(a.categoryGroup) ?? 99;
    const cb = CATEGORY_ORDER_INDEX.get(b.categoryGroup) ?? 99;
    if (ca !== cb) return ca - cb;
    return a.productName.localeCompare(b.productName, undefined, { numeric: true });
  });

  const grouped = new Map<LiveDisplayCategoryGroup, LiveDisplayChecklistPrintRow[]>();
  sortedRows.forEach((r) => {
    let list = grouped.get(r.categoryGroup);
    if (!list) {
      list = [];
      grouped.set(r.categoryGroup, list);
    }
    list.push(r);
  });

  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const isThermal = options.format === 'thermal80';
  let bodyHtml = '';

  if (isThermal) {
    let itemsHtml = '';
    let idxCounter = 0;
    grouped.forEach((items, cat) => {
      itemsHtml += `<div class="cat-title">${escapeHtml(cat)} (${items.length})</div>`;
      items.forEach((it) => {
        idxCounter += 1;
        const isDone = options.checkedKeys?.has(it.normalizedKey);
        itemsHtml += `
          <div class="t-row">
            <span class="t-box">${isDone ? '[✓]' : '[ ]'}</span>
            <div class="t-info">
              <div class="t-name">${idxCounter}. ${escapeHtml(it.productName)}</div>
              <div class="t-meta">Sistem: ${it.systemQty} pcs${it.sizesSummary ? ` · ${escapeHtml(it.sizesSummary)}` : ''}${it.displayTypeLabel ? ` · ${escapeHtml(it.displayTypeLabel)}` : ''}</div>
              ${it.actionHint ? `<div class="t-hint">→ ${escapeHtml(it.actionHint)}</div>` : ''}
            </div>
          </div>
        `;
      });
    });

    bodyHtml = `
      <div class="thermal-wrap">
        <div class="t-head">
          <div class="t-title">${escapeHtml(title)}</div>
          <div class="t-sub">${escapeHtml(options.campaignName)}${options.subtitle ? ` · ${escapeHtml(options.subtitle)}` : ''}</div>
          <div class="t-sub">Dicetak: ${escapeHtml(nowStr)} · Total: ${sortedRows.length} produk</div>
        </div>
        ${itemsHtml || '<div class="empty">Tidak ada item pada daftar ini.</div>'}
        <div class="t-foot">Pemeriksa: __________________</div>
      </div>
    `;
  } else {
    let sectionsHtml = '';
    let idxCounter = 0;
    grouped.forEach((items, cat) => {
      const trs = items
        .map((it) => {
          idxCounter += 1;
          const isDone = options.checkedKeys?.has(it.normalizedKey);
          return `
            <tr>
              <td class="col-no">${idxCounter}</td>
              <td class="col-chk"><span class="box">${isDone ? '✓' : ''}</span></td>
              <td class="col-name">
                <div class="p-name">${escapeHtml(it.productName)}</div>
                ${it.actionHint ? `<div class="p-hint">${escapeHtml(it.actionHint)}</div>` : ''}
              </td>
              <td class="col-type">${escapeHtml(it.displayTypeLabel || '-')}</td>
              <td class="col-sys">
                <div><strong>${it.systemQty}</strong> pcs</div>
                ${it.sizesSummary ? `<div class="p-sizes">${escapeHtml(it.sizesSummary)}</div>` : ''}
              </td>
              <td class="col-fisik"></td>
              <td class="col-note"></td>
            </tr>
          `;
        })
        .join('');

      sectionsHtml += `
        <tr class="cat-row"><td colspan="7">${escapeHtml(cat)} (${items.length} produk)</td></tr>
        ${trs}
      `;
    });

    bodyHtml = `
      <div class="a4-wrap">
        <div class="header">
          <div>
            <h1>${escapeHtml(title)}</h1>
            <div class="meta">Daftar: <strong>${escapeHtml(options.campaignName)}</strong>${options.subtitle ? ` · ${escapeHtml(options.subtitle)}` : ''} · Total: <strong>${sortedRows.length}</strong> produk</div>
          </div>
          <div class="meta-right">Dicetak: ${escapeHtml(nowStr)}</div>
        </div>
        <table>
          <thead>
            <tr>
              <th class="col-no">#</th>
              <th class="col-chk">Cek</th>
              <th>Nama Produk</th>
              <th class="col-type">Tipe</th>
              <th class="col-sys">Stok Sistem</th>
              <th class="col-fisik">Fisik</th>
              <th class="col-note">Catatan Helper</th>
            </tr>
          </thead>
          <tbody>
            ${sectionsHtml || '<tr><td colspan="7" class="empty">Tidak ada item pada daftar ini.</td></tr>'}
          </tbody>
        </table>
        <div class="footer-sign">
          <div>Helper LIVE: ______________________</div>
          <div>PIC Gudang: ______________________</div>
          <div>Tanggal Cek: ____ / ____ / 20____</div>
        </div>
      </div>
    `;
  }

  const styles = isThermal
    ? `
      @page { size: 80mm auto; margin: 3mm; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
      .thermal-wrap { width: 74mm; }
      .t-head { border-bottom: 1px dashed #334155; padding-bottom: 6px; margin-bottom: 8px; }
      .t-title { font-size: 12px; font-weight: 800; }
      .t-sub { font-size: 10px; color: #475569; margin-top: 2px; }
      .cat-title { font-size: 10px; font-weight: 800; text-transform: uppercase; background: #f1f5f9; padding: 3px 5px; margin: 6px 0 4px; border-left: 3px solid #334155; }
      .t-row { display: flex; gap: 6px; padding: 4px 0; border-bottom: 1px dotted #cbd5e1; align-items: flex-start; }
      .t-box { font-family: monospace; font-weight: 700; font-size: 11px; flex-shrink: 0; }
      .t-name { font-weight: 700; font-size: 11px; line-height: 1.25; }
      .t-meta { font-size: 10px; color: #475569; margin-top: 1px; }
      .t-hint { font-size: 10px; font-weight: 700; color: #92400e; margin-top: 1px; }
      .t-foot { margin-top: 12px; padding-top: 8px; border-top: 1px dashed #334155; font-size: 10px; }
      .empty { padding: 12px 0; text-align: center; color: #64748b; }
    `
    : `
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
      .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; gap: 12px; }
      h1 { font-size: 15px; margin: 0; font-weight: 800; }
      .meta { font-size: 11px; color: #334155; margin-top: 3px; }
      .meta-right { font-size: 10px; color: #475569; white-space: nowrap; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; text-align: left; }
      th { background: #f8fafc; font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; color: #334155; }
      .cat-row td { background: #eef2ff; font-weight: 800; font-size: 11px; color: #1e293b; }
      .col-no { width: 28px; text-align: center; color: #64748b; }
      .col-chk { width: 32px; text-align: center; }
      .box { display: inline-flex; width: 14px; height: 14px; border: 1.5px solid #334155; border-radius: 3px; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; }
      .col-type { width: 72px; font-size: 10px; }
      .col-sys { width: 115px; font-size: 10px; }
      .col-fisik { width: 56px; }
      .col-note { width: 120px; }
      .p-name { font-weight: 700; font-size: 11px; }
      .p-hint { font-size: 10px; color: #92400e; margin-top: 2px; font-weight: 600; }
      .p-sizes { font-size: 9.5px; color: #475569; font-family: monospace; margin-top: 2px; }
      .footer-sign { display: flex; justify-content: space-between; margin-top: 18px; font-size: 11px; color: #334155; }
      .empty { text-align: center; padding: 18px; color: #64748b; }
    `;

  printWindow.document.open();
  printWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>${styles}</style>
      </head>
      <body>${bodyHtml}</body>
    </html>
  `);
  printWindow.document.close();
  setTimeout(() => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {}
  }, 250);
  return true;
}

interface LiveDisplayChecklistSoModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialStudio: LiveDisplayStudio;
  initialMode?: 'checklist' | 'so';
  campaign: LiveDisplayCampaign | null;
  channelStocks: ChannelStockItem[];
  productCatalog: ProductItem[];
  takeoutByStudio: Record<LiveDisplayStudio, StudioTakeoutItem[]>;
  productNameToCategoryMap: Map<string, LiveDisplayCategoryGroup>;
  channelStockByProductMap: Map<string, Record<LiveDisplayStudio, { qty: number; sizes: { size: string; qty: number }[] }>>;
  session: UserSession | null;
  onShowToast: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
  onSoSubmitted?: () => void;
}

export const LiveDisplayChecklistSoModal: React.FC<LiveDisplayChecklistSoModalProps> = ({
  isOpen,
  onClose,
  initialStudio,
  initialMode = 'checklist',
  campaign,
  channelStocks,
  productCatalog,
  takeoutByStudio,
  productNameToCategoryMap,
  channelStockByProductMap,
  session,
  onShowToast,
  onSoSubmitted,
}) => {
  const [mode, setMode] = useState<'checklist' | 'so'>(initialMode);
  const [selectedStudio, setSelectedStudio] = useState<LiveDisplayStudio>(initialStudio);
  const [checklistTarget, setChecklistTarget] = useState<'gantung' | 'stock' | 'all' | 'takeout'>('all');
  const [showCamera, setShowCamera] = useState(false);

  // Mode 1: Ceklis Display / Takeout state
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(() => new Set());
  const [lastScanAlert, setLastScanAlert] = useState<{
    tone: 'success' | 'warning' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  // Mode 2: SO Stok LIVE state (sku -> physical qty)
  const [soCountsBySku, setSoCountsBySku] = useState<Record<string, number>>({});
  const [isSubmittingSo, setIsSubmittingSo] = useState(false);
  const [lastSoInvoice, setLastSoInvoice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setShowCamera(false);
      return;
    }
    setMode(initialMode);
    setSelectedStudio(initialStudio);
    setLastScanAlert(null);
    setLastSoInvoice(null);
  }, [isOpen, initialStudio, initialMode]);

  useEffect(() => {
    if (!studioSupportsDisplayStock(selectedStudio) && checklistTarget === 'stock') {
      setChecklistTarget('all');
    }
  }, [selectedStudio, checklistTarget]);

  const catalogSkuMap = useMemo(() => {
    if (!isOpen) return new Map<string, ProductItem>();
    return buildProductLookupMap(productCatalog);
  }, [isOpen, productCatalog]);

  const studioNeededKeys = useMemo(() => {
    if (!isOpen || !campaign) return new Set<string>();
    return new Set((campaign.studios[selectedStudio] || []).map((e) => e.normalizedKey));
  }, [isOpen, campaign, selectedStudio]);

  const checklistRows = useMemo((): LiveDisplayChecklistPrintRow[] => {
    if (!isOpen || !campaign) return [];
    if (checklistTarget === 'takeout') {
      return (takeoutByStudio[selectedStudio] || []).map((t) => ({
        productName: t.productName,
        normalizedKey: t.normalizedKey,
        displayTypeLabel: 'Takeout',
        categoryGroup: t.categoryGroup,
        systemQty: t.qty,
        sizesSummary: t.sizes.map((s) => `${s.size}:${s.qty}`).join(', '),
        actionHint:
          t.neededByOtherStudios.length > 0
            ? `Pindah ke ${t.neededByOtherStudios.map((s) => STUDIO_LABELS[s]).join(', ')}`
            : 'Retur ke Gudang Utama',
      }));
    }

    const entries = campaign.studios[selectedStudio] || [];
    const seen = new Set<string>();
    const out: LiveDisplayChecklistPrintRow[] = [];

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const dt: LiveDisplayType = studioSupportsDisplayStock(selectedStudio) && e.displayType === 'stock' ? 'stock' : 'gantung';
      if (checklistTarget !== 'all' && dt !== checklistTarget) continue;
      if (seen.has(e.normalizedKey)) continue;
      seen.add(e.normalizedKey);

      const stSum = channelStockByProductMap.get(e.normalizedKey)?.[selectedStudio];
      const cat =
        productNameToCategoryMap.get(e.normalizedKey) ||
        resolveDisplayCategoryGroup(e.productName);
      out.push({
        productName: e.productName,
        normalizedKey: e.normalizedKey,
        displayTypeLabel: dt === 'stock' ? 'Stock' : 'Gantung',
        categoryGroup: cat,
        systemQty: stSum?.qty || 0,
        sizesSummary: stSum?.sizes.map((s) => `${s.size}:${s.qty}`).join(', ') || undefined,
      });
    }

    return out.sort((a, b) => {
      const ca = CATEGORY_ORDER_INDEX.get(a.categoryGroup) ?? 99;
      const cb = CATEGORY_ORDER_INDEX.get(b.categoryGroup) ?? 99;
      if (ca !== cb) return ca - cb;
      return a.productName.localeCompare(b.productName, undefined, { numeric: true });
    });
  }, [isOpen, campaign, checklistTarget, selectedStudio, takeoutByStudio, channelStockByProductMap, productNameToCategoryMap]);

  const studioSystemSkus = useMemo(() => {
    if (!isOpen) return [] as Array<{ sku: string; productName: string; size: string; systemQty: number }>;
    const list: Array<{ sku: string; productName: string; size: string; systemQty: number }> = [];
    for (let i = 0; i < channelStocks.length; i++) {
      const cs = channelStocks[i];
      if (!cs) continue;
      const qty =
        selectedStudio === 'SHOPEE'
          ? Number(cs.shpQty) || 0
          : selectedStudio === 'TIKTOK'
            ? Number(cs.ttkQty) || 0
            : selectedStudio === 'IGLIVE'
              ? Number(cs.igQty) || 0
              : Number(cs.studioQty) || 0;
      if (qty <= 0) continue;
      const sku = String(cs.sku || '').trim().toUpperCase();
      if (!sku) continue;
      const master = catalogSkuMap.get(sku);
      list.push({
        sku,
        productName: cleanProductName(master?.p || cs.produk || cs.nama_produk || sku),
        size: String(master?.s || cs.size || '-').trim() || '-',
        systemQty: qty,
      });
    }
    return list.sort((a, b) => a.productName.localeCompare(b.productName, undefined, { numeric: true }));
  }, [isOpen, channelStocks, selectedStudio, catalogSkuMap]);

  const studioSystemBySkuMap = useMemo(() => {
    const map = new Map<string, { sku: string; productName: string; size: string; systemQty: number }>();
    studioSystemSkus.forEach((row) => map.set(row.sku, row));
    return map;
  }, [studioSystemSkus]);

  const soPreviewRows = useMemo(() => {
    if (!isOpen) return [] as Array<{ sku: string; productName: string; size: string; systemQty: number; physicalQty: number; diff: number }>;
    const allSkus = new Set<string>([
      ...Object.keys(soCountsBySku),
      ...studioSystemSkus.map((s) => s.sku),
    ]);
    const rows: Array<{ sku: string; productName: string; size: string; systemQty: number; physicalQty: number; diff: number }> = [];
    allSkus.forEach((sku) => {
      const sys = studioSystemBySkuMap.get(sku);
      const master = catalogSkuMap.get(sku);
      const physicalQty = Number(soCountsBySku[sku] ?? 0);
      const systemQty = sys?.systemQty ?? 0;
      rows.push({
        sku,
        productName: sys?.productName || cleanProductName(master?.p || sku),
        size: sys?.size || String(master?.s || '-').trim() || '-',
        systemQty,
        physicalQty,
        diff: physicalQty - systemQty,
      });
    });
    return rows.sort((a, b) => {
      const aScanned = soCountsBySku[a.sku] !== undefined ? 1 : 0;
      const bScanned = soCountsBySku[b.sku] !== undefined ? 1 : 0;
      if (aScanned !== bScanned) return bScanned - aScanned;
      const diffAbsA = Math.abs(a.diff);
      const diffAbsB = Math.abs(b.diff);
      if (diffAbsA !== diffAbsB) return diffAbsB - diffAbsA;
      return a.productName.localeCompare(b.productName, undefined, { numeric: true });
    });
  }, [isOpen, soCountsBySku, studioSystemSkus, studioSystemBySkuMap, catalogSkuMap]);

  if (!isOpen) return null;

  const verifiedCount = checklistRows.filter((r) => checkedKeys.has(r.normalizedKey)).length;

  const handleToggleChecklistRow = (normalizedKey: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(normalizedKey)) next.delete(normalizedKey);
      else next.add(normalizedKey);
      return next;
    });
  };

  const handleScanChecklist = (rawInput: string) => {
    const cleanCode = String(rawInput || '').trim().toUpperCase();
    if (!cleanCode) return;

    const lookup = lookupProductBySku(cleanCode, catalogSkuMap);
    const resolvedName = cleanProductName(lookup.nama_produk || cleanCode);
    const normalizedKey = normalizeDisplayProductKey(resolvedName);

    const matchedInTarget = checklistRows.find((r) => r.normalizedKey === normalizedKey);
    if (matchedInTarget) {
      setCheckedKeys((prev) => new Set([...prev, normalizedKey]));
      playSuccessBeep();
      setLastScanAlert({
        tone: 'success',
        title: `Terverifikasi: ${matchedInTarget.productName}`,
        detail:
          checklistTarget === 'takeout'
            ? `Masuk daftar Takeout (${matchedInTarget.actionHint || 'Retur Gudang'}).`
            : `Ada di daftar display ${STUDIO_LABELS[selectedStudio]} (${matchedInTarget.categoryGroup}).`,
      });
      return;
    }

    // Jika tidak ada di daftar aktif studio ini -> cek apakah takeout / salah studio
    const isInStudioActive = studioNeededKeys.has(normalizedKey);
    if (!isInStudioActive) {
      const takeoutMatch = (takeoutByStudio[selectedStudio] || []).find((t) => t.normalizedKey === normalizedKey);
      playErrorBeep();
      if (takeoutMatch && takeoutMatch.neededByOtherStudios.length > 0) {
        const destNames = takeoutMatch.neededByOtherStudios.map((s) => STUDIO_LABELS[s]).join(', ');
        setLastScanAlert({
          tone: 'warning',
          title: `Takeout — Pindah ke ${destNames}: ${resolvedName}`,
          detail: `Produk ini tidak ada di daftar display ${STUDIO_LABELS[selectedStudio]}, namun sedang dibutuhkan di ${destNames}.`,
        });
      } else {
        setLastScanAlert({
          tone: 'warning',
          title: `Barang Takeout — Pisahkan untuk Retur Gudang`,
          detail: `${resolvedName} (${cleanCode}) tidak ada di daftar Display Gantung maupun Display Stock aktif ${STUDIO_LABELS[selectedStudio]}.`,
        });
      }
      return;
    }

    playSuccessBeep();
    setLastScanAlert({
      tone: 'info',
      title: `Ada di daftar display (${resolvedName})`,
      detail: `Produk terdaftar di tipe display lain pada ${STUDIO_LABELS[selectedStudio]}.`,
    });
  };

  const handleScanSo = (rawInput: string) => {
    const sku = String(rawInput || '').trim().toUpperCase();
    if (!sku) return;
    setSoCountsBySku((prev) => ({
      ...prev,
      [sku]: (prev[sku] || 0) + 1,
    }));
    playSuccessBeep();
    const lookup = lookupProductBySku(sku, catalogSkuMap);
    const name = cleanProductName(lookup.nama_produk || sku);
    setLastScanAlert({
      tone: 'success',
      title: `Scan SO +1: ${name}`,
      detail: `SKU ${sku} · Total scan: ${(soCountsBySku[sku] || 0) + 1} pcs`,
    });
  };

  const handlePrintChecklist = (format: 'a4' | 'thermal80') => {
    if (checklistRows.length === 0) {
      onShowToast('Tidak ada produk pada daftar ceklis untuk dicetak.', 'warning');
      return;
    }
    const targetLabel =
      checklistTarget === 'takeout'
        ? 'Takeout / Retur Gudang'
        : checklistTarget === 'gantung'
          ? 'Display Gantung'
          : checklistTarget === 'stock'
            ? 'Display Stock'
            : 'Semua Display (Gantung & Stock)';
    const ok = printLiveDisplayChecklist({
      mode: checklistTarget === 'takeout' ? 'takeout' : 'display',
      format,
      studio: selectedStudio,
      campaignName: campaign?.name || 'Display Aktif',
      subtitle: targetLabel,
      rows: checklistRows,
      checkedKeys,
    });
    if (!ok) {
      onShowToast('Pop-up cetak diblokir browser. Izinkan pop-up untuk mencetak lembar ceklis.', 'warning');
    }
  };

  const handleSubmitSo = async () => {
    const scannedEntries = Object.entries(soCountsBySku).filter(([, qty]) => qty > 0);
    if (scannedEntries.length === 0) {
      onShowToast('Scan minimal 1 barcode fisik sebelum mengirim pengajuan SO.', 'warning');
      return;
    }
    setIsSubmittingSo(true);
    try {
      const operatorName = session?.name || session?.username || 'Helper LIVE';
      const itemsPayload = scannedEntries.map(([sku, qty]) => ({
        sku,
        qty,
        lokasi: selectedStudio,
        keterangan: `SO Stok LIVE (${STUDIO_LABELS[selectedStudio]})`,
      }));
      const res = await processStockOpnameCsvImport(itemsPayload, operatorName);
      if (res.success) {
        setLastSoInvoice(res.invoice);
        onShowToast(
          `Pengajuan SO ${res.invoice} berhasil dikirim (${res.queueCount} selisih masuk antrean Approve SO).`,
          'success'
        );
        onSoSubmitted?.();
      } else {
        onShowToast(res.error || 'Gagal mengirim pengajuan SO Stok LIVE.', 'error');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Terjadi kendala saat mengirim SO Stok LIVE.', 'error');
    } finally {
      setIsSubmittingSo(false);
    }
  };

  const scannedSkuTotalCount = Object.keys(soCountsBySku).length;
  const scannedTotalPcs = Object.values(soCountsBySku).reduce((s, q) => s + q, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full sm:max-w-4xl max-h-[94vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Ceklis Display & Stock Opname Helper LIVE</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cetak lembar ceklis, scan pengecekan rak/takeout, atau ajukan Stock Opname lokasi LIVE.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar: Mode Segmented Control + Studio Selector */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-slate-900">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                setMode('checklist');
                setLastScanAlert(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'checklist'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Ceklis Display & Takeout
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('so');
                setLastScanAlert(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mode === 'so'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Stock Opname (SO) LIVE
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {LIVE_DISPLAY_STUDIOS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStudio(st.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  selectedStudio === st.id
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-clip px-4 pt-2 pb-4 sm:px-5 sm:pt-3 sm:pb-5 space-y-3.5">
          {/* Scanner Bar + Camera Toggle (Sticky agar input & kamera tetap terlihat saat scroll) */}
          <div className="sticky top-0 z-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 space-y-2.5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <ScanLine className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  {mode === 'checklist'
                    ? `Scan Barcode Ceklis (${STUDIO_LABELS[selectedStudio]})`
                    : `Scan Fisik Stock Opname (${STUDIO_LABELS[selectedStudio]})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCamera((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                  showCamera
                    ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{showCamera ? 'Tutup Kamera' : 'Kamera HP'}</span>
              </button>
            </div>

            <PhysicalScanInput
              products={productCatalog}
              onScan={mode === 'checklist' ? handleScanChecklist : handleScanSo}
              placeholder="Scan barcode atau ketik SKU produk lalu Enter..."
            />

            {showCamera && (
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black">
                <CameraScanner
                  id={`display-live-cam-${mode}`}
                  autoStart
                  onScan={mode === 'checklist' ? handleScanChecklist : handleScanSo}
                />
              </div>
            )}

            {lastScanAlert && (
              <div
                className={`rounded-lg px-3 py-2 text-xs border flex items-start gap-2 ${
                  lastScanAlert.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : lastScanAlert.tone === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {lastScanAlert.tone === 'warning' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                ) : (
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                )}
                <div>
                  <div className="font-bold">{lastScanAlert.title}</div>
                  <div className="text-[11px] opacity-90 mt-0.5">{lastScanAlert.detail}</div>
                </div>
              </div>
            )}
          </div>

          {mode === 'checklist' ? (
            <>
              {/* Filter Target + Progress + Print Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Semua Display' },
                      { id: 'gantung', label: 'Display Gantung' },
                      ...(studioSupportsDisplayStock(selectedStudio)
                        ? [{ id: 'stock' as const, label: 'Display Stock' }]
                        : []),
                      {
                        id: 'takeout',
                        label: `Takeout (${(takeoutByStudio[selectedStudio] || []).length})`,
                      },
                    ] as Array<{ id: 'all' | 'gantung' | 'stock' | 'takeout'; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChecklistTarget(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        checklistTarget === opt.id
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
                    Dicek: <strong className="text-indigo-600 dark:text-indigo-400">{verifiedCount}</strong> / {checklistRows.length}
                  </span>
                  {checkedKeys.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckedKeys(new Set())}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Ceklis</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handlePrintChecklist('thermal80')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Struk 80mm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintChecklist('a4')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Ceklis A4</span>
                  </button>
                </div>
              </div>

              {/* Checklist Rows */}
              {checklistRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
                  Tidak ada item pada daftar {checklistTarget === 'takeout' ? 'Takeout' : 'Display'} studio ini.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {checklistRows.map((row, idx) => {
                    const isChecked = checkedKeys.has(row.normalizedKey);
                    return (
                      <div
                        key={`${row.normalizedKey}-${idx}`}
                        onClick={() => handleToggleChecklistRow(row.normalizedKey)}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                            : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {row.productName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                                {row.categoryGroup}
                              </span>
                              {row.displayTypeLabel && <span>· {row.displayTypeLabel}</span>}
                              {row.sizesSummary && <span className="font-mono">· {row.sizesSummary}</span>}
                              {row.actionHint && (
                                <span className="text-amber-700 dark:text-amber-300 font-semibold inline-flex items-center gap-0.5">
                                  <ArrowRight className="w-3 h-3" />
                                  {row.actionHint}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">
                            {row.systemQty} pcs
                          </div>
                          <div className="text-[10px] text-slate-400">Stok Sistem</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* SO Mode Header Summary */}
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-700 dark:text-slate-200">
                  Lokasi SO: <strong className="font-mono text-indigo-700 dark:text-indigo-300">{selectedStudio}</strong> ·
                  SKU Terscan: <strong>{scannedSkuTotalCount}</strong> ({scannedTotalPcs} pcs) ·
                  SKU Sistem di {STUDIO_LABELS[selectedStudio]}: <strong>{studioSystemSkus.length}</strong>
                </div>
                {scannedSkuTotalCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSoCountsBySku({})}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan Scan SO</span>
                  </button>
                )}
              </div>

              {lastSoInvoice && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <strong>Pengajuan SO tersimpan:</strong> <span className="font-mono">{lastSoInvoice}</span>.
                  Penyesuaian stok (<span className="font-mono">ADJ_IN / ADJ_OUT</span>) menunggu persetujuan Admin/Warehouse di menu <strong>Stock Opname</strong>.
                </div>
              )}

              {/* SO Comparison List */}
              {soPreviewRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
                  <Package className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                  Belum ada stok tercatat atau barcode terscan di lokasi {STUDIO_LABELS[selectedStudio]}.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {soPreviewRows.slice(0, 120).map((row) => {
                    const hasScanned = soCountsBySku[row.sku] !== undefined;
                    return (
                      <div
                        key={row.sku}
                        className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                          hasScanned ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/70 dark:bg-slate-800/30'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {row.productName} {row.size !== '-' ? `(${row.size})` : ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                            <span className="font-mono">{row.sku}</span>
                            <span>· Sistem: <strong>{row.systemQty}</strong></span>
                            <span
                              className={`font-semibold ${
                                row.diff === 0
                                  ? 'text-emerald-600'
                                  : row.diff > 0
                                    ? 'text-indigo-600'
                                    : 'text-amber-600'
                              }`}
                            >
                              · Selisih: {row.diff > 0 ? `+${row.diff}` : row.diff}
                            </span>
                            {!hasScanned && row.systemQty > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold">
                                Belum discan (0-Scan)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSoCountsBySku((prev) => {
                                const cur = prev[row.sku] || 0;
                                if (cur <= 1) {
                                  const next = { ...prev };
                                  delete next[row.sku];
                                  return next;
                                }
                                return { ...prev, [row.sku]: cur - 1 };
                              })
                            }
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                            aria-label="Kurangi"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-9 text-center font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {row.physicalQty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSoCountsBySku((prev) => ({
                                ...prev,
                                [row.sku]: (prev[row.sku] || 0) + 1,
                              }))
                            }
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                            aria-label="Tambah"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {mode === 'so'
              ? 'Sesuai aturan Stock Opname WMS, SKU di lokasi yang tidak discan dihitung 0 dan masuk antrean persetujuan SO.'
              : 'Centang manual atau scan barcode produk; barang di luar daftar display aktif ditandai Takeout.'}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Tutup
            </button>
            {mode === 'so' && (
              <button
                type="button"
                onClick={handleSubmitSo}
                disabled={isSubmittingSo || scannedSkuTotalCount === 0}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmittingSo ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Kirim Pengajuan SO ({scannedSkuTotalCount} SKU)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
