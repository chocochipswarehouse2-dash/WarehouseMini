-- ============================================================
-- DDL SCRIPT: MODUL PENGEMBALIAN DANA & PENGIRIMAN GAGAL (RTS)
-- Untuk Akun Supabase Khusus Fulfilment Online (Supabase B):
--   https://vxongwtxmhjixhzeoidp.supabase.co
-- Tabel: public.online_returns, public.online_return_import_jobs
-- Catatan: Frontend memiliki fallback otomatis ke wms_system_docs
-- (Supabase Utama) apabila tabel ini belum dibuat di SQL Editor.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.online_returns (
  id TEXT PRIMARY KEY,
  case_type TEXT NOT NULL DEFAULT 'refund',
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  return_no TEXT NOT NULL DEFAULT '',
  order_no TEXT NOT NULL,
  wms_stage TEXT NOT NULL DEFAULT 'menunggu_paket',
  marketplace_status TEXT DEFAULT '',
  return_type TEXT DEFAULT '',
  return_solution TEXT DEFAULT '',
  return_reason TEXT DEFAULT '',
  buyer_return_note TEXT DEFAULT '',
  return_shipping_status TEXT DEFAULT '',
  return_courier TEXT DEFAULT '',
  return_tracking_no TEXT DEFAULT '',
  forward_courier TEXT DEFAULT '',
  forward_tracking_no TEXT DEFAULT '',
  order_created_at TEXT DEFAULT '',
  return_requested_at TEXT DEFAULT '',
  return_delivered_at TEXT DEFAULT '',
  refund_completed_at TEXT DEFAULT '',
  appeal_deadline TEXT DEFAULT '',
  rejection_reason TEXT DEFAULT '',
  seller_appeal_note TEXT DEFAULT '',
  refund_amount NUMERIC DEFAULT 0,
  order_total_amount NUMERIC DEFAULT 0,
  compensation_amount NUMERIC DEFAULT 0,
  fund_release_amount NUMERIC DEFAULT 0,
  shipping_fee_forward NUMERIC DEFAULT 0,
  shipping_fee_return NUMERIC DEFAULT 0,
  payment_method TEXT DEFAULT '',
  buyer_username TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  recipient_phone TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  province TEXT DEFAULT '',
  return_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  original_order_snapshot JSONB,
  physical_receipt_status TEXT NOT NULL DEFAULT 'belum_diterima',
  received_at TEXT DEFAULT '',
  received_by TEXT DEFAULT '',
  receipt_note TEXT DEFAULT '',
  qc_checked_at TEXT DEFAULT '',
  qc_checker_name TEXT DEFAULT '',
  qc_overall_result TEXT DEFAULT '',
  qc_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  qc_follow_up TEXT DEFAULT '',
  qc_notes TEXT DEFAULT '',
  qc_photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  unboxing_video_url TEXT DEFAULT '',
  email_sent_at TEXT DEFAULT '',
  email_sent_by TEXT DEFAULT '',
  email_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_send_count INTEGER NOT NULL DEFAULT 0,
  internal_notes TEXT DEFAULT '',
  history_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_imported_at TIMESTAMPTZ DEFAULT now(),
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_returns_case_stage
  ON public.online_returns(case_type, wms_stage);

CREATE INDEX IF NOT EXISTS idx_online_returns_order_no
  ON public.online_returns(order_no);

CREATE INDEX IF NOT EXISTS idx_online_returns_tracking_no
  ON public.online_returns(return_tracking_no);

CREATE INDEX IF NOT EXISTS idx_online_returns_updated_at
  ON public.online_returns(updated_at DESC);

ALTER TABLE public.online_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access online_returns" ON public.online_returns;
CREATE POLICY "Allow public all access online_returns"
  ON public.online_returns FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.online_return_import_jobs (
  id TEXT PRIMARY KEY,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  file_name TEXT DEFAULT '',
  detected_types TEXT DEFAULT '',
  total_rows INTEGER NOT NULL DEFAULT 0,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  imported_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_return_import_jobs_created_at
  ON public.online_return_import_jobs(created_at DESC);

ALTER TABLE public.online_return_import_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access online_return_import_jobs" ON public.online_return_import_jobs;
CREATE POLICY "Allow public all access online_return_import_jobs"
  ON public.online_return_import_jobs FOR ALL USING (true) WITH CHECK (true);
