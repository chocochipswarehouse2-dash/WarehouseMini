---
name: wms-live-chat-guardrails
description: Guardrail, arsitektur, dan checklist regresi untuk fitur Live Chat WMS Inventory (liveChatService.ts, LiveChatWorkspace.tsx, LiveChatFloatingWidget.tsx, public/pwa-extras.js, permissions.ts, userResolver.ts). Aktifkan SETIAP kali menyentuh chat, room, pesan, notifikasi chat, direktori user/rekan, role Customer Service (chococs1/chococs2), atau Service Worker chat action.
---

# WMS Live Chat Guardrails

Skill ini mengamankan fungsi Live Chat agar agent mana pun tidak mengulang bug yang sudah pernah terjadi (audit v2.6.59).

## 1. Peta Arsitektur

| Lapisan | File | Peran |
|---|---|---|
| Manager (singleton) | `src/services/liveChatService.ts` (`liveChatManager`) | State rooms/messages/presence, sync, tombstone, upsert |
| UI penuh & drawer | `src/components/LiveChat/LiveChatWorkspace.tsx` | Daftar chat, tab Rekan, pencarian, modal grup, composer |
| FAB/drawer/toast | `src/components/LiveChat/LiveChatFloatingWidget.tsx` | Open/close drawer, toast pesan masuk |
| Service Worker | `public/pwa-extras.js` (`handleBackgroundChatAction`) | Aksi notifikasi: Balas Cepat, Tandai Dibaca |
| Akses & nama | `src/services/permissions.ts`, `src/utils/userResolver.ts`, `src/services/supabase.ts` (`fetchWmsUsersFromSupabase`) | `menu_ops_live_chat`, nama tampilan, store resolver |

Penyimpanan (tabel `wms_system_docs`, key = `section_id` = `doc_key`):
- `wms_chat_rooms_index_v1` → array room (otoritatif)
- `wms_chat_deleted_rooms_v1` → tombstone `{roomId: deletedAtISO}`
- `wms_chat_room_msgs_<roomId>` → pesan hot (maks `HOT_MESSAGE_LIMIT_PER_ROOM`)
- Lokal: IndexedDB (rooms + messages permanen), localStorage tombstone.
- Room direct ID: `direct_<userA>_<userB>` (username lowercase, diurutkan).

## 2. Invariant WAJIB (jangan dilanggar)

1. **Buka chat baru = optimistis 0ms.** `openOrCreateDirectRoom` harus mengisi `state.rooms`, `messagesByRoom[id]=[]`, `activeRoomId`, lalu `notify()` SEBELUM request jaringan (`upsertRoomToServer`). Jangan pindahkan `await` ke depan.
2. **Grace window `recentlyUpsertedRooms` (20 dtk).** `syncRoomsFromServer` memperlakukan indeks server sebagai otoritatif dan menghapus room lokal yang tidak ada di server. Room yang baru dibuat/diupdate (`upsertRoomToServer`, `persistHotMessagesAndRoomIndex`, `openOrCreateDirectRoom`) harus tetap dijaga lewat `pendingUpsertRooms` + `recentlyUpsertedRooms`. Hapus entri keduanya di `deleteChatRoom` & `handleIncomingRoomDeleted`.
3. **Tombstone clock-skew.** Saat membuat ulang direct room yang pernah dihapus: hapus tombstone-nya (lokal + server) dan pastikan `created_at` > `deletedAt` (+2 dtk). `isRoomDeletedByTombstone` memakai `createdMs <= deletedMs`.
4. **Jangan pernah menimpa pesan dengan `[]` secara sembarangan.** Pengosongan hanya jika hot store kosong, tidak ada `archive_urls`, DAN tidak ada pesan lokal < 20 dtk (pesan in-flight).
5. **Service Worker: query WAJIB memakai `encodeURIComponent(msgsDocKey)`** di `or=(section_id.eq.<key>,doc_key.eq.<key>)`. Jangan POST balik `messages`/`rooms` jika array kosong (`if (messages.length > 0)`, `if (rooms.length > 0)`). Bug lama: query terpotong → riwayat chat terhapus.
6. **Pencarian rekan harus tersedia di tab "Semua Chat".** Saat `searchQuery` terisi, tampilkan seksi "Mulai Chat 1-on-1 dengan Rekan" dari direktori user. Tab ke-3 berlabel `Rekan (total)` (bukan hitungan online) — user offline tetap bisa di-chat.
7. **Pencocokan user** lewat `matchesUserSearch`: normalisasi spasi/`-`/`_` (`cs 2` = `cs2` = `chococs2`) dan alias `cs`, `cs1`, `cs2`. Modal grup memakai `allColleagueUsers` (tidak terfilter pencarian sidebar).
8. **Role `Customer Service` & Non-Store `choco*` Guard (`isNonStoreChocoAccount`)**: Role `Customer Service` harus ada di `INITIAL_ROLE_DEFAULT_PERMISSIONS` & `INITIAL_ROLE_DETAILS` dengan `menu_ops_live_chat: true`. Akun berawalan `choco*` yang BUKAN toko fisik (`chococs*`, `chocoadm`, `chocostyling`, `chocolive`, `chocofd`, atau role non-Store seperti `Customer Service`, `Peminjaman`, `Superadmin`, dll.) WAJIB dicek lewat `isNonStoreChocoAccount` di `permissions.ts`, `App.tsx`, `supabase.ts`, `ManualShipmentTab.tsx`, dan `userResolver.ts` agar TIDAK pernah diklasifikasikan oleh `startsWith('choco')` sebagai Store (yang memicu `blockedForStore` menyembunyikan tab `Retur Barang` di `PusatResolusiView`, memblokir `isCustomerServiceSession`, dan memicu auto-resolve `store_code/store_name` palsu).
9. **Nama tampilan**: jika `name` DB sama dengan username mentah, pakai `getUserPersonName`. `BASELINE_USER_NAMES` memuat `chococs1` → `CS 1 (Customer Service)`, `chococs2` → `CS 2 (Customer Service)`. Cache `wms_user_name_map` di localStorage tidak boleh menimpa nama baseline dengan username mentah.
10. **FloatingWidget**: state `isOpen`/`selectedRoomId` dibaca lewat ref di dalam subscriber; jangan masukkan `isOpen`/`selectedRoomId` ke dependency effect subscribe (menyebabkan loop/overwrite). Buka/tutup drawer lewat `setFloatingDrawerOpen`. Bubble FAB Live Chat **hanya muncul terjangkar rapi di pojok kanan bawah (`fixed bottom-[84px] lg:bottom-5 right-3 sm:right-5`, dilarang draggable bebas di tengah layar agar tidak menutupi toolbar/tabel) saat ada pesan belum dibaca yang belum di-close (`hasUndismissedUnread`)**, TANPA memunculkan pop-up toast hitam tumpang-tindih tambahan (`toastMsg` dihapus), dan saat bubble diklik WAJIB selalu membuka **Daftar Obrolan (Inbox, `selectRoom(null)`)** lebih dulu agar user memilih sendiri chat dari N pesan belum dibaca — dilarang langsung meloncat ke 1 ruang chat secara sepihak. Bubble dilengkapi tombol **`×` (Tutup)** terpisah untuk Desktop & Mobile (`sessionStorage` per `roomId:lastMessageId`). Pesan dari diri sendiri maupun notifikasi sistem keluar sesama sisi Warehouse/Admin pada grup `[MS & Alter]` **dilarang** menambah unread atau memunculkan bubble.
11. **Tombol Kirim** tidak boleh disabled jika ada `pendingOrderContext` (kirim konteks pesanan tanpa teks).
12. **Dilarang `window.location.reload()`** di alur chat (aturan Zero-Reload GEMINI.md §11). Data chat disinkronkan via Realtime + polling 8 dtk.
13. Base64 gambar dilarang di pesan (`data:`); wajib upload GDrive dulu.
14. **Grup Order Store Permanen (`store_ops` / `group_ops_*` / `[MS & Alter]`) tidak dapat dihapus oleh Store maupun Admin Warehouse.** Dicek terpusat lewat `isProtectedStoreOpsGroup(room)` di `liveChatService.ts`: UI (`LiveChatWorkspace.tsx`) wajib menyembunyikan tombol `Hapus Grup` & `Keluar dari Grup` di sidebar, header room, modal kelola grup, serta modal info grup; dan backend-logic (`deleteChatRoom`, `deleteGroupRoom`, `leaveGroupRoom`, `updateGroupMembers`) wajib menolak penghapusan/pengosongan room tersebut.
15. **Atomic CAS + Abort-on-Fetch-Error untuk `wms_chat_rooms_index_v1`.** Semua mutasi ke indeks room global (`upsertRoomToServer`, `persistHotMessagesAndRoomIndex`, `markRoomAsRead`, `deleteChatRoom`) WAJIB melewati antrean terurut `mutateRoomsIndexOnServer` dan menggunakan `fetchSystemDocJsonDetailed` + conditional `PATCH` (`updated_at=eq.<ts>`). Jika `GET` gagal/timeout (`!indexRes.ok` / `!tombRes.ok`) atau JSON rusak, **dilarang keras** melakukan `POST`/`PATCH` fallback dengan array `[]` (bug lama: 1 kegagalan jaringan saat Store submit order menimpa seluruh `wms_chat_rooms_index_v1` menjadi 1 room saja sehingga grup QC & chat lain ikut terhapus dari IndexedDB semua user). `public/pwa-extras.js` juga wajib memakai CAS `PATCH` saat membalas/menandai baca dari notifikasi.
16. **Provisioning & Auto-Healing Grup `[MS & Alter]` Sisi Pengirim maupun Penerima.** Store yang masih memakai cache PWA lama atau langsung menutup tab dapat membuat pesanan baru (misal `#MSMKG-KRJCU`) masuk tanpa membuat grup `[MS & Alter]`-nya. Wajib: (a) `notifyOrderSubmittedToChat` di-`await` (dengan timeout aman) saat submit order; (b) `sendSystemGroupMessage` selalu `fetch` + `mergeMessagesIdempotent` dengan server `wms_chat_room_msgs_<id>` meski `senderInRoom === true` agar riwayat perangkat lain tidak tertimpa; (c) `@warehouse`/`@chocoadm` menjalankan `ensureStoreOpsGroupsForSession` (batch CAS 1x seluruh Store resmi + backfill idempotent 48 jam) & `ensureIncomingOrderChatSynced` (jeda 3,2 detik + cek `hasOrderMessageInRoom` agar bebas duplikat).
17. **Sanitasi Metadata Internal `notes_paket` (Anti-JSON Mentah di Live Chat).** Kolom `notes_paket` mentah di tabel `manual_shipment` Supabase menyimpan tag JSON internal `[ALTERATION_REPAIR]:{...}`, `[HISTORI_LOGS]:[...]`, `[STORE_METADATA]:{...}`, dan `[RETUR_BARANG]:{...}`. Seluruh normalizer (`normalizeRawManualShipmentRow`), pembentuk teks pesan (`formatAlterWorkOrderText`, `notifyOrderSubmittedToChat`, `buildSubmittedOrderMessageText`), serta renderer tampilan pesan & preview (`LiveChatWorkspace.tsx`, `LiveChatFloatingWidget.tsx`) WAJIB melewati `stripInternalOrderMetadata()` agar JSON internal tidak pernah tampil ke user (baik pesan baru maupun pesan lama hasil backfill).
18. **Kartu Reminder Interaktif Store (`store_kirim_gudang_reminder`) & Konfirmasi Monotonik.** Field aditif opsional pada `ChatOrderContext` (`action_type`, `target_store`, `items_detail`, `action_confirmed_at`, `action_confirmed_by`, `action_confirmed_kurir`, `action_confirmed_resi`) digunakan untuk tombol **"Reminder Store"** dari Admin (`notifyStoreWarehouseReminderToChat`) agar Store bisa klik **"Konfirmasi Sudah Kirim"** langsung di dalam bubble Live Chat (`confirmStoreSentToWarehouseFromChat`) tanpa membuka halaman Pesanan Saya. Invarian wajib:
    - Tombol konfirmasi HANYA aktif untuk akun Store (`isStoreAccountSession`) yang cocok dengan `target_store` (Admin melihat status menunggu).
    - `mergeMessagesIdempotent` wajib mempertahankan `action_confirmed_*` secara monotonik (sekali terkonfirmasi tidak boleh kembali belum terkonfirmasi).
    - `updateMessageOrderContext` wajib fetch + merge server hot messages (`wms_chat_room_msgs_<id>`) sebelum menyimpan dan menandai seluruh kartu reminder dengan `order_id` + `target_store` sama di room tersebut agar anti-double-confirm.
    - Fetch pesanan menggunakan query 1 baris minimal-egress `fetchManualShipmentByOrderId` (dilarang full-table fetch `manual_shipment`), menggunakan `lookupProductBySku` untuk nama/size produk di pesan reminder, dan menyinkronkan `ManualShipmentTab` via event `wms_manual_shipment_updated` tanpa reload halaman.
19. **Navigasi 1-Klik Order ID / Tiket / SJ (`src/utils/orderDeepLink.ts`) & Standar Teks Pesan Terstruktur Anti-Berantakan (`v4.6.1`).**
    - Seluruh pill `context_tags` (`ORDER:`, `SJ:`, `SKU:`), kartu `order_context`, maupun kode pesanan/tiket inline di dalam teks pesan (`BRC-`, `RQS-`, `BUY-`, `RTR-`, `#MS...`, `#AR-...`, `#ALT-...`) WAJIB dapat diklik (`navigateFromChatReference`) untuk langsung membuka halaman, tab, sub-tab, dan filter pencarian pesanan terkait (termasuk menutup drawer mengambang saat `mode === 'floating'`), dengan tetap mematuhi isolasi penuh akun Store (`isStoreAccountSession`).
    - Renderer teks Live Chat (`renderMessageTextWithMentions`) wajib merender `*teks tebal*` menjadi `<strong>` (tanpa menampilkan karakter `*` mentah) sekaligus menjaga link URL & `@mention`.
    - `stripInternalOrderMetadata` wajib membersihkan prefix sintetis `[ALTER & REPAIR - ...] ... (Fisik Store|Stok Warehouse)` dan hanya mengekstrak isi `[Notes: ...]` asli agar baris `Catatan` tidak mengulang kode/nama produk mentah.
    - Semua template pesan otomatis (`orderChatNotificationService.ts`, `ManualShipmentTab.tsx`, `StoreBarcodeRequestSection.tsx`, `StoreProductRequestSection.tsx`, `storeServicesHubService.ts`) wajib memakai struktur ringkas tanpa garis putus panjang `────────────` yang patah di layar HP/drawer, tanpa istilah teknis mentah (`Fulfillment: Marketplace` -> `Sumber: Gudang Pusat`), dan rincian produk tersusun rapi 2 baris (`Nama Produk — Size X × Qty` / `SKU: ... · Sumber/Layanan: ...`).
20. **Render Tabel Otomatis & Salin 1-Klik di Live Chat (`src/utils/chatMessageTableParser.ts`, `v4.7.0`).**
    - Seluruh daftar produk operasional terstruktur (Selisih Cek SJ 2-baris maupun legacy 1-baris, Request Barcode, Manual Shipment, SPK Alterasi, Inter-Store, Request Produk) serta tabel Markdown (`| ... |`) & Excel TSV yang ditempel di Live Chat wajib dirender otomatis sebagai **kartu tabel HTML kontras tinggi** (`bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100`, aman di dalam balon indigo `isMine`, **0 byte egress**).
    - Setiap kartu tabel menyediakan tombol **`Salin Tabel`** (format TSV siap tempel ke Excel / Google Sheets) dan **`Salin WA`** (teks bersih siap kirim ke WhatsApp), ditambah tombol **`Salin`** di footer setiap pesan non-terhapus. Daftar percakapan bernomor biasa tanpa penanda `SKU`/`SJ`/tab/pipe dilarang diubah menjadi tabel.

## 3. Spesifikasi Paritas "Ala WhatsApp" (Android, iPhone, PC)

Target: semua fitur di bawah WAJIB tetap berfungsi di Android (Chrome/PWA), iPhone (Safari/PWA Layar Utama), dan PC (Chrome/Edge). Status per v2.6.60:

| Fitur | Status | Catatan / lokasi |
|---|---|---|
| Chat 1-on-1 & cari rekan | Ada | `openOrCreateDirectRoom`, `matchesUserSearch` |
| Chat grup (buat/kelola/keluar/hapus) | Ada | Buat/kelola khusus Admin/Superadmin (`canManageChatGroups`); anggota bisa `leaveGroupRoom` |
| Kirim, balas (quote) | Ada | `sendMessage`, `replyTo` |
| Edit & hapus pesan | Ada | Aturan: ≤ 5 menit DAN belum dibaca (`canModifyMessage`); jejak "Pesan dihapus" |
| Read receipt ✓/✓✓ + detail pembaca | Ada | `read_by`, `markRoomAsRead`, `inspectReadMessage` |
| Mengetik..., online/offline | Ada | Presence Realtime |
| @mention, tag SKU/SJ/Order, kartu konteks pesanan | Ada | |
| Lampiran foto (galeri) + paste (PC) | Ada | `compressAndUploadChatImage` → GDrive (dilarang base64) |
| **Foto kamera langsung** | Ada (v2.6.60) | Tombol Kamera, `<input capture="environment">` |
| Notifikasi push + bunyi/getar | Ada | `showPushNotification`, `pwa-extras.js`, Web Push |
| Quick reply dari notifikasi | Ada (Android/PC) | iOS/Safari TIDAK mendukung input teks di notifikasi → fallback buka aplikasi |
| Badge angka ikon aplikasi | Ada (v2.6.60) | `syncAppBadge` (`navigator.setAppBadge`, bila didukung) |
| Pencarian pesan dalam room | Ada | `showMessageSearch` |
| **Pemilih Emoticon / Emoji & Reaksi Pesan** | Ada (v2.17.3) | Tombol `Smile` di composer (`EMOJI_CATEGORIES`, `handleInsertEmoji`) & Reaksi Cepat pada balon pesan (`toggleMessageReaction`, `QUICK_REACTION_EMOJIS`) |
| **Kartu Reminder Interaktif "Konfirmasi Sudah Kirim"** | Ada (v2.32.0) | `notifyStoreWarehouseReminderToChat`, `confirmStoreSentToWarehouseFromChat`, `updateMessageOrderContext` (`ChatOrderContext.action_type = 'store_kirim_gudang_reminder'`) |
| Lampiran dokumen (PDF/Excel) | BELUM | Upload GDrive baru untuk gambar (`uploadImageToGdrive`) |
| Forward, voice note, kirim banyak foto sekaligus | BELUM | Bukan prioritas; tambahkan bila diminta |

### Aturan lintas-platform (jangan dilanggar)
- **iPhone zoom otomatis**: input/textarea di layar kecil WAJIB `text-base` (≥16px) lalu `sm:text-sm`/`sm:text-xs`. Jangan kembalikan `text-xs` murni pada input.
- **Enter di HP**: pada layar sentuh (`pointer: coarse`) Enter = baris baru, kirim lewat tombol Kirim; di PC Enter = kirim, Shift+Enter = baris baru.
- **Tinggi layar**: gunakan `dvh` (bukan `vh`) dan `env(safe-area-inset-bottom)` pada composer (poni/bar Safari iPhone).
- **Textarea auto-grow** (maks 112px) dan reset saat kosong.
- **Tap target** tombol Balas/Edit/Hapus di HP ≥ ~32px tinggi (`py-1.5 sm:py-0`).
- **Kamera**: gunakan input file terpisah `capture="environment"`; jangan `getUserMedia` kustom (tidak stabil di iOS PWA).
- **iOS Push**: hanya jalan jika aplikasi ditambahkan ke Layar Utama (iOS ≥ 16.4) dan izin diminta dari gestur user. `needsIosHomeScreenInstall()` memberi instruksi; jangan memanggil `Notification.requestPermission()` otomatis di iOS Safari biasa.
- **Kontrak Wajib Web Push `userVisibleOnly: true` (`public/pwa-extras.js`)**: Event `push` di Service Worker **DILARANG keras return tanpa memanggil `showNotification()`** — di iOS Safari, 3x silent-drop menyebabkan Apple APNs mencabut `PushSubscription` perangkat secara permanen, dan di Android Chrome memunculkan pesan *"This site has been updated in the background"*. Jika tab sedang fokus/mute, tampilkan notifikasi `silent: true` dengan `autoCloseMs: 1200`. Untuk notifikasi background (layar terkunci/aplikasi ditutup), **DILARANG auto-close 10 detik** (`autoCloseMs: 0`) agar tetap terbaca di notification shade seperti WhatsApp.
- **Paritas `api/push.js` & Trigger SQL (`docs/sql/push_notifications_ready.sql`)**: `api/push.js` wajib mendukung `manual_shipment`, `retur_barang`, `peminjaman`, `picking_list`, `wms_system_docs` (`wms_chat_rooms_index_v1` dengan filter anti-spam WH-to-WH grup `[MS & Alter]` + `recount_active_queue`), `lembur` (`deskripsi`), `perijinan_cuti` (`tgl_mulai`/`tgl_selesai`/`alasan`), & `izin_pulang_awal` (`jam_pulang_rencana`).
- **Notifikasi `actions`**: Safari/iOS mengabaikannya; `safeShowNotification` harus tetap punya fallback tanpa `actions`.
- **Service Worker** baru aktif setelah user pindah menu (zero-reload); catat di rilis jika `pwa-extras.js` berubah.

## 4. Alur Kerja Saat Mengubah Live Chat

1. `git pull --rebase` + `node tools/gas_status.cjs` (aturan pre-task).
2. Baca bagian terkait di 5 file pada peta di atas; jangan edit buta.
3. Jika menyentuh room/pesan, cek invarian 1–5 secara eksplisit.
4. Jalankan checklist regresi (bagian 5) — minimal secara baca kode; idealnya manual di browser dengan 2 akun, termasuk emulasi HP (DevTools) dan iPhone bila ada.
5. UI mengikuti `wms-ui-ux-design-system` & `wms-responsive-desktop-mobile` (1 tombol solid per toolbar, `font-mono` untuk ID, tanpa titik pemisah menggantung).
6. Bump versi → `npm run build` → commit → push → laporan `### 🚀 Deployment Status`.
7. Jika `public/pwa-extras.js` berubah, sebutkan bahwa Service Worker baru aktif setelah user berpindah menu (zero-reload).

## 5. Checklist Regresi Live Chat

- [ ] Ketik `cs2`, `cs 2`, `chococs2` di tab Semua Chat → muncul seksi rekan → klik → ruang terbuka instan (drawer & halaman penuh, desktop & HP).
- [ ] Tab `Rekan (n)` menampilkan user offline & bisa di-chat.
- [ ] Tunggu ≥ 10 dtk setelah membuka chat baru (satu siklus polling) → room tidak tertutup.
- [ ] Hapus chat lalu buka lagi dengan user yang sama → room muncul & tidak langsung hilang.
- [ ] Kirim pesan → muncul di akun lawan (Realtime), unread badge naik, buka → ✓✓.
- [ ] Edit/Hapus pesan ≤ 5 menit & belum dibaca berhasil; setelah dibaca tombol terkunci.
- [ ] Grup: buat (admin), kirim, anggota lain menerima, keluar/hapus.
- [ ] Tombol Kamera membuka kamera di Android & iPhone; Galeri membuka pilihan foto; paste screenshot di PC; foto muncul sebagai lampiran & bisa dibuka (lightbox).
- [ ] iPhone: input tidak memicu zoom; composer tidak tertutup bar Safari; Enter = baris baru.
- [ ] Notifikasi push: "Tandai Dibaca" & "Balas Cepat" (Android/PC) → riwayat pesan tetap utuh (cek `wms_chat_room_msgs_<id>` di Supabase tidak menjadi `[]`).
- [ ] iPhone belum di Layar Utama → tombol aktifkan notifikasi menampilkan instruksi, bukan error.
- [ ] Login `chococs1`/`chococs2` → FAB/menu Live Chat tampil; nama tampil `CS 1/2 (Customer Service)`.
- [ ] Tombol obrolan pesanan di `OrderActionSheet` bersifat role-aware: **Admin/Warehouse/CS** melihat **`Chat Toko / Tanya Pesanan`** (membuka chat ke akun Store terkait via `resolveStoreAccountForGroup`), sedangkan **Store** melihat **`Chat Gudang / Tanya Pesanan`** (membuka chat ke `@warehouse`) dengan konteks pesanan terlampir (`openOrderChat`).
- [ ] Admin klik "Reminder Store" pada pesanan dengan item fulfillment Store belum diterima WH → pesan reminder masuk grup `[MS & Alter]` Store terkait lengkap tombol **"Konfirmasi Sudah Kirim"** (hanya tampil untuk Store, Admin melihat status menunggu); Store klik konfirmasi → `manual_shipment` tersimpan `dikirim_store`, kartu berubah badge hijau "Sudah Dikonfirmasi Kirim", & `ManualShipmentTab` tersinkron tanpa reload.
- [ ] Tombol **`+ Chat Baru`** tampil **tunggal** (hanya 1 tombol di header kiri Live Chat — dilarang menambah tombol melayang duplikat di kanan bawah daftar chat) untuk semua role dan membuka modal **"Mulai Chat Baru"** dengan pencarian instan rekan/CS/Store (serta pintasan **"Buat Ruang Diskusi Grup Baru"** di baris teratas khusus Admin/Superadmin).
- [ ] `npm run build` bersih.

## 6. Diagnosa Cepat (Supabase REST, anon key dari `DEFAULT_SUPABASE_ANON_KEY`)

```
GET /rest/v1/wms_system_docs?select=content&section_id=eq.wms_chat_rooms_index_v1
GET /rest/v1/wms_system_docs?select=content&section_id=eq.wms_chat_deleted_rooms_v1
GET /rest/v1/wms_system_docs?select=content&section_id=eq.wms_chat_room_msgs_<roomId>
GET /rest/v1/wms_users?username=in.(chococs1,chococs2)&select=*
```
Tool bantu: `tools/check_chat.cjs`.

Gejala → penyebab umum:
- Room terbuka lalu menutup sendiri → grace window/tombstone (invarian 2–3).
- Riwayat chat tiba-tiba kosong → SW query/POST kosong (invarian 4–5) atau tombstone.
- User tidak ketemu → `matchesUserSearch`/direktori belum dimuat (`refreshUsersDirectory(true)`), atau role tanpa `menu_ops_live_chat`.
- Drawer berkedip/menutup → dependency effect FloatingWidget (invarian 10).

## 7. Jangan Lakukan
- Jangan menghapus tombstone/room/pesan massal di Supabase tanpa persetujuan user.
- Jangan menyuntikkan pesan sistem otomatis atas nama user.
- Jangan mengubah format key `wms_chat_*` atau struktur `ChatRoom`/`ChatMessage` tanpa migrasi & update skill ini.

> Setiap bug Live Chat baru yang ditemukan: tambahkan sebagai invarian/checklist di skill ini.

