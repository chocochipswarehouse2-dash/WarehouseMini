-- ============================================================
-- DDL SCRIPT: MODUL FULFILMENT PESANAN ONLINE (JALUR C)
-- Untuk Akun Supabase Khusus Fulfilment Online:
--   https://vxongwtxmhjixhzeoidp.supabase.co
-- Tabel: public.online_orders, public.online_import_jobs,
--        public.online_fulfilment_setup
-- Catatan: Frontend memiliki fallback otomatis ke wms_system_docs
-- (Supabase Utama) apabila tabel ini belum dieksekusi di SQL Editor.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.online_orders (
  id TEXT PRIMARY KEY,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  order_source TEXT NOT NULL DEFAULT 'excel_import',
  order_no TEXT NOT NULL,
  tracking_no TEXT DEFAULT '',
  courier_raw TEXT DEFAULT '',
  courier_name TEXT DEFAULT '',
  courier_group TEXT NOT NULL DEFAULT 'LAINNYA',
  service_tier TEXT NOT NULL DEFAULT 'reguler',
  marketplace_status TEXT DEFAULT '',
  wms_status TEXT NOT NULL DEFAULT 'new',
  order_created_at TEXT DEFAULT '',
  paid_at TEXT DEFAULT '',
  ship_by_deadline TEXT DEFAULT '',
  shipping_arranged_at TEXT DEFAULT '',
  is_preorder BOOLEAN NOT NULL DEFAULT false,
  preorder_reason TEXT DEFAULT '',
  has_resi_on_first_import BOOLEAN NOT NULL DEFAULT false,
  urgent_resi_alert BOOLEAN NOT NULL DEFAULT false,
  is_manual_edited BOOLEAN NOT NULL DEFAULT false,
  manual_edit_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  hold_reason TEXT DEFAULT '',
  hold_detected_stage TEXT DEFAULT '',
  check_reason TEXT DEFAULT '',
  cancel_reason TEXT DEFAULT '',
  pending_reason TEXT DEFAULT '',
  pending_at TEXT DEFAULT '',
  pending_by TEXT DEFAULT '',
  daily_seq_date TEXT DEFAULT '',
  daily_seq_no INTEGER,
  batch_id TEXT DEFAULT '',
  basket_code TEXT DEFAULT '',
  buyer_username TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  province TEXT DEFAULT '',
  buyer_note TEXT DEFAULT '',
  seller_note TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_import_mode TEXT DEFAULT '',
  last_imported_at TIMESTAMPTZ DEFAULT now(),
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_online_orders_mp_order_no
  ON public.online_orders(marketplace, order_no);

CREATE INDEX IF NOT EXISTS idx_online_orders_wms_status
  ON public.online_orders(wms_status);

CREATE INDEX IF NOT EXISTS idx_online_orders_courier_group
  ON public.online_orders(courier_group);

CREATE INDEX IF NOT EXISTS idx_online_orders_updated_at
  ON public.online_orders(updated_at DESC);

-- Index pencarian cepat Scan Packing & Scan Serah Terima Kurir (anti-57014 statement timeout di 79k+ baris)
CREATE INDEX IF NOT EXISTS idx_online_orders_order_no
  ON public.online_orders(order_no);

CREATE INDEX IF NOT EXISTS idx_online_orders_tracking_no
  ON public.online_orders(tracking_no)
  WHERE tracking_no IS NOT NULL AND tracking_no <> '';

CREATE INDEX IF NOT EXISTS idx_online_orders_order_no_upper
  ON public.online_orders(UPPER(order_no));

CREATE INDEX IF NOT EXISTS idx_online_orders_tracking_no_upper
  ON public.online_orders(UPPER(tracking_no))
  WHERE tracking_no IS NOT NULL AND tracking_no <> '';

ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access online_orders" ON public.online_orders;
CREATE POLICY "Allow public all access online_orders"
  ON public.online_orders FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.online_orders ADD COLUMN IF NOT EXISTS pending_reason TEXT DEFAULT '';
ALTER TABLE public.online_orders ADD COLUMN IF NOT EXISTS pending_at TEXT DEFAULT '';
ALTER TABLE public.online_orders ADD COLUMN IF NOT EXISTS pending_by TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS public.online_import_jobs (
  id TEXT PRIMARY KEY,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  import_mode TEXT NOT NULL DEFAULT 'perlu_dikirim',
  file_name TEXT DEFAULT '',
  total_rows INTEGER NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_import_jobs_created_at
  ON public.online_import_jobs(created_at DESC);

ALTER TABLE public.online_import_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access online_import_jobs" ON public.online_import_jobs;
CREATE POLICY "Allow public all access online_import_jobs"
  ON public.online_import_jobs FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.online_fulfilment_setup (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.online_fulfilment_setup ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access online_fulfilment_setup" ON public.online_fulfilment_setup;
CREATE POLICY "Allow public all access online_fulfilment_setup"
  ON public.online_fulfilment_setup FOR ALL USING (true) WITH CHECK (true);
