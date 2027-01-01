export type ScanMode = 'fisik' | 'manual' | 'kamera';

export type CategoryType = 'IN' | 'OUT' | 'SO' | 'ANOMALI' | '';

export type ActivePage =
  | 'dashboard'
  | 'penerimaan_barang'
  | 'packing'
  | 'pengiriman'
  | 'agenda'
  | 'scanner'
  | 'penerimaan'
  | 'produksi'
  | 'loading_dock'
  | 'picking_tasks'
  | 'peminjaman'
  | 'stock_opname'
  | 'mutasi_log'
  | 'operasi_stok'
  | 'inventory'
  | 'perbaikan'
  | 'karyawan'
  | 'presensi'
  | 'roster_shift'
  | 'lembur_cuti'
  | 'hr_approval'
  | 'hr_rekap'
  | 'cetak_label'
  | 'cetak_barcode'
  | 'csv_barcode'
  | 'csv_distribusi'
  | 'pesanan_saya'
  | 'manual_shipment'
  | 'roadmap'
  | 'katalog_produk'
  | 'pusat_resolusi'
  | 'supabase_migration'
  | 'rekap_tagihan_jne'
  | 'balancing_analytics'
  | 'trello_up'
  | 'sop_workflow'
  | 'log_aktivitas'
  | 'live_chat'
  | 'pengaturan_sistem';

export interface KatalogVariant {
  warna: string;
  size: string;
  sku: string;
  qty: number;
}

export interface KatalogItem {
  id: string;
  nomor: string;
  kode_produk?: string;
  deskripsi: string;
  price: string | number;
  variants: KatalogVariant[];
  image_url: string;
  catalog_id?: string;
  catalog_name?: string;
  is_hidden?: boolean;
  publish_online?: string; // Tanggal Publish Online (YYYY-MM-DD or formatted string, optional)
  publish_offline?: string; // Tanggal Publish Offline (YYYY-MM-DD or formatted string, optional)
}

export interface KatalogBatch {
  id: string;
  name: string;
  description?: string;
  publish_online?: string;
  publish_offline?: string;
  created_at: string;
  updated_at?: string;
  items: KatalogItem[];
  is_hidden?: boolean;
}

export type UserRole =
  | 'Superadmin'
  | 'Scanner Barcode'
  | 'Inventory'
  | 'Stock Opname'
  | 'Mutasi'
  | 'Tugas Picking'
  | 'Fulfillment'
  | 'Packing'
  | 'Peminjaman'
  | 'Perbaikan'
  | 'Marketing'
  | 'HR & Admin'
  | 'Operator'
  | 'Custom'
  | string;

export type UserPermissionKey =
  // OPERASIONAL WAREHOUSE
  | 'menu_ops_dashboard'
  | 'menu_ops_live_chat'
  | 'menu_ops_agenda'
  | 'tab_ops_agenda_kalendar'
  | 'tab_ops_agenda_task'
  | 'tab_ops_agenda_project'
  | 'menu_ops_pesanan_saya'
  | 'tab_ops_pesanan_dashboard'
  | 'tab_ops_pesanan_manual_shipment'
  | 'tab_ops_pesanan_transfer_order'
  | 'tab_ops_pesanan_shopee'
  | 'tab_ops_pesanan_iglive'
  | 'tab_ops_pesanan_tiktok'
  | 'tab_ops_pesanan_website'
  | 'tab_ops_pesanan_woocommerce'
  | 'tab_ops_pesanan_lazada'
  | 'tab_ops_pesanan_internal_request'
  | 'action_ops_internal_request_process'
  | 'menu_ops_resolusi'
  | 'tab_ops_resolusi_retur'
  | 'tab_ops_resolusi_refund'
  | 'tab_ops_resolusi_gagal'
  | 'tab_ops_resolusi_komplain'
  | 'tab_ops_resolusi_rating'
  | 'menu_ops_produksi'
  | 'menu_ops_loading_dock'
  | 'tab_ops_loading_produksi'
  | 'tab_ops_loading_penerimaan'
  | 'tab_ops_loading_pengiriman'
  | 'tab_ops_loading_transfer_order'
  | 'menu_ops_packing'
  | 'tab_ops_packing_scan'
  | 'tab_ops_packing_handover'
  | 'menu_ops_mutasi'
  | 'tab_ops_mutasi_scanner'
  | 'tab_ops_mutasi_log'
  | 'tab_ops_mutasi_so'
  | 'menu_ops_qc'
  | 'tab_ops_qc_reject'
  | 'tab_ops_qc_cuci'
  | 'tab_ops_qc_permak'
  | 'tab_ops_qc_defect'
  | 'menu_ops_inventory'
  | 'menu_ops_katalog_produk'
  | 'menu_ops_picking'
  | 'menu_ops_putaway'
  | 'menu_ops_peminjaman'
  | 'tab_ops_display_live'
  | 'tab_ops_display_live_so'
  | 'tab_ops_studio_mixmatch'
  | 'menu_ops_roadmap'
  | 'menu_ops_sop_workflow'
  | 'menu_ops_cetak_barcode'
  | 'menu_ops_csv_barcode'
  | 'menu_ops_csv_distribusi'
  | 'menu_ops_bbk'
  | 'menu_rekap_tagihan_jne'
  | 'menu_ops_analisa_balancing'
  // KARYAWAN & PRESENSI
  | 'menu_hr_karyawan'
  | 'action_hr_edit_karyawan'
  | 'menu_hr_presensi'
  | 'menu_hr_roster'
  | 'menu_hr_roster_manage'
  | 'menu_hr_lembur_cuti'
  | 'menu_hr_approval'
  | 'menu_hr_rekap_gaji'
  | 'action_hr_view_salary'
  // ACTION / EXTRA
  | 'action_cetak_label'
  | 'action_cetak_barcode'
  | 'action_export_data'
  | 'action_import_data'
  | 'action_upload_katalog'
  | 'action_sync_dealpos'
  | 'action_edit_master'
  | 'action_delete_master'
  | 'action_manage_chat_groups'
  | 'action_access_wms_ai'
  // LOG AKTIVITAS & AUDIT (DEFAULT KETAT: WAREHOUSE & ADMIN WAREHOUSE)
  | 'menu_ops_activity_log'
  | 'action_view_module_activity_drawer'
  | 'action_view_hr_activity_log';

export type UserPermissions = {
  [K in UserPermissionKey]?: boolean;
};

export type AccountType = 'employee' | 'store' | 'shared_ops' | 'admin_management';
export type HrScope = 'none' | 'self' | 'warehouse' | 'all';

export interface WmsUser {
  id?: string;
  username: string;
  name?: string;
  role: UserRole;
  password?: string;
  permissions?: Partial<UserPermissions>;
  created_at?: string;
  nik?: string;
  no_hp?: string;
  phone?: string;
  email?: string;
  store_code?: string;
  store_name?: string;
  account_type?: AccountType;
  allowed_warehouse_ids?: string[];
  hr_scope?: HrScope;
}

export interface UserSession {
  token: string;
  username: string;
  name?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions>;
  endpointUrl: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  nik?: string;
  divisi?: string;
  no_hp?: string;
  email?: string;
  store_code?: string;
  store_name?: string;
  account_type?: AccountType;
  allowed_warehouse_ids?: string[];
  hr_scope?: HrScope;
}

export interface KaryawanRecord {
  nik: string;
  nama: string;
  divisi: string;
  jabatan?: string;
  username?: string;
  password?: string;
  role?: string;
  gaji_pokok?: number;
  tunjangan?: number;
  rate_lembur?: number;
  saldo_kasbon?: number;
  bank_name?: string;
  no_rekening?: string;
  nama_rekening?: string;
  email?: string;
  no_hp?: string;
  tgl_lahir?: string;
  tgl_bergabung?: string;
  tgl_keluar?: string;
  alamat?: string;
  hobi?: string;
  kontak_darurat?: string;
  foto?: string;
  status_aktif?: boolean;
  warehouse_ids?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface MasterShiftRecord {
  id?: number;
  nama_shift: string;
  jam_masuk: string;
  jam_pulang: string;
  toleransi: number;
  status: string;
  created_at?: string;
}

export interface RosterShiftRecord {
  id?: number;
  nik: string;
  tanggal: string;
  shift: string;
  jam_masuk?: string;
  jam_pulang?: string;
  warehouse_id?: string | null;
  warehouse_ids_extra?: string[] | null;
  keterangan?: string;
  created_at?: string;
  nama?: string;
}

export interface PresensiRecord {
  id?: number;
  nik: string;
  tanggal: string;
  shift: string;
  status: string;
  jam_masuk?: string | null;
  jam_pulang?: string | null;
  checkin_warehouse_id?: string | null;
  checkin_location_id?: string | null;
  checkin_distance_m?: number | null;
  catatan?: string | null;
  created_at?: string;
  nama?: string;
}

export interface LemburRecord {
  id: string;
  nik: string;
  nama: string;
  divisi?: string;
  tanggal: string;
  deskripsi: string;
  jam_mulai: string;
  jam_selesai: string;
  durasi_jam: number;
  rate_lembur: number;
  total_lembur: number;
  status: 'Diajukan' | 'Disetujui' | 'Ditolak' | 'Dibatalkan';
  approved_by?: string | null;
  approved_at?: string | null;
  catatan?: string | null;
  created_at?: string;
}

export interface PerijinanCutiRecord {
  id: string;
  nik: string;
  nama: string;
  divisi?: string;
  jenis: string;
  tgl_mulai: string;
  tgl_selesai: string;
  jumlah_hari: number;
  alasan: string;
  status: 'Diajukan' | 'Disetujui' | 'Ditolak' | 'Dibatalkan';
  approved_by?: string | null;
  approved_at?: string | null;
  catatan?: string | null;
  created_at?: string;
}

export interface IzinPulangAwalRecord {
  id: string;
  nik: string;
  nama: string;
  divisi?: string;
  tanggal: string;
  jam_pulang_rencana: string;
  jam_pulang_standar?: string;
  shift: string;
  alasan: string;
  status: 'Diajukan' | 'Disetujui' | 'Ditolak';
  approved_by?: string | null;
  approved_at?: string | null;
  catatan?: string | null;
  created_at?: string;
}

export interface TukarShiftRecord {
  id: string;
  pemohon_nik: string;
  pemohon_nama: string;
  pemohon_tanggal: string;
  pemohon_shift_asal: string;
  target_nik: string;
  target_nama: string;
  target_tanggal: string;
  target_shift_asal: string;
  alasan: string;
  status: 'Diajukan' | 'Disetujui' | 'Ditolak';
  approved_by?: string | null;
  approved_at?: string | null;
  catatan?: string | null;
  created_at?: string;
}

export interface KpiAbsensiSummary {
  nik: string;
  nama: string;
  divisi: string;
  totalHariKerja: number;
  totalHadir: number;
  totalOnTime: number;
  totalTerlambat: number;
  totalMenitTerlambat: number;
  totalPulangNormal: number;
  totalPulangAwalIzin: number;
  totalPulangAwalTanpaIzin: number;
  totalCutiIzin: number;
  totalAlpha: number;
  totalLemburJam: number;
  persenKehadiran: number;
  persenOnTime: number;
  skorBerangkat: number;
  skorPulang: number;
  nilaiKpiAbsensi: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  labelStatus: string;
}

export interface LocalUserRecord {
  id?: string;
  username: string;
  name?: string;
  password?: string;
  role: UserRole;
  permissions?: Partial<UserPermissions>;
  created_at?: string;
  nik?: string;
  phone?: string;
  email?: string;
  store_code?: string;
  store_name?: string;
  account_type?: AccountType;
  allowed_warehouse_ids?: string[];
  hr_scope?: HrScope;
}

export interface ProductItem {
  k: string; // SKU
  n?: string; // Nama
  p?: string; // Product name alias
  s?: string; // Size
  q?: number; // Quota / Stok DealPOS
  c?: string; // Category / Channel
  category?: string;
  lokasi?: string;
  price?: number;
  stokMap?: number;
  stokStudio?: number;
  stokShp?: number;
  stokTtk?: number;
  stokIglive?: number;
  komparasi?: unknown;
  locList?: (string | { lokasi: string; qty?: number })[];
  [key: string]: unknown;
}

export interface ScannedItem {
  id: string;
  sku?: string;
  nama?: string;
  text?: string;
  time?: string;
  timestamp?: string;
  isCategory?: boolean;
  isLocation?: boolean;
  isInvalidSku?: boolean;
  productName?: string;
  size?: string;
  category?: CategoryType;
  kategori?: CategoryType;
  location?: string;
  lokasi?: string;
  area?: string;
  qty?: number;
  isCustomLocation?: boolean;
  [key: string]: unknown;
}

export interface ProductLocationInfo {
  lokasi: string;
  area?: string;
  stok?: number;
  qty?: number;
  isPrimary?: boolean;
  source?: 'SJ' | 'CATALOG' | 'REALTIME_STOCK' | string;
}

export interface PeminjamanItemForm {
  id?: string;
  sku: string;
  nama_produk?: string;
  produk?: string;
  nama?: string;
  size?: string;
  lokasi: string;
  qty: number | string;
  qtyKembali?: number;
  stokMap?: number;
  stokStudio?: number;
  stokShp?: number;
  stokTtk?: number;
  stokIglive?: number;
  stokBlokF?: number;
  stokWh?: number;
  selected?: boolean;
  [key: string]: unknown;
}

export interface PeminjamanRecord {
  id?: string;
  no_sps?: string;
  noPeminjaman?: string;
  tanggal_pinjam?: string;
  tanggal_kembali?: string;
  tglPinjam?: string;
  tglKembali?: string;
  estimasiKembali?: string;
  catatanKembali?: string;
  timestamp?: string;
  channel?: string;
  nama_peminjam?: string;
  namaPeminjam?: string;
  no_wa_peminjam?: string;
  noWaPeminjam?: string;
  keperluan?: string;
  sku?: string;
  nama_produk?: string;
  size?: string;
  lokasi?: string;
  qty_pinjam?: number;
  qty_kembali?: number;
  status?: 'Dipinjam' | 'Dikembalikan' | 'DIPINJAM' | 'KEMBALI_SEBAGIAN' | 'KEMBALI_LENGKAP' | string;
  items?: PeminjamanItemForm[];
  keterangan?: string;
  operator?: string;
  username?: string;
  created_at?: string;
}

export interface ChannelStockItem {
  sku: string;
  nama_produk?: string;
  produk?: string;
  size?: string;
  channel?: string;
  total_dipinjam?: number;
  totalQty?: number;
  lokasi?: string;
  studioQty?: number;
  shpQty?: number;
  ttkQty?: number;
  igQty?: number;
  blokFQty?: number;
  whQty?: number;
  locStr?: string;
  whLocStr?: string;
  [key: string]: unknown;
}

export interface StockRealtimeItem {
  id?: string;
  sku: string;
  kode?: string;
  nama_produk?: string;
  nama?: string;
  size?: string;
  ukuran?: string;
  lokasi: string;
  area: string;
  sisa_stok: number;
  qty?: number;
  updated_at?: string;
}

export interface LogProdukItem {
  id?: string;
  type: 'IN' | 'OUT' | 'ADJ_IN' | 'ADJ_OUT' | 'SO' | 'ANOMALI';
  invoice: string;
  sku: string;
  nama_produk: string;
  size?: string;
  area: string;
  lokasi: string;
  qty: number;
  operator: string;
  keterangan?: string;
  created_at: string;
}

export interface StockOpnameQueueItem {
  id?: string;
  sesi_id: string;
  tanggal: string;
  sku: string;
  nama_produk: string;
  size?: string;
  lokasi: string;
  alasan?: string;
  keterangan?: string;
  area: string;
  qty_sistem: number;
  qty_fisik: number;
  selisih: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  jenis: 'Opname' | 'Manual' | string;
  operator: string;
  invoice: string;
  approved_by?: string;
  tanggal_approve?: string;
  created_at?: string;
}

export interface PenerimaanVariantItem {
  warna: string;
  size: string;
  qty: number | string;
  timestamp?: number;
}

export interface ManualShipmentHistoryLog {
  id: string;
  timestamp: string;
  actor: string;
  action: 'marked_sold' | 'partial_fulfill' | 'cancelled_all' | 'edited' | 'sj_input';
  note: string;
  affected_sku?: string;
  affected_item_name?: string;
}

export interface ManualShipmentItem {
  id?: string;
  nama_produk: string;
  sku: string;
  qty: number | string;
  fulfillment: string;
  size?: string;
  lokasi?: string;
  no_sj_dealpos?: string;
  sj_updated_at?: string;
  sj_updated_by?: string;
  // Status stok khusus item (misal jika stok marketplace kosong/sold)
  item_status?: 'ready' | 'sold_out' | 'cancelled';
  sold_note?: string;
  sold_at?: string;
  sold_by?: string;
  // Status penerimaan fisik di gudang untuk item yang difulfill dari Store
  received_at_warehouse?: boolean;
  received_at?: string;
  received_by?: string;
  // Detail khusus pengerjaan Alteration & Repair per-item
  needs_alteration?: boolean;
  id_form_alter?: string;
  alteration_status?: 'antrian' | 'dalam_pengerjaan' | 'selesai_qc';
  layanan_type?: AlterationLayananType;
  layanan_alter?: string;
  kondisi?: string;
  alteration_detail?: string;
  repair_detail?: string;
  foto_urls?: string[];
}

export type ManualCourierGroup = 'INSTAN' | 'SAMEDAY' | 'JNE' | 'STORE' | 'LAINNYA';
export type StoreOrderType = 'manual_shipment' | 'alteration_repair';
export type AlterationLayananType = 'alteration' | 'repair' | 'both';
export type AlterationSourceType = 'store' | 'warehouse';
export type AlterationFlowStage =
  | 'diajukan'
  | 'dikirim_store'
  | 'diterima_warehouse'
  | 'dalam_pengerjaan'
  | 'selesai_qc'
  | 'dikirim_kembali'
  | 'siap_dikirim'
  | 'selesai';

export interface AlterationFlowLog {
  id: string;
  stage: AlterationFlowStage;
  timestamp: string;
  actor_name: string;
  actor_role?: string;
  notes?: string;
  foto_url?: string;
}

export interface AlterationRepairData {
  layanan_type: AlterationLayananType;
  id_form_alter?: string; // No. ID Form Alter (Manual input untuk Store, Auto untuk Warehouse)
  sumber_barang?: AlterationSourceType; // 'store' atau 'warehouse'
  nama_asal?: string; // Nama outlet store atau divisi gudang asal
  pic_pemohon?: string; // PIC yang mengajukan request
  pic_store_phone?: string; // No HP / WhatsApp PIC Store
  pic_store_email?: string; // Email PIC Store (opsional)
  lokasi_rak?: string; // Rak asal di gudang jika sumber dari warehouse
  nama_customer?: string; // opsional / referensi jika ada
  email_customer?: string; // opsional email customer
  nama_sa?: string;
  no_hp?: string;
  toko?: string;
  nama_produk: string;
  sku?: string;
  size?: string;
  qty?: number;
  kondisi: string;
  perkiraan_selesai: string;
  alteration_detail?: string;
  repair_detail?: string;
  pic_warehouse?: string; // PIC / Penjahit warehouse yang mengerjakan
  status_flow?: AlterationFlowStage;
  flow_logs?: AlterationFlowLog[];

  // Pengiriman Arah 1: Dari Store ke Warehouse
  tgl_kirim_store?: string;
  kurir_kirim_store?: string;
  resi_kirim_store?: string;
  pic_kirim_store?: string;

  // Penerimaan Fisik di Warehouse
  tgl_terima_warehouse?: string;
  pic_terima_warehouse?: string;
  kondisi_terima_warehouse?: string;

  // Pengiriman Arah 2: Dari Warehouse kembali ke Store atau Customer
  tujuan_pengembalian?: 'store' | 'customer';
  nama_penerima_kembali?: string;
  no_telp_penerima_kembali?: string;
  alamat_penerima_kembali?: string;
  jasa_kirim_customer?: string; // Pilihan ekspedisi kirim ke customer
  notes_pengiriman_customer?: string; // Catatan khusus pengiriman customer
  tgl_kirim_kembali?: string;
  ekspedisi_kembali?: string;
  resi_kembali?: string;
  foto_bukti_kirim?: string[];
  catatan_kirim_kembali?: string;

  // DealPOS Delivery to Store & Store Received
  no_delivery_dealpos?: string; // No Delivery Dealpos diisi admin warehouse
  tgl_delivery_dealpos?: string; // Tanggal input delivery dealpos
  status_dealpos_received?: boolean; // True jika sudah di-receive oleh PIC Store
  pic_dealpos_receiver?: string; // PIC Store yang menerima
  tgl_dealpos_received?: string; // Tanggal & waktu received di Store
  catatan_dealpos?: string;

  is_agreed_terms?: boolean;
  is_condition_confirmed?: boolean;
  foto_urls?: string[];
  status_pengerjaan?: 'Menunggu' | 'Dalam Pengerjaan' | 'Selesai' | 'Sudah Diambil' | 'Dibatalkan';
}

export interface ManualShipmentOrder {
  id?: string;
  no_pesanan?: string;
  // Jenis Pesanan Store: 'manual_shipment' (Kirim barang) atau 'alteration_repair' (Layanan perbaikan & alteration)
  order_type?: StoreOrderType;
  // Data Pengirim / Store
  nama_pengirim: string;
  pic_store?: string;
  no_telp_store: string;
  email_store?: string;
  no_transaksi_pengirim: string[];
  // Data Customer / Pemilik Barang
  nama_tujuan: string;
  no_telp_tujuan: string;
  email_customer?: string;
  alamat_tujuan: string;
  notes_paket: string;
  no_transaksi_customer: string;
  jasa_kirim?: string;
  // Pesanan / Barang
  items: ManualShipmentItem[];
  // Data Khusus Alteration & Repair (jika order_type === 'alteration_repair')
  alteration_repair_data?: AlterationRepairData;
  layanan_type?: AlterationLayananType;
  kondisi?: string;
  perkiraan_selesai?: string;
  alteration_detail?: string;
  repair_detail?: string;
  is_agreed_terms?: boolean;
  is_condition_confirmed?: boolean;
  foto_urls?: string[];
  // Status & Meta
  status: 'diterima' | 'diproses' | 'dikirim' | 'batal' | 'selesai' | 'diambil';
  no_resi?: string;
  created_at?: string;
  submitted_by?: string;
  // Pengiriman ke Store / Jadwal
  tujuan_pengiriman?: 'customer' | 'store';
  tgl_jadwal_kirim_store?: string;
  catatan_jadwal_store?: string;
  is_picking_printed?: boolean;
  is_label_printed?: boolean;
  tgl_cetak_picking?: string;
  tgl_cetak_label?: string;
  // Status Packing Universal -> menandai pesanan siap di tahap Menunggu Pickup/Drop
  is_packed?: boolean;
  packed_at?: string;
  packing_no?: string;
  packed_by?: string;
  packing_station?: string;
  // Batch Processing & Daily Sequence Numbering (Seragam Marketplace Fulfilment)
  daily_seq_no?: number;
  daily_seq_date?: string;
  batch_id?: string;
  picking_invoice?: string;
  courier_group?: ManualCourierGroup;
  // Audit trail histori perubahan, pembatalan & pembaruan stok sold
  history_logs?: ManualShipmentHistoryLog[];
}

export interface PenerimaanProdukBlock {
  id: string | number;
  kode_produksi: string;
  catatan?: string;
  foto_url?: string;
  variants: PenerimaanVariantItem[];
}

export interface PenerimaanRecountLogDetailItem {
  id?: string | number;
  kode_produksi: string;
  nama_produk?: string;
  warna: string;
  size: string;
  tanggal_penerimaan: string;
  no_surat_jalan?: string;
  qty_sebelumnya: number;
  qty_fisik: number;
  selisih: number;
  catatan?: string;
}

export interface PenerimaanRecountLogItem {
  id: string;
  round?: number;
  tanggal_audit: string;
  auditor: string;
  kode_produksi: string;
  total_sebelumnya: number;
  total_fisik: number;
  total_selisih: number;
  general_notes?: string;
  details: PenerimaanRecountLogDetailItem[];
  created_at: string;
}

export interface PenerimaanProduksiItem {
  id?: string | number;
  sheet_row?: number;
  tanggal_penerimaan: string;
  kategori: string; // 'Lokal CMT' | 'Kargo'
  no_surat_jalan: string;
  kode_produksi: string;
  nama_produk?: string;
  sku?: string;
  warna: string;
  size: string;
  qty: number; // QTY surat jalan kedatangan asli (IMMUTABLE, TIDAK DIUBAH SAAT HITUNG ULANG)
  qty_retur?: number;
  tanggal_retur?: string;
  foto_url?: string;
  keterangan?: string;
  operator: string;
  created_at?: string;

  // Dedicated Hasil Hitung Ulang Fisik & Audit Trail
  recount_qty?: number | null; // Hasil fisik riil terkini
  recount_selisih?: number | null; // recount_qty - total_asli
  recount_status?: 'MATCH' | 'KURANG' | 'LEBIH' | string;
  recount_round?: number; // Revisi putaran ke-1, ke-2, dst.
  recount_notes?: string;
  recount_auditor?: string;
  recount_updated_at?: string;

  // Qty Nota Buyer (sinkron dengan Google Sheet & backup Supabase)
  qty_nota?: number | null;
}

export interface ProduksiQtyNotaRecord {
  kode_produksi: string;
  kategori?: string;
  qty_nota: number | null;
  total_diterima: number;
  selisih_nota: number | null; // total_diterima - qty_nota
  by_date?: Record<string, number>;
  source_sheet?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface SimpanPenerimaanPayload {
  tanggal: string;
  kategori: 'Lokal CMT' | 'Kargo' | string;
  no_surat_jalan: string;
  keterangan?: string;
  foto_url?: string;
  produk_list?: PenerimaanProdukBlock[];
  items?: Partial<PenerimaanProduksiItem>[];
}

export type PickingStatus = 'PENDING' | 'SEDANG PICKING' | 'TERCETAK' | 'SELESAI' | 'KOSONG';

export interface PickingSplitAllocation {
  lokasi: string;
  qty: number;
  picker?: string;
}

export interface PickingListItem {
  id?: string | number;
  invoice_picking?: string;
  no_sj: string;
  tanggal: string;
  tujuan: string;
  sku: string;
  nama_produk: string;
  size?: string;
  qty_req: number;
  qty_picked: number;
  prev_qty_picked?: number;
  lokasi: string;
  lokasi_picked?: string;
  pick_splits?: PickingSplitAllocation[];
  status: PickingStatus;
  picker_name?: string;
  last_picked_by?: string;
  is_kosong?: boolean;
  catatan?: string;
  created_at?: string;
  is_unexpected?: boolean;
}

export type RekapStatusType = 'SEMUA_PAS' | 'ADA_KURANG' | 'ADA_LEBIH' | 'SALAH_AMBIL' | 'CAMPURAN';

export interface PickingSuratJalanGroup {
  no_sj: string;
  tanggal: string;
  tujuan: string;
  status: PickingStatus;
  picker_name?: string;
  active_pickers?: string[];
  catatan?: string;
  total_items: number;
  total_qty_req: number;
  total_qty_picked: number;
  items: PickingListItem[];
  unexpected_items: PickingListItem[];
  rekap_status?: RekapStatusType;
  is_continuation?: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  onClick?: () => void;
  actionLabel?: string;
}

export interface CameraDevice {
  id: string;
  label: string;
}

// ------------------------------------------------------------
// MODUL PERBAIKAN: REJECT, CUCI, PERMAK, DEFECT
// ------------------------------------------------------------
export type PerbaikanTahap =
  | 'REJECT'            // Baru masuk, menunggu sortir Kepala QC
  | 'CUCI'              // Sedang proses pencucian noda
  | 'PERMAK'            // Sedang proses jahit/permak
  | 'DEFECT'            // Vonis cacat permanen / gagal perbaikan
  | 'SELESAI_GRADE_A'   // Sembuh/bersih, kembali ke stok reguler
  | 'SELESAI_DEFECT_SALE' // Selesai di-ACC harga obral defect
  | 'SELESAI_SCRAP';    // Dimusnahkan / write-off limbah

export type PerbaikanStatusPengerjaan =
  | 'PENDING'
  | 'SEDANG_PROSES'
  | 'SELESAI_CUCI'
  | 'SELESAI_PERMAK'
  | 'GAGAL';

export interface PerbaikanTicket {
  id?: number | string;
  ticket_no: string;            // e.g. RJC-20260904-001
  tanggal: string;
  sku: string;
  nama_produk: string;
  size?: string;
  qty: number;
  lokasi_asal: string;          // e.g. A-01 / RETUR / PERBAIKAN-01
  lokasi_sekarang: string;      // e.g. PERBAIKAN-01, CC-01, PMK-01, DF-01
  is_already_in_repair?: boolean;
  sumber_barang: 'Gudang Fisik' | 'Retur Marketplace' | 'Penerimaan CMT' | 'Live/Studio' | 'Toko';
  kategori_rusak: 'Noda / Kotor' | 'Jahitan Rusak' | 'Kain Sobek / Bolong' | 'Kancing / Resleting' | 'Cacat Kain / Warna' | 'Aksesoris Kurang' | 'Lainnya';
  detail_kerusakan: string;
  foto_urls: string[];          // WebP base64 / URL terkompresi
  foto_sesudah?: string[];
  tahap: PerbaikanTahap;
  status_pengerjaan: PerbaikanStatusPengerjaan;
  qc_pic?: string;
  qc_tanggal?: string;
  qc_catatan?: string;
  petugas_reparasi?: string;
  reparasi_mulai?: string;
  reparasi_selesai?: string;
  reparasi_catatan?: string;
  biaya_reparasi?: number;
  acc_harga_defect?: number;
  acc_harga_by?: string;
  acc_harga_tanggal?: string;
  acc_harga_catatan?: string;
  operator_input: string;
  qc_report_no?: string;        // Referensi laporan QC jika berasal dari modul QC
  created_at?: string;
  updated_at?: string;
}

// ------------------------------------------------------------
// MODUL QUALITY CONTROL (QC) - LAPORAN INSPEKSI MUTU
// ------------------------------------------------------------
export type QcStatus = 'OKE' | 'REJECT';
export type ProductIdentifierType = 'sku' | 'kode_produksi';

export interface QcReport {
  id?: number | string;
  report_no: string;            // e.g. QC-20260907-001
  tanggal: string;              // YYYY-MM-DD atau ISO
  tipe_identifikasi?: ProductIdentifierType; // 'sku' | 'kode_produksi'
  sku: string;                  // SKU atau Kode Produksi
  nama_produk: string;          // Nama Produk (atau gabungan Kode Produksi + Warna jika tipe kode produksi)
  kode_produksi?: string;       // Kode Produksi jika tipe kode_produksi
  warna?: string;               // Warna produk jika tipe kode_produksi
  size?: string;
  sumber_batch: string;         // 'Penerimaan CMT' | 'Produksi Baru' | 'Gudang Fisik' | 'Retur Marketplace' | 'Live/Studio' | 'Toko' | dll
  status: QcStatus;             // 'OKE' | 'REJECT'
  qty_diperiksa: number;
  qty_oke: number;
  qty_reject: number;
  kategori_rusak?: string;      // 'Noda / Kotor' | 'Jahitan Rusak' | 'Kain Sobek / Bolong' | dll
  detail_kerusakan?: string;
  lokasi_barang?: string;       // Area inspeksi atau rak (opsional)
  target_penanganan?: 'REJECT' | 'CUCI' | 'PERMAK' | 'DEFECT'; // Target antrean perbaikan
  foto_urls: string[];          // WebP compressed data / URLs
  gdrive_link?: string;         // Opsional link Google Drive (folder/file arsip)
  catatan?: string;
  pic_qc: string;               // Nama PIC pemeriksa QC (otomatis dari user login)
  perbaikan_ticket_no?: string; // No tiket perbaikan jika reject
  created_at?: string;
  updated_at?: string;
}


// ------------------------------------------------------------
// MODUL PENGERJAAN & REVIEW QC PER KODE PRODUKSI (MASTER JOB CARD)
// ------------------------------------------------------------
export type QcPengerjaanStatus = 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED';

export interface QcSizeTally {
  size: string;
  sku?: string;
  nama_produk?: string;
  warna?: string;
  qty_awal: number;
  qty_oke: number;
  qty_noda: number;
  qty_permak: number;
  qty_defect: number;
  catatan?: string;
}

export interface QcPhotoEvidence {
  id: string;
  url: string;
  label?: string; // e.g. "Noda Lengan", "Jahitan Sobek", "Defect Kain"
  size?: string;
  tipe?: 'NODA' | 'PERMAK' | 'DEFECT' | 'LAINNYA';
  timestamp?: string;
}

export interface QcPengerjaanJob {
  id: string; // e.g. "QCJOB-CCP010-20260922" or "QCMUT-SJ001-STORE_A"
  source_type?: 'PRODUKSI' | 'MUTASI'; // Asal pengerjaan QC
  source_ref_id?: string; // ID referensi transaksi/surat jalan
  kode_produksi: string;
  nama_produk?: string;
  warna?: string;
  no_surat_jalan: string;
  store_asal?: string;
  store_tujuan?: string;
  kategori?: string; // 'Lokal CMT' | 'Kargo' | 'Mutasi (Store -> Warehouse)'
  tanggal_penerimaan?: string;
  foto_url?: string;
  keterangan_penerimaan?: string;
  
  // Tim PIC Kolaborasi (Multi-PIC)
  pic_list: string[]; // e.g. ['Siti Nurhaliza', 'Rian Pratama']
  
  // Status & Waktu
  status: QcPengerjaanStatus;
  started_at?: string;
  completed_at?: string;
  updated_at?: string;
  
  // Rincian per Size
  sizes: QcSizeTally[];
  
  // Total Agregat Kalkulasi
  total_qty_awal: number;
  total_qty_oke: number;
  total_qty_noda: number;
  total_qty_permak: number;
  total_qty_defect: number;
  total_diperiksa: number;
  total_selisih: number; // total_diperiksa - total_qty_awal
  pass_rate: number; // (total_qty_oke / total_diperiksa) * 100
  
  // Foto & Dokumentasi Bukti
  foto_evidence: QcPhotoEvidence[];
  catatan_umum?: string;
  
  // Sinkronisasi Laporan QC & Tiket Perbaikan
  qc_report_ids?: string[];
  perbaikan_ticket_ids?: string[];
}

export interface WmsSettings {
  id?: number;
  gas_endpoint?: string;
  manual_shipment_gas_url?: string;
  gdrive_gas_url?: string;
  gdrive_folder_url?: string;
  fonnte_token?: string;
  fonnte_group_target?: string;
  fonnte_auto_send?: boolean;
  wa_webhook_gas_url?: string;
  config_json?: string;
  roles?: Record<string, any>;
  agenda_categories?: Record<string, any>;
  katalog_manual_data?: string;
  presensi_locations?: any;
  recount_audit_map?: Record<string, any>;
  updated_at?: string;
}

// ------------------------------------------------------------
// MODUL PENGECEKAN SURAT JALAN (TARIKAN MD)
// ------------------------------------------------------------

/** Satu baris SKU dari file CSV Surat Jalan */
export interface TarikanMDItem {
  sku: string;
  nama_produk: string;
  size?: string;
  category?: string;
  qty_sj: number;
  lokasi?: string;
}

/** Hasil komparasi SJ vs aktual scan/input */
export interface TarikanMDScanResult extends TarikanMDItem {
  qty_scan: number;
  selisih: number;          // qty_scan - qty_sj
  status: 'COCOK' | 'KURANG' | 'LEBIH';
  is_unexpected?: boolean;
}

/** Detail baris komparasi item untuk database/sheet (setara baris manual shipment) */
export interface PengecekanSJItem {
  id?: string;
  no_sj: string;
  source: string;
  destination: string;
  tanggal_sj: string;
  sku: string;
  kode_produksi?: string;
  nama_produk: string;
  warna?: string;
  size?: string;
  category?: string;
  foto_url?: string;
  qty_sj: number;
  qty_scan: number;
  selisih: number;
  status_item: 'COCOK' | 'KURANG' | 'LEBIH';
  status_sj?: 'pending' | 'selesai' | 'cocok' | 'selisih';
  is_unexpected?: boolean;
  submitted_by?: string;
  created_at?: string;
  catatan?: string;
}

/** Draft antrean pengecekan surat jalan (stay di tab pengecekan) */
export interface PengecekanSJDraft {
  id: string; // key = no_sj + source + destination
  no_sj: string;
  source: string;
  destination: string;
  tanggal_sj: string;
  tipe_import?: 'Penerimaan' | 'Pengiriman';
  file_name?: string;
  items: TarikanMDItem[];
  scanQty: Record<string, number>;
  unexpected: Record<string, { nama?: string; qty: number; category?: string }>;
  catatan?: string;
  source_area?: string; // Filter area sumber picking spesifik dari Keranjang Order (Warehouse, Blok F, Kolian, Aksesoris, Transit, Perbaikan, Anomali)
  status: 'draft' | 'pending' | 'selesai';
  created_at: string;
  updated_at: string;
}

/** Record riwayat pengecekan yang disimpan ke sheet & database */
export interface PengecekanSJRecord {
  id: string;
  no_sj: string;
  source: string;
  destination: string;
  tanggal_sj: string;
  tipe_import?: 'Penerimaan' | 'Pengiriman';
  status: 'pending' | 'selesai';
  status_komparasi: 'COCOK' | 'SELISIH';
  total_qty_sj: number;
  total_qty_terima: number;
  total_sku: number;
  submitted_by: string;
  created_at: string;
  updated_at?: string;
  catatan?: string;
  sync_status?: 'synced' | 'pending_sync';
  items: PengecekanSJItem[];
  items_json?: string;
}

export type TarikanMDRecord = PengecekanSJRecord;

// ------------------------------------------------------------
// MODUL ROADMAP & FEATURE REQUEST (AI & TEAM COLLABORATION)
// ------------------------------------------------------------
export type RoadmapStatus = 'ideation' | 'planned' | 'in_progress' | 'completed' | 'rejected';
export type RoadmapPriority = 'low' | 'medium' | 'high' | 'urgent';
export type RoadmapType = 'feature' | 'bug' | 'enhancement' | 'maintenance';

export interface RoadmapItem {
  id?: string;
  title: string;
  description: string;
  status: RoadmapStatus;
  priority: RoadmapPriority;
  type: RoadmapType;
  created_by?: string;
  target_date?: string;
  created_at?: string;
  updated_at?: string;
}

export interface SystemDoc {
  section_id: string;
  content: string;
  updated_by?: string;
  updated_at?: string;
}

// ------------------------------------------------------------
// MODUL AGENDA & KALENDER KERJA
// ------------------------------------------------------------
export type AgendaCategory = string;

export interface AgendaAttachment {
  id: string;
  name: string;
  size: number;
  type: 'image' | 'document';
  url?: string;
}

export type AgendaCalendarType = 'event' | 'distribusi';

export interface AgendaDistributionInfo {
  store_target?: string;
  expedition?: string;
  total_koli?: number;
  total_qty?: number;
  dist_status?: 'terjadwal' | 'dikirim' | 'selesai';
  notes?: string;
}

export interface AgendaEvent {
  id: string;
  title: string;
  description?: string;
  start_date: string; // YYYY-MM-DD
  end_date?: string; // YYYY-MM-DD
  is_all_day: boolean;
  start_time?: string; // HH:mm
  end_time?: string; // HH:mm
  category: AgendaCategory;
  agenda_type?: AgendaCalendarType;
  distribution_info?: AgendaDistributionInfo;
  color?: string; // Hex color code (e.g. #1a73e8) or palette ID (indigo, emerald, amber, etc.)
  location?: string;
  pic?: string;
  project_id?: string;
  attachments?: AgendaAttachment[];
  google_event_id?: string;
  source?: 'wms' | 'google_calendar';
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export type DelegatedTaskStatus = 'pending' | 'in_progress' | 'completed';

export interface DelegatedTask {
  id: string;
  title: string;
  description?: string;
  status: DelegatedTaskStatus;
  priority: ProjectPriority;
  due_date?: string; // YYYY-MM-DD
  assigned_to_id: string; // username atau NIK karyawan (e.g. WH0004, chococs1, admin)
  assigned_to_name: string;
  assigned_to_role?: string;
  assigned_by: string;
  work_report?: string;
  report_attachments?: AgendaAttachment[];
  started_at?: string;
  completed_at?: string;
  project_id?: string;
  created_at?: string;
  updated_at?: string;
}

// ------------------------------------------------------------
// MODUL PROYEK WMS
// ------------------------------------------------------------
export type ProjectStatus = 'planned' | 'in_progress' | 'review' | 'completed' | 'on_hold';
export type ProjectPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface ProjectTask {
  id: string;
  title: string;
  is_completed: boolean;
  assigned_to?: string;
  due_date?: string;
}

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'orange';

export interface NoteChecklistItem {
  id: string;
  text: string;
  is_completed: boolean;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  color: NoteColor;
  checklist?: NoteChecklistItem[];
  sort_order?: number;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  description?: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  category: string;
  pic?: string;
  start_date?: string;
  deadline?: string;
  progress: number; // 0 - 100
  tasks: ProjectTask[];
  attachments?: AgendaAttachment[];
  google_event_id?: string;
  source?: 'wms' | 'google_calendar';
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

// ==============================================================================
// MODUL PENERIMAAN BARANG (MUTASI STORE & PENERIMAAN PAKET)
// ==============================================================================
export type SatuanMutasiStore = 'Pcs' | 'Koli' | 'Pax';

export interface LocationStamp {
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  address?: string;
  timestamp?: string;
}

export interface PenerimaanMutasiStoreItem {
  id?: string;
  tanggal_diterima: string; // YYYY-MM-DD
  asal_store_id?: string;
  asal_store_nama: string;
  no_surat_jalan?: string; // Opsional, default: "Tidak ada surat jalan"
  kategori_produk?: string; // Wajib: Tarikan MD, Retur Reject, Request, Complementary, Dokumen / Laporan, Mutasi Antar Store
  up_tujuan?: string; // UP Tujuan: Warehouse, GA (General Affair), Finance / Accounting, Store Tujuan, atau lainnya
  deskripsi: string;
  qty: number;
  satuan_qty: SatuanMutasiStore;
  foto_urls: string[];
  lokasi_stamp?: LocationStamp;
  pic_nama: string;
  pic_username: string;
  timestamp_input?: string;
  keterangan?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PenerimaanPaketItem {
  id?: string;
  tanggal_diterima: string; // YYYY-MM-DD
  ekspedisi: string;
  no_resi?: string;
  pengirim?: string;
  penerima_up?: string;
  jenis_paket?: string;
  deskripsi?: string;
  qty_paket: number;
  foto_urls: string[];
  lokasi_stamp?: LocationStamp;
  pic_nama: string;
  pic_username: string;
  timestamp_input?: string;
  keterangan?: string;
  created_at?: string;
  updated_at?: string;
}

export interface EkspedisiConfigItem {
  id?: string;
  nama: string;
  is_active?: boolean;
  created_at?: string;
}

// ------------------------------------------------------------
// MODUL PENGIRIMAN (STORE & PAKET)
// ------------------------------------------------------------

export type SatuanPengirimanStore = 'Pcs' | 'Koli';

export type StatusPengirimanStore = 'dispatched' | 'sent' | 'cancelled';

export interface PengirimanStoreItem {
  id: string;
  store_tujuan?: string; // Store tujuan spesifik per baris barang
  no_surat_jalan: string; // default "Tidak ada no surat jalan" jika kosong
  deskripsi: string;
  qty: number;
  satuan: SatuanPengirimanStore;
  hitung_koli: number; // jumlah koli aktual atau estimasi (jika satuan 'Pcs', default 1 kecuali ada estimasi/override)
  is_estimated_koli?: boolean; // true jika hitung_koli berasal dari estimasi otomatis (1 koli = 40 pcs) dan belum dikonfirmasi aktual
  source_type?: 'manual' | 'pengecekan_sj'; // penanda asal data internal (tidak ditampilkan sebagai catatan ke store)
  keterangan?: string;
  foto_barang?: string; // URL / GDrive Link foto dokumentasi per baris barang (Opsi A)
}

export interface PengirimanAuditLog {
  id: string;
  timestamp: string;
  user_nama: string;
  user_username?: string;
  action: 'kirim' | 'edit' | 'cancel' | 'delete';
  keterangan: string;
  previous_data?: Record<string, any>;
  new_data?: Record<string, any>;
}

export interface PengirimanStoreReport {
  id: string; // code e.g. DSP-YYMMDD-XXXX
  store_tujuan_id?: string;
  store_tujuan: string;
  tanggal_laporan: string; // Timestamp ISO / string saat submit
  items: PengirimanStoreItem[];
  total_item_count: number;
  total_koli: number;
  pic_nama: string;
  pic_username: string;
  status: StatusPengirimanStore; // 'dispatched' | 'sent' | 'cancelled'
  
  // Foto Dokumentasi Pengiriman Keseluruhan (Opsi B - GDrive link)
  foto_urls?: string[]; // Daftar URL foto koli/tumpukan barang siap kirim
  gdrive_folder_url?: string; // Link folder GDrive arsip (opsional)

  // Trip Pengiriman info (diisi saat proses Kirim)
  trip_id?: string;
  tanggal_kirim?: string; // YYYY-MM-DD
  waktu_kirim?: string; // HH:mm
  dikirim_oleh?: string; // Nama pengirim/driver
  armada?: string;
  no_polisi?: string;
  catatan_kirim?: string;

  // Status Cetak Label Koli
  is_label_printed?: boolean;
  label_printed_at?: string;

  // Edit / Cancel & Audit Trail
  cancel_reason?: string;
  cancelled_at?: string;
  cancelled_by?: string;
  audit_logs?: PengirimanAuditLog[];
  
  created_at: string;
  updated_at: string;
}

export interface PengirimanStoreTrip {
  id: string;
  tanggal_kirim: string;
  waktu_kirim: string;
  dikirim_oleh: string;
  store_tujuan_list: string[];
  report_ids: string[];
  total_koli: number;
  armada?: string;
  no_polisi?: string;
  catatan?: string;
  foto_urls?: string[];
  foto_bukti_surat_jalan?: string;
  status?: 'active' | 'cancelled';
  cancel_reason?: string;
  cancelled_at?: string;
  cancelled_by?: string;
  audit_logs?: PengirimanAuditLog[];
  created_by_nama: string;
  created_by_username: string;
  created_at: string;
}

export interface KoliMarkingLabel {
  id: string;
  marking_code: string;
  store_tujuan: string;
  no_surat_jalan: string;
  deskripsi: string;
  koli_index: number;
  total_koli_item: number;
  total_koli_report: number;
  qty_display: string;
  tanggal: string;
  pic_nama: string;
  qr_data_string?: string;
  barcode_data_string?: string;
}

export interface RiwayatHandoverPaket {
  id: string;
  no_manifest: string;
  tgl_kirim: string;
  ekspedisi: string;
  driver_kurir: string;
  no_kendaraan: string;
  total_paket: number;
  pic_nama: string;
  pic_username?: string;
  waktu_handover: string;
  status: 'Diserahkan ke Kurir' | 'Selesai';
  keterangan?: string;
  resi_list: string[];
  created_at?: string;
  updated_at?: string;
}

// =============================================================================
// STORE HELP & SUPERADMIN KNOWLEDGE / BACKLOG HUB TYPES
// =============================================================================

export interface StoreHelpBadge {
  label: string;
  color?: 'indigo' | 'rose' | 'amber' | 'emerald' | 'purple' | 'blue' | 'slate' | 'pink';
  icon?: string;
}

export interface StoreHelpStep {
  step: number;
  title: string;
  desc: string;
}

export interface StoreFaqItem {
  id?: string;
  category: 'manual_shipment' | 'alteration_repair' | 'multi_store' | 'resi_tracking' | 'stok_dealpos' | 'umum';
  question: string;
  answer: string;
  target_audience?: 'all' | 'store' | 'admin';
  // Konten Berbasis Peran (Store vs Admin)
  answer_admin?: string;
  answer_store?: string;
  action_steps_admin?: StoreHelpStep[];
  action_steps_store?: StoreHelpStep[];
  button_badges_admin?: StoreHelpBadge[];
  button_badges_store?: StoreHelpBadge[];
  admin_notes?: string;
  store_notes?: string;
  keywords?: string[];
  button_badges?: StoreHelpBadge[];
  action_steps?: StoreHelpStep[];
  image_url?: string;
  view_count?: number;
  is_pinned?: boolean;
  created_at?: string;
  updated_at?: string;
}

export type StoreHelpTicketStatus = 'unanswered' | 'in_development' | 'resolved' | 'converted_to_faq';

export interface StoreHelpTicket {
  id?: string;
  store_name: string;
  pic_name?: string;
  category?: string;
  question: string;
  detail?: string;
  order_id?: string;
  status?: StoreHelpTicketStatus;
  ai_analysis?: string;
  admin_notes?: string;
  created_at?: string;
  resolved_at?: string;
  resolved_by?: string;
}




export interface TrelloUpItem {
  id: string;
  board_id: string;
  list_id: string;
  list_name: string;
  up_code: string;
  publish_date_raw?: string;
  publish_date?: string;
  card_name: string;
  item_code: string;
  item_name: string;
  qty_note?: string;
  description?: string;
  sequence_order: number;
  pos: number;
  list_pos?: number;
  list_index?: number;
  trello_attachment_id?: string;
  trello_image_url?: string;
  gdrive_file_id?: string;
  gdrive_image_url?: string;
  gdrive_folder_id?: string;
  gdrive_folder_name?: string;
  status: 'ACTIVE' | 'ARCHIVED' | 'DELETED';
  raw_json?: any;
  last_synced_at?: string;
  created_at?: string;
  updated_at?: string;
}

// =============================================================================
// TUGAS PUTAWAY (TRANSIT X & KOLIAN R/V/Z -> RAK PENYIMPANAN)
// =============================================================================

export interface PutawayPlacement {
  lokasi: string;
  area: string;
  qty: number;
  placed_by: string;
  placed_at: string;
  is_overridden?: boolean;
}

export interface PutawaySourceBucket {
  lokasiExact: string;
  areaExact: string;
  qty: number;
}

export interface PutawayTaskItem {
  id: string;
  source_lokasi: string;
  source_area: string;
  source_buckets: PutawaySourceBucket[];
  sku: string;
  nama_produk: string;
  size: string;
  kategori: string;
  target_zone_label: string;
  is_koli_overflow?: boolean;
  qty_target: number;
  recommended_lokasi: string;
  recommended_reason: string;
  alternative_lokasis: string[];
  placements: PutawayPlacement[];
  qty_placed: number;
  status: 'PENDING' | 'PROSES' | 'SELESAI' | 'KENDALA';
  note?: string;
  last_actor?: string;
  updated_at?: string;
}

export type PutawayTaskStatus = 'AKTIF' | 'SELESAI' | 'DIBATALKAN';

export interface PutawayTask {
  id: string;
  invoice_putaway: string;
  source_locations: string[];
  source_area: string;
  status: PutawayTaskStatus;
  created_by: string;
  active_operators: string[];
  completed_by?: string;
  safe_cap_percent: number;
  items: PutawayTaskItem[];
  catatan?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}
