import { PeminjamanRecord, ProductItem } from '../types';
import { extractSizeFromSku, formatProductNameWithSize, resolveProductName, resolveProductDisplaySize, cleanProductName } from '../utils/sortUtils';
import { buildProductLookupMap, lookupProductBySku } from '../utils/productLookup';
import { getSettings, fetchWmsSettings } from './settings';

export const DEFAULT_ONLINE_PICKING_WA_GROUP = '120363430508883535@g.us';
export const DEFAULT_BLOK_F_PICKING_WA_GROUP = '6289651864089-1537358005@g.us';

/**
 * Tentukan grup WA tujuan untuk pengiriman tugas picking berdasarkan No. SJ / tujuan.
 */
export function resolvePickingWaGroupForSj(params: {
  noSj?: string;
  tujuan?: string;
  onlineWaGroupTarget?: string;
  blokFWaGroupTarget?: string;
  fallbackGroupTarget?: string;
}): { target: string; zone: 'blok_f' | 'online' | 'warehouse'; label: string } {
  const sj = String(params.noSj || '').trim().toUpperCase();
  const tujuan = String(params.tujuan || '').trim().toUpperCase();

  if (sj.endsWith('-BF') || tujuan.includes('[BLOK F]') || tujuan.includes('BLOK F')) {
    return {
      target: String(params.blokFWaGroupTarget || DEFAULT_BLOK_F_PICKING_WA_GROUP).trim(),
      zone: 'blok_f',
      label: 'Grup WA Blok F',
    };
  }

  const isOnlineSj =
    sj.startsWith('SHP-') ||
    sj.startsWith('TTK-') ||
    sj.startsWith('TKT-') ||
    sj.startsWith('TIK-') ||
    sj.startsWith('WEB-') ||
    sj.startsWith('WOO-') ||
    sj.startsWith('LZD-') ||
    sj.startsWith('IGL-');
  const isOnlineTujuan =
    tujuan.startsWith('SHOPEE') ||
    tujuan.startsWith('TIKTOK') ||
    tujuan.startsWith('TOKOPEDIA') ||
    tujuan.startsWith('WEBSITE') ||
    tujuan.startsWith('WOOCOMMERCE') ||
    tujuan.startsWith('LAZADA') ||
    tujuan.startsWith('IG LIVE');

  if (isOnlineSj || isOnlineTujuan) {
    return {
      target: String(params.onlineWaGroupTarget || DEFAULT_ONLINE_PICKING_WA_GROUP).trim(),
      zone: 'online',
      label: 'Grup WA Picking Online',
    };
  }

  return {
    target: String(params.fallbackGroupTarget || getFonnteConfig().groupTarget || '').trim(),
    zone: 'warehouse',
    label: 'Grup WA Gudang',
  };
}

export interface FonnteConfig {
  token: string;
  groupTarget: string;
  autoSendEnabled: boolean;
  waWebhookGasUrl?: string;
}

export interface SendFonnteResult {
  success: boolean;
  message: string;
  response?: any;
}

/**
 * Membersihkan dan menormalkan format nomor WhatsApp Indonesia
 * Contoh: '08123456789' -> '628123456789'
 * Contoh: '+62 812-3456-789' -> '628123456789'
 * Mendukung juga format Group ID Fonnte: '12036302...@g.us'
 */
export function normalizeWhatsAppNumber(phone: string): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  
  // Jika ini adalah Fonnte Group ID (mengandung @g.us)
  if (trimmed.includes('@g.us')) {
    return trimmed;
  }

  // Hapus karakter non-digit kecuali jika ada plus di awal
  let digits = trimmed.replace(/\D/g, '');

  // Format lokal Indonesia (08...) -> 628...
  if (digits.startsWith('08')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  } else if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  }

  return digits;
}

/**
 * Mengambil konfigurasi WhatsApp Fonnte dari LocalStorage
 */
export function getFonnteConfig(): FonnteConfig {
  let token = (localStorage.getItem('wms_fonnte_token') || '').trim();
  let groupTarget = (localStorage.getItem('wms_fonnte_group_target') || '').trim();
  let waWebhookGasUrl = (localStorage.getItem('wms_wa_webhook_gas_url') || '').trim();

  // Fallback ke global database settings jika di localStorage belum tersimpan
  if (!token || !groupTarget) {
    try {
      const globalCfg = getSettings();
      if (!token && globalCfg.fonnte_token) {
        token = globalCfg.fonnte_token.trim();
      }
      if (!groupTarget && globalCfg.fonnte_group_target) {
        groupTarget = globalCfg.fonnte_group_target.trim();
      }
      if (!waWebhookGasUrl && globalCfg.wa_webhook_gas_url) {
        waWebhookGasUrl = globalCfg.wa_webhook_gas_url.trim();
      }
    } catch {}
  }

  const rawAuto = localStorage.getItem('wms_fonnte_auto_send');
  // Default aktif jika token sudah diisi
  const autoSendEnabled = rawAuto !== null ? rawAuto === 'true' : Boolean(token);

  return {
    token,
    groupTarget,
    autoSendEnabled,
    waWebhookGasUrl,
  };
}

/**
 * Menyimpan konfigurasi WhatsApp Fonnte ke LocalStorage
 */
export function saveFonnteConfig(config: Partial<FonnteConfig>) {
  if (config.token !== undefined) {
    localStorage.setItem('wms_fonnte_token', config.token.trim());
  }
  if (config.groupTarget !== undefined) {
    localStorage.setItem('wms_fonnte_group_target', config.groupTarget.trim());
  }
  if (config.autoSendEnabled !== undefined) {
    localStorage.setItem('wms_fonnte_auto_send', String(config.autoSendEnabled));
  }
  if (config.waWebhookGasUrl !== undefined) {
    localStorage.setItem('wms_wa_webhook_gas_url', config.waWebhookGasUrl.trim());
  }
}

/**
 * Mengirim pesan WhatsApp melalui Fonnte API
 */
export async function sendFonnteMessage(
  target: string,
  message: string,
  customToken?: string
): Promise<SendFonnteResult> {
  let token = String(customToken || getFonnteConfig().token || '').trim();
  const cleanTarget = normalizeWhatsAppNumber(target);

  if (!token) {
    try {
      const refreshed = await fetchWmsSettings(false);
      token = String(refreshed?.fonnte_token || getFonnteConfig().token || '').trim();
    } catch {}
  }

  if (!token) {
    return {
      success: false,
      message: 'Token API Fonnte belum diatur. Silakan atur di menu Pengaturan > Integrasi WhatsApp.',
    };
  }

  if (!cleanTarget) {
    return {
      success: false,
      message: 'Nomor WhatsApp tujuan kosong atau tidak valid.',
    };
  }

  if (!message || !message.trim()) {
    return {
      success: false,
      message: 'Isi pesan WhatsApp tidak boleh kosong.',
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append('target', cleanTarget);
    formData.append('message', message.trim());
    if (!cleanTarget.includes('@g.us')) {
      formData.append('countryCode', '62');
    }

    const response = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: {
        'Authorization': token,
      },
      body: formData,
    });

    const data = await response.json().catch(() => ({} as any));
    const explicitlyFailed = data?.status === false || data?.status === 'false';
    const explicitlySucceeded = data?.status === true || data?.status === 'true';

    if (!explicitlyFailed && (explicitlySucceeded || (response.ok && data?.status === undefined))) {
      return {
        success: true,
        message: 'Pesan berhasil dikirim via Fonnte.',
        response: data,
      };
    } else {
      const errMsg = data?.reason || data?.detail || data?.message || 'Gagal mengirim pesan via Fonnte.';
      return {
        success: false,
        message: `Fonnte Error: ${errMsg}`,
        response: data,
      };
    }
  } catch (err) {
    const errText = err instanceof Error ? err.message : 'Koneksi ke server Fonnte gagal.';
    return {
      success: false,
      message: `Gagal terhubung ke API Fonnte: ${errText}`,
    };
  }
}

/**
 * Membuat pesan WhatsApp Picking List untuk Grup WhatsApp Gudang
 */
export function generatePeminjamanGroupMessage(
  record: PeminjamanRecord,
  operatorName?: string,
  noWaPeminjam?: string
): string {
  const items = record.items || [];
  const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const totalItems = items.length;

  const itemsList = items
    .map((it, idx) => {
      const itemNum = idx + 1;
      const cleanSize = it.size || '-';
      const cleanLoc = it.lokasi || 'BLOK F';
      const cleanSku = it.sku || '-';
      return (
        `${itemNum}. 📦 *${it.produk}*\n` +
        `   ├ Size    : *${cleanSize}*\n` +
        `   ├ SKU     : \`${cleanSku}\`\n` +
        `   ├ QTY     : *${it.qty} pcs*\n` +
        `   └ 📍 Lokasi: *${cleanLoc}*`
      );
    })
    .join('\n\n');

  const picPhoneStr = noWaPeminjam ? ` (${noWaPeminjam})` : (record.noWaPeminjam ? ` (${record.noWaPeminjam})` : '');
  const operatorStr = operatorName || record.username || 'Petugas WMS';
  const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    `*🚨 PICKING LIST PEMINJAMAN (SPS)*\n` +
    `*No. Dokumen:* \`${record.noPeminjaman}\`\n\n` +
    `*INFORMASI PEMINJAM:*\n` +
    `• PIC / Peminjam : *${record.namaPeminjam}*${picPhoneStr}\n` +
    `• Keperluan      : ${record.keperluan}\n` +
    `• Tanggal Pinjam : ${record.tglPinjam}\n` +
    `• Waktu Submit   : ${timeStr} WIB\n` +
    `• Operator Input : ${operatorStr}\n\n` +
    `📋 *DAFTAR ITEM UNTUK PICKING (${totalItems} Item / ${totalQty} Pcs):*\n` +
    `${itemsList}\n\n` +
    `Mohon tim gudang segera siapkan barang dan cetak Surat Jalan (SJ).\n` +
    `_Status Sistem: PENDING PICKING_ ⏳`
  );
}

export interface RefillPickingItemParam {
  sku: string;
  nama_produk: string;
  size?: string;
  qty: number;
  lokasi?: string;
  isKosong?: boolean;
}

export interface RefillPickingMessageParams {
  no_sj: string;
  destination: string;
  source?: string;
  tanggal_sj?: string;
  operatorName?: string;
  invoice_picking?: string;
  priorityLabel?: string;
  status?: string;
  items: RefillPickingItemParam[];
}

/**
 * Membuat pesan WhatsApp Picking List Refill / Pengiriman untuk Grup WhatsApp Gudang
 * Menggunakan format terstruktur yang sama persis dengan Picking List Peminjaman (SPS)
 */
export function generateRefillPickingGroupMessage(params: RefillPickingMessageParams): string {
  const items = params.items || [];
  const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const totalItems = items.length;

  const itemsList = items
    .map((it, idx) => {
      const itemNum = idx + 1;
      const cleanSku = (it.sku || '-').trim();
      const lookup = lookupProductBySku(cleanSku, undefined, it.nama_produk, it.size);
      const cleanName = cleanProductName(lookup.nama_produk || it.nama_produk || cleanSku) || cleanSku;
      const rawSize = (it.size || '').trim();
      const cleanSize = (rawSize && rawSize !== '-' && rawSize.toLowerCase() !== 'default')
        ? rawSize
        : (lookup.size !== '-' ? lookup.size : (extractSizeFromSku(cleanSku) !== '-' ? extractSizeFromSku(cleanSku) : '-'));
      const cleanLoc = (it.lokasi && it.lokasi !== '-') ? it.lokasi.trim() : 'Belum Ada Rak';
      const stockNote = it.isKosong && !cleanLoc.toUpperCase().includes('KOSONG') && !cleanLoc.includes('0 pcs')
        ? ' ⚠️ _(Stok 0 - cek fisik)_'
        : '';

      return (
        `${itemNum}. 📦 *${cleanName}*\n` +
        `   ├ Size    : *${cleanSize}*\n` +
        `   ├ SKU     : \`${cleanSku}\`\n` +
        `   ├ QTY     : *${it.qty} pcs*\n` +
        `   └ 📍 Lokasi: *${cleanLoc}*${stockNote}`
      );
    })
    .join('\n\n');

  const operatorStr = params.operatorName || 'Petugas WMS';
  const dateStr = params.tanggal_sj || new Date().toISOString().slice(0, 10);
  const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const sourceStr = params.source || 'Warehouse';
  const destStr = params.destination || 'Toko / Store';
  const invoiceLine = params.invoice_picking ? `• Kode Antrian   : \`${params.invoice_picking}\`\n` : '';
  const priorityLine = params.priorityLabel ? `• Prioritas Rak  : *${params.priorityLabel}*\n` : '';
  const statusStr = params.status || 'PENDING PICKING';

  return (
    `*🚨 PICKING LIST PENGIRIMAN (REFILL)*\n` +
    `*No. Dokumen:* \`${params.no_sj}\`\n\n` +
    `*INFORMASI PENGIRIMAN:*\n` +
    `• Tujuan / Store : *${destStr}*\n` +
    `• Asal Gudang    : ${sourceStr}\n` +
    priorityLine +
    `• Tanggal SJ     : ${dateStr}\n` +
    `• Waktu Submit   : ${timeStr} WIB\n` +
    `• Operator Input : ${operatorStr}\n` +
    invoiceLine +
    `\n📋 *DAFTAR ITEM UNTUK PICKING (${totalItems} Item / ${totalQty} Pcs):*\n` +
    `${itemsList}\n\n` +
    `Mohon tim gudang segera siapkan barang dan cetak Surat Jalan (SJ).\n` +
    `_Status Sistem: ${statusStr}_ ⏳`
  );
}

/**
 * Membuat pesan WhatsApp notifikasi ke nomor pribadi peminjam
 */
export function generatePeminjamanPersonalMessage(
  record: PeminjamanRecord,
  operatorName?: string
): string {
  const items = record.items || [];
  const totalQty = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);

  const itemsList = items
    .map((it, idx) => {
      return `${idx + 1}. *${it.produk}* | Size: *${it.size || '-'}* | Qty: *${it.qty} pcs*`;
    })
    .join('\n');

  const operatorStr = operatorName || record.username || 'Petugas Gudang';

  return (
    `Halo Kak *${record.namaPeminjam}* 👋,\n\n` +
    `Pengajuan peminjaman produk kamu telah *BERHASIL KAMI TERIMA* di sistem Gudang:\n\n` +
    `📄 *DATA PEMINJAMAN*\n` +
    `• No. Dokumen : *${record.noPeminjaman}*\n` +
    `• Keperluan   : ${record.keperluan}\n` +
    `• Tgl Pinjam  : ${record.tglPinjam}\n` +
    `• Penerima    : ${operatorStr}\n\n` +
    `📦 *DAFTAR PRODUK (${totalQty} pcs):*\n` +
    `${itemsList}\n\n` +
    `Data peminjaman ini telah kami kirimkan ke tim gudang untuk proses picking & penyiapan fisik barang.\n` +
    `Silakan konfirmasi ke petugas gudang saat pengambilan barang fisik ya. Terima kasih! 🙏✨\n\n` +
    `_WMS Chocochips Warehouse_`
  );
}

/**
 * Mengirimkan otomatis kedua notifikasi WA (Grup Gudang + Pribadi Peminjam)
 */
export async function sendPeminjamanAutoWhatsApp(
  record: PeminjamanRecord,
  options?: {
    noWaPeminjam?: string;
    operatorName?: string;
    sendGroup?: boolean;
    sendPersonal?: boolean;
  }
): Promise<{
  group: { attempted: boolean; success: boolean; message: string };
  personal: { attempted: boolean; success: boolean; message: string };
}> {
  const config = getFonnteConfig();
  const shouldSendGroup = options?.sendGroup !== undefined ? options.sendGroup : true;
  const shouldSendPersonal = options?.sendPersonal !== undefined ? options.sendPersonal : true;

  const result = {
    group: { attempted: false, success: false, message: 'Tidak dikirim' },
    personal: { attempted: false, success: false, message: 'Tidak dikirim' },
  };

  if (!config.token) {
    result.group.message = 'Token Fonnte belum diatur di Pengaturan';
    result.personal.message = 'Token Fonnte belum diatur di Pengaturan';
    return result;
  }

  // 1. Kirim Picking List ke Grup WhatsApp Gudang
  if (shouldSendGroup && config.groupTarget) {
    result.group.attempted = true;
    const groupMsg = generatePeminjamanGroupMessage(
      record,
      options?.operatorName,
      options?.noWaPeminjam || record.noWaPeminjam
    );
    const sendRes = await sendFonnteMessage(config.groupTarget, groupMsg, config.token);
    result.group.success = sendRes.success;
    result.group.message = sendRes.message;
  } else if (shouldSendGroup && !config.groupTarget) {
    result.group.message = 'Nomor grup WhatsApp gudang belum diatur di Pengaturan';
  }

  // 2. Kirim Notifikasi Pengajuan ke Nomor Pribadi Peminjam
  const personalTarget = options?.noWaPeminjam || record.noWaPeminjam || '';
  if (shouldSendPersonal && personalTarget.trim()) {
    result.personal.attempted = true;
    const personalMsg = generatePeminjamanPersonalMessage(record, options?.operatorName);
    const sendRes = await sendFonnteMessage(personalTarget, personalMsg, config.token);
    result.personal.success = sendRes.success;
    result.personal.message = sendRes.message;
  } else if (shouldSendPersonal && !personalTarget.trim()) {
    result.personal.message = 'Nomor WhatsApp peminjam belum diisi';
  }

  return result;
}

/**
 * Membuat link WhatsApp Web / wa.me untuk fallback pengiriman manual
 */
export function getWhatsAppWebUrl(phone: string, text: string): string {
  const cleanPhone = normalizeWhatsAppNumber(phone);
  const encodedText = encodeURIComponent(text);
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  return `https://api.whatsapp.com/send?text=${encodedText}`;
}

export interface SuratJalanSelisihItemParam {
  sku: string;
  nama_produk: string;
  size?: string;
  qty_sj: number;
  qty_scan: number;
  selisih?: number;
  lokasi?: string;
  is_unexpected?: boolean;
}

export interface SuratJalanSelisihMessageParams {
  no_sj: string;
  destination: string;
  source?: string;
  tanggal_sj?: string;
  items: SuratJalanSelisihItemParam[];
  productCatalog?: ProductItem[];
  type?: 'kurang' | 'lebih' | 'semua';
}

/**
 * Membuat format pesan WhatsApp untuk pelaporan selisih pengecekan Surat Jalan (Kurang / Lebih).
 * Menjamin nama produk selalu memuat Size / Ukuran dengan jelas dan rapi.
 */
export function generateSuratJalanSelisihMessage(params: SuratJalanSelisihMessageParams): string {
  const { no_sj, destination, items = [], productCatalog = [], type = 'kurang' } = params;

  // Filter items
  const kurangItems = items.filter(it => {
    const selisih = it.selisih !== undefined ? it.selisih : (it.qty_scan - it.qty_sj);
    return selisih < 0 || it.qty_scan < it.qty_sj;
  });

  const lebihItems = items.filter(it => {
    const selisih = it.selisih !== undefined ? it.selisih : (it.qty_scan - it.qty_sj);
    return selisih > 0 || it.qty_scan > it.qty_sj || Boolean(it.is_unexpected);
  });

  const catalogMap = buildProductLookupMap(productCatalog);

  const formatItemRow = (it: SuratJalanSelisihItemParam, idx: number, mode: 'kurang' | 'lebih') => {
    const cleanSku = (it.sku || '').trim().toUpperCase();
    const prod = catalogMap.get(cleanSku);

    const lokasi = it.lokasi || prod?.lokasi || (prod as any)?.location || 'Tidak diketahui';
    
    // Sizing resolution: explicit size -> catalog size -> SKU code pattern
    const resolvedSize = resolveProductDisplaySize(
      cleanSku,
      it.size,
      prod?.s ? String(prod.s) : ((prod as any)?.size ? String((prod as any).size) : undefined)
    ) || extractSizeFromSku(cleanSku);

    const displaySize = (resolvedSize && resolvedSize !== '-') ? resolvedSize : (it.size || '-');
    const baseName = resolveProductName(cleanSku, it.nama_produk, prod);
    
    // Guarantee that the product name clearly incorporates the size
    const nameWithSize = (displaySize !== '-' && !baseName.toUpperCase().includes(displaySize.toUpperCase()))
      ? `${baseName} (Size: ${displaySize})`
      : formatProductNameWithSize(baseName, displaySize !== '-' ? displaySize : undefined);

    const diffQty = mode === 'kurang'
      ? (it.selisih !== undefined && it.selisih < 0 ? Math.abs(it.selisih) : Math.max(0, it.qty_sj - it.qty_scan))
      : (it.selisih !== undefined && it.selisih > 0 ? it.selisih : Math.max(0, it.qty_scan - it.qty_sj));

    const diffLabel = mode === 'kurang' ? 'Kurang' : 'Lebih';

    return `${idx + 1}. ${it.sku} - *${nameWithSize}*\n   • Size: *${displaySize}*\n   • ${diffLabel}: *${diffQty} pcs*\n   • Lokasi Picking: ${lokasi}`;
  };

  let title = `*⚠️ Pengecekan Surat Jalan - Selisih (Kurang)*`;
  if (type === 'lebih') {
    title = `*⚠️ Pengecekan Surat Jalan - Selisih (Lebih)*`;
  } else if (type === 'semua' && lebihItems.length > 0 && kurangItems.length > 0) {
    title = `*⚠️ Pengecekan Surat Jalan - Rekap Selisih*`;
  }

  let body = `${title}\nNo Surat Jalan: *${no_sj}*\nTujuan: *${destination}*\n`;

  if (type === 'kurang' || (type === 'semua' && kurangItems.length > 0)) {
    body += `\n*Daftar Barang Kurang:*\n${kurangItems.map((it, idx) => formatItemRow(it, idx, 'kurang')).join('\n\n')}\n`;
  }

  if (type === 'lebih' || (type === 'semua' && lebihItems.length > 0)) {
    body += `\n*Daftar Barang Lebih / Tidak Terdaftar:*\n${lebihItems.map((it, idx) => formatItemRow(it, idx, 'lebih')).join('\n\n')}\n`;
  }

  if (type === 'kurang' || (type === 'semua' && kurangItems.length > 0)) {
    body += `\nTolong dicek kembali ya, takutnya lupa belum diambil. Terima kasih.`;
  } else {
    body += `\nMohon diverifikasi kembali data kelebihan fisik ini. Terima kasih.`;
  }

  return body;
}
