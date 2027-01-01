import type { ActivePage, UserSession } from '../types';
import {
  canAccessAgendaTasks,
  canAccessBalancingAnalytics,
  canAccessJneRekap,
  canAccessLiveChat,
  canAccessPackingHandover,
  canAccessPackingScan,
  canAccessPage,
  canAccessSettings,
  canAccessWmsAi,
  canPacking,
  canProduksi,
  canViewSopWorkflow,
  canAccessActivityLog,
  hasPermission,
  isStoreAccountSession,
  isSuperadmin,
  isWarehouseAccountOnly,
} from '../services/permissions';
import { partialSearchMatch } from './sortUtils';

export type WmsNavGroup = 'halaman' | 'subtab' | 'fitur' | 'hr';

export type WmsNavIconKey =
  | 'dashboard'
  | 'chat'
  | 'agenda'
  | 'pesanan'
  | 'store'
  | 'shopee'
  | 'tiktok'
  | 'website'
  | 'iglive'
  | 'woocommerce'
  | 'resolusi'
  | 'retur'
  | 'refund'
  | 'gagal'
  | 'jne'
  | 'balancing'
  | 'produksi'
  | 'hitung_ulang'
  | 'trello'
  | 'loading_dock'
  | 'picking'
  | 'packing'
  | 'handover'
  | 'inventory'
  | 'capacity'
  | 'visual_3d'
  | 'relokasi'
  | 'putaway'
  | 'scanner'
  | 'logs'
  | 'anomali'
  | 'import'
  | 'export'
  | 'purge'
  | 'katalog'
  | 'qc'
  | 'peminjaman'
  | 'label'
  | 'qr'
  | 'barcode'
  | 'csv'
  | 'karyawan'
  | 'presensi'
  | 'roster'
  | 'lembur_cuti'
  | 'approval'
  | 'hr_rekap'
  | 'settings'
  | 'opname'
  | 'ai'
  | 'profile'
  | 'theme'
  | 'update'
  | 'sop';

export type WmsNavAction =
  | { type: 'page'; page: ActivePage }
  | {
      type: 'pesanan_tab';
      tab: 'manual_shipment' | 'shopee' | 'website' | 'iglive' | 'tiktok' | 'woocommerce';
      manualSubTab?: 'form' | 'rekap' | 'alter';
    }
  | { type: 'resolusi_tab'; tab: 'retur' | 'refund' | 'gagal_kirim' }
  | {
      type: 'loading_dock_tab';
      tab: 'penerimaan' | 'pengiriman' | 'transfer_order' | 'picking_tasks';
    }
  | {
      type: 'inventory_tab';
      tab: 'inventory' | 'capacity' | 'visual_3d' | 'logs' | 'scanner';
    }
  | {
      type: 'rack_tool';
      tool: 'relocation' | 'putaway' | 'recommendation';
    }
  | { type: 'packing_mode'; mode: 'packing' | 'handover' }
  | {
      type: 'produksi_tab';
      tab: 'input' | 'riwayat' | 'audit_hitung_ulang' | 'qc_pengerjaan';
    }
  | { type: 'cetak_label_tab'; tab: 'qr_prefix' | 'paket' | 'barcode' }
  | { type: 'agenda_tab'; tab: 'calendar' | 'tasks' | 'project' | 'notes' }
  | { type: 'hr_approval_tab'; section: 'lembur' | 'cuti' | 'izin_pulang' }
  | { type: 'settings_tab'; tab: 'opname' | 'users' | 'roles' | 'sop_access' | 'database' | 'outlets' }
  | {
      type: 'popup';
      popup:
        | 'scanner'
        | 'produksi_input'
        | 'hitung_ulang'
        | 'anomaly'
        | 'lokasi_export'
        | 'import_stok'
        | 'location_purge'
        | 'ai'
        | 'update_db'
        | 'profile'
        | 'theme'
        | 'app_update';
    };

export interface WmsSearchNavItem {
  id: string;
  title: string;
  subtitle: string;
  parentLabel?: string;
  group: WmsNavGroup;
  iconKey: WmsNavIconKey;
  keywords: string;
  action: WmsNavAction;
  /** Digunakan untuk menandai badge "Sedang dibuka" jika cocok dengan activePage */
  matchPage?: ActivePage;
}

const RECENT_STORAGE_PREFIX = 'wms_nav_recent_v1_';

function isPeminjamOnlyFallback(session: UserSession): boolean {
  const role = String(session.role || '').trim().toLowerCase();
  const uname = String(session.username || '').trim().toLowerCase();
  if (role === 'peminjaman' || uname.startsWith('sps') || uname.includes('peminjam')) {
    return true;
  }
  return false;
}

/**
 * Menghasilkan daftar lengkap halaman, sub-tab, dan fitur operasional
 * yang BOLEH diakses oleh session saat ini.
 * Catatan keamanan & egres: murni client-side (0 byte egress), tidak pernah menampilkan menu produk
 * atau fitur di luar hak akses role user.
 */
export function getAccessibleNavigationItems(session: UserSession | null): WmsSearchNavItem[] {
  if (!session) return [];

  const userIsAdmin = isSuperadmin(session);
  const isStore = isStoreAccountSession(session);
  const userCanAccessSettings = canAccessSettings(session);
  const userCanAccessAi = canAccessWmsAi(session);

  const canDashboard = canAccessPage(session, 'dashboard');
  const canLiveChat = canAccessLiveChat(session);
  const canAgenda = canAccessPage(session, 'agenda');
  const canPesanan = canAccessPage(session, 'pesanan_saya');
  const canResolusi = !isStore && canAccessPage(session, 'pusat_resolusi');
  const canJneRekap = canAccessJneRekap(session);
  const canBalancing = canAccessBalancingAnalytics(session);
  const canOpenProduksi = !isStore && canProduksi(session);
  const canTrello = canAccessPage(session, 'trello_up');
  const canLoadingDock = !isStore && canAccessPage(session, 'loading_dock');
  const canOpenPacking = !isStore && canPacking(session);
  const canInventory = canAccessPage(session, 'inventory');
  const canKatalog = canAccessPage(session, 'katalog_produk');
  const canQc = !isStore && canAccessPage(session, 'perbaikan');
  const canPeminjaman = canAccessPage(session, 'peminjaman');
  const canCetakLabel = canAccessPage(session, 'cetak_label');
  const canCsvBarcode = canAccessPage(session, 'csv_barcode');
  const canCsvDistribusi = canAccessPage(session, 'csv_distribusi');
  const canSopWorkflow = canViewSopWorkflow(session);
  const canActivityLog = canAccessActivityLog(session);

  const canKaryawan = !isStore && canAccessPage(session, 'karyawan');
  const canPresensi = !isStore && canAccessPage(session, 'presensi');
  const canRoster = !isStore && canAccessPage(session, 'roster_shift');
  const canLemburCuti = !isStore && canAccessPage(session, 'lembur_cuti');
  const canHrApproval = !isStore && canAccessPage(session, 'hr_approval');

  const items: WmsSearchNavItem[] = [];

  const pushIf = (allowed: boolean, item: WmsSearchNavItem) => {
    if (allowed) items.push(item);
  };

  // =========================================================================
  // 1. HALAMAN UTAMA (OPERASIONAL)
  // =========================================================================
  pushIf(canDashboard, {
    id: 'page_dashboard',
    title: 'Dashboard Operasional',
    subtitle: 'Ringkasan aktivitas gudang, antrean kerja, & alat bantu cepat',
    group: 'halaman',
    iconKey: 'dashboard',
    keywords: 'dashboard beranda home ringkasan KPI shortcut cepat',
    action: { type: 'page', page: 'dashboard' },
    matchPage: 'dashboard',
  });

  pushIf(canLiveChat, {
    id: 'page_live_chat',
    title: 'Live Chat Tim & Diskusi',
    subtitle: 'Chat langsung antar tim gudang, store, CS, dan grup divisi',
    group: 'halaman',
    iconKey: 'chat',
    keywords: 'live chat pesan obrolan diskusi grup japri cs store gudang',
    action: { type: 'page', page: 'live_chat' },
    matchPage: 'live_chat',
  });

  pushIf(canAgenda, {
    id: 'page_agenda',
    title: 'Agenda, Task & Project',
    subtitle: 'Kalender jadwal kerja, delegasi tugas, catatan & timeline project',
    group: 'halaman',
    iconKey: 'agenda',
    keywords: 'agenda kalender jadwal kerja task tugas delegasi project notes catatan',
    action: { type: 'page', page: 'agenda' },
    matchPage: 'agenda',
  });

  pushIf(canPesanan, {
    id: 'page_pesanan_saya',
    title: 'Pesanan Saya',
    subtitle: 'Kelola pesanan Store, Alteration, Shopee, TikTok, Website & IG Live',
    group: 'halaman',
    iconKey: 'pesanan',
    keywords: 'pesanan order manual shipment store marketplace shopee tiktok ig live website woocommerce',
    action: { type: 'page', page: 'pesanan_saya' },
    matchPage: 'pesanan_saya',
  });

  pushIf(canResolusi, {
    id: 'page_pusat_resolusi',
    title: 'Pusat Resolusi & Retur',
    subtitle: 'Penanganan retur barang tukar, pengembalian dana & pengiriman gagal',
    group: 'halaman',
    iconKey: 'resolusi',
    keywords: 'pusat resolusi retur tukar refund pengembalian dana gagal kirim rts komplain cs',
    action: { type: 'page', page: 'pusat_resolusi' },
    matchPage: 'pusat_resolusi',
  });

  pushIf(canJneRekap, {
    id: 'page_rekap_tagihan_jne',
    title: 'Rekap Tagihan & Resi JNE',
    subtitle: 'Audit tagihan ongkir JNE Corporate & JNEMember dengan resi WMS',
    group: 'halaman',
    iconKey: 'jne',
    keywords: 'rekap tagihan jne ongkir resi corporate member ekspedisi gsheet audit',
    action: { type: 'page', page: 'rekap_tagihan_jne' },
    matchPage: 'rekap_tagihan_jne',
  });

  pushIf(canBalancing, {
    id: 'page_balancing_analytics',
    title: 'Analisa & Balancing Stok',
    subtitle: 'Balancing stok antar-outlet, replenish marketplace & pull back toko',
    group: 'halaman',
    iconKey: 'balancing',
    keywords: 'analisa balancing stock outlet toko replenish pull back performa woc doi dealpos',
    action: { type: 'page', page: 'balancing_analytics' },
    matchPage: 'balancing_analytics',
  });

  pushIf(canOpenProduksi, {
    id: 'page_produksi',
    title: 'Produksi & Penerimaan CMT',
    subtitle: 'Penerimaan kargo/CMT, riwayat kode produksi, hitung ulang & QC produksi',
    group: 'halaman',
    iconKey: 'produksi',
    keywords: 'produksi cmt kargo penerimaan spreadsheet kode produksi konveksi vendor',
    action: { type: 'page', page: 'produksi' },
    matchPage: 'produksi',
  });

  pushIf(canTrello, {
    id: 'page_trello_up',
    title: 'Koleksi UP (Trello)',
    subtitle: 'Susunan rencana rilis koleksi UP, status foto & cetak papan A4',
    group: 'halaman',
    iconKey: 'trello',
    keywords: 'trello up koleksi batch upload artikel foto a4 kanban',
    action: { type: 'page', page: 'trello_up' },
    matchPage: 'trello_up',
  });

  pushIf(canLoadingDock, {
    id: 'page_loading_dock',
    title: 'Loading Dock & Picking',
    subtitle: 'Penerimaan, pengiriman toko/paket, transfer order & antrean picking',
    group: 'halaman',
    iconKey: 'loading_dock',
    keywords: 'loading dock penerimaan pengiriman transfer order cek sj picking antrean koli',
    action: { type: 'page', page: 'loading_dock' },
    matchPage: 'loading_dock',
  });

  pushIf(canOpenPacking, {
    id: 'page_packing',
    title: 'Packing & Serah Terima Kurir',
    subtitle: 'Verifikasi scan isi paket & serah terima manifest kurir lintas channel',
    group: 'halaman',
    iconKey: 'packing',
    keywords: 'packing scan resi paket serah terima kurir handover manifest surat jalan bukti banding',
    action: { type: 'page', page: 'packing' },
    matchPage: 'packing',
  });

  pushIf(canInventory, {
    id: 'page_inventory',
    title: 'Inventory & Stok Gudang',
    subtitle: 'Daftar stok SKU & lokasi rak, kapasitas denah, log mutasi & scanner',
    group: 'halaman',
    iconKey: 'inventory',
    keywords: 'inventory stok gudang rak lokasi srf kapasitas denah mutasi scanner',
    action: { type: 'page', page: 'inventory' },
    matchPage: 'inventory',
  });

  pushIf(canKatalog, {
    id: 'page_katalog_produk',
    title: 'Katalog Produk',
    subtitle: 'Daftar koleksi katalog visual produk, status rilis & unduh materi',
    group: 'halaman',
    iconKey: 'katalog',
    keywords: 'katalog produk koleksi visual foto model online offline harga',
    action: { type: 'page', page: 'katalog_produk' },
    matchPage: 'katalog_produk',
  });

  pushIf(canQc, {
    id: 'page_perbaikan',
    title: 'Laporan QC & Perbaikan',
    subtitle: 'Antrean reject, cuci noda, permak jahit, defect permanen & stiker QC',
    group: 'halaman',
    iconKey: 'qc',
    keywords: 'laporan qc quality control perbaikan cuci permak jahit reject defect noda',
    action: { type: 'page', page: 'perbaikan' },
    matchPage: 'perbaikan',
  });

  pushIf(canPeminjaman, {
    id: 'page_peminjaman',
    title: 'Peminjaman Stok (SPS)',
    subtitle: 'Catat & pantau peminjaman stok untuk styling, live, event & studio',
    group: 'halaman',
    iconKey: 'peminjaman',
    keywords: 'peminjaman sps pinjam studio event live styling pengembalian',
    action: { type: 'page', page: 'peminjaman' },
    matchPage: 'peminjaman',
  });

  pushIf(canCetakLabel, {
    id: 'page_cetak_label',
    title: 'Cetak Label & Barcode',
    subtitle: 'Stiker QR prefix rak, label pengiriman paket & barcode thermal 50x20mm',
    group: 'halaman',
    iconKey: 'label',
    keywords: 'cetak label barcode 1d 2d qr code thermal stiker rak paket lok in out so',
    action: { type: 'page', page: 'cetak_label' },
    matchPage: 'cetak_label',
  });

  pushIf(canCsvBarcode, {
    id: 'page_csv_barcode',
    title: 'CSV Barcode (DealPOS)',
    subtitle: 'Ekspor CSV stok DealPOS per outlet & cetak barcode produk massal',
    group: 'halaman',
    iconKey: 'csv',
    keywords: 'csv barcode dealpos export excel outlet toko batch cetak',
    action: { type: 'page', page: 'csv_barcode' },
    matchPage: 'csv_barcode',
  });

  pushIf(canCsvDistribusi, {
    id: 'page_csv_distribusi',
    title: 'CSV Distribusi (Excel)',
    subtitle: 'Pecah Excel pembagian stok menjadi CSV DealPOS per toko + arsip ZIP',
    group: 'halaman',
    iconKey: 'csv',
    keywords: 'csv distribusi alokasi toko outlet dealpos excel zip pecah pembagian',
    action: { type: 'page', page: 'csv_distribusi' },
    matchPage: 'csv_distribusi',
  });

  pushIf(canSopWorkflow, {
    id: 'page_sop_workflow',
    title: 'SOP & Alur Kerja',
    subtitle: 'Flowchart lapangan, daftar langkah harian & cetak dokumen SOP A4',
    group: 'halaman',
    iconKey: 'sop',
    keywords: 'sop alur kerja workflow flowchart panduan prosedur inbound distribusi retur perbaikan',
    action: { type: 'page', page: 'sop_workflow' },
    matchPage: 'sop_workflow',
  });

  pushIf(canActivityLog, {
    id: 'page_log_aktivitas',
    title: 'Log Aktivitas',
    subtitle: 'Jejak perubahan, transisi status pesanan, purge lokasi & audit lintas modul',
    group: 'halaman',
    iconKey: 'logs',
    keywords: 'log aktivitas riwayat audit jejak perubahan history purge hapus status',
    action: { type: 'page', page: 'log_aktivitas' },
    matchPage: 'log_aktivitas',
  });

  pushIf(userCanAccessSettings, {
    id: 'page_pengaturan_sistem',
    title: 'Pengaturan Sistem',
    subtitle: 'Manajemen user & role, database master, outlet, Stock Opname & WhatsApp',
    group: 'halaman',
    iconKey: 'settings',
    keywords: 'pengaturan sistem admin setting user role permission database stock opname outlet wa',
    action: { type: 'page', page: 'pengaturan_sistem' },
    matchPage: 'pengaturan_sistem',
  });

  // =========================================================================
  // 2. SUB-TAB & KANAL MODUL
  // =========================================================================
  if (canPesanan) {
    const canManual = userIsAdmin || hasPermission(session, 'tab_ops_pesanan_manual_shipment');
    pushIf(canManual, {
      id: 'subtab_pesanan_store_rekap',
      title: 'Rekap Pesanan Store (Manual Shipment)',
      subtitle: 'Daftar pesanan kirim dari toko, status resi, SJ DealPOS & cetak label',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'store',
      keywords: 'pesanan store manual shipment rekap daftar pesanan outlet sj dealpos resi',
      action: { type: 'pesanan_tab', tab: 'manual_shipment', manualSubTab: 'rekap' },
      matchPage: 'pesanan_saya',
    });

    pushIf(canManual, {
      id: 'subtab_pesanan_store_form',
      title: 'Input Order Store Baru',
      subtitle: 'Buat kiriman manual shipment baru dari toko atau marketplace',
      parentLabel: 'Pesanan Saya › Store',
      group: 'subtab',
      iconKey: 'store',
      keywords: 'input order buat pesanan baru form manual shipment store kirim customer',
      action: { type: 'pesanan_tab', tab: 'manual_shipment', manualSubTab: 'form' },
      matchPage: 'pesanan_saya',
    });

    pushIf(canManual, {
      id: 'subtab_pesanan_alter',
      title: 'Alteration & Repair (Permak Store)',
      subtitle: 'Form permak & perbaikan produk store beserta target selesai workshop',
      parentLabel: 'Pesanan Saya › Store',
      group: 'subtab',
      iconKey: 'qc',
      keywords: 'alter alteration repair permak jahit store perbaikan target workshop',
      action: { type: 'pesanan_tab', tab: 'manual_shipment', manualSubTab: 'alter' },
      matchPage: 'pesanan_saya',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_pesanan_shopee'), {
      id: 'subtab_pesanan_shopee',
      title: 'Fulfilment Pesanan Shopee',
      subtitle: 'Impor laporan pesanan Shopee, cetak A6/picking & lacak status resi',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'shopee',
      keywords: 'shopee pesanan fulfilment marketplace impor excel resi a6 picking',
      action: { type: 'pesanan_tab', tab: 'shopee' },
      matchPage: 'pesanan_saya',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_pesanan_tiktok'), {
      id: 'subtab_pesanan_tiktok',
      title: 'Fulfilment TikTok & Tokopedia',
      subtitle: 'Impor pesanan TikTok Shop / Tokopedia, tunggu resi & cek pengiriman',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'tiktok',
      keywords: 'tiktok tokopedia pesanan fulfilment shop marketplace resi impor csv',
      action: { type: 'pesanan_tab', tab: 'tiktok' },
      matchPage: 'pesanan_saya',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_pesanan_iglive'), {
      id: 'subtab_pesanan_iglive',
      title: 'Pesanan IG Live',
      subtitle: 'Input & rekap pesanan live Instagram, nomor urut & sinkron spreadsheet',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'iglive',
      keywords: 'ig live instagram pesanan live order urut spreadsheet',
      action: { type: 'pesanan_tab', tab: 'iglive' },
      matchPage: 'pesanan_saya',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_pesanan_website'), {
      id: 'subtab_pesanan_website',
      title: 'Pesanan Website',
      subtitle: 'Kelola pesanan masuk dari kanal Website resmi',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'website',
      keywords: 'website pesanan online web order',
      action: { type: 'pesanan_tab', tab: 'website' },
      matchPage: 'pesanan_saya',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_pesanan_woocommerce'), {
      id: 'subtab_pesanan_woocommerce',
      title: 'Pesanan WooCommerce',
      subtitle: 'Kelola pesanan masuk dari kanal WooCommerce',
      parentLabel: 'Pesanan Saya',
      group: 'subtab',
      iconKey: 'woocommerce',
      keywords: 'woocommerce woo pesanan online order',
      action: { type: 'pesanan_tab', tab: 'woocommerce' },
      matchPage: 'pesanan_saya',
    });
  }

  // Pusat Resolusi Sub-Tabs
  if (canResolusi) {
    const hasGranularRes =
      hasPermission(session, 'tab_ops_resolusi_retur') ||
      hasPermission(session, 'tab_ops_resolusi_refund') ||
      hasPermission(session, 'tab_ops_resolusi_gagal');

    const allowResolusiTab = (key: string) =>
      userIsAdmin ||
      hasPermission(session, key) ||
      (hasPermission(session, 'menu_ops_resolusi') && !hasGranularRes);

    pushIf(allowResolusiTab('tab_ops_resolusi_retur'), {
      id: 'subtab_resolusi_retur',
      title: 'Retur Barang (Tukar Size / Model)',
      subtitle: 'Tiket retur CS, produk pengganti, label A6 & input resi retur',
      parentLabel: 'Pusat Resolusi',
      group: 'subtab',
      iconKey: 'retur',
      keywords: 'retur barang penukaran tukar size model pengganti cs tiket rtr',
      action: { type: 'resolusi_tab', tab: 'retur' },
      matchPage: 'pusat_resolusi',
    });

    pushIf(allowResolusiTab('tab_ops_resolusi_refund'), {
      id: 'subtab_resolusi_refund',
      title: 'Pengembalian Dana (Refund Marketplace)',
      subtitle: 'Audit klaim pengembalian dana Shopee / TikTok & QC unboxing retur',
      parentLabel: 'Pusat Resolusi',
      group: 'subtab',
      iconKey: 'refund',
      keywords: 'pengembalian dana refund shopee tiktok klaim unboxing email cs',
      action: { type: 'resolusi_tab', tab: 'refund' },
      matchPage: 'pusat_resolusi',
    });

    pushIf(allowResolusiTab('tab_ops_resolusi_gagal'), {
      id: 'subtab_resolusi_gagal',
      title: 'Pengiriman Gagal (RTS)',
      subtitle: 'Pantau paket gagal kirim kembali ke gudang & konfirmasi penerimaan QC',
      parentLabel: 'Pusat Resolusi',
      group: 'subtab',
      iconKey: 'gagal',
      keywords: 'pengiriman gagal rts return to sender paket balik gagal kirim unboxing',
      action: { type: 'resolusi_tab', tab: 'gagal_kirim' },
      matchPage: 'pusat_resolusi',
    });
  }

  // Loading Dock Sub-Tabs
  if (canLoadingDock) {
    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_loading_penerimaan'), {
      id: 'subtab_dock_penerimaan',
      title: 'Penerimaan Loading Dock',
      subtitle: 'Catat kedatangan koli / barang masuk dari toko atau vendor di Loading Dock',
      parentLabel: 'Loading Dock',
      group: 'subtab',
      iconKey: 'loading_dock',
      keywords: 'penerimaan barang masuk loading dock inbound store paket koli',
      action: { type: 'loading_dock_tab', tab: 'penerimaan' },
      matchPage: 'loading_dock',
    });

    pushIf(userIsAdmin || hasPermission(session, 'tab_ops_loading_pengiriman'), {
      id: 'subtab_dock_pengiriman',
      title: 'Pengiriman Store & Paket (Dock)',
      subtitle: 'Kirim koli barang ke toko cabang, kurir & cetak Surat Jalan',
      parentLabel: 'Loading Dock',
      group: 'subtab',
      iconKey: 'loading_dock',
      keywords: 'pengiriman store paket loading dock outbound koli supir surat jalan sj',
      action: { type: 'loading_dock_tab', tab: 'pengiriman' },
      matchPage: 'loading_dock',
    });

    pushIf(
      userIsAdmin ||
        hasPermission(session, 'tab_ops_loading_transfer_order') ||
        hasPermission(session, 'tab_ops_pesanan_transfer_order'),
      {
        id: 'subtab_dock_transfer_order',
        title: 'Cek Surat Jalan (Transfer Order)',
        subtitle: 'Buat antrean picking dari Excel DealPOS & cek selisih distribusi toko',
        parentLabel: 'Loading Dock',
        group: 'subtab',
        iconKey: 'picking',
        keywords: 'cek surat jalan sj transfer order dealpos distribusi toko validasi selisih',
        action: { type: 'loading_dock_tab', tab: 'transfer_order' },
        matchPage: 'loading_dock',
      }
    );

    pushIf(
      userIsAdmin ||
        hasPermission(session, 'menu_ops_picking') ||
        hasPermission(session, 'menu_ops_loading_dock'),
      {
        id: 'subtab_dock_picking_tasks',
        title: 'Antrean Tugas Picking',
        subtitle: 'Daftar ambil barang aktif untuk SJ, Store, Marketplace & Peminjaman SPS',
        parentLabel: 'Loading Dock',
        group: 'subtab',
        iconKey: 'picking',
        keywords: 'tugas picking antrean ambil barang picker rak lokasi sj sps',
        action: { type: 'loading_dock_tab', tab: 'picking_tasks' },
        matchPage: 'loading_dock',
      }
    );
  }

  // Packing Sub-Tabs
  if (!isStore) {
    pushIf(canAccessPackingScan(session), {
      id: 'subtab_packing_scan',
      title: 'Scan Packing Paket',
      subtitle: 'Scan resi & verifikasi barcode isi SKU paket sebelum serah kurir',
      parentLabel: 'Packing & Kurir',
      group: 'subtab',
      iconKey: 'packing',
      keywords: 'scan packing validasi resi barcode produk isi paket bukti banding',
      action: { type: 'packing_mode', mode: 'packing' },
      matchPage: 'packing',
    });

    pushIf(canAccessPackingHandover(session), {
      id: 'subtab_packing_handover',
      title: 'Scan Serah Terima Kurir (Handover)',
      subtitle: 'Scan paket kurir Shopee, TikTok, Website, Manual, Retur & cetak SJ manifest',
      parentLabel: 'Packing & Kurir',
      group: 'subtab',
      iconKey: 'handover',
      keywords: 'serah terima kurir handover scan resi ekspedisi manifest surat jalan kamera hp',
      action: { type: 'packing_mode', mode: 'handover' },
      matchPage: 'packing',
    });
  }

  // Inventory Sub-Tabs (Gudang only for rack capacity / logs / 3D / scanner)
  if (canInventory) {
    pushIf(true, {
      id: 'subtab_inventory_list',
      title: 'Daftar Stok Fisik & SKU',
      subtitle: 'Cari SKU produk, sisa stok per area/rak, & buat keranjang picking',
      parentLabel: 'Inventory',
      group: 'subtab',
      iconKey: 'inventory',
      keywords: 'daftar stok fisik sku lokasi area sisa stok keranjang picking',
      action: { type: 'inventory_tab', tab: 'inventory' },
      matchPage: 'inventory',
    });

    const canCap =
      !isStore &&
      (userIsAdmin ||
        hasPermission(session, 'menu_ops_inventory') ||
        hasPermission(session, 'menu_ops_putaway'));

    pushIf(canCap, {
      id: 'subtab_inventory_capacity',
      title: 'Kapasitas & Denah Rak',
      subtitle: 'Pantau tingkat kepadatan rak A–E, Koli (R/V/Z), Transit & Blok F',
      parentLabel: 'Inventory',
      group: 'subtab',
      iconKey: 'capacity',
      keywords: 'kapasitas rak denah abcd blok e koli transit overload kosong',
      action: { type: 'inventory_tab', tab: 'capacity' },
      matchPage: 'inventory',
    });

    pushIf(!isStore && (userIsAdmin || hasPermission(session, 'menu_ops_inventory')), {
      id: 'subtab_inventory_3d',
      title: 'Denah Gudang 3D',
      subtitle: 'Visualisasi 3D interaktif tata letak rak dan zona gudang',
      parentLabel: 'Inventory',
      group: 'subtab',
      iconKey: 'visual_3d',
      keywords: 'denah 3d visualisasi peta gudang rak interaktif lantai',
      action: { type: 'inventory_tab', tab: 'visual_3d' },
      matchPage: 'inventory',
    });

    pushIf(
      !isStore &&
        (userIsAdmin ||
          hasPermission(session, 'tab_ops_mutasi_log') ||
          hasPermission(session, 'menu_ops_mutasi') ||
          hasPermission(session, 'menu_ops_inventory')),
      {
        id: 'subtab_inventory_logs',
        title: 'Log Mutasi Produk',
        subtitle: 'Riwayat lengkap scan IN, OUT, Stock Opname (SO) & penyesuaian',
        parentLabel: 'Inventory',
        group: 'subtab',
        iconKey: 'logs',
        keywords: 'log mutasi riwayat in out adj so audit trail produk invoice',
        action: { type: 'inventory_tab', tab: 'logs' },
        matchPage: 'inventory',
      }
    );

    pushIf(
      !isStore &&
        (userIsAdmin ||
          hasPermission(session, 'tab_ops_mutasi_scanner') ||
          hasPermission(session, 'menu_ops_mutasi')),
      {
        id: 'subtab_inventory_scanner',
        title: 'Scanner Barcode & Lokasi (Tab)',
        subtitle: 'Mode scan IN / OUT / SO langsung di halaman Inventory',
        parentLabel: 'Inventory',
        group: 'subtab',
        iconKey: 'scanner',
        keywords: 'scanner barcode tab inventory in out so kamera',
        action: { type: 'inventory_tab', tab: 'scanner' },
        matchPage: 'inventory',
      }
    );
  }

  // Cetak Label Sub-Tabs
  if (canCetakLabel) {
    pushIf(!isStore, {
      id: 'subtab_cetak_qr_prefix',
      title: 'Stiker QR Prefix & Lokasi Rak',
      subtitle: 'Cetak stiker #LOK, #IN, #OUT, #SO untuk rak dan tugas operasional',
      parentLabel: 'Cetak Label & Barcode',
      group: 'subtab',
      iconKey: 'qr',
      keywords: 'cetak stiker qr prefix lok in out so rak lokasi thermal',
      action: { type: 'cetak_label_tab', tab: 'qr_prefix' },
      matchPage: 'cetak_label',
    });

    pushIf(true, {
      id: 'subtab_cetak_label_paket',
      title: 'Cetak Label Pengiriman Paket',
      subtitle: 'Buat dan cetak stiker alamat paket manual / store ukuran A6 / thermal',
      parentLabel: 'Cetak Label & Barcode',
      group: 'subtab',
      iconKey: 'label',
      keywords: 'cetak label pengiriman paket a6 thermal penerima kurir',
      action: { type: 'cetak_label_tab', tab: 'paket' },
      matchPage: 'cetak_label',
    });

    pushIf(true, {
      id: 'subtab_cetak_barcode_produk',
      title: 'Cetak Barcode Produk 1D & 2D (50×20mm)',
      subtitle: 'Cetak stiker hangtag barcode 1D atau QR 2D SKU beserta harga & size',
      parentLabel: 'Cetak Label & Barcode',
      group: 'subtab',
      iconKey: 'barcode',
      keywords: 'cetak barcode produk sku 1d 2d qr code 50x20 104x20 hangtag thermal harga size',
      action: { type: 'cetak_label_tab', tab: 'barcode' },
      matchPage: 'cetak_label',
    });
  }

  // Produksi Sub-Tabs
  if (canOpenProduksi) {
    pushIf(true, {
      id: 'subtab_produksi_riwayat',
      title: 'Spreadsheet & Riwayat Produksi',
      subtitle: 'Pantau seluruh kode produksi masuk per tanggal surat jalan & warna',
      parentLabel: 'Produksi',
      group: 'subtab',
      iconKey: 'produksi',
      keywords: 'spreadsheet riwayat produksi cmt kargo kode tanggal surat jalan',
      action: { type: 'produksi_tab', tab: 'riwayat' },
      matchPage: 'produksi',
    });

    pushIf(true, {
      id: 'subtab_produksi_qc',
      title: 'QC Pengerjaan Produksi',
      subtitle: 'Pantau progres pengerjaan dan pembagian PIC QC produksi',
      parentLabel: 'Produksi',
      group: 'subtab',
      iconKey: 'qc',
      keywords: 'qc pengerjaan produksi pic progress jahit finishing',
      action: { type: 'produksi_tab', tab: 'qc_pengerjaan' },
      matchPage: 'produksi',
    });
  }

  // Agenda Sub-Tabs
  if (canAgenda) {
    pushIf(userIsAdmin || hasPermission(session, 'menu_ops_agenda') || hasPermission(session, 'tab_ops_agenda_kalendar'), {
      id: 'subtab_agenda_calendar',
      title: 'Kalender Kerja & Distribusi',
      subtitle: 'Jadwal meeting, event, jadwal rilis & sinkronisasi Google Calendar',
      parentLabel: 'Agenda & Project',
      group: 'subtab',
      iconKey: 'agenda',
      keywords: 'kalender kerja jadwal meeting event google calendar distribusi',
      action: { type: 'agenda_tab', tab: 'calendar' },
      matchPage: 'agenda',
    });

    pushIf(canAccessAgendaTasks(session), {
      id: 'subtab_agenda_tasks',
      title: 'Delegasi Tugas (Task Tim)',
      subtitle: 'Daftar tugas yang didelegasikan, status progres & laporan hasil kerja',
      parentLabel: 'Agenda & Project',
      group: 'subtab',
      iconKey: 'qc',
      keywords: 'task tugas delegasi laporan progres tim deadline kerja',
      action: { type: 'agenda_tab', tab: 'tasks' },
      matchPage: 'agenda',
    });

    pushIf(userIsAdmin || hasPermission(session, 'menu_ops_agenda') || hasPermission(session, 'tab_ops_agenda_project'), {
      id: 'subtab_agenda_project',
      title: 'Manajemen Project',
      subtitle: 'Kanban, milestone, target & daftar checklist project tim',
      parentLabel: 'Agenda & Project',
      group: 'subtab',
      iconKey: 'trello',
      keywords: 'project milestone kanban target checklist board',
      action: { type: 'agenda_tab', tab: 'project' },
      matchPage: 'agenda',
    });

    pushIf(userIsAdmin || hasPermission(session, 'menu_ops_agenda'), {
      id: 'subtab_agenda_notes',
      title: 'Catatan Kerja (Notes)',
      subtitle: 'Catatan cepat berwarna & checklist pribadi/tim',
      parentLabel: 'Agenda & Project',
      group: 'subtab',
      iconKey: 'katalog',
      keywords: 'notes catatan memo checklist agenda',
      action: { type: 'agenda_tab', tab: 'notes' },
      matchPage: 'agenda',
    });
  }

  // =========================================================================
  // 3. FITUR, ALAT KERJA & UTILITAS CEPAT
  // =========================================================================
  const canScannerPopup = !isStore && canAccessPage(session, 'scanner');
  pushIf(canScannerPopup, {
    id: 'tool_scanner_popup',
    title: 'Buka Scanner Cepat (Popup)',
    subtitle: 'Scan barcode #IN, #OUT, #SO dari mana saja tanpa meninggalkan halaman',
    parentLabel: 'Alat Bantu Kerja',
    group: 'fitur',
    iconKey: 'scanner',
    keywords: 'scanner popup cepat scan in out so kamera barcode offline',
    action: { type: 'popup', popup: 'scanner' },
  });

  const canRelocate =
    !isStore &&
    (userIsAdmin ||
      hasPermission(session, 'menu_ops_inventory') ||
      hasPermission(session, 'tab_ops_mutasi_scanner') ||
      hasPermission(session, 'menu_ops_mutasi'));

  pushIf(canRelocate, {
    id: 'tool_relokasi_rak',
    title: 'Relokasi / Pindah Rak',
    subtitle: 'Pindahkan stok antar lokasi rak secara aman (#OUT + #IN otomatis)',
    parentLabel: 'Inventory › Kapasitas Rak',
    group: 'fitur',
    iconKey: 'relokasi',
    keywords: 'relokasi pindah rak mutasi lokasi tukar rak transfer rak',
    action: { type: 'rack_tool', tool: 'relocation' },
    matchPage: 'inventory',
  });

  const canPutaway =
    !isStore &&
    (userIsAdmin ||
      hasPermission(session, 'menu_ops_putaway') ||
      hasPermission(session, 'menu_ops_picking') ||
      hasPermission(session, 'menu_ops_inventory'));

  pushIf(canPutaway, {
    id: 'tool_tugas_putaway',
    title: 'Tugas Putaway (Transit & Kolian)',
    subtitle: 'Distribusi stok dari area Transit (X) & Kolian (R/V/Z) ke rak aktif A–E',
    parentLabel: 'Inventory › Kapasitas Rak',
    group: 'fitur',
    iconKey: 'putaway',
    keywords: 'putaway tugas transit koli kolian r v z x distribusi simpan rak',
    action: { type: 'rack_tool', tool: 'putaway' },
    matchPage: 'inventory',
  });

  pushIf(!isStore && canInventory, {
    id: 'tool_rekomendasi_pindah',
    title: 'Rekomendasi Pindah & Refill Rak',
    subtitle: 'Saran konsolidasi SKU terpecah, rak penuh, & refill koli otomatis',
    parentLabel: 'Inventory › Kapasitas Rak',
    group: 'fitur',
    iconKey: 'ai',
    keywords: 'rekomendasi pindah refill overload konsolidasi rak kosong penuh',
    action: { type: 'rack_tool', tool: 'recommendation' },
    matchPage: 'inventory',
  });

  pushIf(!isStore && canInventory, {
    id: 'tool_cek_anomali',
    title: 'Cek Anomali Stok & Lokasi',
    subtitle: 'Audit lokasi non-rak, stok minus, & SKU tidak cocok Master Produk',
    parentLabel: 'Dashboard & Inventory',
    group: 'fitur',
    iconKey: 'anomali',
    keywords: 'anomali audit stok minus lokasi salah master sku bermasalah',
    action: { type: 'popup', popup: 'anomaly' },
  });

  pushIf(!isStore && canInventory, {
    id: 'tool_ekspor_lokasi',
    title: 'Ekspor Isi Lokasi Rak',
    subtitle: 'Unduh & cetak daftar SKU per lokasi rak dalam format PDF atau Excel/CSV',
    parentLabel: 'Inventory › Kapasitas Rak',
    group: 'fitur',
    iconKey: 'export',
    keywords: 'ekspor export cetak isi rak lokasi pdf csv daftar barang rak',
    action: { type: 'popup', popup: 'lokasi_export' },
    matchPage: 'inventory',
  });

  const canImport =
    !isStore &&
    (userIsAdmin ||
      hasPermission(session, 'action_import_data') ||
      hasPermission(session, 'tab_ops_mutasi_scanner') ||
      hasPermission(session, 'menu_ops_mutasi') ||
      hasPermission(session, 'menu_ops_inventory'));

  pushIf(canImport, {
    id: 'tool_impor_stok',
    title: 'Impor Excel / CSV Mutasi Stok',
    subtitle: 'Unggah massal transaksi mutasi IN / OUT / SO dari file spreadsheet',
    parentLabel: 'Alat Bantu Kerja',
    group: 'fitur',
    iconKey: 'import',
    keywords: 'impor import excel csv upload mutasi massal in out so',
    action: { type: 'popup', popup: 'import_stok' },
  });

  pushIf(userIsAdmin, {
    id: 'tool_kosongkan_rak',
    title: 'Kosongkan Rak (Purge Lokasi)',
    subtitle: 'Reset seluruh stok lokasi tertentu ke 0 disertai backup JSON otomatis',
    parentLabel: 'Alat Gudang (Admin)',
    group: 'fitur',
    iconKey: 'purge',
    keywords: 'kosongkan rak purge reset 0 hapus isi lokasi backup',
    action: { type: 'popup', popup: 'location_purge' },
  });

  if (canOpenProduksi) {
    pushIf(true, {
      id: 'tool_terima_produksi_popup',
      title: 'Input Terima Produksi (Popup)',
      subtitle: 'Catat kedatangan barang produksi baru / CMT dari layar mana saja',
      parentLabel: 'Produksi',
      group: 'fitur',
      iconKey: 'produksi',
      keywords: 'input terima produksi baru konveksi cmt popup masuk',
      action: { type: 'popup', popup: 'produksi_input' },
    });

    pushIf(true, {
      id: 'tool_hitung_ulang_popup',
      title: 'Audit Hitung Ulang Fisik',
      subtitle: 'Verifikasi hitungan fisik kode produksi dari gudang & konfirmasi selisih',
      parentLabel: 'Produksi',
      group: 'fitur',
      iconKey: 'hitung_ulang',
      keywords: 'hitung ulang recount audit verifikasi fisik produksi kode selisih',
      action: { type: 'popup', popup: 'hitung_ulang' },
    });
  }

  // Pengaturan Sistem sub-sections (khusus akun pemilik / settings access)
  if (userCanAccessSettings) {
    pushIf(true, {
      id: 'settings_stock_opname',
      title: 'Stock Opname (SO) & Approval',
      subtitle: 'Rekonsiliasi hasil scan #SO dengan stok database & setujui penyesuaian',
      parentLabel: 'Pengaturan Sistem',
      group: 'fitur',
      iconKey: 'opname',
      keywords: 'stock opname so approval selisih adj_in adj_out rekonsiliasi',
      action: { type: 'settings_tab', tab: 'opname' },
      matchPage: 'pengaturan_sistem',
    });

    pushIf(true, {
      id: 'settings_users_roles',
      title: 'Manajemen User & Role Akses',
      subtitle: 'Kelola akun login, pembagian izin menu, & role gudang / store',
      parentLabel: 'Pengaturan Sistem',
      group: 'fitur',
      iconKey: 'karyawan',
      keywords: 'user akun role izin permission akses login store admin',
      action: { type: 'settings_tab', tab: 'users' },
      matchPage: 'pengaturan_sistem',
    });

    pushIf(isWarehouseAccountOnly(session), {
      id: 'settings_sop_access',
      title: 'Akses SOP & Alur Kerja',
      subtitle: 'Atur akses lihat SOP bagi karyawan dan pengguna non-karyawan pilihan',
      parentLabel: 'Pengaturan Sistem',
      group: 'fitur',
      iconKey: 'sop',
      keywords: 'akses sop alur kerja izin lihat karyawan warehouse pengaturan',
      action: { type: 'settings_tab', tab: 'sop_access' },
      matchPage: 'pengaturan_sistem',
    });

    pushIf(true, {
      id: 'settings_update_database',
      title: 'Update Database Master & Sinkronisasi',
      subtitle: 'Impor Master Produk DealPOS, sinkron Google Sheets & backup data',
      parentLabel: 'Pengaturan Sistem',
      group: 'fitur',
      iconKey: 'settings',
      keywords: 'update database master produk dealpos sinkron gsheet backup sql',
      action: { type: 'popup', popup: 'update_db' },
    });
  }

  // Utilitas Umum sesuai role
  pushIf(userCanAccessAi, {
    id: 'tool_asisten_ai',
    title: 'Asisten AI WMS',
    subtitle: 'Tanya stok, cek posisi rak, buat rekap & jalankan perintah cepat via AI',
    parentLabel: 'Utilitas Akun',
    group: 'fitur',
    iconKey: 'ai',
    keywords: 'ai asisten pintar tanya stok cek rak bantu laporan gemini',
    action: { type: 'popup', popup: 'ai' },
  });

  pushIf(true, {
    id: 'tool_profil_akun',
    title: 'Profil Akun & Ganti Password',
    subtitle: 'Lihat identitas login, foto profil, & ubah kata sandi akun Anda',
    parentLabel: 'Utilitas Akun',
    group: 'fitur',
    iconKey: 'profile',
    keywords: 'profil akun saya user nama password kata sandi foto',
    action: { type: 'popup', popup: 'profile' },
  });

  pushIf(true, {
    id: 'tool_tema_tampilan',
    title: 'Tema Warna & Mode Gelap (Dark Mode)',
    subtitle: 'Ubah warna aksen, mode terang/gelap, ukuran huruf & tampilan',
    parentLabel: 'Utilitas Akun',
    group: 'fitur',
    iconKey: 'theme',
    keywords: 'tema dark mode terang gelap warna font tampilan',
    action: { type: 'popup', popup: 'theme' },
  });

  pushIf(true, {
    id: 'tool_update_aplikasi',
    title: 'Pembaruan Aplikasi & Catatan Rilis',
    subtitle: 'Cek versi terbaru WMS, catatan pembaruan & muat ulang aman',
    parentLabel: 'Utilitas Akun',
    group: 'fitur',
    iconKey: 'update',
    keywords: 'update aplikasi versi terbaru changelog pembaruan rilis',
    action: { type: 'popup', popup: 'app_update' },
  });

  // =========================================================================
  // 4. KARYAWAN & PRESENSI (HR)
  // =========================================================================
  pushIf(canKaryawan, {
    id: 'hr_karyawan',
    title: 'Direktori Karyawan & Gaji',
    subtitle: 'Database karyawan, NIK, divisi, jabatan & data slip gaji',
    parentLabel: 'Karyawan & Presensi',
    group: 'hr',
    iconKey: 'karyawan',
    keywords: 'karyawan pegawai nik divisi gaji payroll master hr',
    action: { type: 'page', page: 'karyawan' },
    matchPage: 'karyawan',
  });

  pushIf(canPresensi, {
    id: 'hr_presensi',
    title: 'Presensi Harian (Absensi)',
    subtitle: 'Absen masuk & pulang shift kerja dengan validasi lokasi/foto',
    parentLabel: 'Karyawan & Presensi',
    group: 'hr',
    iconKey: 'presensi',
    keywords: 'presensi absen absensi masuk pulang jam kerja shift',
    action: { type: 'page', page: 'presensi' },
    matchPage: 'presensi',
  });

  pushIf(canRoster, {
    id: 'hr_roster_shift',
    title: 'Roster & Jadwal Shift Tim',
    subtitle: 'Atur jadwal shift harian & pengajuan tukar shift antar rekan',
    parentLabel: 'Karyawan & Presensi',
    group: 'hr',
    iconKey: 'roster',
    keywords: 'roster jadwal shift tukar libur off tim',
    action: { type: 'page', page: 'roster_shift' },
    matchPage: 'roster_shift',
  });

  pushIf(canLemburCuti, {
    id: 'hr_lembur_cuti',
    title: 'Pengajuan Lembur, Cuti & Izin',
    subtitle: 'Ajukan lembur, cuti tahunan, izin sakit, atau izin pulang cepat',
    parentLabel: 'Karyawan & Presensi',
    group: 'hr',
    iconKey: 'lembur_cuti',
    keywords: 'lembur cuti izin sakit pulang cepat pengajuan overtime hr',
    action: { type: 'page', page: 'lembur_cuti' },
    matchPage: 'lembur_cuti',
  });

  if (canHrApproval) {
    pushIf(true, {
      id: 'hr_approval_page',
      title: 'Approval & Persetujuan HR',
      subtitle: 'Tinjau, setujui atau tolak pengajuan lembur, cuti & izin tim',
      parentLabel: 'Karyawan & Presensi',
      group: 'hr',
      iconKey: 'approval',
      keywords: 'approval hr acc persetujuan lembur cuti izin manager warehouse',
      action: { type: 'page', page: 'hr_approval' },
      matchPage: 'hr_approval',
    });

    pushIf(true, {
      id: 'hr_approval_lembur',
      title: 'Approval Lembur Tim',
      subtitle: 'Daftar antrean persetujuan jam lembur & lembur jam istirahat',
      parentLabel: 'Approval HR',
      group: 'hr',
      iconKey: 'approval',
      keywords: 'approval lembur overtime acc jam istirahat',
      action: { type: 'hr_approval_tab', section: 'lembur' },
      matchPage: 'hr_approval',
    });

    pushIf(true, {
      id: 'hr_approval_cuti',
      title: 'Approval Cuti & Izin Tim',
      subtitle: 'Daftar antrean persetujuan cuti tahunan & izin sakit',
      parentLabel: 'Approval HR',
      group: 'hr',
      iconKey: 'approval',
      keywords: 'approval cuti izin sakit acc hr',
      action: { type: 'hr_approval_tab', section: 'cuti' },
      matchPage: 'hr_approval',
    });

    pushIf(true, {
      id: 'hr_approval_ipa',
      title: 'Approval Izin Pulang Cepat',
      subtitle: 'Daftar antrean persetujuan izin pulang awal karyawan',
      parentLabel: 'Approval HR',
      group: 'hr',
      iconKey: 'approval',
      keywords: 'approval izin pulang awal cepat ipa acc hr',
      action: { type: 'hr_approval_tab', section: 'izin_pulang' },
      matchPage: 'hr_approval',
    });

    pushIf(true, {
      id: 'hr_rekap_laporan',
      title: 'Rekap Presensi & Payroll HR',
      subtitle: 'Laporan keterlambatan, rekap lembur, kalkulasi gaji & ekspor slip',
      parentLabel: 'Karyawan & Presensi',
      group: 'hr',
      iconKey: 'hr_rekap',
      keywords: 'rekap hr payroll slip gaji keterlambatan absensi lembur cuti laporan',
      action: { type: 'page', page: 'hr_rekap' },
      matchPage: 'hr_rekap',
    });
  }

  // Guard tambahan untuk role peminjaman-only (mencegah kebocoran non-peminjaman bila ada custom glitch)
  if (isPeminjamOnlyFallback(session) && !userIsAdmin) {
    return items.filter(
      (it) =>
        it.matchPage === 'peminjaman' ||
        it.matchPage === 'live_chat' ||
        it.matchPage === 'katalog_produk' ||
        it.matchPage === 'inventory' ||
        it.id.startsWith('tool_profil') ||
        it.id.startsWith('tool_tema') ||
        it.id.startsWith('tool_update_aplikasi') ||
        it.id === 'tool_asisten_ai'
    );
  }

  return items;
}

const GROUP_PRIORITY: Record<WmsNavGroup, number> = {
  halaman: 3,
  subtab: 2,
  fitur: 1,
  hr: 2,
};

/**
 * Mencari menu, halaman, sub-tab, dan fitur yang BOLEH diakses oleh session saat ini
 * dengan dukungan multi-kata parsial (urutan kata bebas).
 */
export function searchAccessibleNavigation(
  session: UserSession | null,
  query: string
): WmsSearchNavItem[] {
  const accessible = getAccessibleNavigationItems(session);
  const cleanQ = (query || '').trim();
  if (!cleanQ) return accessible;

  const qLower = cleanQ.toLowerCase();
  const tokens = qLower.split(/\s+/).filter(Boolean);

  const scored: { item: WmsSearchNavItem; score: number }[] = [];
  for (let i = 0; i < accessible.length; i++) {
    const item = accessible[i];
    if (!partialSearchMatch(cleanQ, item.title, item.subtitle, item.parentLabel, item.keywords)) {
      continue;
    }

    const titleLower = item.title.toLowerCase();
    const subtitleLower = item.subtitle.toLowerCase();
    const parentLower = (item.parentLabel || '').toLowerCase();

    let score = GROUP_PRIORITY[item.group] || 0;
    if (titleLower === qLower) score += 200;
    else if (titleLower.startsWith(qLower)) score += 120;
    else if (titleLower.includes(qLower)) score += 80;

    if (parentLower && parentLower.includes(qLower)) score += 25;
    if (subtitleLower.includes(qLower)) score += 20;

    let allTokensInTitle = true;
    for (let k = 0; k < tokens.length; k++) {
      const tok = tokens[k];
      if (titleLower.includes(tok)) {
        score += titleLower.startsWith(tok) ? 25 : 18;
      } else {
        allTokensInTitle = false;
        if (parentLower.includes(tok)) score += 10;
        if (subtitleLower.includes(tok)) score += 8;
      }
    }
    if (allTokensInTitle) score += 40;

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.map((s) => s.item);
}

export function getRecentNavigationIds(username?: string | null): string[] {
  if (!username || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${RECENT_STORAGE_PREFIX}${username.trim().toLowerCase()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentNavigationId(username: string | null | undefined, id: string): void {
  if (!username || !id || typeof window === 'undefined') return;
  try {
    const key = `${RECENT_STORAGE_PREFIX}${username.trim().toLowerCase()}`;
    const prev = getRecentNavigationIds(username).filter((x) => x !== id);
    const next = [id, ...prev].slice(0, 6);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
}
