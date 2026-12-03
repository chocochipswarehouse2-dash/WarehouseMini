-- ============================================================================
-- CLEANUP SCRIPT: BERSIHKAN TABEL NON-ANALISA DI SUPABASE C
-- ============================================================================
-- PERINGATAN KRITIS:
--   Jalankan HANYA di SQL Editor Supabase C:
--     https://atdedxyiielpmzjlnriv.supabase.co
--   JANGAN PERNAH dijalankan di Supabase A (ilhqerecxbywqrhfpbbc) atau
--   Supabase B (vxongwtxmhjixhzeoidp)!
--
-- Yang DIPERTAHANKAN:
--   - public.analytics_snapshots
--   - public.analytics_source_packs
--   - public.analytics_store_config
--   - Bucket Storage 'analytics-blobs'
-- ============================================================================

DO $$
DECLARE
  r RECORD;
  v_keep_tables CONSTANT TEXT[] := ARRAY[
    'analytics_snapshots',
    'analytics_source_packs',
    'analytics_store_config'
  ];
  v_missing_count INTEGER;
BEGIN
  -- 1. Safety guard: pastikan dijalankan di database Supabase C yang sudah punya 3 tabel analytics
  SELECT count(*) INTO v_missing_count
  FROM unnest(v_keep_tables) AS expected(name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
      AND t.table_name = expected.name
  );

  IF v_missing_count > 0 THEN
    RAISE EXCEPTION 'SAFETY ABORT: 3 tabel analytics_* tidak lengkap di schema public! Pastikan Anda menjalankan script ini di Supabase C setelah menjalankan analytics_balancing_supabase_c.sql.';
  END IF;

  -- 2. Hapus semua Materialized Views di public
  FOR r IN (
    SELECT matviewname
    FROM pg_matviews
    WHERE schemaname = 'public'
  ) LOOP
    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS public.%I CASCADE;', r.matviewname);
  END LOOP;

  -- 3. Hapus semua Views di public
  FOR r IN (
    SELECT table_name
    FROM information_schema.views
    WHERE table_schema = 'public'
  ) LOOP
    EXECUTE format('DROP VIEW IF EXISTS public.%I CASCADE;', r.table_name);
  END LOOP;

  -- 4. Hapus seluruh tabel di schema public SELAIN 3 tabel analytics_*
  FOR r IN (
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND NOT (tablename = ANY(v_keep_tables))
  ) LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE;', r.tablename);
  END LOOP;

  -- 5. Hapus custom functions milik user di public (lewati fungsi milik extension)
  FOR r IN (
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_depend d
        WHERE d.objid = p.oid
          AND d.deptype = 'e'
      )
  ) LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS public.%I(%s) CASCADE;', r.proname, r.args);
  END LOOP;

  -- 6. Bersihkan bucket storage non-analytics jika ada (dibungkus agar aman dari proteksi trigger)
  BEGIN
    DELETE FROM storage.objects WHERE bucket_id <> 'analytics-blobs';
    DELETE FROM storage.buckets WHERE id <> 'analytics-blobs';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Storage cleanup dilewati/sebagian: %', SQLERRM;
  END;
END $$;

NOTIFY pgrst, 'reload schema';

-- Verifikasi sisa tabel di public (seharusnya hanya 3 tabel analytics_*)
SELECT
  tablename AS remaining_table,
  pg_size_pretty(pg_total_relation_size(format('public.%I', tablename))) AS total_size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
