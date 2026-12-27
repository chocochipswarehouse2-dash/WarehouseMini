---
name: wms-retail-supply-analytics
description: Playbook standar industri retail fashion & distribusi multi-store untuk WMS Inventory — mencakup KPI (WOC, DOI, Sell-Through Rate, Supply-to-Sales Ratio, Share-Gap, Return Rate), rumus proyeksi kebutuhan jangka pendek, kerangka diagnosa retur Store ke Hub, profil pola hari pengiriman, serta standar visualisasi SVG interaktif anti-slop.
---

# WMS Retail Fashion & Supply Chain Analytics Playbook

Panduan standar perhitungan, diagnosa, dan penyajian analisa distribusi barang untuk multi-branch fashion retail (Warehouse + Marketplace Hub ↔ Store Fisik).

---

## 1. Prinsip Dasar Analisa Operasional (Qty-First & Dual-Warehouse)
Dalam operasional gudang, merchandising, dan alokasi cabang:
- **Gunakan satuan unit fisik (`pcs` & `SKU`) sebagai acuan utama** agar analisa tidak terdistorsi oleh promo/diskon harga atau kategori berharga tinggi (mis. Dress vs Top/Belt).
- Metrik nilai (`Rp`) **tidak ditampilkan** di UI Analisa & Balancing (strict Qty-Only).
- **Peran Dual-Warehouse DealPOS**:
  - **`Warehouse` (WH 2 · Buffer)**: gudang buffer utama dan **prioritas #1 sumber supply** ke Store Fisik maupun ke WH 1. Sekaligus menjadi tujuan penarikan stok *slow/dead* dari Store & WH 1.
  - **`Marketplace` (WH 1 · Online)**: stok *fast-moving* untuk kanal online (Shopee, TikTok, Website, dll.). Di-replenish dari WH 2 (#1) lalu Store surplus (#2); hanya menjadi *fallback* supply ke Store bila WH 2 kurang dan memiliki surplus di atas *safety stock*.
- **Stok Efektif (Static + Dispatched OTW)**:
  - `Stok Efektif = Stok Fisik Statis + Dispatched Aktif (<= 21 hari, non-ghost, non-merch filtered)`.
  - Gunakan **Stok Efektif** untuk menghitung `WOC`, `DOI`, *Stockout*, dan `net_need` (mencegah kirim ganda atas barang yang sedang dalam perjalanan).
  - Gunakan **Stok Fisik Statis** untuk kapasitas donor/pengambilan (barang OTW tidak boleh didonorkan).

---

## 2. Daftar KPI & Rumus Standar Supply-Chain Retail

| KPI | Rumus (Qty) | Interpretasi Operasional |
| :--- | :--- | :--- |
| **WOC (Weeks of Cover)** | `Stok Efektif (Fisik + OTW ≤21 hr) ÷ (Demand Harian Efektif × 7)` | Berapa minggu stok toko bertahan pada laju jual terbaru. **< 5 mgg**: menipis/urgent restock; **5–12 mgg**: sehat; **> 12 mgg**: stok padat/berlebih. |
| **DOI (Days of Inventory)** | `Stok Efektif ÷ Velocity Harian (30 hr)` | Ketahanan stok dalam satuan hari (dipakai di alokasi SKU-level target 21 hari). |
| **Sell-Through Rate (STR 30 Hr)** | `Jual 30 Hr ÷ (Stok Saat Ini + Jual 30 Hr) × 100%` | Mengukur seberapa cepat stok yang tersedia terjual habis. STR tinggi + WOC rendah = prioritas utama kirim ulang. |
| **Supply-to-Sales Ratio (SSR)** | `Supply Diterima ÷ Penjualan Store` | **= 1,0×**: kiriman seimbang dengan barang keluar; **> 1,35×** berkelanjutan: stok menumpuk; **< 0,8×**: toko menguras cadangan raknya. |
| **Share-Gap Allocation (`%Gap`)** | `% Share Supply Toko − % Share Sales Toko` | Memastikan toko kontributor omzet/qty terbesar mendapat porsi kiriman yang adil. Gap `<= -1,5%` = **Under-Supplied**. |
| **Net Supply** | `Supply (Hub → Store) − Retur (Store → Hub)` | Penambahan stok bersih efektif yang tinggal di toko. |
| **Return Rate (%)** | `Retur (Store → Hub) ÷ Supply (Hub → Store) × 100%` | Efisiensi distribusi awal. Return rate `>= 40%` menunjukkan mismatch ukuran/model/alokasi awal ke toko tersebut. |

---

## 3. Proyeksi Kebutuhan Jangka Pendek (Near-Term Demand Forecast 7 / 14 / 30 Hari)
Untuk memprediksi berapa banyak barang yang berpotensi dibutuhkan toko dalam waktu dekat, gunakan model **Weighted Recent Velocity + Momentum + WOC Inventory Brake**:

1. **Weighted Daily Velocity**:
   `V_weighted = 0.60 × (Sales_14d / 14) + 0.40 × (Sales_30d / 30)`
   *(Memberi bobot lebih tinggi pada tren 2 minggu terakhir dibanding rata-rata bulan).*
2. **Weekly Momentum Factor**:
   `M = clamp(Sales_ThisWeek / Sales_LastWeek, 0.75, 1.35)`
   *(Menangkap akselerasi/perlambatan minggu berjalan tanpa lonjakan ekstrem akibat promo 1 hari).*
3. **WOC Inventory Adjustment Factor**:
   - Jika `WOC < 5 minggu`: faktor `1.15` (boost restock +15% agar tidak kehabisan ukuran).
   - Jika `5 <= WOC <= 12 minggu`: faktor `1.00` (replenish normal 1:1 mengganti barang terjual).
   - Jika `WOC > 12 minggu`: faktor `0.80` (tahan 20% agar toko menguras stok lama terlebih dahulu).
4. **Proyeksi Kebutuhan Supply `H` Hari (`H ∈ {7, 14, 30}`)**:
   `Need_H = max(0, round(V_weighted × M × H × WOC_Factor))`
   *(WOC dihitung dari `Stok Efektif = Stok Fisik + Dispatched Aktif <= 21 hari`, dan qty OTW per toko disandingkan langsung di kolom outlet + tab `Dispatched (OTW)`).*
5. **Pendamping SKU-Level (`sku_deficit_now`)**:
   Selalu tampilkan defisit agregat level-SKU (`SUM(max(0, target_21d_sku - effective_stock_sku))`) di samping proyeksi agregat toko, karena toko ber-WOC tinggi tetap bisa kekurangan ukuran/model *best-seller* yang stoknya nol.

---

## 4. Kerangka Diagnosa Retur Barang (`Store → Hub`)
Setiap pengembalian barang dari toko ke Warehouse/Marketplace wajib diklasifikasikan untuk menjawab apakah retur terjadi karena **kebutuhan Online** atau **barang Slow Moving di toko**:
1. **Reject / Defect**: Tipe transfer `Reject`.
2. **Tutup / Bazaar Selesai**: Toko pengirim berstatus non-aktif/tutup atau event bazaar berakhir.
3. **Slow di Toko & Dibutuhkan Online (Win-Win)**: Penjualan toko asal 45 hari sebelum kirim `<= 1 pcs` **DAN** permintaan Online `>= 3 pcs` (±30 hari) / `Request` / diteruskan ke `Marketplace` dalam 14 hari + terjual.
4. **Murni Slow Moving Toko**: Penjualan toko asal `<= 1 pcs` (45 hr) & permintaan Online belum tinggi.
5. **Murni Tarikan Kebutuhan Online**: Di toko masih terjual (`>= 2 pcs` / 45 hr), tetapi ditarik ke pusat untuk order/live Online.
6. **Mutasi / Rebalancing Reguler**: Sisanya (rotasi display/event normal).

---

## 5. Analisa Kadens Logistik & Titik Panas Kategori
- **Day-of-Week Profiling (`Senin–Minggu`)**: Hitung rata-rata qty kirim & retur per hari kerja agar jadwal *picking*, sortir QC, dan armada kargo mengikuti hari puncak distribusi yang sebenarnya.
- **Category Return Hotspot**: Selalu sandingkan `% Return Rate` per kategori makro (`TOP`, `BOTTOM`, `DRESS`, `ONE SET`, `OUTER`, `BELT`, `SALE`) agar tim merchandising tahu kategori mana yang paling sering diretur dibanding jumlah yang disupply.

---

## 6. Standar Visualisasi Grafik Analisa
- Gunakan **SVG terstruktur dengan sumbu Y numerik/unit, gridline putus-putus, penanda bulan/minggu parsial (`*`), serta strip inspeksi interaktif saat hover/ketuk** — hindari batang CSS polos tanpa skala maupun dekorasi gradien/emoji berlebihan.
- Untuk membandingkan kontribusi antar cabang (`Top Stores`), selalu sandingkan `% Supply`, `% Sales`, dan `% Stok` dalam satu tampilan agar manajemen langsung melihat toko yang **Under-Supplied** maupun **Over-Supplied**.
