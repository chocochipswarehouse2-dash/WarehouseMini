/**
 * Dashboard Widget Registry & Per-User Layout Service
 *
 * Penyimpanan lokal per akun (`localStorage`) → **0 byte egress Supabase**.
 * Widget yang disembunyikan tidak di-mount sehingga tidak menembak query apa pun.
 */

import { UserSession } from '../types';
import {
  canAccessBalancingAnalytics,
  canAccessInternalRequestTab,
  canAgenda,
  hasPermission,
  isStoreAccountSession,
  isSuperadmin,
} from './permissions';
import { canAccessOrderAnalyticsTab } from './orderAnalyticsService';

export type DashboardWidgetId =
  | 'work_tools'
  | 'kpi_summary'
  | 'warehouse_capacity'
  | 'manual_alter'
  | 'scan_anomalies'
  | 'picking_queue'
  | 'recount_queue'
  | 'agenda_upcoming'
  | 'active_projects'
  | 'recent_logs'
  | 'quick_ops'
  | 'marketplace_orders'
  | 'internal_request'
  | 'resolusi_retur'
  | 'order_analytics_mini'
  | 'balancing_stock_mini';

export type DashboardWidgetCategory = 'pesanan' | 'gudang' | 'analisa' | 'agenda_alat';
export type DashboardWidgetSpan = 4 | 6 | 8 | 12;
export type DashboardWidgetHeight = 'compact' | 'standard' | 'expanded';

export interface DashboardWidgetLayoutItem {
  id: DashboardWidgetId;
  visible: boolean;
  span: DashboardWidgetSpan;
  height: DashboardWidgetHeight;
}

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  title: string;
  shortDesc: string;
  category: DashboardWidgetCategory;
  defaultVisible: boolean;
  defaultSpan: DashboardWidgetSpan;
  defaultHeight: DashboardWidgetHeight;
  allowedSpans: DashboardWidgetSpan[];
  isAllowed: (session: UserSession | null) => boolean;
}

const STORAGE_KEY_PREFIX = 'wms_dashboard_widgets_v1_';

export function getDashboardWidgetRegistry(): DashboardWidgetMeta[] {
  return [
    {
      id: 'work_tools',
      title: 'Alat Bantu Kerja',
      shortDesc: 'Pintasan cepat ke menu operasional harian.',
      category: 'agenda_alat',
      defaultVisible: true,
      defaultSpan: 12,
      defaultHeight: 'standard',
      allowedSpans: [12],
      isAllowed: () => true,
    },
    {
      id: 'kpi_summary',
      title: 'Ringkasan Utama',
      shortDesc: '4 angka penting: pesanan, picking, kapasitas, dan anomali.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 12,
      defaultHeight: 'standard',
      allowedSpans: [12],
      isAllowed: () => true,
    },
    {
      id: 'warehouse_capacity',
      title: 'Kapasitas Gudang & Blok F',
      shortDesc: 'Persentase isi rak gudang utama, Shopee, TikTok, Studio, dan IG Live.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 12,
      defaultHeight: 'standard',
      allowedSpans: [8, 12],
      isAllowed: (s) => !isStoreAccountSession(s),
    },
    {
      id: 'manual_alter',
      title: 'Pesanan Manual & Alter',
      shortDesc: 'Rekap pesanan baru, diproses, dan selesai dari Store.',
      category: 'pesanan',
      defaultVisible: true,
      defaultSpan: 8,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) =>
        isSuperadmin(s) || hasPermission(s, 'tab_ops_pesanan_manual_shipment') || isStoreAccountSession(s),
    },
    {
      id: 'scan_anomalies',
      title: 'Anomali Data Scan & Rak',
      shortDesc: 'Deteksi SKU tidak valid, lokasi anomali, dan stok selisih.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 4,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => !isStoreAccountSession(s),
    },
    {
      id: 'marketplace_orders',
      title: 'Pesanan Marketplace',
      shortDesc: 'Ringkasan Siap, Proses, dan Pickup dari Shopee, TikTok, Website, dan Woo.',
      category: 'pesanan',
      defaultVisible: false,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) =>
        !isStoreAccountSession(s) &&
        (isSuperadmin(s) ||
          hasPermission(s, 'tab_ops_pesanan_shopee') ||
          hasPermission(s, 'tab_ops_pesanan_tiktok') ||
          hasPermission(s, 'tab_ops_pesanan_website') ||
          hasPermission(s, 'tab_ops_pesanan_woocommerce')),
    },
    {
      id: 'internal_request',
      title: 'Internal Request',
      shortDesc: 'Pantau Draft, Siap Diproses, Dalam Pengiriman, dan Notif Retur.',
      category: 'pesanan',
      defaultVisible: false,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => canAccessInternalRequestTab(s),
    },
    {
      id: 'resolusi_retur',
      title: 'Pusat Resolusi & Retur',
      shortDesc: 'Tiket retur aktif beserta progres penerimaan dan pengganti.',
      category: 'pesanan',
      defaultVisible: false,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) =>
        !isStoreAccountSession(s) &&
        (isSuperadmin(s) ||
          hasPermission(s, 'menu_ops_resolusi') ||
          hasPermission(s, 'tab_ops_resolusi_retur')),
    },
    {
      id: 'order_analytics_mini',
      title: 'Analisa Pesanan (7 Hari)',
      shortDesc: 'Grafik tren jumlah pesanan harian dan 3 kanal teratas.',
      category: 'analisa',
      defaultVisible: false,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => canAccessOrderAnalyticsTab(s),
    },
    {
      id: 'balancing_stock_mini',
      title: 'Balancing Stok',
      shortDesc: 'Ringkasan saran mutasi antar toko, replenish, dan tarik online (Qty).',
      category: 'analisa',
      defaultVisible: false,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => canAccessBalancingAnalytics(s),
    },
    {
      id: 'picking_queue',
      title: 'Antrean Tugas Picking',
      shortDesc: 'Daftar SJ aktif yang menunggu atau sedang diambil picker.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => !isStoreAccountSession(s),
    },
    {
      id: 'recount_queue',
      title: 'Antrean Hitung Ulang',
      shortDesc: 'Kode produksi yang menunggu audit hitung ulang.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => !isStoreAccountSession(s),
    },
    {
      id: 'agenda_upcoming',
      title: 'Jadwal Kerja & Agenda',
      shortDesc: 'Agenda terdekat dan jadwal operasional tim.',
      category: 'agenda_alat',
      defaultVisible: true,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => canAgenda(s),
    },
    {
      id: 'active_projects',
      title: 'Proyek Berjalan',
      shortDesc: 'Progres milestone proyek aktif tim.',
      category: 'agenda_alat',
      defaultVisible: true,
      defaultSpan: 6,
      defaultHeight: 'standard',
      allowedSpans: [4, 6, 8, 12],
      isAllowed: (s) => canAgenda(s),
    },
    {
      id: 'recent_logs',
      title: 'Mutasi Stok Terkini',
      shortDesc: 'Riwayat scan masuk, keluar, dan penyesuaian terbaru.',
      category: 'gudang',
      defaultVisible: true,
      defaultSpan: 12,
      defaultHeight: 'standard',
      allowedSpans: [6, 8, 12],
      isAllowed: (s) => !isStoreAccountSession(s),
    },
    {
      id: 'quick_ops',
      title: 'Popup & Alat Cepat',
      shortDesc: 'Akses cepat popup produksi, scanner, barcode, chat, dan JNE.',
      category: 'agenda_alat',
      defaultVisible: true,
      defaultSpan: 12,
      defaultHeight: 'standard',
      allowedSpans: [12],
      isAllowed: () => true,
    },
  ];
}

export function getAllowedWidgetsForSession(session: UserSession | null): DashboardWidgetMeta[] {
  return getDashboardWidgetRegistry().filter((w) => w.isAllowed(session));
}

function getStorageKey(session: UserSession | null): string {
  const userKey = String(session?.username || session?.nik || 'guest')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `${STORAGE_KEY_PREFIX}${userKey}`;
}

export function buildDefaultWidgetLayout(session: UserSession | null): DashboardWidgetLayoutItem[] {
  return getAllowedWidgetsForSession(session).map((meta) => ({
    id: meta.id,
    visible: meta.defaultVisible,
    span: meta.defaultSpan,
    height: meta.defaultHeight,
  }));
}

export function loadDashboardWidgetLayout(session: UserSession | null): DashboardWidgetLayoutItem[] {
  const allowed = getAllowedWidgetsForSession(session);
  const allowedMap = new Map(allowed.map((w) => [w.id, w]));

  try {
    const raw = localStorage.getItem(getStorageKey(session));
    if (!raw) return buildDefaultWidgetLayout(session);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return buildDefaultWidgetLayout(session);

    const seen = new Set<DashboardWidgetId>();
    const result: DashboardWidgetLayoutItem[] = [];

    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const meta = allowedMap.get(item.id as DashboardWidgetId);
      if (!meta || seen.has(meta.id)) continue;
      seen.add(meta.id);

      const spanNum = Number(item.span) as DashboardWidgetSpan;
      const safeSpan = meta.allowedSpans.includes(spanNum) ? spanNum : meta.defaultSpan;
      const safeHeight: DashboardWidgetHeight =
        item.height === 'compact' || item.height === 'expanded' ? item.height : 'standard';

      result.push({
        id: meta.id,
        visible: typeof item.visible === 'boolean' ? item.visible : meta.defaultVisible,
        span: safeSpan,
        height: safeHeight,
      });
    }

    // Tambahkan widget baru yang belum tercatat di layout lama
    for (const meta of allowed) {
      if (!seen.has(meta.id)) {
        result.push({
          id: meta.id,
          visible: meta.defaultVisible,
          span: meta.defaultSpan,
          height: meta.defaultHeight,
        });
      }
    }

    return result;
  } catch {
    return buildDefaultWidgetLayout(session);
  }
}

export function saveDashboardWidgetLayout(
  session: UserSession | null,
  layout: DashboardWidgetLayoutItem[]
): void {
  try {
    localStorage.setItem(getStorageKey(session), JSON.stringify(layout));
  } catch {}
}

export function resetDashboardWidgetLayout(
  session: UserSession | null
): DashboardWidgetLayoutItem[] {
  const defaults = buildDefaultWidgetLayout(session);
  saveDashboardWidgetLayout(session, defaults);
  return defaults;
}

export function getSpanLabel(span: DashboardWidgetSpan): string {
  switch (span) {
    case 4:
      return '1/3';
    case 6:
      return '1/2';
    case 8:
      return '2/3';
    default:
      return 'Penuh';
  }
}
