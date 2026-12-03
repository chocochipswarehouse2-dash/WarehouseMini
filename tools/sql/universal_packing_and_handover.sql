-- ============================================================================
-- DDL SCRIPT: MODUL UNIVERSAL SCAN SERAH TERIMA KURIR & SCAN PACKING
-- Untuk Akun Supabase Khusus Fulfilment Online (Supabase B):
--   https://vxongwtxmhjixhzeoidp.supabase.co
-- Tabel: public.universal_handover_sessions, public.universal_packing_records
-- Catatan: Frontend memiliki fallback otomatis ke wms_system_docs
-- (Supabase Utama) apabila tabel ini belum dibuat di SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.universal_handover_sessions (
  id TEXT PRIMARY KEY,
  handover_no TEXT NOT NULL,
  handover_date TEXT NOT NULL,
  courier_name TEXT DEFAULT '',
  driver_name TEXT DEFAULT '',
  vehicle_no TEXT DEFAULT '',
  operator_name TEXT NOT NULL DEFAULT '',
  operator_username TEXT DEFAULT '',
  total_packages INTEGER NOT NULL DEFAULT 0,
  total_pcs INTEGER NOT NULL DEFAULT 0,
  channel_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_universal_handover_date
  ON public.universal_handover_sessions(handover_date DESC);

CREATE INDEX IF NOT EXISTS idx_universal_handover_updated_at
  ON public.universal_handover_sessions(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_universal_handover_no
  ON public.universal_handover_sessions(handover_no);

ALTER TABLE public.universal_handover_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access universal_handover_sessions"
  ON public.universal_handover_sessions;
CREATE POLICY "Allow public all access universal_handover_sessions"
  ON public.universal_handover_sessions FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.universal_packing_records (
  id TEXT PRIMARY KEY,
  packing_no TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT '',
  order_id TEXT DEFAULT '',
  order_no TEXT NOT NULL,
  tracking_no TEXT DEFAULT '',
  courier_name TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  operator_name TEXT NOT NULL DEFAULT '',
  operator_username TEXT DEFAULT '',
  station_name TEXT DEFAULT '',
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sesuai',
  expected_qty INTEGER NOT NULL DEFAULT 0,
  scanned_qty INTEGER NOT NULL DEFAULT 0,
  expected_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  scanned_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  wrong_scan_count INTEGER NOT NULL DEFAULT 0,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT '',
  handover_no TEXT DEFAULT '',
  handed_over_at TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_universal_packing_order_no
  ON public.universal_packing_records(order_no);

CREATE INDEX IF NOT EXISTS idx_universal_packing_tracking_no
  ON public.universal_packing_records(tracking_no);

CREATE INDEX IF NOT EXISTS idx_universal_packing_completed_at
  ON public.universal_packing_records(completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_universal_packing_updated_at
  ON public.universal_packing_records(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_universal_packing_source_type
  ON public.universal_packing_records(source_type);

ALTER TABLE public.universal_packing_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access universal_packing_records"
  ON public.universal_packing_records;
CREATE POLICY "Allow public all access universal_packing_records"
  ON public.universal_packing_records FOR ALL USING (true) WITH CHECK (true);
