# 📋 PRD & Plan: Modul Packing Online & Perekaman Kamera CCTV Per Resi (Opsi B / Hibrid)

> **Status**: `⏳ PENDING REVIEW`  
> **Tanggal Dibuat**: 2026-11-29  
> **Keterkaitan**: Lanjutan dari Modul Fulfilment Pesanan Online (`docs/plans/PRD_PLAN_FULFILMENT_PESANAN_ONLINE_JALUR_C.md`)

---

## 1. Latar Belakang & Tujuan
Saat ini pemindahan paket Non-Instan/Same Day ke tab **`Menunggu Pickup/Drop`** memakai **Opsi A (1× Scan Serah Terima Kurir + Cetak Surat Jalan Tanda Terima)**. Untuk menaikkan akuntabilitas packing dan melindungi toko dari komplain pembeli (*barang kurang / salah kirim / paket rusak*), operasional membutuhkan **Modul Packing** khusus (**Opsi B**) yang terhubung langsung ke kamera meja packing / CCTV.

---

## 2. Alur Hibrid Packing + CCTV → Serah Terima Kurir

1. **Tahap 1 — Scan Packing & Rekam Video (`Sedang Diproses` → `Packed`)**:
   - Operator memilih stasiun meja packing (kamera Webcam USB atau stream RTSP/IP Camera / bridge lokal).
   - Scan **No. Resi / No. Pesanan** → sistem membuka checklist barang pesanan (termasuk hadiah & kemasan wajib), mulai merekam video/snapshot otomatis.
   - Operator scan/verifikasi tiap SKU barang; overlay timestamp, No. Pesanan, & No. Resi tertanam di rekaman/metadata.
   - Klik / scan **Selesai Packing** → rekaman berhenti, file terunggah otomatis ke Google Drive (`GAS`) / arsip penyimpanan dengan penamaan `PACK_[Tgl]_[NoPesanan]_[Resi].webm/mp4`, dan status pesanan berpindah menjadi **`Packed` (`Sudah Packing`)**.
2. **Tahap 2 — Scan Serah Terima Kurir (`Packed` / `Sedang Diproses` → `Menunggu Pickup/Drop`)**:
   - Memakai modal **`Scan Serah Terima Kurir`** (`OnlineHandoverScanModal`) untuk scan resi yang diserahkan ke kurir fisik dan mencetak **Surat Jalan / Tanda Terima Paket Kurir**.
3. **Audit Bukti Komplain & Retur**:
   - Pada Modal Detail Pesanan dan modul **Pusat Resolusi — Retur Barang**, admin bisa memutar atau membuka link bukti video/foto packing berdasarkan No. Pesanan / No. Resi dalam 1 klik.

---

## 3. Arsitektur Teknis & Batasan Browser
- **Kamera USB / Webcam Meja Packing**: Dapat diakses langsung dari browser via `navigator.mediaDevices.getUserMedia` + `MediaRecorder` API (tanpa software tambahan).
- **Kamera IP / CCTV RTSP**: Browser tidak dapat membuka stream RTSP secara native; membutuhkan *local WebRTC/HLS bridge* (mis. `go2rtc` / `MediaMTX` ringan di PC gudang) atau adapter NVR HTTP snapshot.
- **Penyimpanan**: Metadata URL & durasi video di tabel `online_orders` / `packing_evidence` (Supabase B), sedangkan berkas video/foto masuk Google Drive terstruktur via GAS.
- **Fail-Safe**: Apabila kamera sedang offline/putus, stasiun tetap bisa menjalankan scan checklist packing (dengan penanda log "Tanpa Video").

---

## 4. Checklist Persetujuan Sebelum Eksekusi
- [ ] Menentukan jenis kamera meja packing yang dipakai (Webcam USB per meja packing vs CCTV IP RTSP).
- [ ] Menentukan retensi/kuota penyimpanan video di Google Drive (mis. hapus otomatis > 60 hari atau simpan semua).
- [ ] Menentukan apakah status **`Packed`** mendapat tab sendiri atau filter di **`Sedang Diproses`**.
