import { cleanProductName } from './sortUtils';

const SECTION_DIVIDER = '────────────────';

export interface WaPickingAlterNote {
  seqNo?: number;
  idFormAlter?: string;
  layananLabel: string;
  instruction: string;
  qty?: number;
}

export interface WaPickingStoreStock {
  store: string;
  qty: number;
}

export interface WaPickingItemInput {
  sku: string;
  nama_produk: string;
  size?: string;
  qty_req: number;
  lokasi?: string;
  locationDetail?: string;
  isKosong?: boolean;
  kosongReason?: 'TERPAKAI_BATCH_LAIN' | 'STOK_KOSONG';
  whQty?: number;
  holdingBatches?: Array<{ no_sj: string }>;
  storeStocks?: WaPickingStoreStock[];
  orderSeqNos?: number[];
  alterNotes?: WaPickingAlterNote[];
}

export interface WaPickingBatchMessageOptions {
  title: string;
  batchCode: string;
  batchLabel?: string;
  parentBatchCode?: string;
  seqStart?: number;
  seqEnd?: number;
  seqDate?: string;
  totalOrders?: number;
  totalPickQty?: number;
  invoicePicking?: string;
  items: WaPickingItemInput[];
  emptyMessage?: string;
  footerNote?: string;
  resolveArea?: (lokasi: string) => string;
}

function collapseWhitespace(val?: string | null): string {
  return String(val || '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mengecek apakah lokasi merupakan lokasi pengambilan nyata (bukan placeholder kosong).
 */
export function isRealWaPickingLocation(lokasi?: string | null): boolean {
  const clean = collapseWhitespace(lokasi).toUpperCase();
  if (!clean) return false;
  if (
    clean === '-' ||
    clean === '--' ||
    clean === 'N/A' ||
    clean === 'NULL' ||
    clean === 'UNDEFINED' ||
    clean === 'WAREHOUSE' ||
    clean === 'TANPA LOKASI' ||
    clean === 'BELUM ADA RAK'
  ) {
    return false;
  }
  if (clean.includes('KOSONG') || clean.includes('TERPAKAI BATCH')) {
    return false;
  }
  return true;
}

/**
 * Membersihkan nama produk & menghindari pengulangan "(Size)" di akhir nama
 * ketika ukuran sudah ditampilkan terpisah pada baris Size.
 */
function formatCleanProductDisplay(rawName: string, rawSize?: string): {
  name: string;
  size: string;
} {
  const sizeClean = collapseWhitespace(rawSize);
  const showSize = Boolean(sizeClean && sizeClean !== '-');
  let nameClean = collapseWhitespace(cleanProductName(rawName) || rawName);

  if (showSize && nameClean) {
    const escapedSize = sizeClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const trailingParenRe = new RegExp(`\\s*\\(${escapedSize}\\)\\s*$`, 'i');
    const stripped = nameClean.replace(trailingParenRe, '').trim();
    if (stripped) {
      nameClean = stripped;
    }
  }

  return {
    name: nameClean || '-',
    size: showSize ? sizeClean : '',
  };
}

/**
 * Label header lokasi yang natural sesuai area (bukan asal "Rak STOK KOSONG" / "Rak TIKTOK").
 */
export function formatWaLocationHeader(
  rawLoc: string,
  resolveArea?: (lokasi: string) => string
): string {
  const clean = collapseWhitespace(rawLoc).toUpperCase();
  if (!clean) return '📍 *Lokasi -*';
  if (/^RAK\s+/i.test(clean)) return `📍 *${clean}*`;

  const area = resolveArea ? String(resolveArea(clean) || '').trim() : '';
  if (area === 'OnProgress') return `📍 *OnProgress · ${clean}*`;
  if (area === 'Blok F') {
    return clean === 'BLOK F' ? '📍 *Blok F*' : `📍 *Blok F · ${clean}*`;
  }
  if (area === 'Transit') {
    return clean === 'TRANSIT' ? '📍 *Transit*' : `📍 *Transit · ${clean}*`;
  }
  if (area === 'Kolian') return `📍 *Koli ${clean}*`;
  if (area === 'Aksesoris') return `📍 *Aksesoris · ${clean}*`;
  if (area === 'Warehouse') return `📍 *Rak ${clean}*`;

  if (/^(?:[A-H]\d{2,4}[A-Z]?)$/.test(clean)) return `📍 *Rak ${clean}*`;
  if (/^(?:[RVZ]\d{1,3}[A-Z]?|K[A-Z]\d{1,3}[A-Z]?)$/.test(clean)) return `📍 *Koli ${clean}*`;
  if (clean === 'BLOK F') return '📍 *Blok F*';
  if (['TIKTOK', 'SHOPEE', 'STUDIO', 'IGLIVE'].includes(clean)) return `📍 *Blok F · ${clean}*`;
  return `📍 *Lokasi ${clean}*`;
}

function formatHoldingBatchesSuffix(
  holdingBatches?: Array<{ no_sj: string }>,
  currentBatchCode?: string
): string {
  if (!Array.isArray(holdingBatches) || holdingBatches.length === 0) return '';
  const currentNorm = collapseWhitespace(currentBatchCode).toUpperCase();
  const uniqueCodes: string[] = [];
  for (const h of holdingBatches) {
    const code = collapseWhitespace(h?.no_sj).toUpperCase();
    if (!code || code === currentNorm || uniqueCodes.includes(code)) continue;
    uniqueCodes.push(code);
  }
  if (uniqueCodes.length === 0) return '';
  const shown = uniqueCodes.slice(0, 2).join(', ');
  const extra = uniqueCodes.length > 2 ? ` +${uniqueCodes.length - 2}` : '';
  return ` (${shown}${extra})`;
}

function formatStoreStocksText(storeStocks?: WaPickingStoreStock[]): string {
  if (!Array.isArray(storeStocks) || storeStocks.length === 0) return '';
  return storeStocks
    .filter((s) => s && collapseWhitespace(s.store) && Number(s.qty) > 0)
    .map((s) => `${collapseWhitespace(s.store)} (${Number(s.qty)})`)
    .join(', ');
}

function formatSeqRange(seqStart?: number, seqEnd?: number): string {
  const hasStart = typeof seqStart === 'number' && seqStart > 0;
  const hasEnd = typeof seqEnd === 'number' && seqEnd > 0;
  if (!hasStart && !hasEnd) return '';
  const s = hasStart ? seqStart! : seqEnd!;
  const e = hasEnd ? seqEnd! : seqStart!;
  return s === e ? `*#${s}*` : `*#${s}–#${e}*`;
}

function appendTreeSubLines(target: string[], subLines: string[]): void {
  for (let i = 0; i < subLines.length; i++) {
    const branch = i === subLines.length - 1 ? '└' : '├';
    target.push(`   ${branch} ${subLines[i]}`);
  }
}

function getKosongReasonText(
  item: WaPickingItemInput,
  currentBatchCode: string
): string {
  const detailUpper = collapseWhitespace(item.locationDetail).toUpperCase();
  const isReservedConflict =
    item.kosongReason === 'TERPAKAI_BATCH_LAIN' || detailUpper.includes('TERPAKAI BATCH');
  if (isReservedConflict) {
    return `Terpakai batch lain${formatHoldingBatchesSuffix(item.holdingBatches, currentBatchCode)}`;
  }
  return 'Stok gudang kosong';
}

function buildItemBlockLines(params: {
  item: WaPickingItemInput;
  itemNumber: number;
  isFullyKosong: boolean;
  showOrderSeq: boolean;
  currentBatchCode: string;
}): string[] {
  const { item, itemNumber, isFullyKosong, showOrderSeq, currentBatchCode } = params;
  const qty = Math.max(1, Number(item.qty_req) || 1);
  const sku = collapseWhitespace(item.sku).toUpperCase() || '-';
  const { name, size } = formatCleanProductDisplay(item.nama_produk, item.size);

  const lines: string[] = [`${itemNumber}. *${name}*`];
  const subLines: string[] = [];

  if (size) {
    subLines.push(`Size: *${size}* · Qty: *${qty} pcs*`);
  } else {
    subLines.push(`Qty: *${qty} pcs*`);
  }
  subLines.push(`SKU: \`${sku}\``);

  if (!isFullyKosong) {
    // Jika item diambil dari 2+ rak (mis. "B039 (1), C010 (1)" atau "B039 (1), C010 (1) · Kurang 1 (...)")
    const beforeShort = collapseWhitespace(item.locationDetail).split('·')[0].trim();
    if (beforeShort && beforeShort.includes(',')) {
      subLines.push(`Split: ${beforeShort}`);
    }
  }

  if (showOrderSeq && Array.isArray(item.orderSeqNos) && item.orderSeqNos.length > 0) {
    const uniqSeq = Array.from(new Set(item.orderSeqNos)).sort((a, b) => a - b);
    subLines.push(`Urut: ${uniqSeq.map((n) => `#${n}`).join(', ')}`);
  }

  if (Array.isArray(item.alterNotes) && item.alterNotes.length > 0) {
    for (const alt of item.alterNotes) {
      const idTag = alt.idFormAlter ? ` [${collapseWhitespace(alt.idFormAlter)}]` : '';
      const metaParts: string[] = [];
      if (alt.seqNo) metaParts.push(`#${alt.seqNo}`);
      if (alt.qty) metaParts.push(`${alt.qty} pcs`);
      const metaStr = metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : '';
      subLines.push(
        `✂️ *${collapseWhitespace(alt.layananLabel).toUpperCase()}*${metaStr}${idTag}: ${collapseWhitespace(alt.instruction)} → Meja Penjahit`
      );
    }
  }

  const storeTxt = formatStoreStocksText(item.storeStocks);

  if (isFullyKosong) {
    subLines.push(`Status: ${getKosongReasonText(item, currentBatchCode)}`);
    subLines.push(`Stok Toko: ${storeTxt || 'Kosong'}`);
  } else {
    const whQty = typeof item.whQty === 'number' ? Math.max(0, item.whQty) : qty;
    const isShort = Boolean(item.isKosong) || whQty < qty;
    if (isShort) {
      const shortQty = Math.max(1, qty - Math.min(qty, whQty));
      subLines.push(`Kurang: *${shortQty} pcs* (${getKosongReasonText(item, currentBatchCode)})`);
      if (storeTxt) {
        subLines.push(`Stok Toko: ${storeTxt}`);
      } else if (item.isKosong) {
        subLines.push('Stok Toko: Kosong');
      }
    }
  }

  appendTreeSubLines(lines, subLines);
  return lines;
}

/**
 * Formatter terpadu pesan WhatsApp Picking Batch (Shopee, TikTok, Website,
 * WooCommerce, Manual Shipment, IG Live, & Blok F) agar rapi dan mudah dibaca di layar HP.
 * 0-byte egress, tanpa ketergantungan jaringan/Supabase.
 */
export function formatWaPickingBatchMessage(options: WaPickingBatchMessageOptions): string {
  const {
    title,
    batchCode,
    batchLabel = 'Batch',
    parentBatchCode,
    seqStart,
    seqEnd,
    seqDate,
    totalOrders,
    invoicePicking,
    items,
    emptyMessage,
    footerNote,
    resolveArea,
  } = options;

  const cleanBatch = collapseWhitespace(batchCode);
  const cleanParent = collapseWhitespace(parentBatchCode);
  const cleanInvoice = collapseWhitespace(invoicePicking);
  const totalSku = items.length;
  const computedTotalQty = items.reduce((s, it) => s + Math.max(1, Number(it.qty_req) || 1), 0);
  const displayTotalQty =
    typeof options.totalPickQty === 'number' && options.totalPickQty >= 0
      ? options.totalPickQty
      : computedTotalQty;

  const lines: string[] = [];
  lines.push(`*${collapseWhitespace(title)}*`);
  if (cleanParent && cleanParent.toUpperCase() !== cleanBatch.toUpperCase()) {
    lines.push(`${batchLabel}: \`${cleanBatch}\` (Induk: ${cleanParent})`);
  } else {
    lines.push(`${batchLabel}: \`${cleanBatch}\``);
  }

  const seqText = formatSeqRange(seqStart, seqEnd);
  const summaryParts: string[] = [];
  if (typeof totalOrders === 'number' && totalOrders > 0) {
    summaryParts.push(`${totalOrders} pesanan`);
  }
  if (totalSku > 0 && totalSku !== displayTotalQty) {
    summaryParts.push(`${totalSku} SKU`);
  }
  if (displayTotalQty > 0) {
    summaryParts.push(`${displayTotalQty} pcs`);
  }

  if (seqText) {
    lines.push(
      summaryParts.length > 0
        ? `Urut: ${seqText} (${summaryParts.join(' · ')})`
        : `Urut: ${seqText}`
    );
  } else if (summaryParts.length > 0) {
    lines.push(`Total: ${summaryParts.join(' · ')}`);
  }

  if (seqDate) {
    lines.push(`Tanggal: ${collapseWhitespace(seqDate)}`);
  }
  if (cleanInvoice) {
    lines.push(`Tag Scan Out WA: \`#OUT ${cleanInvoice}\``);
  }

  if (items.length === 0) {
    lines.push('');
    lines.push(
      emptyMessage ||
        '_Tidak ada item yang perlu diambil di rak gudang pada batch ini._'
    );
    return lines.join('\n');
  }

  const showOrderSeq = typeof totalOrders === 'number' ? totalOrders > 1 : false;

  const byLoc = new Map<string, WaPickingItemInput[]>();
  const kosongItems: WaPickingItemInput[] = [];
  let rackTotalQty = 0;
  let rackShortQty = 0;
  let kosongTotalQty = 0;

  for (const it of items) {
    const qty = Math.max(1, Number(it.qty_req) || 1);
    if (isRealWaPickingLocation(it.lokasi)) {
      const locKey = collapseWhitespace(it.lokasi).toUpperCase();
      if (!byLoc.has(locKey)) byLoc.set(locKey, []);
      byLoc.get(locKey)!.push(it);
      rackTotalQty += qty;
      const whQty = typeof it.whQty === 'number' ? Math.max(0, it.whQty) : qty;
      if (it.isKosong || whQty < qty) {
        rackShortQty += Math.max(1, qty - Math.min(qty, whQty));
      }
    } else {
      kosongItems.push(it);
      kosongTotalQty += qty;
    }
  }

  let runningNumber = 1;

  if (byLoc.size > 0) {
    const rackCountPart = byLoc.size > 1 ? ` · ${byLoc.size} rak` : '';
    const sectionHeader =
      rackShortQty > 0
        ? `*AMBIL DI RAK (${Math.max(0, rackTotalQty - rackShortQty)} pcs${rackCountPart} · kurang ${rackShortQty} pcs)*`
        : `*AMBIL DI RAK (${rackTotalQty} pcs${rackCountPart})*`;

    lines.push('');
    lines.push(SECTION_DIVIDER);
    lines.push(sectionHeader);

    for (const [loc, list] of byLoc.entries()) {
      lines.push('');
      lines.push(formatWaLocationHeader(loc, resolveArea));
      list.forEach((it, idx) => {
        if (idx > 0) lines.push('');
        lines.push(
          ...buildItemBlockLines({
            item: it,
            itemNumber: runningNumber++,
            isFullyKosong: false,
            showOrderSeq,
            currentBatchCode: cleanBatch,
          })
        );
      });
    }
  }

  if (kosongItems.length > 0) {
    lines.push('');
    lines.push(SECTION_DIVIDER);
    lines.push(`*⚠️ TIDAK ADA DI RAK (${kosongTotalQty} pcs)*`);

    kosongItems.forEach((it) => {
      lines.push('');
      lines.push(
        ...buildItemBlockLines({
          item: it,
          itemNumber: runningNumber++,
          isFullyKosong: true,
          showOrderSeq,
          currentBatchCode: cleanBatch,
        })
      );
    });
  }

  if (footerNote || (cleanInvoice && items.length >= 4)) {
    lines.push('');
    lines.push(SECTION_DIVIDER);
    if (footerNote) {
      lines.push(footerNote);
    }
    if (cleanInvoice && items.length >= 4) {
      lines.push('Tag Scan Out via WA Grup:');
      lines.push(`\`#OUT ${cleanInvoice}\``);
    }
  }

  return lines.join('\n');
}
