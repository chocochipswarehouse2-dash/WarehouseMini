-- ============================================================================
-- DDL SCRIPT: SISTEM LOG AKTIVITAS TERPADU LINTAS MODUL WMS
-- Untuk Akun Supabase Khusus Fulfilment Online (Supabase B):
--   https://vxongwtxmhjixhzeoidp.supabase.co
--
-- Prinsip Egress & Performa:
--   - Terisolasi di Supabase B agar beban audit tidak mengganggu Supabase A.
--   - Write-Mostly (buffered batch POST), Read-On-Demand (0 polling, 0 realtime).
--   - Kolom `detail_snapshot` (JSONB) TIDAK di-SELECT pada query daftar utama;
--     hanya ditarik 1 baris saat pengguna mengklik detail Purge / Hapus / SO.
--   - Snapshot > 100 baris SKU diarsipkan terkompresi `.json.gz` di Supabase C
--     (bucket `analytics-blobs/activity-snapshots/<id>.json.gz`).
--   - Append-Only secara aplikasi: frontend tidak pernah memanggil UPDATE/DELETE.
--   - Fallback otomatis zero-downtime ke `wms_system_docs` (`wms_activity_logs_fallback_v1`)
--     apabila skrip SQL ini belum dijalankan di SQL Editor Supabase B.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wms_activity_logs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_username        TEXT NOT NULL,
  actor_name            TEXT NOT NULL,
  actor_role            TEXT NOT NULL,
  module                TEXT NOT NULL,
  sub_module            TEXT,
  action                TEXT NOT NULL,
  severity              TEXT NOT NULL DEFAULT 'info',
  visibility_scope      TEXT NOT NULL DEFAULT 'global',
  store_code            TEXT,
  entity_type           TEXT NOT NULL,
  entity_id             TEXT NOT NULL,
  entity_label          TEXT,
  stage_from            TEXT,
  stage_to              TEXT,
  summary               TEXT NOT NULL,
  changes               JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  has_detail_snapshot   BOOLEAN NOT NULL DEFAULT FALSE,
  detail_snapshot       JSONB,
  archive_snapshot_path TEXT
);

-- 5 Index tertarget (ringan & cepat untuk keyset pagination)
CREATE INDEX IF NOT EXISTS idx_wms_activity_logs_created_at
  ON public.wms_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wms_activity_logs_module_created
  ON public.wms_activity_logs (module, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wms_activity_logs_entity_created
  ON public.wms_activity_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wms_activity_logs_severity_created
  ON public.wms_activity_logs (severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wms_activity_logs_store_created
  ON public.wms_activity_logs (store_code, created_at DESC)
  WHERE store_code IS NOT NULL;

-- Pastikan constraint nilai valid (idempotent check)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_wms_activity_logs_action'
  ) THEN
    ALTER TABLE public.wms_activity_logs
      ADD CONSTRAINT chk_wms_activity_logs_action
      CHECK (action IN ('create', 'update', 'status', 'approve', 'delete', 'bulk', 'print'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_wms_activity_logs_severity'
  ) THEN
    ALTER TABLE public.wms_activity_logs
      ADD CONSTRAINT chk_wms_activity_logs_severity
      CHECK (severity IN ('info', 'warning', 'critical'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_wms_activity_logs_scope'
  ) THEN
    ALTER TABLE public.wms_activity_logs
      ADD CONSTRAINT chk_wms_activity_logs_scope
      CHECK (visibility_scope IN ('global', 'store_own', 'hr_sensitive'));
  END IF;
END $$;

-- RLS (selaras dengan pola tabel Supabase B eksisting;
-- kebijakan append-only di aplikasi & akan diperketat bersama gelombang RLS Auth)
ALTER TABLE public.wms_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all access wms_activity_logs"
  ON public.wms_activity_logs;
CREATE POLICY "Allow public all access wms_activity_logs"
  ON public.wms_activity_logs FOR ALL USING (true) WITH CHECK (true);

COMMENT ON TABLE public.wms_activity_logs IS
  'Ledger audit aktivitas lintas modul WMS (append-only, write-mostly, read-on-demand). Detail snapshot berat dipisah ke kolom detail_snapshot / arsip Gzip Supabase C.';
