import { supabaseFetch } from './supabase';
import { sendFonnteMessage, getFonnteConfig, normalizeWhatsAppNumber } from './whatsapp';
import { PickingListItem } from '../types';

function cleanOperatorName(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'Picker WA';
  if (s.includes('|')) {
    const left = s.split('|')[0].trim();
    if (left) return left;
  }
  return s;
}

const inFlightInvoices = new Set<string>();
const alertedInvoices = new Set<string>();
const recentlySyncedInvoices = new Map<string, number>();
const pendingSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

const PICKING_SYNC_DEBOUNCE_MS = 1500;
const PICKING_SYNC_COOLDOWN_MS = 20_000;

/**
 * Client-side realtime fallback untuk sinkronisasi scan WA / Web `#OUT [invoice_picking]` -> `picking_list`.
 * - Menyelaraskan SELURUH baris dalam 1 `invoice_picking` (bukan hanya 1 SKU)
 * - Debounce 1.5 detik + cooldown 20 detik per invoice agar burst INSERT 30+ baris dari 1 scan WA
 *   hanya memicu maksimal 1 pengecekan per tab aktif (dan di-skip di background tab).
 * - Idempoten: jika GAS server-side sudah memperbarui baris ke status & qty yang sama, tidak melakukan PATCH ulang.
 */
export async function processPickingSync(logEntry: any) {
  const rawInvoice = String(logEntry?.invoice || '').trim().toUpperCase();
  const logType = String(logEntry?.type || '').trim().toUpperCase();
  if (!rawInvoice || !rawInvoice.startsWith('WA')) {
    return;
  }
  if (!['OUT', 'ADJ_OUT', 'IN', 'ADJ_IN'].includes(logType)) {
    return;
  }
  if (typeof document !== 'undefined' && document.hidden) {
    return;
  }
  if (inFlightInvoices.has(rawInvoice)) {
    return;
  }
  const lastSyncedAt = recentlySyncedInvoices.get(rawInvoice);
  if (lastSyncedAt && Date.now() - lastSyncedAt < PICKING_SYNC_COOLDOWN_MS) {
    return;
  }

  const existingTimer = pendingSyncTimers.get(rawInvoice);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  pendingSyncTimers.set(
    rawInvoice,
    setTimeout(() => {
      pendingSyncTimers.delete(rawInvoice);
      void executePickingSync(rawInvoice, logEntry);
    }, PICKING_SYNC_DEBOUNCE_MS)
  );
}

async function executePickingSync(rawInvoice: string, logEntry: any) {
  if (inFlightInvoices.has(rawInvoice)) return;
  const lastSyncedAt = recentlySyncedInvoices.get(rawInvoice);
  if (lastSyncedAt && Date.now() - lastSyncedAt < PICKING_SYNC_COOLDOWN_MS) return;

  inFlightInvoices.add(rawInvoice);
  try {
    // 1. Ambil seluruh baris picking_list untuk invoice_picking ini
    const pickingRows = await supabaseFetch<PickingListItem[]>(
      'picking_list',
      'GET',
      null,
      `select=id,no_sj,sku,qty_req,qty_picked,status,lokasi,picker_name,invoice_picking&invoice_picking=ilike.${encodeURIComponent(rawInvoice)}&limit=1000`
    );

    if (!pickingRows || pickingRows.length === 0) {
      return;
    }

    // 2. Ambil seluruh log_produk untuk invoice ini agar multi-rak & multi-pesan terakumulasi presisi
    const allLogs = await supabaseFetch<
      Array<{ type?: string; sku?: string; qty?: number; lokasi?: string; operator?: string }>
    >(
      'log_produk',
      'GET',
      null,
      `select=type,sku,qty,lokasi,operator&invoice=ilike.${encodeURIComponent(rawInvoice)}&limit=2000`
    );

    if (!allLogs || !Array.isArray(allLogs) || allLogs.length === 0) return;

    const qtyBySku = new Map<string, number>();
    const locMapBySku = new Map<string, Map<string, number>>();
    const pickerBySku = new Map<string, string>();
    const fallbackPicker = cleanOperatorName(logEntry?.operator);

    for (const log of allLogs) {
      const sku = String(log.sku || '').trim().toUpperCase();
      if (!sku) continue;
      const type = String(log.type || '').trim().toUpperCase();
      const qty = Number(log.qty) || 0;
      if (qty <= 0) continue;

      const lok = String(log.lokasi || '').trim().toUpperCase();
      if (!locMapBySku.has(sku)) locMapBySku.set(sku, new Map<string, number>());
      const lokMap = locMapBySku.get(sku)!;

      if (type === 'OUT' || type === 'ADJ_OUT') {
        qtyBySku.set(sku, (qtyBySku.get(sku) || 0) + qty);
        if (lok && lok !== '-' && lok !== 'WAREHOUSE') {
          lokMap.set(lok, (lokMap.get(lok) || 0) + qty);
        }
        if (log.operator) {
          pickerBySku.set(sku, cleanOperatorName(log.operator));
        }
      } else if (type === 'IN' || type === 'ADJ_IN') {
        qtyBySku.set(sku, (qtyBySku.get(sku) || 0) - qty);
        if (lok && lokMap.has(lok)) {
          lokMap.set(lok, Math.max(0, (lokMap.get(lok) || 0) - qty));
        }
      }
    }

    // 3. Patch hanya baris yang berbeda (idempoten & bounded parallel concurrency 8)
    const rowsToPatch: Array<{ id: string | number; body: Record<string, any> }> = [];
    const anomalies: Array<{ sku: string; req: number; picked: number }> = [];

    for (const row of pickingRows) {
      const skuUpper = String(row.sku || '').trim().toUpperCase();
      const pickedQty = Math.max(0, qtyBySku.get(skuUpper) || 0);
      const reqQty = Number(row.qty_req) || 0;

      if (pickedQty !== reqQty) {
        anomalies.push({ sku: skuUpper, req: reqQty, picked: pickedQty });
      }

      let lokSummary = row.lokasi || '-';
      if (pickedQty > 0) {
        const lokMap = locMapBySku.get(skuUpper);
        if (lokMap && lokMap.size > 0) {
          const validEntries = Array.from(lokMap.entries()).filter(([, q]) => q > 0);
          if (validEntries.length > 0) {
            lokSummary = validEntries
              .map(([l, q]) => (validEntries.length > 1 ? `${l} (${q})` : l))
              .join(', ');
          }
        }
      }

      const actualPicker =
        pickerBySku.get(skuUpper) ||
        (row.picker_name ? String(row.picker_name).trim() : '') ||
        fallbackPicker;

      const alreadySynced =
        row.status === 'SELESAI' &&
        Number(row.qty_picked || 0) === pickedQty &&
        (row.picker_name || '') === actualPicker &&
        (row.lokasi || '-') === lokSummary;

      if (!alreadySynced) {
        rowsToPatch.push({
          id: row.id,
          body: {
            qty_picked: pickedQty,
            status: 'SELESAI',
            picker_name: actualPicker,
            lokasi: lokSummary,
          },
        });
      }
    }

    if (rowsToPatch.length > 0) {
      const CONCURRENCY = 8;
      for (let i = 0; i < rowsToPatch.length; i += CONCURRENCY) {
        const chunk = rowsToPatch.slice(i, i + CONCURRENCY);
        await Promise.all(
          chunk.map((item) =>
            supabaseFetch('picking_list', 'PATCH', item.body, `id=eq.${item.id}`).catch((err) => {
              console.warn(`[PickingSync] Patch id=${item.id} failed:`, err);
            })
          )
        );
      }

      // Safety sweep agar 0 baris tertinggal non-SELESAI pada invoice ini
      await supabaseFetch(
        'picking_list',
        'PATCH',
        { status: 'SELESAI', picker_name: fallbackPicker },
        `invoice_picking=ilike.${encodeURIComponent(rawInvoice)}&status=neq.SELESAI`
      ).catch(() => {});

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('wms_picking_list_updated', { detail: { invoice: rawInvoice } }));
        window.dispatchEvent(new CustomEvent('picking_list_updated', { detail: { invoice: rawInvoice } }));
      }
      console.log(
        `[PickingSync] Auto-completed invoice ${rawInvoice} (${pickingRows[0]?.no_sj}): ${rowsToPatch.length}/${pickingRows.length} rows updated`
      );
    }

    // 4. Kirim 1 ringkasan peringatan via Fonnte (anti-spam per invoice) jika ada selisih kurang/lebih
    if (anomalies.length > 0 && rowsToPatch.length > 0 && !alertedInvoices.has(rawInvoice)) {
      const fonnteCfg = getFonnteConfig();
      if (fonnteCfg.token && fonnteCfg.groupTarget && fonnteCfg.autoSendEnabled) {
        alertedInvoices.add(rawInvoice);
        const targetGroup = normalizeWhatsAppNumber(fonnteCfg.groupTarget);
        const noSj = pickingRows[0]?.no_sj || rawInvoice;
        const lines = anomalies.slice(0, 12).map((a) => {
          const diff = a.req - a.picked;
          const label = diff > 0 ? `Kurang ${diff}` : `Lebih ${Math.abs(diff)}`;
          return `• \`${a.sku}\`: ${a.picked}/${a.req} pcs (${label})`;
        });
        if (anomalies.length > 12) {
          lines.push(`• ...dan ${anomalies.length - 12} SKU lainnya`);
        }
        const pesan =
          `⚠️ *[Picking WA Selesai Sebagian / Selisih]*\n` +
          `Surat Jalan: *${noSj}*\n` +
          `Invoice: \`${rawInvoice}\`\n` +
          `Picker: ${fallbackPicker}\n` +
          `Status Tugas Picking: *SELESAI (Dapat Lanjutkan Sisa)*\n\n` +
          lines.join('\n');
        await sendFonnteMessage(targetGroup, pesan, fonnteCfg.token).catch(() => {});
      }
    }
  } catch (err) {
    console.error('[PickingSync] Error processing log entry:', err);
  } finally {
    inFlightInvoices.delete(rawInvoice);
    if (recentlySyncedInvoices.size > 100) {
      recentlySyncedInvoices.clear();
    }
    recentlySyncedInvoices.set(rawInvoice, Date.now());
  }
}
