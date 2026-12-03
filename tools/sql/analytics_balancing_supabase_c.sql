-- ============================================================================
-- DDL SCRIPT: MODUL ANALISA & BALANCING STOCK (SUPABASE C KHUSUS ANALISA)
-- Endpoint Supabase C: https://atdedxyiielpmzjlnriv.supabase.co
--
-- Mencakup:
--   1. public.analytics_snapshots     (Metadata + Watermark ~150B untuk Core/Heavy/History Gzip)
--   2. public.analytics_source_packs  (Paket CSV Outbound & Transfer teragregasi bulanan + Inventory)
--   3. public.analytics_store_config  (Setup toko Aktif/Tutup + Lead Time Paperbag)
--   4. Bucket Storage 'analytics-blobs' (menyimpan file .json.gz berhemat kuota ~99.7%)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.analytics_snapshots (
  id TEXT PRIMARY KEY,
  version_tag TEXT NOT NULL,
  reference_date TEXT DEFAULT '',
  generated_at TEXT DEFAULT '',
  generated_by TEXT DEFAULT '',
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  core_path TEXT DEFAULT '',
  heavy_path TEXT DEFAULT '',
  history_path TEXT DEFAULT '',
  core_bytes INTEGER NOT NULL DEFAULT 0,
  heavy_bytes INTEGER NOT NULL DEFAULT 0,
  history_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_updated_at
  ON public.analytics_snapshots(updated_at DESC);

ALTER TABLE public.analytics_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access analytics_snapshots"
  ON public.analytics_snapshots;
CREATE POLICY "Allow public all access analytics_snapshots"
  ON public.analytics_snapshots FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.analytics_source_packs (
  id TEXT PRIMARY KEY,
  pack_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  file_name TEXT DEFAULT '',
  storage_path TEXT NOT NULL,
  raw_bytes INTEGER NOT NULL DEFAULT 0,
  compressed_bytes INTEGER NOT NULL DEFAULT 0,
  row_count INTEGER NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  uploaded_by TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_source_packs_type_period
  ON public.analytics_source_packs(pack_type, period_key DESC);

ALTER TABLE public.analytics_source_packs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access analytics_source_packs"
  ON public.analytics_source_packs;
CREATE POLICY "Allow public all access analytics_source_packs"
  ON public.analytics_source_packs FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.analytics_store_config (
  id TEXT PRIMARY KEY,
  store_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  paperbag_lead_times JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.analytics_store_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access analytics_store_config"
  ON public.analytics_store_config;
CREATE POLICY "Allow public all access analytics_store_config"
  ON public.analytics_store_config FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================
-- STORAGE BUCKET: analytics-blobs (.json.gz snapshots & monthly data packs)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('analytics-blobs', 'analytics-blobs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Allow public select analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public select analytics-blobs"
  ON storage.objects FOR SELECT USING (bucket_id = 'analytics-blobs');

DROP POLICY IF EXISTS "Allow public insert analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public insert analytics-blobs"
  ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'analytics-blobs');

DROP POLICY IF EXISTS "Allow public update analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public update analytics-blobs"
  ON storage.objects FOR UPDATE USING (bucket_id = 'analytics-blobs') WITH CHECK (bucket_id = 'analytics-blobs');

DROP POLICY IF EXISTS "Allow public delete analytics-blobs" ON storage.objects;
CREATE POLICY "Allow public delete analytics-blobs"
  ON storage.objects FOR DELETE USING (bucket_id = 'analytics-blobs');
