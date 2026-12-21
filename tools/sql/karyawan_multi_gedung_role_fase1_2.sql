-- ==============================================================================
-- MIGRASI FASE 1 + FASE 2:
-- Struktur Data Karyawan, Soft-Delete, Lokasi Kerja 3 Gedung & Isolasi Role
-- Idempoten & aman (semua kolom baru nullable / default) — ZERO data loss
-- Jalankan di Supabase SQL Editor (Project Utama)
-- ==============================================================================

-- 1. TABEL KARYAWAN — selaraskan jabatan, status_aktif (soft-delete), tgl_keluar, warehouse_ids
ALTER TABLE public.karyawan
  ADD COLUMN IF NOT EXISTS jabatan VARCHAR(100),
  ADD COLUMN IF NOT EXISTS status_aktif BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS tgl_keluar DATE,
  ADD COLUMN IF NOT EXISTS tgl_bergabung DATE,
  ADD COLUMN IF NOT EXISTS warehouse_ids TEXT[] NOT NULL DEFAULT ARRAY['gudang_1']::TEXT[];

-- Pastikan data lama yang mungkin NULL memiliki nilai default aman
UPDATE public.karyawan
SET status_aktif = true
WHERE status_aktif IS NULL;

UPDATE public.karyawan
SET warehouse_ids = ARRAY['gudang_1']::TEXT[]
WHERE warehouse_ids IS NULL OR array_length(warehouse_ids, 1) IS NULL;

-- 2. TABEL WMS_USERS — pembeda tipe akun, cakupan gedung & cakupan HR
ALTER TABLE public.wms_users
  ADD COLUMN IF NOT EXISTS account_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS allowed_warehouse_ids TEXT[],
  ADD COLUMN IF NOT EXISTS hr_scope VARCHAR(20);

-- 3. TABEL ROSTER_SHIFT — override lokasi kerja harian per shift
ALTER TABLE public.roster_shift
  ADD COLUMN IF NOT EXISTS warehouse_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS warehouse_ids_extra TEXT[];

-- 4. TABEL PRESENSI — jejak gedung & lokasi GPS aktual saat tap absen
ALTER TABLE public.presensi
  ADD COLUMN IF NOT EXISTS checkin_warehouse_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS checkin_location_id VARCHAR(80),
  ADD COLUMN IF NOT EXISTS checkin_distance_m NUMERIC(8, 1);

-- Index tambahan untuk performa filter aktif / gedung
CREATE INDEX IF NOT EXISTS idx_karyawan_status_aktif ON public.karyawan(status_aktif);
CREATE INDEX IF NOT EXISTS idx_karyawan_warehouse_ids ON public.karyawan USING GIN(warehouse_ids);
CREATE INDEX IF NOT EXISTS idx_roster_warehouse_tanggal ON public.roster_shift(warehouse_id, tanggal);
CREATE INDEX IF NOT EXISTS idx_wms_users_account_type ON public.wms_users(account_type);
