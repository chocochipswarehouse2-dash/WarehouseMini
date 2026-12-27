-- ============================================================================
-- DDL SCRIPT: MODUL SOP & ALUR KERJA LAPANGAN (FIELD WORKFLOW & SOP STUDIO)
-- Untuk Akun Supabase Khusus Fulfilment Online (Supabase B):
--   https://vxongwtxmhjixhzeoidp.supabase.co
-- Tabel:
--   1. public.wms_sop_workflows        (1 baris per modul SOP — mendukung delta sync)
--   2. public.wms_sop_settings         (Pengaturan akses view & preset PIC/Zona kustom)
--   3. public.wms_sop_acknowledgements (Konfirmasi baca/paham SOP oleh karyawan/viewer)
--
-- Catatan Egress & Penyimpanan:
--   - Foto langkah disimpan di Google Drive via GAS (hanya URL CDN HTTPS di JSONB).
--   - Dilarang menyimpan string Base64 (data:image/...) di kolom nodes JSONB.
--   - Frontend memiliki fallback otomatis ke wms_system_docs (Supabase A)
--     apabila tabel ini belum dijalankan di SQL Editor Supabase B.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wms_sop_workflows (
  id TEXT PRIMARY KEY,
  doc_code TEXT NOT NULL,
  title TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'Rev 1.0',
  phase TEXT NOT NULL DEFAULT 'Improvement Design',
  owner TEXT NOT NULL DEFAULT 'Warehouse / Kepala Gudang',
  effective_date TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'operasional',
  is_recommended_gap BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  revision_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wms_sop_workflows_updated_at
  ON public.wms_sop_workflows(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_wms_sop_workflows_sort_order
  ON public.wms_sop_workflows(sort_order ASC);

ALTER TABLE public.wms_sop_workflows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access wms_sop_workflows"
  ON public.wms_sop_workflows;
CREATE POLICY "Allow public all access wms_sop_workflows"
  ON public.wms_sop_workflows FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wms_sop_settings (
  id TEXT PRIMARY KEY,
  allow_all_employees BOOLEAN NOT NULL DEFAULT TRUE,
  allowed_usernames JSONB NOT NULL DEFAULT '[]'::jsonb,
  excluded_usernames JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_pic_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_zone_suggestions JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.wms_sop_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access wms_sop_settings"
  ON public.wms_sop_settings;
CREATE POLICY "Allow public all access wms_sop_settings"
  ON public.wms_sop_settings FOR ALL USING (true) WITH CHECK (true);

-- Seed default access row (aman dijalankan ulang)
INSERT INTO public.wms_sop_settings (id, allow_all_employees, allowed_usernames, excluded_usernames)
VALUES ('sop_access_v1', TRUE, '[]'::jsonb, '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wms_sop_acknowledgements (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  doc_code TEXT NOT NULL,
  version TEXT NOT NULL,
  username TEXT NOT NULL,
  employee_name TEXT NOT NULL DEFAULT '',
  nik TEXT NOT NULL DEFAULT '',
  divisi TEXT NOT NULL DEFAULT '',
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wms_sop_acks_workflow_version
  ON public.wms_sop_acknowledgements(workflow_id, version);

CREATE INDEX IF NOT EXISTS idx_wms_sop_acks_username
  ON public.wms_sop_acknowledgements(username);

CREATE INDEX IF NOT EXISTS idx_wms_sop_acks_updated_at
  ON public.wms_sop_acknowledgements(updated_at DESC);

ALTER TABLE public.wms_sop_acknowledgements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access wms_sop_acknowledgements"
  ON public.wms_sop_acknowledgements;
CREATE POLICY "Allow public all access wms_sop_acknowledgements"
  ON public.wms_sop_acknowledgements FOR ALL USING (true) WITH CHECK (true);
