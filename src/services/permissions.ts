import { UserSession, UserPermissions, ActivePage, AccountType, HrScope, KaryawanRecord, RosterShiftRecord } from '../types';
import { isWarehouseCovered, resolveEmployeeWarehousesForDate, ALL_WAREHOUSES_TOKEN } from '../utils/hrLocationUtils';

const MASTER_SUPERADMIN_USERNAMES = new Set(['admin', 'admin2', 'chocoadm', 'warehouse']);

export const HR_SELF_SERVICE_PERMISSIONS = new Set<string>([
  'menu_hr_presensi',
  'menu_hr_roster',
  'menu_hr_lembur_cuti',
]);

export const HR_RESTRICTED_PERMISSIONS = new Set<string>([
  'menu_hr_karyawan',
  'action_hr_edit_karyawan',
  'menu_hr_roster_manage',
  'menu_hr_approval',
  'menu_hr_rekap_gaji',
  'action_hr_view_salary',
]);

export const isSuperadmin = (session: UserSession | null): boolean => {
  if (!session) return false;
  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');

  // Akun outlet / store (seperti chococpj, chocogaia, chocobts, dll.) adalah akun toko, bukan superadmin gudang
  if (session.account_type === 'store') return false;
  if (user.startsWith('choco') && user !== 'chocoadm') return false;
  const div = String(session.divisi || '').trim().toLowerCase();
  if (div === 'store' || div === 'outlet' || div === 'toko') return false;
  if (role === 'store' || role === 'outlet' || role === 'toko') return false;
  if (
    (String(session.store_code || '').trim() || String(session.store_name || '').trim()) &&
    !MASTER_SUPERADMIN_USERNAMES.has(user)
  ) {
    return false;
  }

  const email = String(session.email || '').trim().toLowerCase();
  const nik = String(session.nik || '').trim().toLowerCase();

  // Cegah eskalasi hak akses tidak sengaja dari karyawan/perangkat bersama yang kebetulan memiliki role='admin' atau email berawalan 'admin'
  if (
    (session.account_type === 'employee' || session.account_type === 'shared_ops') &&
    role !== 'superadmin' &&
    !MASTER_SUPERADMIN_USERNAMES.has(user) &&
    nik !== 'wh0001'
  ) {
    return false;
  }

  return (
    role === 'superadmin' ||
    MASTER_SUPERADMIN_USERNAMES.has(user) ||
    nik === 'wh0001' ||
    email === 'chocochips.warehouse2@gmail.com'
  );
};

/**
 * Resolusi tipe akun (`employee` | `store` | `shared_ops` | `admin_management`)
 * secara kompatibel mundur untuk akun lama yang belum memiliki `account_type`.
 */
export const resolveAccountType = (
  userOrSession:
    | Pick<UserSession, 'username' | 'role' | 'nik' | 'divisi' | 'email' | 'store_code' | 'store_name' | 'account_type' | 'permissions'>
    | null
    | undefined
): AccountType => {
  if (!userOrSession) return 'shared_ops';
  const rawMeta =
    userOrSession.account_type ||
    ((userOrSession.permissions as any)?._account_type as AccountType | undefined);
  if (
    rawMeta === 'employee' ||
    rawMeta === 'store' ||
    rawMeta === 'shared_ops' ||
    rawMeta === 'admin_management'
  ) {
    return rawMeta;
  }

  const uname = String(userOrSession.username || '').trim().toLowerCase();
  const role = String(userOrSession.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(userOrSession.divisi || '').trim().toLowerCase();
  if (
    role === 'store' ||
    role === 'outlet' ||
    role === 'toko' ||
    div === 'store' ||
    div === 'outlet' ||
    div === 'toko' ||
    (uname.startsWith('choco') &&
      uname !== 'chocoadm' &&
      !uname.startsWith('chococs') &&
      uname !== 'chocostyling' &&
      uname !== 'chocolive') ||
    ((String(userOrSession.store_code || '').trim() || String(userOrSession.store_name || '').trim()) &&
      !MASTER_SUPERADMIN_USERNAMES.has(uname))
  ) {
    return 'store';
  }

  if (
    role === 'superadmin' ||
    MASTER_SUPERADMIN_USERNAMES.has(uname) ||
    String(userOrSession.nik || '').trim().toLowerCase() === 'wh0001'
  ) {
    return 'admin_management';
  }

  if (String(userOrSession.nik || '').trim()) {
    return 'employee';
  }

  return 'shared_ops';
};

export const resolveHrScope = (session: UserSession | null): HrScope => {
  if (!session) return 'none';
  if (isSuperadmin(session)) return 'all';
  const accType = resolveAccountType(session);
  if (accType === 'store') return 'none';

  const rawScope =
    session.hr_scope || ((session.permissions as any)?._hr_scope as HrScope | undefined);
  if (
    rawScope === 'none' ||
    rawScope === 'self' ||
    rawScope === 'warehouse' ||
    rawScope === 'all'
  ) {
    return rawScope;
  }
  if (accType === 'employee') return 'self';
  return 'none';
};

export const resolveAllowedWarehouseIds = (session: UserSession | null): string[] => {
  if (!session) return [];
  if (isSuperadmin(session)) return [ALL_WAREHOUSES_TOKEN];
  const raw =
    session.allowed_warehouse_ids ||
    ((session.permissions as any)?._allowed_warehouse_ids as string[] | undefined);
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }
  return [];
};

export const canViewHrSalary = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (resolveAccountType(session) === 'store') return false;
  return isSuperadmin(session) || hasPermission(session, 'action_hr_view_salary');
};

export const canEditKaryawanMaster = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (resolveAccountType(session) === 'store') return false;
  return (
    isSuperadmin(session) ||
    hasPermission(session, 'action_hr_edit_karyawan') ||
    hasPermission(session, 'action_edit_master')
  );
};

export const canManageRosterShift = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (resolveAccountType(session) === 'store') return false;
  return (
    isSuperadmin(session) ||
    hasPermission(session, 'menu_hr_roster_manage') ||
    hasPermission(session, 'menu_hr_approval')
  );
};

export const canAccessHrRekapGaji = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (resolveAccountType(session) === 'store') return false;
  return isSuperadmin(session) || hasPermission(session, 'menu_hr_rekap_gaji');
};

/**
 * Mengecek apakah data karyawan tertentu masuk dalam cakupan gedung user saat `hr_scope === 'warehouse'`.
 */
export const isEmployeeInUserWarehouseScope = (
  session: UserSession | null,
  emp: Pick<KaryawanRecord, 'nik' | 'warehouse_ids'>,
  roster?: Pick<RosterShiftRecord, 'warehouse_id' | 'warehouse_ids_extra'> | null
): boolean => {
  if (!session) return false;
  const scope = resolveHrScope(session);
  if (scope === 'all') return true;
  if (scope === 'none') return false;
  if (scope === 'self') {
    const myNik = String(session.nik || '').trim().toUpperCase();
    return Boolean(myNik && myNik === String(emp.nik || '').trim().toUpperCase());
  }
  const allowed = resolveAllowedWarehouseIds(session);
  if (allowed.length === 0) return false;
  if (allowed.includes(ALL_WAREHOUSES_TOKEN)) return true;
  const empBuildings = resolveEmployeeWarehousesForDate(emp, roster);
  return empBuildings.some((b) => isWarehouseCovered(allowed, b));
};

/**
 * Mengecek apakah sesi yang sedang login adalah khusus akun utama `warehouse`
 * (digunakan untuk pengiriman notifikasi eksklusif seperti pengajuan Ijin/Cuti/Lembur).
 */
export const isWarehouseAccountOnly = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  const user = String(session.username || '').trim().toLowerCase();
  const nik = String(session.nik || '').trim().toLowerCase();
  const email = String(session.email || '').trim().toLowerCase();

  return (
    user === 'warehouse' ||
    user === 'chocochips.warehouse2@gmail.com' ||
    email === 'chocochips.warehouse2@gmail.com' ||
    email.includes('warehouse2@gmail.com') ||
    nik === 'wh0001'
  );
};


export const PERMISSION_GROUPS = [
  {
    id: 'g_ops_dashboard',
    title: 'Dashboard & Komunikasi',
    badge: '📊',
    description: 'Akses halaman Dashboard utama & Live Chat Tim',
    permissions: [
      { key: 'menu_ops_dashboard', label: 'Akses Dashboard', description: 'Lihat ringkasan operasional', isSuperadminOnly: false },
      { key: 'menu_ops_live_chat', label: 'Akses Live Chat & Diskusi', description: 'Chat real-time antar user online & ruang diskusi (Otomatis aktif default)', isSuperadminOnly: false },
      { key: 'action_manage_chat_groups', label: 'Buat & Kelola Grup Diskusi', description: 'Membuat ruang diskusi baru dan menambah/mengeluarkan anggota grup', isSuperadminOnly: true },
      { key: 'action_access_wms_ai', label: 'Akses Asisten AI Pintar (Gemini)', description: 'Tanya stok produk, cari kode/UP, dan buat laporan rekap otomatis via AI', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_agenda',
    title: 'Agenda, Task & Project',
    badge: '📅',
    description: 'Jadwal kerja, delegasi tugas & project',
    permissions: [
      { key: 'menu_ops_agenda', label: 'Menu Agenda', description: 'Akses utama menu Agenda', isSuperadminOnly: false },
      { key: 'tab_ops_agenda_kalendar', label: 'Tab Kalendar Kerja', description: 'Akses kalendar event & distribusi', isSuperadminOnly: false },
      { key: 'tab_ops_agenda_task', label: 'Tab Task (Tugas Delegasi)', description: 'Akses daftar tugas & laporan hasil kerja', isSuperadminOnly: false },
      { key: 'tab_ops_agenda_project', label: 'Tab Project', description: 'Akses catatan & manajemen project', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_pesanan',
    title: 'Pesanan Saya',
    badge: '🛍️',
    description: 'Daftar pesanan dari semua channel',
    permissions: [
      { key: 'menu_ops_pesanan_saya', label: 'Menu Pesanan Saya', description: 'Akses halaman Pesanan Saya', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_manual_shipment', label: 'Tab Manual Shipment', description: 'Kelola kiriman manual', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_transfer_order', label: 'Tab Transfer Order', description: 'Kelola transfer order', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_shopee', label: 'Tab Shopee', description: 'Data pesanan Shopee', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_iglive', label: 'Tab IG Live', description: 'Data pesanan IG Live', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_tiktok', label: 'Tab Tiktok', description: 'Data pesanan Tiktok', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_website', label: 'Tab Website', description: 'Data pesanan Website', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_woocommerce', label: 'Tab Woocommerce', description: 'Data pesanan Woocommerce', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_lazada', label: 'Tab Lazada', description: 'Data pesanan Lazada', isSuperadminOnly: false },
      { key: 'tab_ops_pesanan_internal_request', label: 'Tab Internal Request', description: 'Ajukan & pantau pengiriman Endorsement/Affiliate/KOL/Hamper/Event', isSuperadminOnly: false },
      { key: 'action_ops_internal_request_process', label: 'Proses Gudang Internal Request', description: 'Cek stok ATP, tarik store, input SJ DealPOS, batch picking & resi Internal Request', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_resolusi',
    title: 'Pusat Resolusi',
    badge: '📞',
    description: 'Kendala kiriman, komplain & retur',
    permissions: [
      { key: 'menu_ops_resolusi', label: 'Menu Pusat Resolusi', description: 'Akses Pusat Resolusi', isSuperadminOnly: false },
      { key: 'tab_ops_resolusi_retur', label: 'Tab Retur Penukaran', description: 'Proses retur tukar', isSuperadminOnly: false },
      { key: 'tab_ops_resolusi_refund', label: 'Tab Pengembalian Dana', description: 'Proses pengembalian dana', isSuperadminOnly: false },
      { key: 'tab_ops_resolusi_gagal', label: 'Tab Pengiriman Gagal', description: 'Proses kiriman gagal (RTS)', isSuperadminOnly: false },
      { key: 'tab_ops_resolusi_komplain', label: 'Tab Komplain Customer', description: 'Proses komplain', isSuperadminOnly: false },
      { key: 'tab_ops_resolusi_rating', label: 'Tab Report Rating', description: 'Laporan rating produk', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_tagihan_jne',
    title: 'Rekap Tagihan & Resi JNE',
    badge: '🧾',
    description: 'Rekap tagihan ongkir dan audit resi pengiriman JNE',
    permissions: [
      { key: 'menu_rekap_tagihan_jne', label: 'Menu Rekap Tagihan JNE', description: 'Akses halaman Rekap Tagihan & Resi JNE', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_analisa_balancing',
    title: 'Analisa & Balancing Stock',
    badge: '⚖️',
    description: 'Balancing antar-outlet, replenish MP, pull back & analisa performa stok',
    permissions: [
      { key: 'menu_ops_analisa_balancing', label: 'Menu Analisa & Balancing Stock', description: 'Akses dashboard Balancing Stock & Analisa (Supabase C)', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_produksi',
    title: 'Produksi',
    badge: '🏭',
    description: 'Penerimaan barang hasil produksi / CMT',
    permissions: [
      { key: 'menu_ops_produksi', label: 'Menu Produksi', description: 'Akses halaman Produksi', isSuperadminOnly: false },
      { key: 'tab_ops_loading_produksi', label: 'Tab Penerimaan Produksi', description: 'Terima dari CMT', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_loading',
    title: 'Loading Dock',
    badge: '🚚',
    description: 'Penerimaan & Pengiriman',
    permissions: [
      { key: 'menu_ops_loading_dock', label: 'Menu Loading Dock', description: 'Akses halaman Loading Dock', isSuperadminOnly: false },
      { key: 'tab_ops_loading_penerimaan', label: 'Tab Penerimaan', description: 'Penerimaan Store & Paket', isSuperadminOnly: false },
      { key: 'tab_ops_loading_pengiriman', label: 'Tab Pengiriman', description: 'Pengiriman Store & Paket', isSuperadminOnly: false },
      { key: 'tab_ops_loading_transfer_order', label: 'Tab Transfer Order', description: 'Transfer Order Distribusi Store', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_packing',
    title: 'Packing & Scan Paket (Kurir)',
    badge: '📦',
    description: 'Scan Packing verifikasi isi paket & Scan Paket Serah Terima Kurir lintas channel',
    permissions: [
      { key: 'menu_ops_packing', label: 'Menu Packing & Scan Paket', description: 'Akses halaman Packing & Serah Terima Kurir di Sidebar & Dashboard', isSuperadminOnly: false },
      { key: 'tab_ops_packing_scan', label: 'Tab Scan Packing', description: 'Scan resi/pesanan, verifikasi barcode SKU produk, & foto bukti packing', isSuperadminOnly: false },
      { key: 'tab_ops_packing_handover', label: 'Tab Scan Paket (Serah Terima Kurir)', description: 'Scan paket kurir lintas channel, rekap manifest & cetak Surat Jalan', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_mutasi',
    title: 'Scanner & Mutasi Log',
    badge: '🔄',
    description: 'Scanner dan log mutasi stok',
    permissions: [
      { key: 'menu_ops_mutasi', label: 'Menu Scanner & Log', description: 'Akses halaman scanner & log', isSuperadminOnly: false },
      { key: 'tab_ops_mutasi_scanner', label: 'Tab Scanner', description: 'Gunakan kamera/scanner', isSuperadminOnly: false },
      { key: 'tab_ops_mutasi_log', label: 'Tab Mutasi Log', description: 'Melihat histori in/out', isSuperadminOnly: false },
      { key: 'tab_ops_mutasi_so', label: 'Stock Opname (Pengaturan Sistem)', description: 'Lihat & adjust Stock Opname di Pengaturan Sistem (Khusus Superadmin)', isSuperadminOnly: true },
    ]
  },
  {
    id: 'g_ops_qc',
    title: 'Laporan QC',
    badge: '🔧',
    description: 'QC & Perbaikan',
    permissions: [
      { key: 'menu_ops_qc', label: 'Menu QC', description: 'Akses laporan inspeksi mutu', isSuperadminOnly: false },
      { key: 'tab_ops_qc_reject', label: 'Tab Antrean Reject', description: 'Barang reject', isSuperadminOnly: false },
      { key: 'tab_ops_qc_cuci', label: 'Tab Cuci Noda', description: 'Antrean pencucian', isSuperadminOnly: false },
      { key: 'tab_ops_qc_permak', label: 'Tab Permak Jahit', description: 'Antrean permak', isSuperadminOnly: false },
      { key: 'tab_ops_qc_defect', label: 'Tab Defect Permanen', description: 'Barang gagal perbaikan', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_katalog',
    title: 'Katalog Produk',
    badge: '📖',
    description: 'Katalog visual produk, foto model & cetak',
    permissions: [
      { key: 'menu_ops_katalog_produk', label: 'Menu Katalog Produk', description: 'Akses halaman katalog produk', isSuperadminOnly: false },
      { key: 'action_upload_katalog', label: 'Upload & Kelola Foto/Excel', description: 'Upload file excel katalog, ganti batch & upload foto', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_ops_lainnya',
    title: 'Operasional Lainnya',
    badge: '📦',
    description: 'Inventory, Picking & Peminjaman',
    permissions: [
      { key: 'menu_ops_inventory', label: 'Menu Inventory', description: 'Akses daftar stok', isSuperadminOnly: false },
      { key: 'menu_ops_picking', label: 'Menu Tugas Picking', description: 'Akses picking list', isSuperadminOnly: false },
      { key: 'menu_ops_putaway', label: 'Menu Tugas Putaway', description: 'Ambil & kerjakan tugas putaway dari Transit (X) & Kolian (R/V/Z) di Dashboard Kapasitas', isSuperadminOnly: false },
      { key: 'menu_ops_peminjaman', label: 'Menu Peminjaman', description: 'Akses form peminjaman', isSuperadminOnly: false },
      { key: 'tab_ops_display_live', label: 'Tab Display LIVE', description: 'Kelola daftar display gantung/stok LIVE, batas warna & takeout retur gudang', isSuperadminOnly: false },
      { key: 'tab_ops_display_live_so', label: 'Ceklis & Scan SO Stok LIVE', description: 'Cetak lembar ceklis, scan verifikasi display & pengajuan Stock Opname stok LIVE', isSuperadminOnly: false },
      { key: 'tab_ops_studio_mixmatch', label: 'Tab Studio Mix & Match (Styling)', description: 'Susun lookbook mix & match foto produk, produk produksi/custom & rekap kebutuhan studio', isSuperadminOnly: false },
      { key: 'menu_ops_roadmap', label: 'Menu Roadmap', description: 'Lihat daftar fitur baru', isSuperadminOnly: false },
      { key: 'menu_ops_sop_workflow', label: 'Menu SOP & Alur Kerja (View)', description: 'Akses baca SOP & alur kerja lapangan (karyawan otomatis dapat akses view; edit khusus akun Warehouse)', isSuperadminOnly: false },
      { key: 'menu_ops_cetak_barcode', label: 'Menu Cetak Barcode Produk', description: 'Akses cetak barcode thermal 50x20 mm', isSuperadminOnly: false },
      { key: 'menu_ops_csv_barcode', label: 'Menu CSV Barcode', description: 'Export CSV DealPOS per outlet/lokasi & cetak barcode batch', isSuperadminOnly: false },
      { key: 'menu_ops_csv_distribusi', label: 'Menu CSV Distribusi', description: 'Pecah Excel pembagian stock menjadi CSV DealPOS per store + ZIP', isSuperadminOnly: false },
      { key: 'menu_ops_bbk', label: 'Menu Form BBK', description: 'Akses formulir Bukti Bank Keluar', isSuperadminOnly: false },
      { key: 'menu_ops_trello', label: 'Menu Koleksi UP (Trello)', description: 'Akses susunan upload koleksi UP dan cetak A4', isSuperadminOnly: false },
    ]
  },
  {
    id: 'g_hr',
    title: 'Karyawan & Presensi',
    badge: '👥',
    description: 'Modul HR, presensi pribadi, approval & penggajian terpisah',
    permissions: [
      { key: 'menu_hr_karyawan', label: 'Menu Direktori Karyawan', description: 'Lihat direktori karyawan (tanpa nominal gaji/password)', isSuperadminOnly: false },
      { key: 'action_hr_edit_karyawan', label: 'Kelola Master Karyawan', description: 'Tambah, ubah, atur tgl bergabung/gedung & nonaktifkan karyawan', isSuperadminOnly: true },
      { key: 'menu_hr_presensi', label: 'Menu Presensi & Slip Pribadi', description: 'Absen masuk/pulang & lihat slip gaji milik sendiri', isSuperadminOnly: false },
      { key: 'menu_hr_roster', label: 'Menu Roster Shift (Lihat)', description: 'Lihat jadwal shift kerja', isSuperadminOnly: false },
      { key: 'menu_hr_roster_manage', label: 'Kelola Jadwal Shift Tim', description: 'Edit & simpan jadwal shift serta lokasi gedung tim', isSuperadminOnly: false },
      { key: 'menu_hr_lembur_cuti', label: 'Menu Lembur & Cuti (Ajukan)', description: 'Pengajuan lembur, cuti, izin & tukar shift pribadi', isSuperadminOnly: false },
      { key: 'menu_hr_approval', label: 'Menu Approval HR', description: 'Persetujuan lembur/cuti/izin (TIDAK membuka Rekap & Gaji)', isSuperadminOnly: false },
      { key: 'menu_hr_rekap_gaji', label: 'Menu Rekap & Gaji (Payroll)', description: 'Buka halaman Rekap Laporan & kalkulasi gaji bulanan', isSuperadminOnly: true },
      { key: 'action_hr_view_salary', label: 'Lihat & Edit Nominal Gaji', description: 'Akses nominal gaji pokok, tunjangan, rate lembur & kasbon', isSuperadminOnly: true },
    ]
  },
  {
    id: 'g_ops_audit',
    title: 'Log Aktivitas & Audit',
    badge: '🕒',
    description: 'Kontrol akses lihat riwayat perubahan lintas modul (default khusus Warehouse & Admin Warehouse)',
    permissions: [
      { key: 'menu_ops_activity_log', label: 'Menu Pusat Log Aktivitas', description: 'Buka halaman audit global lintas seluruh modul WMS (default khusus Warehouse & Admin Warehouse)', isSuperadminOnly: true },
      { key: 'action_view_module_activity_drawer', label: 'Tombol & Drawer Riwayat per Halaman', description: 'Buka tombol Riwayat dan timeline siklus dokumen di setiap halaman', isSuperadminOnly: true },
      { key: 'action_view_hr_activity_log', label: 'Lihat Log Aktivitas HR & Gaji (Sensitif)', description: 'Tampilkan jejak perubahan karyawan, presensi, lembur/cuti, dan slip gaji', isSuperadminOnly: true },
    ]
  },
  {
    id: 'g_action',
    title: 'Action & Ekstra',
    badge: '⚡',
    description: 'Tindakan khusus',
    permissions: [
      { key: 'action_cetak_label', label: 'Cetak Label Resi', description: 'Mencetak label resi manual', isSuperadminOnly: false },
      { key: 'action_cetak_barcode', label: 'Cetak Barcode Produk', description: 'Mencetak stiker thermal barcode 50x20 mm', isSuperadminOnly: false },
      { key: 'action_export_data', label: 'Export Excel/CSV', description: 'Mengunduh data', isSuperadminOnly: false },
      { key: 'action_import_data', label: 'Import File', description: 'Mengunggah data', isSuperadminOnly: false },
      { key: 'action_sync_dealpos', label: 'Sync DealPOS', description: 'Menyelaraskan stok', isSuperadminOnly: false },
      { key: 'action_edit_master', label: 'Edit Data', description: 'Mengubah data master', isSuperadminOnly: false },
      { key: 'action_delete_master', label: 'Hapus Data', description: 'Menghapus data master', isSuperadminOnly: false },
    ]
  }
];

const OPT_IN_ONLY_PERMISSION_KEYS = new Set<string>([
  'menu_ops_activity_log',
  'action_view_module_activity_drawer',
  'action_view_hr_activity_log',
]);

export const ALL_PERMISSIONS: Partial<UserPermissions> = PERMISSION_GROUPS.reduce((acc, group) => {
  group.permissions.forEach(p => {
    if (!OPT_IN_ONLY_PERMISSION_KEYS.has(p.key)) {
      acc[p.key as keyof UserPermissions] = true;
    }
  });
  return acc;
}, {} as Partial<UserPermissions>);

export const INITIAL_ROLE_DEFAULT_PERMISSIONS: Record<string, Partial<UserPermissions>> = {
  Superadmin: { ...ALL_PERMISSIONS },
  All: { ...ALL_PERMISSIONS },
  Manager: {
    menu_ops_dashboard: true,
    menu_ops_live_chat: true,
    menu_ops_agenda: true,
    tab_ops_agenda_kalendar: true,
    tab_ops_agenda_task: true,
    tab_ops_agenda_project: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_dashboard: true,
    tab_ops_pesanan_manual_shipment: true,
    tab_ops_pesanan_transfer_order: true,
    tab_ops_pesanan_shopee: true,
    tab_ops_pesanan_iglive: true,
    tab_ops_pesanan_tiktok: true,
    tab_ops_pesanan_website: true,
    tab_ops_pesanan_woocommerce: true,
    tab_ops_pesanan_lazada: true,
    tab_ops_pesanan_internal_request: true,
    action_ops_internal_request_process: true,
    menu_ops_resolusi: true,
    tab_ops_resolusi_retur: true,
    tab_ops_resolusi_refund: true,
    tab_ops_resolusi_gagal: true,
    tab_ops_resolusi_komplain: true,
    tab_ops_resolusi_rating: true,
    menu_ops_produksi: true,
    tab_ops_loading_produksi: true,
    menu_ops_loading_dock: true,
    tab_ops_loading_penerimaan: true,
    tab_ops_loading_pengiriman: true,
    tab_ops_loading_transfer_order: true,
    menu_ops_packing: true,
    tab_ops_packing_scan: true,
    tab_ops_packing_handover: true,
    menu_ops_mutasi: true,
    tab_ops_mutasi_scanner: true,
    tab_ops_mutasi_log: true,
    tab_ops_mutasi_so: true,
    menu_ops_qc: true,
    tab_ops_qc_reject: true,
    tab_ops_qc_cuci: true,
    tab_ops_qc_permak: true,
    tab_ops_qc_defect: true,
    menu_ops_katalog_produk: true,
    action_upload_katalog: true,
    menu_ops_inventory: true,
    menu_ops_picking: true,
    menu_ops_putaway: true,
    menu_ops_peminjaman: true,
    tab_ops_display_live: true,
    tab_ops_display_live_so: true,
    tab_ops_studio_mixmatch: true,
    menu_ops_roadmap: true,
    menu_ops_cetak_barcode: true,
    menu_ops_bbk: true,
    menu_ops_analisa_balancing: true,
    menu_hr_karyawan: true,
    menu_hr_presensi: true,
    menu_hr_roster: true,
    menu_hr_roster_manage: true,
    menu_hr_lembur_cuti: true,
    menu_hr_approval: true,
    action_cetak_label: true,
    action_cetak_barcode: true,
    action_export_data: true,
    action_import_data: true,
    action_sync_dealpos: true,
    action_edit_master: true,
  },
  Operator: {
    menu_ops_dashboard: true,
    menu_ops_live_chat: true,
    menu_ops_agenda: true,
    tab_ops_agenda_kalendar: true,
    tab_ops_agenda_task: true,
    tab_ops_agenda_project: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_dashboard: true,
    tab_ops_pesanan_manual_shipment: true,
    tab_ops_pesanan_transfer_order: true,
    tab_ops_pesanan_shopee: true,
    tab_ops_pesanan_tiktok: true,
    tab_ops_pesanan_website: true,
    tab_ops_pesanan_woocommerce: true,
    tab_ops_pesanan_lazada: true,
    tab_ops_pesanan_internal_request: true,
    action_ops_internal_request_process: true,
    menu_ops_resolusi: true,
    tab_ops_resolusi_retur: true,
    tab_ops_resolusi_refund: true,
    tab_ops_resolusi_gagal: true,
    tab_ops_resolusi_komplain: true,
    menu_ops_produksi: true,
    tab_ops_loading_produksi: true,
    menu_ops_loading_dock: true,
    tab_ops_loading_penerimaan: true,
    tab_ops_loading_pengiriman: true,
    tab_ops_loading_transfer_order: true,
    menu_ops_packing: true,
    tab_ops_packing_scan: true,
    tab_ops_packing_handover: true,
    menu_ops_mutasi: true,
    tab_ops_mutasi_scanner: true,
    tab_ops_mutasi_log: true,
    tab_ops_mutasi_so: true,
    menu_ops_qc: true,
    tab_ops_qc_reject: true,
    tab_ops_qc_cuci: true,
    tab_ops_qc_permak: true,
    tab_ops_qc_defect: true,
    menu_ops_inventory: true,
    menu_ops_picking: true,
    menu_ops_putaway: true,
    menu_ops_peminjaman: true,
    tab_ops_display_live: true,
    tab_ops_display_live_so: true,
    tab_ops_studio_mixmatch: true,
    menu_ops_cetak_barcode: true,
    menu_ops_katalog_produk: true,
    menu_hr_presensi: true,
    menu_hr_roster: true,
    menu_hr_lembur_cuti: true,
    action_cetak_label: true,
    action_cetak_barcode: true,
    action_export_data: true,
    action_sync_dealpos: true,
  },
  Store: {
    menu_ops_live_chat: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_dashboard: true,
    tab_ops_pesanan_manual_shipment: true,
    tab_ops_pesanan_transfer_order: true,
    tab_ops_pesanan_shopee: true,
    tab_ops_pesanan_tiktok: true,
    tab_ops_pesanan_lazada: true,
    tab_ops_pesanan_website: true,
    menu_ops_inventory: true,
    menu_ops_peminjaman: true,
    menu_ops_katalog_produk: true,
    action_cetak_label: true,
    action_cetak_barcode: true,
    action_export_data: true,
  },
  Peminjaman: {
    menu_ops_live_chat: true,
    menu_ops_peminjaman: true,
    menu_ops_inventory: true,
    menu_ops_katalog_produk: true,
    tab_ops_display_live: true,
    tab_ops_display_live_so: true,
    action_sync_dealpos: true,
    action_export_data: true,
  },
  'Tugas Picking': {
    menu_ops_live_chat: true,
    menu_ops_picking: true,
    menu_ops_putaway: true,
    menu_ops_inventory: true,
    action_cetak_label: true,
  },
  Produk: {
    menu_ops_live_chat: true,
    menu_ops_katalog_produk: true,
    action_upload_katalog: true,
    menu_ops_inventory: true,
    action_sync_dealpos: true,
  },
  Fulfillment: {
    menu_ops_live_chat: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_dashboard: true,
    tab_ops_pesanan_manual_shipment: true,
    tab_ops_pesanan_transfer_order: true,
    tab_ops_pesanan_internal_request: true,
    action_ops_internal_request_process: true,
    menu_ops_picking: true,
    menu_ops_putaway: true,
    menu_ops_loading_dock: true,
    menu_ops_packing: true,
    tab_ops_packing_scan: true,
    tab_ops_packing_handover: true,
    action_cetak_label: true,
    action_sync_dealpos: true,
  },
  Packing: {
    menu_ops_live_chat: true,
    menu_ops_packing: true,
    tab_ops_packing_scan: true,
    tab_ops_packing_handover: true,
    menu_hr_presensi: true,
    menu_hr_lembur_cuti: true,
    action_cetak_label: true,
  },
  HR: {
    menu_ops_live_chat: true,
    menu_hr_karyawan: true,
    menu_hr_presensi: true,
    menu_hr_roster: true,
    menu_hr_lembur_cuti: true,
    menu_hr_approval: true,
  },
  'HR & Admin': {
    menu_ops_live_chat: true,
    menu_hr_karyawan: true,
    menu_hr_presensi: true,
    menu_hr_roster: true,
    menu_hr_lembur_cuti: true,
    menu_hr_approval: true,
  },
  'QC/Repair': {
    menu_ops_live_chat: true,
    menu_ops_qc: true,
    tab_ops_qc_reject: true,
    tab_ops_qc_cuci: true,
    tab_ops_qc_permak: true,
    tab_ops_qc_defect: true,
  },
  Perbaikan: {
    menu_ops_live_chat: true,
    menu_ops_qc: true,
    tab_ops_qc_reject: true,
    tab_ops_qc_cuci: true,
    tab_ops_qc_permak: true,
    tab_ops_qc_defect: true,
  },
  'Scanner Barcode': {
    menu_ops_live_chat: true,
    menu_ops_mutasi: true,
    tab_ops_mutasi_scanner: true,
    menu_ops_cetak_barcode: true,
    action_cetak_barcode: true,
  },
  Inventory: {
    menu_ops_live_chat: true,
    menu_ops_inventory: true,
    menu_ops_putaway: true,
    action_sync_dealpos: true,
    action_export_data: true,
  },
  'Stock Opname': {
    menu_ops_live_chat: true,
    menu_ops_mutasi: true,
    tab_ops_mutasi_so: true,
    tab_ops_mutasi_scanner: true,
    tab_ops_mutasi_log: true,
  },
  Mutasi: {
    menu_ops_live_chat: true,
    menu_ops_mutasi: true,
    tab_ops_mutasi_scanner: true,
    tab_ops_mutasi_log: true,
  },
  'Customer Service': {
    menu_ops_live_chat: true,
    menu_ops_agenda: true,
    tab_ops_agenda_task: true,
    menu_ops_resolusi: true,
    tab_ops_resolusi_retur: true,
    tab_ops_resolusi_refund: true,
    tab_ops_resolusi_gagal: true,
    tab_ops_resolusi_komplain: true,
    tab_ops_resolusi_rating: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_dashboard: true,
    tab_ops_pesanan_manual_shipment: true,
    tab_ops_pesanan_transfer_order: true,
    tab_ops_pesanan_shopee: true,
    tab_ops_pesanan_tiktok: true,
    tab_ops_pesanan_website: true,
    tab_ops_pesanan_woocommerce: true,
    tab_ops_pesanan_lazada: true,
    menu_ops_inventory: true,
    menu_ops_katalog_produk: true,
    action_cetak_label: true,
    action_export_data: true,
  },
  Marketing: {
    menu_ops_live_chat: true,
    menu_ops_pesanan_saya: true,
    tab_ops_pesanan_internal_request: true,
  },
};

export const INITIAL_ROLE_DETAILS: Record<string, { badge: string; icon: string; name: string }> = {
  Superadmin: { badge: 'bg-red-500', icon: '👑', name: 'Superadmin' },
  Manager: { badge: 'bg-purple-500', icon: '📊', name: 'Manager' },
  Operator: { badge: 'bg-blue-500', icon: '📦', name: 'Operator' },
  Store: { badge: 'bg-emerald-500', icon: '🏪', name: 'Store' },
  'Customer Service': { badge: 'bg-indigo-500', icon: '🎧', name: 'Customer Service' },
  'Tugas Picking': { badge: 'bg-amber-500', icon: '🛒', name: 'Tugas Picking' },
  Peminjaman: { badge: 'bg-indigo-500', icon: '📑', name: 'Peminjaman' },
  Produk: { badge: 'bg-pink-500', icon: '📖', name: 'Produk' },
  Fulfillment: { badge: 'bg-teal-500', icon: '🚚', name: 'Fulfillment' },
  Packing: { badge: 'bg-amber-500', icon: '📦', name: 'Packing' },
  Marketing: { badge: 'bg-pink-600', icon: '🎁', name: 'Marketing' },
  HR: { badge: 'bg-emerald-500', icon: '👥', name: 'HR' },
  'HR & Admin': { badge: 'bg-emerald-500', icon: '👥', name: 'HR & Admin' },
  'QC/Repair': { badge: 'bg-rose-500', icon: '🔧', name: 'QC/Repair' },
  Perbaikan: { badge: 'bg-rose-500', icon: '🔧', name: 'Perbaikan' },
  'Scanner Barcode': { badge: 'bg-cyan-500', icon: '📷', name: 'Scanner Barcode' },
  Inventory: { badge: 'bg-teal-500', icon: '📚', name: 'Inventory' },
  'Stock Opname': { badge: 'bg-violet-500', icon: '📋', name: 'Stock Opname' },
  Mutasi: { badge: 'bg-orange-500', icon: '🔄', name: 'Mutasi' },
};

export let ROLE_DEFAULT_PERMISSIONS: Record<string, Partial<UserPermissions>> = {
  ...INITIAL_ROLE_DEFAULT_PERMISSIONS,
};

export let ROLE_DETAILS: Record<string, any> = {
  ...INITIAL_ROLE_DETAILS,
};

export const updateRoleTemplates = (roles: Record<string, any>) => {
  const newPerms: Record<string, any> = { ...INITIAL_ROLE_DEFAULT_PERMISSIONS };
  const newDetails: Record<string, any> = { ...INITIAL_ROLE_DETAILS };

  if (roles && typeof roles === 'object') {
    Object.keys(roles).forEach((key) => {
      const role = roles[key];
      if (role) {
        newPerms[key] = { ...(newPerms[key] || {}), ...(role.permissions || {}) };
        newDetails[key] = {
          badge: role.badge || newDetails[key]?.badge || 'bg-slate-500',
          icon: role.icon || newDetails[key]?.icon || '📦',
          name: role.name || key,
        };
      }
    });
  }

  ROLE_DEFAULT_PERMISSIONS = newPerms;
  ROLE_DETAILS = newDetails;
};

const NON_STORE_CHOCO_USERNAMES = new Set([
  'chocoadm',
  'chococs',
  'chococs1',
  'chococs2',
  'chocostyling',
  'chocolive',
  'chocofd',
]);

const EXPLICIT_NON_STORE_ROLES = new Set([
  'superadmin',
  'admin',
  'manager',
  'operator',
  'customer service',
  'cs',
  'peminjaman',
  'fulfillment',
  'hr',
  'hr & admin',
  'qc/repair',
  'perbaikan',
  'tugas picking',
  'picker',
  'produk',
  'inventory',
  'stock opname',
  'mutasi',
  'scanner barcode',
  'produksi',
]);

/**
 * Mengecek akun/role yang berawalan "choco*" namun BUKAN toko fisik
 * (mis. chococs1/chococs2 Customer Service, chocoadm, chocostyling, chocolive, chocofd).
 */
export const isNonStoreChocoAccount = (
  sessionOrInfo: { username?: string | null; role?: string | null; divisi?: string | null } | null | undefined
): boolean => {
  if (!sessionOrInfo) return false;
  const user = String(sessionOrInfo.username || '').trim().toLowerCase();
  const role = String(sessionOrInfo.role || '').trim().toLowerCase();
  const div = String(sessionOrInfo.divisi || '').trim().toLowerCase();

  if (NON_STORE_CHOCO_USERNAMES.has(user) || user.startsWith('chococs')) return true;
  if (role && EXPLICIT_NON_STORE_ROLES.has(role)) return true;
  if (role.includes('customer service') || div.includes('customer service') || div === 'cs') return true;
  return false;
};

export const isStoreAccountSession = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return false;
  if (isNonStoreChocoAccount(session)) return false;

  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase();
  const div = String(session.divisi || '').trim().toLowerCase();
  const storeCode = String(session.store_code || '').trim();
  const storeName = String(session.store_name || '').trim();

  if (user.startsWith('choco') && user !== 'chocoadm') return true;
  if (role === 'store' || role === 'outlet' || role === 'toko') return true;
  if (div === 'store' || div === 'outlet' || div === 'toko') return true;
  if (storeCode || storeName) return true;

  return false;
};

export const resolveRoleDefaultPermissions = (
  sessionOrRole: UserSession | string | null | undefined
): Partial<UserPermissions> => {
  if (!sessionOrRole) return {};

  if (typeof sessionOrRole === 'object') {
    if (isSuperadmin(sessionOrRole)) return { ...ALL_PERMISSIONS };
    if (isStoreAccountSession(sessionOrRole)) {
      return ROLE_DEFAULT_PERMISSIONS['Store'] || INITIAL_ROLE_DEFAULT_PERMISSIONS['Store'] || {};
    }
  }

  const rawRole =
    typeof sessionOrRole === 'string'
      ? sessionOrRole
      : String(sessionOrRole.role || '').trim();

  if (rawRole && ROLE_DEFAULT_PERMISSIONS[rawRole]) {
    return ROLE_DEFAULT_PERMISSIONS[rawRole];
  }

  const lower = rawRole.toLowerCase();
  const matchedKey = Object.keys(ROLE_DEFAULT_PERMISSIONS).find(
    (k) => k.toLowerCase() === lower
  );
  if (matchedKey) {
    return ROLE_DEFAULT_PERMISSIONS[matchedKey];
  }

  if (lower.includes('store') || lower.includes('outlet') || lower.includes('toko')) {
    return ROLE_DEFAULT_PERMISSIONS['Store'] || {};
  }
  if (lower.includes('cs') || lower.includes('customer service') || lower.includes('resolusi')) {
    return ROLE_DEFAULT_PERMISSIONS['Customer Service'] || {};
  }
  if (lower.includes('peminjam') || lower.includes('sps')) {
    return ROLE_DEFAULT_PERMISSIONS['Peminjaman'] || {};
  }
  if (lower.includes('picking') || lower.includes('picker')) {
    return ROLE_DEFAULT_PERMISSIONS['Tugas Picking'] || {};
  }

  return ROLE_DEFAULT_PERMISSIONS['Operator'] || {};
};

export const hasPermission = (session: UserSession | null, permission: string): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;

  // Guard: Akun Store DILARANG memiliki permission Produksi, HR/Presensi, Picking Gudang, atau Pusat Resolusi
  if (isStoreAccountSession(session)) {
    const blockedForStore = new Set([
      'menu_ops_produksi',
      'tab_ops_loading_produksi',
      'menu_ops_picking',
      'menu_ops_loading_dock',
      'tab_ops_loading_penerimaan',
      'tab_ops_loading_pengiriman',
      'menu_ops_packing',
      'tab_ops_packing_scan',
      'tab_ops_packing_handover',
      'menu_ops_resolusi',
      'tab_ops_resolusi_retur',
      'tab_ops_resolusi_refund',
      'tab_ops_resolusi_gagal',
      'tab_ops_resolusi_komplain',
      'tab_ops_resolusi_rating',
      'menu_hr_karyawan',
      'action_hr_edit_karyawan',
      'menu_hr_presensi',
      'menu_hr_roster',
      'menu_hr_roster_manage',
      'menu_hr_lembur_cuti',
      'menu_hr_approval',
      'menu_hr_rekap_gaji',
      'action_hr_view_salary',
      'tab_ops_mutasi_so',
    ]);
    if (blockedForStore.has(permission)) return false;
  }

  const accType = resolveAccountType(session);
  const userPerms = session.permissions;

  // 1. Explicit permission defined in user session object
  if (userPerms && typeof userPerms === 'object') {
    if (typeof userPerms[permission as keyof UserPermissions] === 'boolean') {
      return userPerms[permission as keyof UserPermissions]!;
    }
    // Abaikan key metadata berawalan '_' (_account_type, _hr_scope, _store_code, dll.)
    const definedKeys = Object.keys(userPerms).filter((k) => !k.startsWith('_'));
    if (definedKeys.length > 0) {
      if (permission === 'menu_ops_live_chat') return true;
      // Akun karyawan pribadi otomatis berhak atas HR Self-Service (kecuali dinonaktifkan eksplisit = false)
      if (accType === 'employee' && HR_SELF_SERVICE_PERMISSIONS.has(permission)) {
        return true;
      }
      return false;
    }
  }

  // Akun karyawan pribadi (terhubung NIK) otomatis berhak atas HR Self-Service
  if (accType === 'employee' && HR_SELF_SERVICE_PERMISSIONS.has(permission)) {
    return true;
  }

  // Akun perangkat bersama (shared_ops) tidak mendapat HR pribadi secara implisit
  if (accType === 'shared_ops' && HR_SELF_SERVICE_PERMISSIONS.has(permission)) {
    return false;
  }

  // 2. Role template default fallback
  const roleDefaults = resolveRoleDefaultPermissions(session);
  if (roleDefaults && typeof roleDefaults[permission as keyof UserPermissions] === 'boolean') {
    return !!roleDefaults[permission as keyof UserPermissions];
  }

  return false;
};

export const SOP_ACCESS_CONFIG_LS_KEY = 'wms_sop_access_config_v1';

export interface SopAccessConfigLight {
  allow_all_employees?: boolean;
  allowed_usernames?: string[];
  excluded_usernames?: string[];
}

export const readCachedSopAccessConfig = (): Required<SopAccessConfigLight> => {
  try {
    if (typeof window === 'undefined') {
      return { allow_all_employees: true, allowed_usernames: [], excluded_usernames: [] };
    }
    const raw = window.localStorage.getItem(SOP_ACCESS_CONFIG_LS_KEY);
    if (!raw) {
      return { allow_all_employees: true, allowed_usernames: [], excluded_usernames: [] };
    }
    const parsed = JSON.parse(raw) as SopAccessConfigLight;
    return {
      allow_all_employees: parsed?.allow_all_employees !== false,
      allowed_usernames: Array.isArray(parsed?.allowed_usernames)
        ? parsed.allowed_usernames.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [],
      excluded_usernames: Array.isArray(parsed?.excluded_usernames)
        ? parsed.excluded_usernames.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : [],
    };
  } catch {
    return { allow_all_employees: true, allowed_usernames: [], excluded_usernames: [] };
  }
};

/**
 * Hak edit penuh modul SOP & Alur Kerja (tambah/ubah/hapus modul, langkah, koneksi, foto, reset, & atur akses view).
 * STRICT: Hanya akun utama Warehouse. User lain (termasuk admin/chocoadm/manager/karyawan) hanya View.
 */
export const canEditSopWorkflow = (session: UserSession | null): boolean => {
  if (!session) return false;
  return isWarehouseAccountOnly(session);
};

/**
 * Hak lihat (View) modul SOP & Alur Kerja.
 * Aturan ketat:
 *  - Akun Warehouse selalu boleh (sekaligus Edit).
 *  - User yang secara eksplisit dipilih di Pengaturan Akses SOP (`allowed_usernames`) atau memiliki `menu_ops_sop_workflow === true` boleh View.
 *  - User yang di-exclude (`excluded_usernames`) atau `menu_ops_sop_workflow === false` ditolak.
 *  - Semua akun karyawan (`account_type === 'employee'`) boleh View selama `allow_all_employees !== false`.
 *  - User non-karyawan lain (termasuk superadmin non-warehouse seperti admin/chocoadm, Store, CS, dll.) TIDAK boleh View kecuali dipilih di Pengaturan.
 */
export const canViewSopWorkflow = (
  session: UserSession | null,
  overrideConfig?: SopAccessConfigLight
): boolean => {
  if (!session) return false;
  if (isWarehouseAccountOnly(session)) return true;

  const cfg = overrideConfig
    ? {
        allow_all_employees: overrideConfig.allow_all_employees !== false,
        allowed_usernames: Array.isArray(overrideConfig.allowed_usernames)
          ? overrideConfig.allowed_usernames.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
          : [],
        excluded_usernames: Array.isArray(overrideConfig.excluded_usernames)
          ? overrideConfig.excluded_usernames.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
          : [],
      }
    : readCachedSopAccessConfig();

  const uname = String(session.username || '').trim().toLowerCase();
  const allowedSet = new Set(cfg.allowed_usernames);
  const excludedSet = new Set(cfg.excluded_usernames);

  if (uname && allowedSet.has(uname)) return true;
  if (session.permissions && session.permissions.menu_ops_sop_workflow === true) return true;
  if (uname && excludedSet.has(uname)) return false;
  if (session.permissions && session.permissions.menu_ops_sop_workflow === false) return false;

  if (cfg.allow_all_employees && resolveAccountType(session) === 'employee') {
    return true;
  }

  return false;
};

export const canAccessPage = (session: UserSession | null, page: ActivePage): boolean => {
  if (!session) return false;
  // CRITICAL GUARD: SOP & Alur Kerja dan Log Aktivitas tidak boleh di-bypass oleh superadmin non-warehouse
  if (page === 'sop_workflow') return canViewSopWorkflow(session);
  if (page === 'log_aktivitas') return canAccessActivityLog(session);
  if (isSuperadmin(session)) return true;

  switch (page) {
    case 'dashboard': return hasPermission(session, 'menu_ops_dashboard');
    case 'produksi': return hasPermission(session, 'menu_ops_produksi') || hasPermission(session, 'tab_ops_loading_produksi');
    case 'loading_dock': return hasPermission(session, 'menu_ops_loading_dock') || hasPermission(session, 'tab_ops_loading_penerimaan') || hasPermission(session, 'tab_ops_loading_pengiriman') || hasPermission(session, 'tab_ops_loading_transfer_order') || hasPermission(session, 'tab_ops_pesanan_transfer_order') || hasPermission(session, 'menu_ops_picking');
    case 'penerimaan_barang': return hasPermission(session, 'tab_ops_loading_penerimaan');
    case 'packing':
      return canPacking(session);
    case 'pengiriman': return hasPermission(session, 'tab_ops_loading_pengiriman');
    case 'agenda': return hasPermission(session, 'menu_ops_agenda') || hasPermission(session, 'tab_ops_agenda_kalendar') || hasPermission(session, 'tab_ops_agenda_task') || hasPermission(session, 'tab_ops_agenda_project') || canAccessAgendaTasks(session);
    case 'scanner': return hasPermission(session, 'tab_ops_mutasi_scanner');
    case 'penerimaan': return hasPermission(session, 'tab_ops_loading_produksi');
    case 'inventory': return hasPermission(session, 'menu_ops_inventory') || hasPermission(session, 'menu_ops_putaway') || (!isStoreAccountSession(session) && hasPermission(session, 'menu_ops_picking')) || hasPermission(session, 'menu_ops_mutasi') || hasPermission(session, 'tab_ops_mutasi_scanner') || hasPermission(session, 'tab_ops_mutasi_log') || hasPermission(session, 'tab_ops_mutasi_so');
    case 'stock_opname': return hasPermission(session, 'tab_ops_mutasi_so');
    case 'mutasi_log': return hasPermission(session, 'tab_ops_mutasi_log');
    case 'operasi_stok': return hasPermission(session, 'menu_ops_mutasi') || hasPermission(session, 'tab_ops_mutasi_scanner') || hasPermission(session, 'tab_ops_mutasi_log') || hasPermission(session, 'tab_ops_mutasi_so');
    case 'picking_tasks': return hasPermission(session, 'menu_ops_picking') || hasPermission(session, 'menu_ops_loading_dock');
    case 'peminjaman':
      return (
        hasPermission(session, 'menu_ops_peminjaman') ||
        hasPermission(session, 'tab_ops_display_live') ||
        hasPermission(session, 'tab_ops_studio_mixmatch')
      );
    case 'perbaikan': return hasPermission(session, 'menu_ops_qc') || hasPermission(session, 'tab_ops_qc_reject') || hasPermission(session, 'tab_ops_qc_cuci') || hasPermission(session, 'tab_ops_qc_permak') || hasPermission(session, 'tab_ops_qc_defect');
    case 'karyawan': return hasPermission(session, 'menu_hr_karyawan');
    case 'presensi': return hasPermission(session, 'menu_hr_presensi') || hasPermission(session, 'menu_hr_roster');
    case 'roster_shift': return hasPermission(session, 'menu_hr_roster');
    case 'lembur_cuti': return hasPermission(session, 'menu_hr_lembur_cuti');
    case 'hr_approval': return hasPermission(session, 'menu_hr_approval');
    case 'hr_rekap': return hasPermission(session, 'menu_hr_rekap_gaji') || hasPermission(session, 'menu_hr_karyawan');
    case 'cetak_label':
    case 'cetak_barcode':
      return hasPermission(session, 'action_cetak_label') || hasPermission(session, 'menu_ops_cetak_barcode') || hasPermission(session, 'action_cetak_barcode') || hasPermission(session, 'menu_ops_inventory');
    case 'csv_barcode':
      return isSuperadmin(session) || hasPermission(session, 'menu_ops_csv_barcode') || hasPermission(session, 'menu_ops_cetak_barcode') || hasPermission(session, 'menu_ops_inventory');
    case 'csv_distribusi':
      return isSuperadmin(session) || hasPermission(session, 'menu_ops_csv_distribusi') || hasPermission(session, 'menu_ops_inventory') || hasPermission(session, 'menu_ops_picking');
    case 'pesanan_saya': return hasPermission(session, 'menu_ops_pesanan_saya') || hasPermission(session, 'tab_ops_pesanan_dashboard') || hasPermission(session, 'tab_ops_pesanan_manual_shipment') || hasPermission(session, 'tab_ops_pesanan_transfer_order') || hasPermission(session, 'tab_ops_pesanan_shopee') || hasPermission(session, 'tab_ops_pesanan_tiktok') || hasPermission(session, 'tab_ops_pesanan_website') || hasPermission(session, 'tab_ops_pesanan_woocommerce') || hasPermission(session, 'tab_ops_pesanan_lazada') || hasPermission(session, 'tab_ops_pesanan_internal_request');
    case 'manual_shipment': return hasPermission(session, 'tab_ops_pesanan_manual_shipment');
    case 'katalog_produk': return hasPermission(session, 'menu_ops_katalog_produk');
    case 'roadmap': return hasPermission(session, 'menu_ops_roadmap');
    case 'pusat_resolusi': return hasPermission(session, 'menu_ops_resolusi') || hasPermission(session, 'tab_ops_resolusi_retur') || hasPermission(session, 'tab_ops_resolusi_refund') || hasPermission(session, 'tab_ops_resolusi_gagal') || hasPermission(session, 'tab_ops_resolusi_komplain') || hasPermission(session, 'tab_ops_resolusi_rating');
    case 'trello_up': return isSuperadmin(session) || hasPermission(session, 'menu_ops_trello') || hasPermission(session, 'menu_ops_dashboard') || hasPermission(session, 'menu_ops_produksi');
    case 'rekap_tagihan_jne': return canAccessJneRekap(session);
    case 'balancing_analytics': return canAccessBalancingAnalytics(session);
    case 'live_chat': return canAccessLiveChat(session);
    case 'supabase_migration': return false;
    case 'pengaturan_sistem': return canAccessSettings(session);
    default:
      return false;
  }
};

export const isWarehouseOrAdminWarehouseDefault = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  if (isWarehouseAccountOnly(session)) return true;

  const user = String(session.username || '').trim().toLowerCase();
  const roleNorm = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const roleRaw = String(session.role || '').trim().toLowerCase();
  const divRaw = String(session.divisi || '').trim().toLowerCase();

  if (
    user === 'warehouse' ||
    user === 'chocoadm' ||
    user === 'admin' ||
    user === 'admin2' ||
    user === 'adminwarehouse' ||
    user === 'admin_warehouse'
  ) {
    return true;
  }

  if (['adminwarehouse', 'warehouseadmin', 'headwarehouse', 'spvwarehouse'].includes(roleNorm)) {
    return true;
  }

  if (roleRaw.includes('admin') && (roleRaw.includes('warehouse') || roleRaw.includes('gudang') || divRaw.includes('warehouse') || divRaw.includes('gudang'))) {
    return true;
  }

  return false;
};

/**
 * Hak akses halaman pusat "Log Aktivitas".
 * Default ketat: HANYA akun Warehouse & Admin Warehouse.
 * Akun lain tertutup sampai diberi izin manual (`menu_ops_activity_log`) di Menu Pengaturan Pengguna.
 */
export const canAccessActivityLog = (session: UserSession | null): boolean => {
  if (!session) return false;
  const rawPerm = (session.permissions as Record<string, unknown> | undefined)?.menu_ops_activity_log;
  if (rawPerm === false && !isWarehouseAccountOnly(session)) return false;
  if (rawPerm === true) return true;
  return isWarehouseOrAdminWarehouseDefault(session);
};

/**
 * Hak akses tombol & Drawer "Riwayat" per halaman serta Timeline Siklus Dokumen.
 * Default ketat: HANYA akun Warehouse & Admin Warehouse, atau user yang diberi izin manual.
 */
export const canAccessModuleActivityDrawer = (session: UserSession | null): boolean => {
  if (!session) return false;
  const perms = session.permissions as Record<string, unknown> | undefined;
  const rawDrawer = perms?.action_view_module_activity_drawer;
  const rawMenu = perms?.menu_ops_activity_log;
  if (rawDrawer === false && !isWarehouseAccountOnly(session)) return false;
  if (rawDrawer === true || rawMenu === true) return true;
  return isWarehouseOrAdminWarehouseDefault(session);
};

/**
 * Hak akses melihat log aktivitas sensitif HR & Payroll (`visibility_scope = 'hr_sensitive'`).
 */
export const canViewHrActivityLog = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isWarehouseAccountOnly(session)) return true;
  const rawHr = (session.permissions as Record<string, unknown> | undefined)?.action_view_hr_activity_log;
  if (rawHr === false) return false;
  if (rawHr === true) return true;
  return isWarehouseOrAdminWarehouseDefault(session);
};

export const canAccessSettings = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  if (!isSuperadmin(session)) return false;

  const user = String(session.username || '').trim().toLowerCase();
  const nik = String(session.nik || '').trim().toLowerCase();
  const email = String(session.email || '').trim().toLowerCase();

  // Superadmin yang berhak melihat & membuka pengaturan sistem HANYA akun @warehouse atau pemilik sistem
  return (
    user === 'warehouse' ||
    user === 'chocoadm' ||
    user === 'chocochips.warehouse2@gmail.com' ||
    email === 'chocochips.warehouse2@gmail.com' ||
    email.includes('warehouse2@gmail.com') ||
    nik === 'wh0001'
  );
};

export const canAccessLiveChat = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;
  if (session.permissions && session.permissions.menu_ops_live_chat === false) {
    return false;
  }
  return true;
};

export const canManageChatGroups = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;
  const role = String(session.role || '').toLowerCase();
  const uname = String(session.username || '').toLowerCase();
  if (role.includes('admin') || uname === 'warehouse') return true;
  return Boolean(session.permissions?.action_manage_chat_groups);
};

/**
 * Mengecek apakah user berhak mengakses fitur Asisten AI Pintar WMS (Google Gemini).
 * Default: Superadmin (akun pemilik/warehouse/admin) selalu punya akses.
 * User staf lain hanya bisa jika explicit diberi permission atau masuk dalam whitelist Superadmin.
 */
export const canAccessWmsAi = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;

  // 1. Cek permission explicit dari user session
  if (session.permissions && session.permissions.action_access_wms_ai === true) {
    return true;
  }

  // 2. Cek whitelist lokal wms_ai_allowed_users
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('wms_ai_allowed_users') : null;
    if (raw) {
      const allowed: string[] = JSON.parse(raw);
      if (Array.isArray(allowed)) {
        const u = String(session.username || '').trim().toLowerCase();
        const nik = String(session.nik || '').trim().toLowerCase();
        const email = String(session.email || '').trim().toLowerCase();
        if (allowed.some((item) => {
          const clean = String(item || '').trim().toLowerCase();
          return clean === u || clean === nik || clean === email;
        })) {
          return true;
        }
      }
    }
  } catch {}

  return false;
};

export const getDefaultPageForSession = (session: UserSession | null): ActivePage => {
  if (!session) return 'dashboard';
  if (isSuperadmin(session)) return 'dashboard';

  if (hasPermission(session, 'menu_ops_dashboard')) return 'dashboard';
  
  if (hasPermission(session, 'menu_ops_pesanan_saya') || hasPermission(session, 'tab_ops_pesanan_dashboard') || hasPermission(session, 'tab_ops_pesanan_manual_shipment') || hasPermission(session, 'tab_ops_pesanan_transfer_order') || hasPermission(session, 'tab_ops_pesanan_shopee') || hasPermission(session, 'tab_ops_pesanan_tiktok') || hasPermission(session, 'tab_ops_pesanan_website') || hasPermission(session, 'tab_ops_pesanan_woocommerce') || hasPermission(session, 'tab_ops_pesanan_lazada') || hasPermission(session, 'tab_ops_pesanan_internal_request')) return 'pesanan_saya';
  
  if (hasPermission(session, 'menu_ops_loading_dock') || hasPermission(session, 'tab_ops_loading_produksi') || hasPermission(session, 'tab_ops_loading_penerimaan') || hasPermission(session, 'tab_ops_loading_pengiriman') || hasPermission(session, 'tab_ops_loading_transfer_order') || hasPermission(session, 'tab_ops_pesanan_transfer_order') || hasPermission(session, 'menu_ops_picking')) return 'loading_dock';

  if (canPacking(session)) return 'packing';
  
  if (hasPermission(session, 'menu_ops_inventory') || hasPermission(session, 'menu_ops_putaway') || (!isStoreAccountSession(session) && hasPermission(session, 'menu_ops_picking')) || hasPermission(session, 'menu_ops_mutasi') || hasPermission(session, 'tab_ops_mutasi_scanner') || hasPermission(session, 'tab_ops_mutasi_log') || hasPermission(session, 'tab_ops_mutasi_so')) return 'inventory';
  
  if (
    hasPermission(session, 'menu_ops_peminjaman') ||
    hasPermission(session, 'tab_ops_display_live') ||
    hasPermission(session, 'tab_ops_studio_mixmatch')
  ) return 'peminjaman';
  
  if (hasPermission(session, 'menu_ops_qc') || hasPermission(session, 'tab_ops_qc_reject') || hasPermission(session, 'tab_ops_qc_cuci') || hasPermission(session, 'tab_ops_qc_permak') || hasPermission(session, 'tab_ops_qc_defect')) return 'perbaikan';
  
  if (hasPermission(session, 'menu_ops_katalog_produk')) return 'katalog_produk';
  if (hasPermission(session, 'menu_hr_presensi')) return 'presensi';
  if (hasPermission(session, 'menu_hr_approval')) return 'hr_approval';
  
  if (hasPermission(session, 'menu_ops_resolusi') || hasPermission(session, 'tab_ops_resolusi_retur') || hasPermission(session, 'tab_ops_resolusi_refund') || hasPermission(session, 'tab_ops_resolusi_gagal') || hasPermission(session, 'tab_ops_resolusi_komplain') || hasPermission(session, 'tab_ops_resolusi_rating')) return 'pusat_resolusi';

  return 'dashboard';
};

// Aliases for specific component checks
export const canProduksi = (session: UserSession | null) =>
  hasPermission(session, 'menu_ops_produksi') || hasPermission(session, 'tab_ops_loading_produksi') || isSuperadmin(session);
export const canPenerimaanBarang = (session: UserSession | null) =>
  hasPermission(session, 'tab_ops_loading_penerimaan') || isSuperadmin(session);
export const canAccessPackingScan = (session: UserSession | null): boolean => {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  if (hasPermission(session, 'tab_ops_packing_scan')) return true;
  if (hasPermission(session, 'menu_ops_packing') && !hasPermission(session, 'tab_ops_packing_handover')) {
    return true;
  }
  return false;
};

export const canAccessPackingHandover = (session: UserSession | null): boolean => {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  if (hasPermission(session, 'tab_ops_packing_handover')) return true;
  if (hasPermission(session, 'menu_ops_packing') && !hasPermission(session, 'tab_ops_packing_scan')) {
    return true;
  }
  return false;
};

export const canPacking = (session: UserSession | null): boolean =>
  canAccessPackingScan(session) || canAccessPackingHandover(session);
export const canPengiriman = (session: UserSession | null) =>
  hasPermission(session, 'tab_ops_loading_pengiriman') || isSuperadmin(session);
export const canAccessAgendaTasks = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  if (role === 'store' || role === 'outlet' || role === 'toko') {
    return hasPermission(session, 'tab_ops_agenda_task');
  }
  if (hasPermission(session, 'tab_ops_agenda_task') || hasPermission(session, 'menu_ops_agenda')) {
    return true;
  }
  // User dengan ID Karyawan (NIK) otomatis dapat mengakses modul Task
  return Boolean(session.nik && session.nik.trim() !== '');
};

export const canAgenda = (session: UserSession | null) =>
  hasPermission(session, 'menu_ops_agenda') ||
  hasPermission(session, 'tab_ops_agenda_kalendar') ||
  hasPermission(session, 'tab_ops_agenda_task') ||
  hasPermission(session, 'tab_ops_agenda_project') ||
  canAccessAgendaTasks(session) ||
  isSuperadmin(session);
export const canPenerimaan = (session: UserSession | null) =>
  hasPermission(session, 'tab_ops_loading_produksi') || isSuperadmin(session);
export const canViewDashboard = (session: UserSession | null) =>
  hasPermission(session, 'menu_ops_dashboard') || isSuperadmin(session);
export const canPeminjaman = (session: UserSession | null) =>
  hasPermission(session, 'menu_ops_peminjaman') || isSuperadmin(session);

/**
 * ============================================================================
 * MATRIKS FILTER NOTIFIKASI PER ROLE / USER (STRICT TARGETING)
 * ============================================================================
 * 1. Akun Store: HANYA Pesanan / Manual Shipment / Alter milik tokonya & Live Chat.
 * 2. Akun Karyawan / Picker: Tugas Picking, pengajuan Ijin/Cuti/Lembur MILIK DIRINYA
 *    SENDIRI (hanya jika punya akses Presensi/Lembur & Cuti), & Live Chat.
 * 3. Akun Spesifik (SPS, CS, Produksi, dll.): Murni sesuai role akses halaman yang dimiliki.
 * 4. Akun Admin (non-warehouse): Operasional lengkap, TANPA notif Ijin/Cuti/Lembur!
 * 5. Akun Warehouse: Seluruh notifikasi operasional + Approval HR (Ijin/Cuti/Lembur).
 */

/** 1. Notifikasi Pesanan Baru (Manual Shipment, Form Alter, Tiket Retur Baru, Antrian SO): HANYA Admin & Warehouse */
export const canReceiveAdminOrderNotif = (session: UserSession | null): boolean => {
  return isSuperadmin(session);
};

/** 2. Apakah session ini adalah akun khusus Peminjam (SPS) saja (bukan Admin/Warehouse/Picker/Operator Gudang) */
export const isPeminjamOnlySession = (session: UserSession | null): boolean => {
  if (!session || isSuperadmin(session) || isStoreAccountSession(session)) return false;
  const role = String(session.role || '').trim().toLowerCase();
  const uname = String(session.username || '').trim().toLowerCase();
  if (role === 'peminjaman' || uname.startsWith('sps') || uname.includes('peminjam')) {
    return true;
  }
  // Jika hanya punya akses menu_ops_peminjaman tanpa menu_ops_picking / mutasi / loading_dock
  if (
    hasPermission(session, 'menu_ops_peminjaman') &&
    !hasPermission(session, 'menu_ops_picking') &&
    !hasPermission(session, 'menu_ops_mutasi') &&
    !hasPermission(session, 'menu_ops_loading_dock')
  ) {
    return true;
  }
  return false;
};

/** 3. Apakah session ini adalah Customer Service (CS) */
export const isCustomerServiceSession = (session: UserSession | null): boolean => {
  if (!session || isSuperadmin(session) || isStoreAccountSession(session)) return false;
  const role = String(session.role || '').trim().toLowerCase();
  const uname = String(session.username || '').trim().toLowerCase();
  if (
    role === 'customer service' ||
    role.includes('customer service') ||
    role === 'cs' ||
    uname === 'cs' ||
    uname === 'chococs' ||
    uname.startsWith('chococs') ||
    uname.startsWith('cs_') ||
    uname.startsWith('cs-')
  ) {
    return true;
  }
  // User non-admin & non-store yang diberi akses menu Pusat Resolusi / Retur tanpa akses picking/produksi
  if (
    !isPeminjamOnlySession(session) &&
    !hasPermission(session, 'menu_ops_picking') &&
    !hasPermission(session, 'menu_ops_produksi') &&
    (hasPermission(session, 'menu_ops_resolusi') || hasPermission(session, 'tab_ops_resolusi_retur'))
  ) {
    return true;
  }
  return false;
};

/** 4. Notifikasi Tugas Picking & Permintaan SPS Baru ke Gudang: HANYA Admin, Warehouse, Picker, dan Operator Gudang yang punya akses Picking */
export const canReceivePickingAndSpsNotif = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;

  // Store, CS, dan Peminjam-Only DILARANG menerima notifikasi Tugas Picking / SPS Gudang
  if (
    isStoreAccountSession(session) ||
    isPeminjamOnlySession(session) ||
    isCustomerServiceSession(session)
  ) {
    return false;
  }

  const role = String(session.role || '').trim().toLowerCase();
  if (
    role === 'store' ||
    role === 'peminjaman' ||
    role === 'customer service' ||
    role === 'cs' ||
    role === 'hr' ||
    role === 'produk' ||
    role === 'qc/repair' ||
    role === 'perbaikan' ||
    role === 'viewer'
  ) {
    return false;
  }

  return (
    hasPermission(session, 'menu_ops_picking') ||
    hasPermission(session, 'menu_ops_loading_dock') ||
    role === 'tugas picking' ||
    role === 'picker' ||
    role === 'fulfillment'
  );
};

/** 5. Notifikasi Tugas Hitung Ulang Fisik (Recount Kargo/CMT): HANYA Admin, Warehouse, dan akun yang punya akses halaman Produksi */
export const canReceiveRecountNotif = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;

  // Store, CS, Peminjam, Picker murni, dan HR DILARANG KERAS menerima notifikasi Hitung Ulang Kargo/Produksi
  if (
    isStoreAccountSession(session) ||
    isCustomerServiceSession(session) ||
    isPeminjamOnlySession(session)
  ) {
    return false;
  }

  const role = String(session.role || '').trim().toLowerCase();
  if (
    role === 'store' ||
    role === 'peminjaman' ||
    role === 'customer service' ||
    role === 'cs' ||
    role === 'tugas picking' ||
    role === 'picker' ||
    role === 'hr' ||
    role === 'produk' ||
    role === 'qc/repair' ||
    role === 'perbaikan'
  ) {
    return false;
  }

  // Jika user memiliki custom permissions eksplisit, wajib punya menu_ops_produksi / tab_ops_loading_produksi
  if (session.permissions && Object.keys(session.permissions).length > 0) {
    return Boolean(
      session.permissions.menu_ops_produksi || session.permissions.tab_ops_loading_produksi
    );
  }

  return role === 'produksi' || role === 'manager';
};

/**
 * 6. Apakah user berhak menerima notifikasi Ijin / Cuti / Lembur MILIK DIRINYA SENDIRI:
 *    - Admin (non-warehouse) TIDAK PERLU notif ijin/cuti/lembur.
 *    - Store, CS, Peminjam, atau user yang TIDAK punya akses Presensi / Lembur & Cuti DILARANG menerima notif ijin/cuti/lembur.
 *    - Hanya karyawan yang memiliki akses halaman Presensi atau Lembur & Cuti yang boleh menerima notif pengajuan miliknya sendiri.
 */
export const canReceiveEmployeeOwnHrNotif = (session: UserSession | null): boolean => {
  if (!session) return false;
  // Admin & Warehouse tidak menggunakan jalur notifikasi karyawan ini (Warehouse punya jalur HR Approval sendiri, Admin tidak perlu notif HR)
  if (isSuperadmin(session)) return false;
  if (isStoreAccountSession(session)) return false;
  if (isCustomerServiceSession(session)) return false;
  if (isPeminjamOnlySession(session)) return false;

  return (
    hasPermission(session, 'menu_hr_presensi') ||
    hasPermission(session, 'menu_hr_lembur_cuti')
  );
};

/** 7. Cek apakah record HR (Lembur / Ijin / Cuti / Pulang Cepat) benar-benar milik karyawan yang sedang login */
export const isEmployeeMatchingRecord = (
  session: UserSession | null,
  record: { nik?: string | null; nama?: string | null; username?: string | null }
): boolean => {
  if (!session || !record) return false;
  if (!canReceiveEmployeeOwnHrNotif(session)) return false;

  const myNik = String(session.nik || '').trim().toLowerCase();
  const myName = String(session.name || '').trim().toLowerCase();
  const myUser = String(session.username || '').trim().toLowerCase();

  const recNik = String(record.nik || '').trim().toLowerCase();
  const recName = String(record.nama || '').trim().toLowerCase();
  const recUser = String(record.username || '').trim().toLowerCase();

  if (myNik && recNik && myNik === recNik) return true;
  if (myUser && recUser && myUser === recUser) return true;
  if (myName && recName && myName.length >= 3 && myName === recName) return true;
  return false;
};

/** 8. Cek apakah record Pesanan / Manual Shipment / Alter milik Store yang sedang login */
export const isStoreMatchingOrderRecord = (
  session: UserSession | null,
  record: {
    nama_pengirim?: string | null;
    store_name?: string | null;
    pic_store?: string | null;
    submitted_by?: string | null;
  }
): boolean => {
  if (!session || !record) return false;
  if (!isStoreAccountSession(session)) return false;

  const sender = String(record.nama_pengirim || record.store_name || '').trim().toLowerCase();
  const submittedBy = String(record.submitted_by || record.pic_store || '').trim().toLowerCase();

  const myStoreName = String(session.store_name || '').trim().toLowerCase();
  const myStoreCode = String(session.store_code || '').trim().toLowerCase();
  const myName = String(session.name || '').trim().toLowerCase();
  const myUser = String(session.username || '').trim().toLowerCase();

  if (myStoreName && sender && (sender.includes(myStoreName) || myStoreName.includes(sender))) return true;
  if (myStoreCode && sender && sender.includes(myStoreCode)) return true;
  if (myName && sender && (sender.includes(myName) || myName.includes(sender))) return true;
  if (myUser && submittedBy && submittedBy === myUser) return true;
  if (myUser.startsWith('choco') && myUser.length > 5) {
    const suffix = myUser.replace(/^choco[\s_-]*/, '').trim();
    if (suffix.length >= 3 && sender.includes(suffix)) return true;
  }

  return false;
};

/**
 * 9. CENTRAL NOTIFICATION GATEKEEPER:
 *    Menentukan apakah suatu notifikasi (berdasarkan kategori & target halaman)
 *    BOLEH ditampilkan / disimpan ke Notification Hub untuk user yang sedang login.
 */
export const canSessionReceiveNotification = (
  session: UserSession | null,
  category: string,
  target?: {
    page?: string;
    subTab?: string;
    roomId?: string;
    tag?: string;
  }
): boolean => {
  if (!session) return false;

  const cat = String(category || '').toLowerCase();
  const page = String(target?.page || '').toLowerCase();
  const tag = String(target?.tag || '').toLowerCase();

  // A. ATURAN KHUSUS AKUN STORE:
  // Hanya boleh menerima notifikasi seputar Pesanan / Manual Shipment / Alter dan Live Chat!
  if (isStoreAccountSession(session)) {
    if (cat === 'chat' || page === 'live_chat' || Boolean(target?.roomId)) {
      return canAccessLiveChat(session);
    }
    if (cat === 'pesanan' || page === 'pesanan_saya' || page === 'manual_shipment' || target?.subTab === 'manual_shipment') {
      return true;
    }
    return false;
  }

  // B. ATURAN KHUSUS NOTIFIKASI HR (IJIN / CUTI / LEMBUR / PULANG CEPAT):
  // - Admin (non-warehouse) TIDAK PERLU notif ijin/cuti/lembur!
  // - Pengajuan baru dari karyawan lain (page === 'hr_approval' atau tag 'hr-lembur-', 'hr-cuti-', 'hr-ipa-') HANYA untuk akun `warehouse`!
  // - Status/submit milik karyawan sendiri (page === 'lembur_cuti' / 'presensi') HANYA untuk karyawan yang punya akses Presensi / Lembur & Cuti!
  if (
    cat === 'hr' ||
    page === 'hr_approval' ||
    page === 'lembur_cuti' ||
    page === 'presensi' ||
    tag.startsWith('hr-')
  ) {
    if (page === 'hr_approval' || tag.startsWith('hr-lembur-') || tag.startsWith('hr-cuti-') || tag.startsWith('hr-ipa-')) {
      return isWarehouseAccountOnly(session);
    }
    if (isWarehouseAccountOnly(session)) {
      return true;
    }
    // Admin (selain warehouse) tidak perlu notif ijin/cuti/lembur
    if (isSuperadmin(session)) {
      return false;
    }
    return canReceiveEmployeeOwnHrNotif(session);
  }

  // C. ATURAN KHUSUS PRODUKSI / HITUNG ULANG KARGO & CMT:
  if (cat === 'produksi' || page === 'produksi' || tag.startsWith('recount-')) {
    return canReceiveRecountNotif(session);
  }

  // D. ATURAN KHUSUS TUGAS PICKING:
  if (cat === 'picking' || page === 'picking_tasks' || target?.subTab === 'picking_tasks' || tag.startsWith('picking-task-')) {
    return canReceivePickingAndSpsNotif(session);
  }

  // E. ATURAN KHUSUS PEMINJAMAN (SPS):
  if (cat === 'sps' || page === 'peminjaman' || tag.startsWith('sps-')) {
    if (tag.startsWith('sps-new-')) {
      return canReceivePickingAndSpsNotif(session);
    }
    return canReceivePickingAndSpsNotif(session) || hasPermission(session, 'menu_ops_peminjaman');
  }

  // F. ATURAN KHUSUS PUSAT RESOLUSI / RETUR BARANG:
  if (cat === 'retur' || page === 'pusat_resolusi' || tag.startsWith('retur-')) {
    if (tag.startsWith('retur-new-')) {
      return canReceiveAdminOrderNotif(session);
    }
    return isSuperadmin(session) || isCustomerServiceSession(session) || canAccessPage(session, 'pusat_resolusi');
  }

  // G. ATURAN KHUSUS PESANAN STORE (MANUAL SHIPMENT / ALTER):
  if (cat === 'pesanan' || page === 'pesanan_saya' || page === 'manual_shipment' || tag.startsWith('manual-shipment-') || tag.startsWith('resi-update-')) {
    if (tag.startsWith('manual-shipment-')) {
      return canReceiveAdminOrderNotif(session);
    }
    return isSuperadmin(session) || isStoreAccountSession(session) || canAccessPage(session, 'pesanan_saya');
  }

  // H. ATURAN KHUSUS STOCK OPNAME (#SO):
  if (cat === 'so' || page === 'stock_opname' || tag.startsWith('so-')) {
    return canReceiveAdminOrderNotif(session) || canAccessPage(session, 'stock_opname');
  }

  // I. ATURAN LIVE CHAT:
  if (cat === 'chat' || page === 'live_chat' || Boolean(target?.roomId)) {
    return canAccessLiveChat(session);
  }

  // J. ATURAN KHUSUS UPDATE DATABASE MASTER & PENGATURAN SISTEM:
  // Dibuka untuk akun Admin / Superadmin dan akun utama Warehouse (bukan akun Store/Outlet).
  if (tag.startsWith('update-db-') || page === 'pengaturan_sistem') {
    return canAccessUpdateDatabase(session);
  }

  return true;
};

export const canAccessUpdateDatabase = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  return isSuperadmin(session) || isWarehouseAccountOnly(session);
};

export const canKatalogProduk = (session: UserSession | null) =>
  hasPermission(session, 'menu_ops_katalog_produk') || isSuperadmin(session);
export const canManageKatalogProduk = (session: UserSession | null) =>
  hasPermission(session, 'action_upload_katalog') || hasPermission(session, 'action_edit_master') || isSuperadmin(session);

export const canAccessJneRekap = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isSuperadmin(session)) return true;
  const user = String(session.username || '').trim().toLowerCase();
  if (['chocoadm', 'admin', 'warehouse', 'admin2'].includes(user)) return true;
  return hasPermission(session, 'menu_rekap_tagihan_jne');
};

/**
 * Hak kelola penuh (Edit seluruh kolom & Hapus baris di GSheet JNEMember)
 * Khusus untuk role/akun Admin dan Warehouse (bukan akun Store/Outlet).
 */
export const canManageJneRekap = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  if (isSuperadmin(session) || isWarehouseAccountOnly(session)) return true;

  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(session.divisi || '').trim().toLowerCase().replace(/[\s_-]/g, '');

  if (['chocoadm', 'admin', 'warehouse', 'admin2'].includes(user)) return true;
  if (['superadmin', 'admin', 'warehouse', 'gudang', 'headwarehouse', 'spvwarehouse'].includes(role)) {
    return true;
  }
  if (['admin', 'warehouse', 'gudang'].includes(div) && canAccessJneRekap(session)) {
    return true;
  }
  return false;
};

export const canAccessBalancingAnalytics = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  const user = String(session.username || '').trim().toLowerCase();
  if (['chocoadm', 'admin', 'warehouse', 'admin2'].includes(user)) return true;
  return hasPermission(session, 'menu_ops_analisa_balancing');
};

export type PickingObstaclesChannel = 'manual_shipment' | 'marketplace';

/**
 * Menentukan apakah sesi aktif berhak melihat & mengelola fitur "Hambatan Picking & Kroscek Stok"
 * (Banner Hambatan Picking, Modal OnlinePickingObstaclesModal, & fetch audit picking_list / #OUT).
 *
 * Aturan ketat:
 * - Store / Outlet (`isStoreAccountSession`) -> SELALU DILARANG (`false`) di semua kanal.
 * - Admin / Superadmin / Warehouse / Gudang / Manager / Fulfillment -> DIIZINKAN (`true`) di Manual Shipment & Marketplace.
 * - Customer Service (`isCustomerServiceSession`) -> DIIZINKAN (`true`) KHUSUS pada kanal `'marketplace'`
 *   (Shopee, TikTok, Website, WooCommerce) sebagai pengelola pesanan marketplace; `false` di `'manual_shipment'`.
 * - User lain yang tidak berkepentingan -> DILARANG (`false`).
 */
export const canAccessPickingObstacles = (
  session: UserSession | null,
  channel: PickingObstaclesChannel = 'marketplace'
): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;
  if (isSuperadmin(session) || isWarehouseAccountOnly(session)) return true;

  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(session.divisi || '').trim().toLowerCase().replace(/[\s_-]/g, '');

  // Admin / Warehouse / Gudang / Manager / Fulfillment
  if (['chocoadm', 'admin', 'admin2', 'warehouse'].includes(user)) return true;
  if (
    ['superadmin', 'admin', 'warehouse', 'gudang', 'headwarehouse', 'spvwarehouse', 'manager', 'fulfillment'].includes(role) ||
    ['admin', 'warehouse', 'gudang', 'fulfillment'].includes(div)
  ) {
    return true;
  }

  // Pengecualian eksplisit: Customer Service sebagai pengelola pesanan marketplace
  if (channel === 'marketplace' && isCustomerServiceSession(session)) {
    return true;
  }

  return false;
};

/**
 * Menentukan apakah sesi aktif berhak mengakses Tab "Display LIVE" pada modul Peminjaman (SPS).
 * Menghormati override Pengaturan Sistem (`tab_ops_display_live`) di level user maupun role default,
 * dengan fallback aman untuk Admin/Warehouse, `chocolive`, serta role Assistant Live & Creative.
 */
export const canAccessDisplayLiveTab = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;

  if (session.permissions && typeof session.permissions.tab_ops_display_live === 'boolean') {
    return session.permissions.tab_ops_display_live;
  }
  const roleDefaults = resolveRoleDefaultPermissions(session);
  if (roleDefaults && typeof roleDefaults.tab_ops_display_live === 'boolean') {
    return roleDefaults.tab_ops_display_live;
  }

  if (isSuperadmin(session) || isWarehouseAccountOnly(session)) return true;
  if (hasPermission(session, 'menu_ops_picking')) return true;

  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(session.divisi || '').trim().toLowerCase().replace(/[\s_-]/g, '');

  if (user === 'chocolive' || user.startsWith('chocolive')) return true;
  if (['warehouse', 'gudang', 'headwarehouse', 'spvwarehouse', 'fulfillment', 'chocolive', 'live', 'assistantlive', 'creative'].includes(role)) {
    return true;
  }
  if (['warehouse', 'gudang', 'fulfillment', 'chocolive', 'live', 'assistantlive', 'creative'].includes(div)) {
    return true;
  }

  return false;
};

/**
 * Menentukan apakah sesi aktif berhak membuka fitur Cetak Ceklis & Scan / Stock Opname (SO) Stok LIVE.
 * Menghormati override Pengaturan Sistem (`tab_ops_display_live_so`) di level user maupun role default,
 * dengan fallback aman untuk `chocolive`, role Assistant Live & Creative, Admin, dan Warehouse.
 */
export const canAccessDisplayLiveChecklistSo = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;

  if (session.permissions && typeof session.permissions.tab_ops_display_live_so === 'boolean') {
    return session.permissions.tab_ops_display_live_so;
  }
  const roleDefaults = resolveRoleDefaultPermissions(session);
  if (roleDefaults && typeof roleDefaults.tab_ops_display_live_so === 'boolean') {
    return roleDefaults.tab_ops_display_live_so;
  }

  if (isSuperadmin(session) || isWarehouseAccountOnly(session)) return true;
  if (hasPermission(session, 'menu_ops_picking')) return true;

  const user = String(session.username || '').trim().toLowerCase();
  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(session.divisi || '').trim().toLowerCase().replace(/[\s_-]/g, '');

  if (user === 'chocolive' || user.startsWith('chocolive')) return true;
  if (['warehouse', 'gudang', 'headwarehouse', 'spvwarehouse', 'fulfillment', 'chocolive', 'live', 'assistantlive', 'creative'].includes(role)) {
    return true;
  }
  if (['warehouse', 'gudang', 'fulfillment', 'chocolive', 'live', 'assistantlive', 'creative'].includes(div)) {
    return true;
  }

  return false;
};

/**
 * Menentukan apakah sesi aktif berhak mengakses Tab "Studio Mix & Match" (Styling Lookbook).
 * Menghormati override Pengaturan Sistem (`tab_ops_studio_mixmatch`) di level user maupun role default,
 * dengan fallback aman untuk `chocostyling`, `chocofd`, Assistant Live, Admin, dan Warehouse.
 */
export const canAccessStudioMixMatchTab = (session: UserSession | null): boolean => {
  if (!session) return false;
  if (isStoreAccountSession(session)) return false;

  if (session.permissions && typeof session.permissions.tab_ops_studio_mixmatch === 'boolean') {
    return session.permissions.tab_ops_studio_mixmatch;
  }
  const roleDefaults = resolveRoleDefaultPermissions(session);
  if (roleDefaults && typeof roleDefaults.tab_ops_studio_mixmatch === 'boolean') {
    return roleDefaults.tab_ops_studio_mixmatch;
  }

  if (isSuperadmin(session) || isWarehouseAccountOnly(session)) return true;
  if (hasPermission(session, 'menu_ops_picking')) return true;

  const user = String(session.username || '').trim().toLowerCase();
  if (user.startsWith('chocolive')) return false;
  if (user.startsWith('chocostyling') || user.startsWith('chocofd')) return true;

  const role = String(session.role || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  const div = String(session.divisi || '').trim().toLowerCase().replace(/[\s_-]/g, '');
  if (
    [
      'warehouse',
      'gudang',
      'headwarehouse',
      'spvwarehouse',
      'fulfillment',
      'styling',
      'chocostyling',
      'fd',
      'chocofd',
      'fashiondesigner',
      'assistantlive',
      'live',
      'creative',
    ].includes(role) ||
    role.includes('assistantlive') ||
    role.includes('liveassistant') ||
    role.includes('creative')
  ) {
    return true;
  }
  if (
    [
      'warehouse',
      'gudang',
      'fulfillment',
      'styling',
      'chocostyling',
      'fd',
      'chocofd',
      'fashiondesigner',
      'assistantlive',
      'live',
      'creative',
    ].includes(div) ||
    div.includes('assistantlive') ||
    div.includes('liveassistant') ||
    div.includes('creative')
  ) {
    return true;
  }

  return false;
};

export const canAccessInternalRequestTab = (session: UserSession | null): boolean => {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  if (
    hasPermission(session, 'tab_ops_pesanan_internal_request') ||
    hasPermission(session, 'action_ops_internal_request_process')
  ) {
    return true;
  }
  const role = String(session.role || '').trim().toLowerCase();
  if (role === 'marketing' || role.includes('marketing')) return true;
  return false;
};

export const canProcessInternalRequestWarehouse = (session: UserSession | null): boolean => {
  if (!session || isStoreAccountSession(session)) return false;
  if (isSuperadmin(session)) return true;
  return (
    hasPermission(session, 'action_ops_internal_request_process') ||
    hasPermission(session, 'menu_ops_picking')
  );
};

export const isMarketingOnlySession = (session: UserSession | null): boolean => {
  return canAccessInternalRequestTab(session) && !canProcessInternalRequestWarehouse(session);
};

export const TOTAL_PERMISSIONS_COUNT = PERMISSION_GROUPS.reduce(
  (acc, g) => acc + g.permissions.length,
  0
);

export const countGrantedPermissions = (perms: Partial<UserPermissions> | undefined | null) => {
  if (!perms || typeof perms !== 'object') return 0;
  const validKeys = new Set(PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key)));
  return Object.entries(perms).filter(([key, value]) => validKeys.has(key) && value).length;
};
