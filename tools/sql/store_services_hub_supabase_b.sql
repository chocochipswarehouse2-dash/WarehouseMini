-- =============================================================================
-- DDL MIGRATION — LAYANAN STORE (STORE SERVICES HUB) DI SUPABASE B
-- =============================================================================
-- Target Database : Supabase B (Fulfilment & Store Ops — vxongwtxmhjixhzeoidp)
-- Tujuan          : Memisahkan beban transaksi Layanan Store dari Supabase A
--                   (Inti Stok/Log/Picking) agar kuota egress Supabase A tetap aman.
-- Fallback Aman   : Bila tabel di bawah belum dibuat, frontend otomatis fallback
--                   ke wms_system_docs (Watermark Gate ~150B + SWR 60s + IndexedDB).
-- =============================================================================

-- 1. Permintaan Cetak Barcode Pengganti dari Store
CREATE TABLE IF NOT EXISTS public.store_barcode_requests (
  id TEXT PRIMARY KEY,
  request_no TEXT NOT NULL,
  store_name TEXT NOT NULL,
  store_code TEXT NOT NULL DEFAULT '',
  pic_store TEXT NOT NULL DEFAULT '',
  created_by_username TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | printed | shipped | completed | cancelled
  notes TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_sku INTEGER NOT NULL DEFAULT 0,
  total_qty INTEGER NOT NULL DEFAULT 0,
  printed_by TEXT,
  printed_at TIMESTAMPTZ,
  shipping_schedule_date TEXT,
  shipping_note TEXT,
  shipped_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_barcode_req_updated
  ON public.store_barcode_requests (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_barcode_req_store
  ON public.store_barcode_requests (store_code, status);

-- 2. Pengecekan Surat Jalan Store (Private per Store)
CREATE TABLE IF NOT EXISTS public.store_sj_checks (
  id TEXT PRIMARY KEY,
  no_sj TEXT NOT NULL,
  tanggal_sj TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL,
  store_code TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  destination_name TEXT NOT NULL DEFAULT '',
  pic_store TEXT NOT NULL DEFAULT '',
  created_by_username TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft', -- draft | selesai | dilaporkan
  file_name TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb, -- Google Drive CDN URLs only (0-byte base64)
  total_qty_sj INTEGER NOT NULL DEFAULT 0,
  total_qty_fisik INTEGER NOT NULL DEFAULT 0,
  total_kurang INTEGER NOT NULL DEFAULT 0,
  total_lebih INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  shared_chat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_sj_checks_updated
  ON public.store_sj_checks (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_sj_checks_store
  ON public.store_sj_checks (store_code, created_by_username);

-- 3. Pengajuan Buying Staff (Pembelian Karyawan)
CREATE TABLE IF NOT EXISTS public.store_buying_staff_requests (
  id TEXT PRIMARY KEY,
  request_no TEXT NOT NULL,
  store_name TEXT NOT NULL,
  store_code TEXT NOT NULL DEFAULT '',
  pic_pengaju TEXT NOT NULL DEFAULT '',
  nama_karyawan TEXT NOT NULL,
  nik_karyawan TEXT NOT NULL DEFAULT '',
  divisi_karyawan TEXT NOT NULL DEFAULT '',
  no_telp_karyawan TEXT NOT NULL DEFAULT '',
  metode_bayar TEXT NOT NULL DEFAULT 'Potong Gaji',
  no_sj_to_wh TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_qty INTEGER NOT NULL DEFAULT 0,
  total_nominal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'submitted', -- submitted | emailed | approved | completed | rejected
  notes TEXT NOT NULL DEFAULT '',
  email_status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | failed | skipped
  email_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_sent_at TIMESTAMPTZ,
  email_error TEXT,
  processed_by TEXT,
  processed_at TIMESTAMPTZ,
  created_by_username TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_buying_staff_updated
  ON public.store_buying_staff_requests (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_buying_staff_store
  ON public.store_buying_staff_requests (store_code, status);

-- 4. Request Produk Tertentu ke Store
CREATE TABLE IF NOT EXISTS public.store_product_requests (
  id TEXT PRIMARY KEY,
  request_no TEXT NOT NULL,
  store_name TEXT NOT NULL,
  store_code TEXT NOT NULL DEFAULT '',
  pic_store TEXT NOT NULL DEFAULT '',
  created_by_username TEXT NOT NULL DEFAULT '',
  delivery_option TEXT NOT NULL DEFAULT 'kurir_internal', -- kurir_internal | instan_sameday
  coordination_status TEXT NOT NULL DEFAULT 'not_required', -- not_required | waiting_wh_confirm | stock_confirmed | stock_sold
  coordination_note TEXT NOT NULL DEFAULT '',
  coordination_confirmed_by TEXT,
  coordination_confirmed_at TIMESTAMPTZ,
  instant_courier_note TEXT NOT NULL DEFAULT '',
  shipping_schedule_date TEXT,
  purpose TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_sku INTEGER NOT NULL DEFAULT 0,
  total_qty INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'submitted', -- submitted | coordinated | scheduled | shipped | completed | cancelled
  processed_by TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_prod_req_updated
  ON public.store_product_requests (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_prod_req_store
  ON public.store_product_requests (store_code, delivery_option, status);

-- 5. Pengaturan Layanan Store (termasuk konfigurasi Email HRD / Finance / MD Buying Staff)
CREATE TABLE IF NOT EXISTS public.store_services_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Histori Input Label Paket Store (Terisolasi per user login; PIC Store tidak ikut tercetak)
CREATE TABLE IF NOT EXISTS public.store_label_paket_history (
  id TEXT PRIMARY KEY,
  id_paket TEXT NOT NULL,
  store_name TEXT NOT NULL DEFAULT '',
  store_code TEXT NOT NULL DEFAULT '',
  created_by_username TEXT NOT NULL DEFAULT '',
  pic_store TEXT NOT NULL DEFAULT '',
  pengirim_nama TEXT NOT NULL DEFAULT '',
  pengirim_telp TEXT NOT NULL DEFAULT '',
  penerima_nama TEXT NOT NULL,
  penerima_telp TEXT NOT NULL DEFAULT '',
  penerima_alamat TEXT NOT NULL DEFAULT '',
  deskripsi TEXT NOT NULL DEFAULT '',
  ekspedisi TEXT NOT NULL DEFAULT '',
  qr_content TEXT NOT NULL DEFAULT '',
  print_count INTEGER NOT NULL DEFAULT 0,
  last_printed_at TIMESTAMPTZ,
  source_mode TEXT NOT NULL DEFAULT 'manual', -- manual | csv_import
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_label_paket_owner_created
  ON public.store_label_paket_history (created_by_username, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_label_paket_updated
  ON public.store_label_paket_history (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_label_paket_store_created
  ON public.store_label_paket_history (store_code, created_at DESC);

-- 7. Buku Alamat Auto-Fill Label Paket Store (Terisolasi ketat per user login)
CREATE TABLE IF NOT EXISTS public.store_label_address_book (
  id TEXT PRIMARY KEY,
  owner_username TEXT NOT NULL,
  store_name TEXT NOT NULL DEFAULT '',
  store_code TEXT NOT NULL DEFAULT '',
  nama_penerima TEXT NOT NULL,
  no_telp TEXT NOT NULL DEFAULT '',
  alamat TEXT NOT NULL DEFAULT '',
  keterangan TEXT NOT NULL DEFAULT '',
  jasa_kirim TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_label_addr_owner_updated
  ON public.store_label_address_book (owner_username, updated_at DESC);

-- =============================================================================
-- ROW LEVEL SECURITY (Selaras pola Supabase B WMS Fulfilment)
-- =============================================================================
ALTER TABLE public.store_barcode_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_sj_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_buying_staff_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_product_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_services_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_label_paket_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_label_address_book ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'store_barcode_requests',
    'store_sj_checks',
    'store_buying_staff_requests',
    'store_product_requests',
    'store_services_settings',
    'store_label_paket_history',
    'store_label_address_book'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "allow_all_anon_%s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "allow_all_anon_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
      tbl,
      tbl
    );
  END LOOP;
END $$;
