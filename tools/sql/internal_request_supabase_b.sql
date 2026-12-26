-- ============================================================================
-- DDL SCRIPT: TAB INTERNAL REQUEST (ENDORSEMENT / AFFILIATE / KOL / HAMPER / EVENT)
-- Untuk Akun Supabase Khusus Fulfilment Online (Supabase B):
--   https://vxongwtxmhjixhzeoidp.supabase.co
-- Tabel:
--   1. public.internal_shipping_requests  (Header Kampanye / Permintaan Induk REQ-YYMMDD-XXX)
--   2. public.internal_request_shipments  (Paket per Penerima IRQ-YYMMDD-XXXX)
-- Catatan: Frontend memiliki fallback otomatis ke wms_system_docs
-- (Supabase A) apabila tabel ini belum dijalankan di SQL Editor Supabase B.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.internal_shipping_requests (
  id TEXT PRIMARY KEY,
  request_no TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'endorsement',
  requester_id TEXT DEFAULT '',
  requester_name TEXT DEFAULT '',
  requester_division TEXT DEFAULT '',
  target_ship_date TEXT DEFAULT '',
  batch_sj_dealpos JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT DEFAULT '',
  summary_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_internal_shipping_requests_updated_at
  ON public.internal_shipping_requests(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_internal_shipping_requests_request_no
  ON public.internal_shipping_requests(request_no);

CREATE INDEX IF NOT EXISTS idx_internal_shipping_requests_status
  ON public.internal_shipping_requests(status);

ALTER TABLE public.internal_shipping_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access internal_shipping_requests"
  ON public.internal_shipping_requests;
CREATE POLICY "Allow public all access internal_shipping_requests"
  ON public.internal_shipping_requests FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.internal_request_shipments (
  id TEXT PRIMARY KEY,
  shipment_no TEXT UNIQUE NOT NULL,
  request_id TEXT NOT NULL,
  request_no TEXT NOT NULL,
  parent_shipment_id TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'endorsement',
  recipient_name TEXT NOT NULL DEFAULT '',
  social_handle TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  recipient_address TEXT DEFAULT '',
  recipient_city TEXT DEFAULT '',
  maps_url TEXT DEFAULT '',
  courier_type TEXT NOT NULL DEFAULT 'expedition',
  courier_name TEXT DEFAULT '',
  tracking_no TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  batch_id TEXT DEFAULT '',
  daily_seq_no INTEGER,
  daily_seq_date TEXT DEFAULT '',
  wms_status TEXT NOT NULL DEFAULT 'submitted',
  pending_change_request JSONB,
  return_notice JSONB,
  print_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  pod_summary JSONB,
  history_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_updated_at
  ON public.internal_request_shipments(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_request_id
  ON public.internal_request_shipments(request_id);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_shipment_no
  ON public.internal_request_shipments(shipment_no);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_tracking_no
  ON public.internal_request_shipments(tracking_no);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_wms_status
  ON public.internal_request_shipments(wms_status);

CREATE INDEX IF NOT EXISTS idx_internal_request_shipments_batch_id
  ON public.internal_request_shipments(batch_id);

ALTER TABLE public.internal_request_shipments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access internal_request_shipments"
  ON public.internal_request_shipments;
CREATE POLICY "Allow public all access internal_request_shipments"
  ON public.internal_request_shipments FOR ALL USING (true) WITH CHECK (true);
