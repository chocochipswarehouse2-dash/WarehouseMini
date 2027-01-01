import { StoreFaqItem } from '../types';

export const INITIAL_STORE_FAQS: StoreFaqItem[] = [
  {
    id: 'faq-cancel-manual-shipment',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Bagaimana cara membatalkan pesanan manual shipment yang salah input atau batal customer?',
    answer: 'Pembatalan pesanan di WMS memiliki alur berbeda antara Admin Gudang (yang memiliki wewenang eksekusi sistem) dan Staf Store (yang mengajukan permohonan pembatalan demi mencegah selisih stok).',
    target_audience: 'all',
    
    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Sebagai Admin Gudang / Superadmin, Anda memiliki hak akses penuh untuk membatalkan pesanan di sistem. Tombol pembatalan tersedia di tab Manual Shipment selama pesanan belum diterbitkan nomor resi kurirnya. Pembatalan oleh Admin akan otomatis melepaskan alokasi stok, mencatat log audit, dan mengirim notifikasi otomatis ke Grup Live Chat WMS Store terkait.',
    action_steps_admin: [
      { step: 1, title: 'Buka Tab Manual Shipment', desc: 'Masuk ke menu Pesanan Saya ➔ Tab "Manual Shipment". Gunakan kolom pencarian No. Pesanan untuk menemukan transaksi.' },
      { step: 2, title: 'Periksa Status & Resi', desc: 'Pastikan pesanan belum dipacking ekspedisi dan belum memiliki nomor resi. (Jika sudah ada resi, batalkan resi terlebih dahulu di kurir).' },
      { step: 3, title: 'Klik Tombol [Batalkan Pesanan]', desc: 'Pada kolom Aksi di sebelah kanan kartu pesanan, klik tombol merah bertuliskan "Batalkan Pesanan".' },
      { step: 4, title: 'Pilih Alasan & Kirim ke Live Chat WMS', desc: 'Pilih alasan pembatalan, pastikan centang notifikasi Grup Live Chat WMS aktif, lalu konfirmasi pembatalan. Notif otomatis masuk ke grup Store Pemohon (dan Store Penyedia jika antar-toko).' }
    ],
    button_badges_admin: [
      { label: 'Batalkan Pesanan', color: 'rose', icon: 'Trash2' },
      { label: 'Status: Cancelled', color: 'slate', icon: 'Ban' },
      { label: 'Notif Grup Live Chat WMS', color: 'indigo', icon: 'MessageCircle' }
    ],
    admin_notes: '⚠️ Pembatalan pesanan yang melibatkan alokasi DealPOS akan memerlukan verifikasi void/koreksi SJ di DealPOS agar saldo kuota kasir kembali utuh.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Staf Store (Outlet) TIDAK MEMILIKI tombol "Batalkan Pesanan" di layar Anda demi mencegah selisih stok fisik antara gudang dan outlet. Jika terjadi salah input atau customer membatalkan pesanan, Store wajib mengajukan permohonan pembatalan ke Admin Gudang.',
    action_steps_store: [
      { step: 1, title: 'Pastikan Paket Belum Dikirim', desc: 'Periksa status pesanan di tab Manual Shipment toko Anda. Pembatalan hanya bisa diproses jika pesanan belum diserahkan ke ekspedisi.' },
      { step: 2, title: 'Klik Tombol [Ajukan Pembatalan]', desc: 'Klik tombol kuning "Ajukan ke Admin Sekarang" di bawah ini, atau gunakan tab "Ajukan Kendala ke Superadmin" di Pusat Bantuan ini.' },
      { step: 3, title: 'Cantumkan No. Pesanan & Alasan', desc: 'Tuliskan No. Pesanan dan alasan pembatalan secara rinci (contoh: "Customer ganti size / salah pilih kurir").' },
      { step: 4, title: 'Tunggu Eksekusi Admin Gudang', desc: 'Admin Gudang akan memverifikasi dan menekan tombol pembatalan di sistem. Status di layar Anda akan otomatis berubah menjadi Cancelled.' }
    ],
    button_badges_store: [
      { label: 'Ajukan ke Admin (Store)', color: 'rose', icon: 'MessageSquare' },
      { label: 'Status: Menunggu / Diproses', color: 'blue', icon: 'Clock' }
    ],
    store_notes: '💡 Tips Store: Jangan membuat pesanan pengganti baru sebelum mengajukan pembatalan pesanan lama ke Admin, agar tidak terjadi pengiriman ganda ke customer.',

    keywords: ['batal', 'batalkan', 'cancel', 'batalin', 'salah input', 'keliru', 'hapus pesanan', 'store batal', 'admin batal', 'void'],
    view_count: 185
  },

  {
    id: 'faq-sold-out-handling',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Apa perbedaan tombol "Tandai Sold" (Fulfill Marketplace) dan "Tandai Terima" (Fulfill Store), serta bagaimana alur barang kosong?',
    answer: 'Pada rincian produk pesanan, item dengan Fulfillment Marketplace/Gudang menampilkan tombol "Tandai Sold" (untuk menandai stok gudang kosong), sedangkan item dengan Fulfillment dari Store menampilkan tombol "Tandai Terima" (untuk menandai barang kiriman toko sudah diterima di Gudang). Apabila status pesanan berubah menjadi Terkirim / Selesai, sistem otomatis mengubah status item Store menjadi "Sudah Terima".',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Di tabel dan kartu Rekap Pesanan, aksi per-item disesuaikan otomatis berdasarkan sumber fulfillment: (1) Untuk item "Fulfillment Marketplace / Gudang", tersedia tombol merah "Tandai Sold" apabila stok fisik di gudang kosong/reject (dengan opsi Partial Fulfillment atau Batalkan Pesanan + notifikasi otomatis ke Grup Live Chat WMS Store). (2) Untuk item "Fulfillment dari Store" (misal Gading Serpong, Central Park, dll), tersedia tombol biru "Tandai Terima" untuk memverifikasi bahwa fisik barang dari toko cabang telah tiba di Gudang Pusat (sekaligus mengirim update otomatis ke Grup Live Chat Store terkait). Sekalipun Admin belum sempat mengklik "Tandai Terima", begitu pesanan diinput nomor resi / berstatus "Dikirim", sistem otomatis menandai item Store tersebut menjadi "Sudah Terima".',
    action_steps_admin: [
      { step: 1, title: 'Fulfill Marketplace: Klik [Tandai Sold] Jika Kosong', desc: 'Untuk produk yang diambil dari alokasi Marketplace/Gudang, klik tombol "Tandai Sold" jika stok fisik di rak gudang kosong.' },
      { step: 2, title: 'Pilih Tindakan Lanjutan (Default Aman: Tetap Diproses)', desc: 'Default selalu "Tandai Sold · Tetap di Sedang Diproses" agar meski semua item Sold Out, pesanan TIDAK otomatis batal (tetap menunggu konfirmasi ganti produk atau pengajuan batal dari Store). Pilih "Kirim Sebagian" bila masih ada item ready lainnya, atau "Batalkan Seluruh Pesanan" hanya setelah ada konfirmasi batal.' },
      { step: 3, title: 'Fulfill Store: Klik [Tandai Terima] Saat Barang Tiba', desc: 'Untuk produk yang dikirim dari Store cabang, klik tombol biru "Tandai Terima" saat barang tiba di gudang agar berubah menjadi badge hijau "Sudah Terima" dan ternotifikasi di Live Chat WMS.' },
      { step: 4, title: 'Otomatis "Sudah Terima" Saat Pesanan Terkirim', desc: 'Apabila Admin menginput No. Resi / menyelesaikan pengiriman sebelum sempat mengklik Tandai Terima, sistem otomatis mengubah status item Store menjadi "Sudah Terima".' }
    ],
    button_badges_admin: [
      { label: 'Tandai Sold (Marketplace)', color: 'rose', icon: 'AlertTriangle' },
      { label: 'Pulihkan Pesanan Batal', color: 'indigo', icon: 'RotateCcw' },
      { label: 'Tandai Terima (Store)', color: 'blue', icon: 'CheckCircle2' },
      { label: 'Sudah Terima', color: 'emerald', icon: 'CheckCircle2' }
    ],
    admin_notes: 'ℹ️ Menandai 1 atau semua item Sold Out tidak otomatis membatalkan pesanan — pesanan berlabel "Semua Sold" tetap di tab Sedang Diproses hingga ada konfirmasi ganti produk atau pembatalan eksplisit. Jika item ditemukan kembali, klik "Pulihkan" di sebelah label Sold Out. Jika pesanan terlanjur dibatalkan, Admin dapat mengembalikannya ke Sedang Diproses lewat tombol "Pulihkan Pesanan" di tab Batal.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Staf Store tidak memiliki tombol eksekusi "Tandai Sold" maupun "Tandai Terima" (wewenang Admin Gudang), namun Store dapat memantau langsung badge status penerimaan barang toko di Gudang ("Belum Terima WH" ➔ "Sudah Terima"). Jika fisik pakaian di rak toko Anda ternyata kosong/cacat saat hendak dikirim ke gudang, segera laporkan ke Admin Gudang via Pusat Bantuan.',
    action_steps_store: [
      { step: 1, title: 'Pantau Badge Penerimaan Gudang', desc: 'Pada item yang difulfill dari toko Anda, status awal akan menampilkan "Belum Terima WH" dan berubah menjadi "Sudah Terima" setelah diterima Admin Gudang atau saat paket terkirim ke customer.' },
      { step: 2, title: 'Verifikasi Fisik Jika Stok Toko Kosong', desc: 'Jika barang di toko Anda ternyata kosong atau cacat permanen sebelum dikirim ke gudang, segera cek fisik rak toko.' },
      { step: 3, title: 'Laporkan ke Admin Gudang Segera', desc: 'Klik tombol "Ajukan ke Admin Sekarang" di Pusat Bantuan dengan menyebutkan No. Pesanan dan SKU agar Admin dapat mengalihkan fulfillment atau memproses partial.' }
    ],
    button_badges_store: [
      { label: 'Belum Terima WH (View Only)', color: 'amber', icon: 'Clock' },
      { label: 'Sudah Terima (View Only)', color: 'emerald', icon: 'CheckCircle2' },
      { label: 'Ajukan ke Admin Gudang', color: 'rose', icon: 'AlertTriangle' }
    ],
    store_notes: '⚠️ Penting: Jangan biarkan pesanan menggantung tanpa konfirmasi jika stok toko kosong. Begitu pesanan telah memiliki resi / berstatus Dikirim, status item toko otomatis tercatat Sudah Terima di Gudang.',

    keywords: ['sold out', 'tandai sold', 'tandai terima', 'sudah terima', 'belum terima wh', 'kosong', 'habis', 'reject', 'partial', 'fulfill store', 'fulfill marketplace'],
    view_count: 142
  },

  {
    id: 'faq-split-fulfill-1',
    category: 'multi_store',
    is_pinned: true,
    question: 'Bagaimana cara kirim produk yang sama 2 pcs tapi 1 dari Marketplace dan 1 dari Store?',
    answer: 'Jika ada pesanan dengan 2 pcs (atau lebih) produk yang sama namun sumber pemenuhannya berbeda (1 dari stok Marketplace Gudang dan 1 dari rak Toko Cabang), gunakan tombol Split Fulfil.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Fitur Split Fulfil memungkinkan Admin Gudang atau Store memecah item ber-qty > 1 menjadi baris tersendiri (qty 1) agar dapat dialokasikan ke sumber fulfillment yang berbeda. Sebagai Admin, Anda dapat mengedit dan mengubah alokasi fulfillment pesanan cabang kapan saja jika cabang penyedia mengalami kendala stok.',
    action_steps_admin: [
      { step: 1, title: 'Buka Form Input / Edit Pesanan', desc: 'Saat input pesanan baru atau klik "Edit" pada pesanan yang sudah ada di tab Manual Shipment.' },
      { step: 2, title: 'Input Qty 2 pcs (atau lebih)', desc: 'Masukkan Qty produk minimal 2. Tombol ungu "Split Fulfil" akan otomatis muncul di bawah input Qty.' },
      { step: 3, title: 'Klik [Split Fulfil]', desc: 'Baris produk terpecah menjadi 2 baris satuan. Baris pertama berisi 1 pcs dan baris kedua 1 pcs.' },
      { step: 4, title: 'Tentukan Sumber Fulfillment', desc: 'Pilih "Marketplace" untuk baris yang diambil dari rak gudang, dan pilih nama Cabang untuk baris yang difulfill toko.' }
    ],
    button_badges_admin: [
      { label: 'Split Fulfil', color: 'indigo', icon: 'GitFork' },
      { label: 'Fulfillment: Marketplace', color: 'emerald', icon: 'Store' },
      { label: 'Fulfillment: [Nama Store]', color: 'blue', icon: 'Building2' }
    ],
    admin_notes: 'ℹ️ Admin memiliki visibilitas stok menyeluruh di seluruh cabang. Jika toko yang dipilih kehabisan stok, Admin dapat langsung mengganti dropdown fulfillment ke cabang lain tanpa membatalkan order.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Gunakan tombol Split Fulfil jika customer Anda membeli 2 pcs produk yang sama (misal Darlene Cream 2 pcs), namun stok di toko Anda hanya ada 1 pcs dan 1 pcs lagi ingin diambil dari alokasi Gudang Pusat/Marketplace.',
    action_steps_store: [
      { step: 1, title: 'Input Qty 2 pcs di Form', desc: 'Scan atau ketik SKU produk di form Manual Shipment, lalu atur Qty menjadi 2 (atau lebih).' },
      { step: 2, title: 'Klik Tombol [Split Fulfil]', desc: 'Tombol ungu "Split Fulfil" akan otomatis muncul di bawah input Qty. Klik tombol tersebut.' },
      { step: 3, title: 'Baris Terpecah Menjadi 1 pcs Masing-Masing', desc: 'Baris atas otomatis berkurang menjadi 1 pcs, dan baris baru di bawahnya terbuat dengan 1 pcs.' },
      { step: 4, title: 'Atur Fulfillment Masing-Masing', desc: 'Pilih Fulfillment "Marketplace" untuk baris 1, dan pilih nama Toko Anda untuk baris 2.' }
    ],
    button_badges_store: [
      { label: 'Split Fulfil', color: 'indigo', icon: 'GitFork' },
      { label: 'Fulfillment: Marketplace', color: 'emerald', icon: 'Store' },
      { label: 'Fulfillment: Toko Anda', color: 'blue', icon: 'Building2' }
    ],
    store_notes: '💡 Jika salah satu item membutuhkan alterasi/potong panjang, pastikan Anda juga mencentang kotak alterasi dan mengisi nomor ID Form Alter pada baris tersebut.',

    keywords: ['split', 'fulfil', 'marketplace', 'store', '2 pcs', 'produk sama', 'beda toko', 'campur', 'pisah', 'pecah', 'baris', 'cabang'],
    view_count: 165
  },

  {
    id: 'faq-resi-courier-input',
    category: 'resi_tracking',
    question: 'Siapa yang menginput nomor resi kurir dan bagaimana cara update resi pengiriman ke customer?',
    answer: 'Nomor resi kurir pengiriman ke customer dikelola sepenuhnya oleh Admin Gudang setelah proses packing fisik selesai. Tim Store tidak perlu menginput nomor resi customer.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang bertugas menginput nomor resi ekspedisi setelah seluruh barang pesanan terkumpul, melewati Scan Packing Universal (otomatis berpindah ke tab "Menunggu Pickup/Drop"), dan ditempel label pengiriman. WMS menyediakan dua metode input resi: Satuan dan Massal (Bulk Update Resi via scan barcode).',
    action_steps_admin: [
      { step: 1, title: 'Selesaikan Scan Packing -> Menunggu Pickup/Drop', desc: 'Setelah pesanan Manual/Alter selesai di-scan di Scan Packing Universal dengan status Sesuai, pesanan otomatis masuk ke tab "Menunggu Pickup/Drop" di Rekap Manual Shipment.' },
      { step: 2, title: 'Input Satuan atau Massal (Bulk Update Resi)', desc: 'Pada tab "Menunggu Pickup/Drop", klik tombol "Input Resi" pada baris pesanan (atau klik "Input Resi Massal" di toolbar), lalu scan/ketik nomor resi kurir dan Simpan.' },
      { step: 3, title: 'Perubahan Status Otomatis ke Selesai / Dikirim', desc: 'Pesanan dengan jasa kirim ekspedisi wajib memiliki No. Resi untuk masuk tahap "Selesai". Selama resi belum diinput, pesanan yang sudah dipacking tetap berada di tahap "Menunggu Pickup/Drop".' }
    ],
    button_badges_admin: [
      { label: 'Menunggu Pickup/Drop', color: 'amber', icon: 'PackageCheck' },
      { label: 'Input Resi (Satuan)', color: 'blue', icon: 'Truck' },
      { label: 'Input Resi Massal', color: 'indigo', icon: 'Sparkles' }
    ],
    admin_notes: '💡 Selama No. Resi belum diisi (atau Jadwal Kirim Store belum diatur untuk opsi drop store), pesanan yang sudah di-packing akan tertahan rapi di tab "Menunggu Pickup/Drop". Begitu resi tersimpan, status pesanan otomatis masuk Selesai/Dikirim dan item fulfillment Store otomatis tercatat Sudah Terima.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Tim Store TIDAK PERLU menginput nomor resi kurir pengiriman ke customer. Saat mendaftarkan pesanan manual, staf toko cukup memilih jenis kurir yang diminta customer (misal: JNE REG, J&T, SiCepat). Setelah selesai dipacking di Gudang Pusat, status pesanan akan otomatis menampilkan "Menunggu Pickup/Drop" hingga resi diisi Admin Gudang.',
    action_steps_store: [
      { step: 1, title: 'Isi PIC Store & Pilih Jasa Kirim', desc: 'Saat membuat pesanan manual, kolom Store Pengirim sudah terkunci sesuai cabang toko Anda. Pada kolom "PIC Store", wajib ketik manual nama PIC yang menginput (bukan nama toko), lalu pilih Jasa Kirim customer.' },
      { step: 2, title: 'Pantau Status di Rekap Toko', desc: 'Buka tab Manual Shipment toko Anda. Pesanan yang sedang disiapkan berstatus "Diproses", lalu otomatis berubah menjadi "Menunggu Pickup/Drop" setelah selesai dipacking oleh Gudang Pusat.' },
      { step: 3, title: 'Dapatkan Resi Otomatis', desc: 'Setelah Gudang Pusat menyerahkan paket ke kurir dan mengisi resi, status pesanan otomatis berganti menjadi "Dikirim" (tab Selesai) dan nomor resi kurir akan tampil di layar Anda untuk dibagikan ke customer.' }
    ],
    button_badges_store: [
      { label: 'Menunggu Pickup/Drop (View Only)', color: 'amber', icon: 'Clock' },
      { label: 'Pilih Jasa Kirim Customer', color: 'emerald', icon: 'Truck' },
      { label: 'Pantau Status Pesanan', color: 'slate', icon: 'Clock' }
    ],
    store_notes: 'ℹ️ Jika status pesanan sudah "Menunggu Pickup/Drop", artinya paket sudah selesai dipacking di Gudang Pusat dan sedang menunggu penjemputan kurir / jadwal drop store.',

    keywords: ['resi', 'no resi', 'kurir', 'jne', 'jnt', 'sicepat', 'gosend', 'ekspedisi', 'tracking', 'lacak', 'admin resi', 'bulk resi', 'menunggu pickup', 'pickup', 'drop', 'packing'],
    view_count: 112
  },

  {
    id: 'faq-send-store-to-wh',
    category: 'multi_store',
    question: 'Kapan Store harus mengirimkan barang fisik ke Gudang Pusat dan bagaimana alurnya?',
    answer: 'Pengiriman barang fisik dari Toko ke Gudang dilakukan jika toko menjadi penyedia barang untuk pesanan multi-store atau pakaian membutuhkan alterasi/repair di gudang. Saat barang tiba di Gudang, Admin mengklik "Tandai Terima" pada item tersebut (atau otomatis berubah menjadi "Sudah Terima" saat pesanan terkirim).',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang TIDAK menggunakan tombol "Kirim ke Gudang" (tombol tersebut khusus tampilan Store). Pada pesanan yang memiliki item fulfillment Store namun barang fisiknya belum tiba di Gudang, Admin melihat tombol "Reminder Store" untuk mengirim chat pengingat langsung ke grup Live Chat Store terkait (lengkap dengan tombol interaktif "Konfirmasi Sudah Kirim" bagi Store) serta tombol "Terima" / "Tandai Terima" untuk mencatat fisik barang saat tiba di Gudang. Apabila pesanan langsung diinput resi / berstatus "Dikirim", seluruh item Store otomatis tercatat "Sudah Terima".',
    action_steps_admin: [
      { step: 1, title: 'Pantau Item Fulfillment Store', desc: 'Lihat pesanan dengan item yang berasal dari cabang (misal Gading Serpong Tangerang, Central Park Jakarta) pada Rekap Pesanan.' },
      { step: 2, title: 'Klik [Reminder Store] Jika Barang Belum Dikirim', desc: 'Jika Store belum juga mengirim barang, klik tombol "Reminder Store" (atau lewat Menu Aksi ⋯ / Detail Pesanan). Sistem otomatis mengirim pesan pengingat ke grup Live Chat Store terkait lengkap dengan tombol "Konfirmasi Sudah Kirim".' },
      { step: 3, title: 'Klik [Terima] / [Terima WH] Saat Barang Tiba', desc: 'Saat fisik pakaian & Struk SJ tiba di Gudang, klik tombol "Terima" / "Terima Barang" untuk menandai seluruh item Store sudah diterima di Gudang.' },
      { step: 4, title: 'Otomatis "Sudah Terima" Saat Terkirim', desc: 'Saat resi pengiriman ke customer diinput (status Dikirim/Selesai), seluruh item fulfillment Store pada pesanan tersebut otomatis tercatat "Sudah Terima".' }
    ],
    button_badges_admin: [
      { label: 'Reminder Store', color: 'indigo', icon: 'BellRing' },
      { label: 'Terima WH', color: 'blue', icon: 'PackageCheck' },
      { label: 'Sudah Terima', color: 'emerald', icon: 'CheckCircle2' }
    ],
    admin_notes: 'ℹ️ Tombol "Kirim ke Gudang" disembunyikan dari tampilan Admin agar alur peran tetap bersih. Gunakan "Reminder Store" untuk menagih pengiriman lewat Live Chat dan "Terima" untuk konfirmasi penerimaan fisik di gudang.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Store WAJIB mengirimkan fisik pakaian ke Gudang Pusat jika toko Anda ditunjuk sebagai penyedia barang (Fulfillment Store), atau pakaian customer butuh alterasi oleh penjahit gudang. Anda bisa mengonfirmasi pengiriman melalui tombol "Kirim ke Gudang" di Rekap Pesanan ATAU langsung mengklik tombol "Konfirmasi Sudah Kirim" pada kartu reminder dari Admin di Live Chat tanpa perlu membuka halaman Pesanan.',
    action_steps_store: [
      { step: 1, title: 'Cek Rekap Pesanan atau Live Chat', desc: 'Buka Pesanan Saya ➔ Manual Shipment (Rekap Pesanan), atau buka pesan Reminder dari Admin di grup Live Chat [MS & Alter] toko Anda.' },
      { step: 2, title: 'Konfirmasi Kirim via Rekap atau Langsung di Live Chat', desc: 'Di Rekap Pesanan klik [Kirim ke Gudang] (+ cetak SJ Struk Rangkap 2), atau cukup klik tombol [Konfirmasi Sudah Kirim] langsung di dalam bubble Live Chat lalu pilih kurir & (opsional) nomor resi.' },
      { step: 3, title: 'Pantau Status "Sudah Terima"', desc: 'Setelah barang tiba dan diverifikasi Admin Gudang, status pesanan otomatis berubah menjadi "Diterima WH" / "Sudah Terima".' }
    ],
    button_badges_store: [
      { label: 'Kirim ke Gudang', color: 'indigo', icon: 'Truck' },
      { label: 'Konfirmasi Sudah Kirim (Live Chat)', color: 'emerald', icon: 'CheckCircle2' },
      { label: 'SJ Struk', color: 'amber', icon: 'Printer' }
    ],
    store_notes: '⚠️ Tetap sertakan Surat Jalan Struk fisik pada paket, dan manfaatkan tombol "Konfirmasi Sudah Kirim" di Live Chat saat menerima reminder dari Admin agar status langsung tersinkron ke Gudang.',

    keywords: ['kirim ke gudang', 'tandai terima', 'sudah terima', 'reminder store', 'konfirmasi sudah kirim', 'live chat', 'surat jalan struk', 'antar fisik', 'multi store', 'kurir internal', 'ekspedisi', 'packing', 'cabang ke gudang'],
    view_count: 98
  },

  {
    id: 'faq-pic-store-target-selesai-alter',
    category: 'alteration_repair',
    question: 'Kenapa kolom PIC Store / SA kosong dan berapa estimasi target selesai alterasi/repair?',
    answer: 'Kolom PIC Store / SA sengaja dikosongkan agar staf penginput wajib menuliskan nama aslinya sendiri demi akuntabilitas komunikasi. Target tanggal selesai pengerjaan otomatis diatur sistem ke +14 hari sejak tanggal pendaftaran.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang dan Penjahit membutuhkan nama asli PIC Store yang mengajukan alterasi/repair (bukan nama toko) agar jika terdapat kendala benang, kain, atau klarifikasi potongan, tim gudang dapat langsung menghubungi SA penanggung jawab melalui nomor WA yang dicantumkan. Target SLA standar pengerjaan gudang adalah 14 hari kerja sejak tiket didaftarkan.',
    action_steps_admin: [
      { step: 1, title: 'Buka Tiket Alteration & Repair', desc: 'Periksa kartu tiket di Tab Alteration & Repair. Lihat kolom PIC Store / SA.' },
      { step: 2, title: 'Lihat PIC & No. WA', desc: 'Identitas nama staf SA dan nomor WA PIC tertera langsung pada rincian tiket.' },
      { step: 3, title: 'Pantau Target Tanggal Selesai', desc: 'Gudang memprioritaskan pengerjaan sesuai target tanggal selesai (+14 hari dari submit).' }
    ],
    button_badges_admin: [
      { label: 'PIC Store & Kontak WA', color: 'blue', icon: 'User' },
      { label: 'Target: +14 Hari Submit', color: 'emerald', icon: 'Calendar' }
    ],
    admin_notes: 'ℹ️ Jika butuh klarifikasi pengerjaan, gunakan nomor WA PIC Store yang tertera di tiket alterasi.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Kolom PIC Store / SA sengaja TIDAK diisi otomatis dengan nama toko agar Anda wajib mengetikkan nama asli Anda (nama staf / SA yang sedang menginput). Hal ini memastikan penjahit gudang tahu persis siapa yang harus dihubungi. Untuk estimasi waktu, sistem secara otomatis menetapkan Target Tanggal Selesai ke +14 hari (2 minggu) dari tanggal pendaftaran.',
    action_steps_store: [
      { step: 1, title: 'Ketik Nama Asli di Kolom PIC Store / SA', desc: 'Masukkan nama panggilan / lengkap Anda (contoh: "Siti - SA Shift Pagi") dan nomor WhatsApp aktif Anda.' },
      { step: 2, title: 'Cek Target Tanggal Selesai', desc: 'Sistem otomatis mengisi tanggal selesai ke +14 hari dari hari ini. Anda bisa menyesuaikan jika ada permintaan khusus.' },
      { step: 3, title: 'Submit Pendaftaran Tiket', desc: 'Klik Simpan & Daftarkan Tiket. Bukti pendaftaran beserta estimasi selesai akan otomatis terbit.' }
    ],
    button_badges_store: [
      { label: 'PIC Store / SA * (Wajib Isi)', color: 'rose', icon: 'UserCheck' },
      { label: 'Target Otomatis +14 Hari', color: 'emerald', icon: 'Clock' }
    ],
    store_notes: '💡 Jangan isi nama toko di kolom PIC; ketik nama pribadi Anda agar komunikasi antar store dan penjahit gudang lancar.',

    keywords: ['pic store', 'sa', 'nama pic', 'nama sa', 'target selesai', '14 hari', '+14 hari', 'estimasi', 'alter', 'repair', 'sla', 'tenggat'],
    view_count: 142
  },

  {
    id: 'faq-default-no-wa-store-pic',
    category: 'manual_shipment',
    question: 'Dari mana notifikasi pesanan Store & Gudang dikirim dan bagaimana peran Grup Live Chat WMS vs No. HP Store?',
    answer: 'Seluruh update koordinasi Manual Shipment dan Alteration antara Store, Admin Warehouse, dan Warehouse kini dikirim otomatis ke Grup Live Chat WMS khusus masing-masing Store (@warehouse, @chocoadm, dan akun Store terkait). Nomor HP di Master Store & Outlet tetap terisi otomatis untuk lampiran email resmi dan kebutuhan darurat.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Saat Store mensubmit pesanan Manual Shipment atau Alter, sistem otomatis membentuk dan mengirim update ke grup Live Chat WMS bertipe Order Store (anggotanya khusus @warehouse, @chocoadm, dan 1 akun Store terkait). Seluruh pembaruan berikutnya (edit pesanan, pembatalan, input resi, SJ Marketplace, sold out, hingga progress alterasi) otomatis tercatat di grup Live Chat tersebut tanpa melalui WA Fonnte. Nomor HP resmi Store dari Pengaturan ➔ Store & Outlet tetap berguna untuk referensi kontak pada form dan template cetak.',
    action_steps_admin: [
      { step: 1, title: 'Cek Menu Live Chat WMS', desc: 'Buka menu Live Chat untuk melihat seluruh Grup Order Store (ditandai badge "Order") yang otomatis terbentuk saat Store submit pesanan.' },
      { step: 2, title: 'Pantau & Balas Langsung di Grup Store', desc: 'Semua update pesanan masuk sebagai pesan audit otomatis. Admin WH & Warehouse dapat langsung berdiskusi dengan Store di grup yang sama.' },
      { step: 3, title: 'Kelola Kontak Master (Opsional)', desc: 'Nomor kontak di Pengaturan ➔ Store & Outlet tetap terisi otomatis di form sebagai referensi kontak PIC Store.' }
    ],
    button_badges_admin: [
      { label: 'Grup Order Store (Live Chat)', color: 'indigo', icon: 'MessageSquare' },
      { label: 'Store & Outlet', color: 'blue', icon: 'Store' }
    ],
    admin_notes: 'ℹ️ WA Fonnte di modul Manual Shipment kini hanya digunakan khusus untuk fitur bantu "Picking WA Grup" bagi item fulfillment Marketplace / Gudang.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Nomor HP Store di form akan terisi otomatis dari master kontak toko Anda untuk keperluan identitas PIC dan surat jalan. Namun seluruh notifikasi status pesanan, pembaruan resi, pembatalan, atau kendala barang kosong kini langsung masuk ke Grup Live Chat WMS toko Anda bersama Warehouse & Admin WH.',
    action_steps_store: [
      { step: 1, title: 'Buka Form Pesanan / Alterasi', desc: 'Nama Store Anda dan kontak default terisi otomatis; ketik nama asli Anda di kolom PIC Store / SA.' },
      { step: 2, title: 'Submit Pesanan', desc: 'Setelah submit berhasil, sistem otomatis membuat/mengirim ringkasan pesanan ke Grup Live Chat WMS toko Anda.' },
      { step: 3, title: 'Pantau Update di Live Chat WMS', desc: 'Cek widget atau halaman Live Chat WMS untuk melihat update resi, SJ DealPOS, atau pesan langsung dari tim gudang.' }
    ],
    button_badges_store: [
      { label: 'Grup Live Chat Store', color: 'indigo', icon: 'MessageSquare' },
      { label: 'PIC Store * (Wajib Isi Nama)', color: 'rose', icon: 'User' }
    ],
    store_notes: '💡 Tim Store hanya dapat melihat grup order miliknya sendiri (tidak tercampur dengan grup Store lain).',

    keywords: ['live chat', 'grup chat', 'no wa store', 'no hp store', 'pic store', 'kontak toko', 'notifikasi otomatis', 'store outlet'],
    view_count: 85
  },

  {
    id: 'faq-notif-wa-store-penyedia-otomatis',
    category: 'manual_shipment',
    question: 'Apakah Store Penyedia Barang otomatis menerima notifikasi saat pesanan antar-toko (Inter-Store) disubmit, dan apakah masuk grup yang sama?',
    answer: 'Ya, Store Penyedia otomatis menerima notifikasi di Grup Live Chat WMS miliknya sendiri secara terpisah (terisolasi dari grup Store Pemohon) sehingga data dan riwayat chat antar-toko tetap privat.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Ketika Store A mensubmit pesanan dengan produk yang diambil dari Store B (Inter-Store Fulfillment), sistem mengirimkan konfirmasi pesanan lengkap ke Grup Live Chat Store A, dan secara terpisah mengirimkan instruksi pengiriman khusus item Store B ke Grup Live Chat Store B (@warehouse + @chocoadm + Store B). Store B TIDAK dimasukkan ke grup Store A. Saat gudang menerima barang dari Store B atau terjadi pembatalan, progres otomatis dikirim ke grup Store B dan dimirroring ke grup Store A. Admin juga memiliki tombol "Notif Live Chat Store" di kartu rekap untuk mengirim pengingat manual.',
    action_steps_admin: [
      { step: 1, title: 'Isolasi Grup Otomatis Saat Submit', desc: 'Sistem memisahkan item per toko: grup Store Pemohon mendapat ringkasan penuh, grup Store Penyedia hanya mendapat daftar item miliknya + instruksi cetak SJ Struk.' },
      { step: 2, title: 'Mirroring Progres Otomatis', desc: 'Saat Store Penyedia klik Dikirim ke WH atau Admin klik Tandai Terima, update otomatis muncul di grup Store Pemohon juga.' },
      { step: 3, title: 'Tombol Notif Live Chat Store (Opsional)', desc: 'Admin dapat menekan tombol "Notif Live Chat Store" di kartu rekap jika ingin mengirim pengingat ulang ke grup Store penyedia.' }
    ],
    button_badges_admin: [
      { label: 'Auto-Notify Live Chat', color: 'indigo', icon: 'Send' },
      { label: 'Notif Live Chat Store', color: 'blue', icon: 'MessageCircle' }
    ],
    admin_notes: 'ℹ️ Pesan otomatis ke Store Penyedia memuat rincian SKU, nama produk, size, qty, dan instruksi pencetakan Surat Jalan Rangkap 2.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Jika Anda membuat pesanan dan memilih barang dari toko cabang lain, Anda tidak perlu menghubungi toko penyedia secara terpisah. Sistem WMS otomatis mengirimkan permintaan kirim barang ke Grup Live Chat WMS milik toko penyedia, dan Anda akan menerima update progresnya secara otomatis di grup Live Chat toko Anda.',
    action_steps_store: [
      { step: 1, title: 'Pilih Fulfillment Store pada Produk', desc: 'Di form pesanan manual, tentukan toko cabang yang menyediakan stok produk.' },
      { step: 2, title: 'Submit Pesanan', desc: 'Klik Simpan Pesanan. Sistem mengirim rincian ke grup Live Chat Anda dan permintaan penarikan ke grup Live Chat toko penyedia secara terpisah.' },
      { step: 3, title: 'Pantau Mirroring Progres di Live Chat', desc: 'Saat barang dari toko penyedia dikirim atau tiba di gudang pusat, info progresnya otomatis muncul di grup Live Chat toko Anda.' }
    ],
    button_badges_store: [
      { label: 'Kirim Otomatis ke Live Chat', color: 'indigo', icon: 'CheckCircle2' },
      { label: 'Fulfillment Antar-Store', color: 'blue', icon: 'Truck' }
    ],
    store_notes: '💡 Pastikan toko tujuan fulfillment dipilih dengan benar agar notifikasi penarikan terkirim ke grup cabang yang tepat.',

    keywords: ['notif store penyedia', 'inter store fulfillment', 'tarik barang cabang', 'live chat wms', 'surat jalan struk', 'kirim ke gudang', 'notifikasi otomatis'],
    view_count: 92
  },

  {
    id: 'faq-id-form-alter-manual',
    category: 'alteration_repair',
    question: 'No. ID Form Alter diisi apa dan oleh siapa? Apakah boleh dikosongkan?',
    answer: 'No. ID Form Alter mengacu pada nomor pendaftaran formulir fisik alter/reparasi. Wajib diisi oleh tim Store untuk setiap pakaian yang butuh permak/reparasi.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Penjahit dan Admin Gudang menggunakan No. ID Form Alter sebagai nomor SPK kerja utama di Tab Alteration & Repair. Nomor ini memastikan fisik pakaian yang tiba dari cabang dapat langsung dicocokkan dengan instruksi permak (panjang potong, lebar pinggang) dan foto instruksi tanpa risiko tertukar.',
    action_steps_admin: [
      { step: 1, title: 'Buka Tab Alteration & Repair', desc: 'Masuk ke menu Pesanan Saya ➔ Tab "Alteration & Repair".' },
      { step: 2, title: 'Cari Berdasarkan ID Form Alter', desc: 'Gunakan nomor ID Form Alter toko untuk membuka rincian instruksi jahitan dan foto pakaian.' },
      { step: 3, title: 'Update Tahapan Pengerjaan', desc: 'Perbarui status alur: "Diterima Gudang" ➔ "Dalam Pengerjaan" ➔ "Selesai QC".' }
    ],
    button_badges_admin: [
      { label: 'Cari ID Form Alter', color: 'purple', icon: 'Search' },
      { label: 'Status: Pengerjaan & QC', color: 'amber', icon: 'Scissors' }
    ],
    admin_notes: 'ℹ️ Jika nomor ID Form Alter terduplikasi atau tidak terbaca di fisik struk, Admin dapat menghubungi PIC store yang tertera di kartu order.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'No. ID Form Alter WAJIB diisi manual oleh tim Store untuk setiap produk yang butuh alterasi, baik barang berasal dari Store maupun dari Marketplace. Nomor ini mengacu pada nomor fisik formulir alter di toko Anda (misal: ALT-CP-2610-001). Tidak boleh dikosongkan agar penjahit gudang memiliki nomor acuan yang sah.',
    action_steps_store: [
      { step: 1, title: 'Centang Opsi Alteration', desc: 'Pada baris produk, centang kotak "Butuh Alteration / Permak Pakaian".' },
      { step: 2, title: 'Ketik No. ID Form Alter Manual', desc: 'Ketik nomor ID Form Alter sesuai nomor fisik pendaftaran di outlet toko Anda.' },
      { step: 3, title: 'Lengkapi Instruksi & Foto Pakaian', desc: 'Tuliskan detail pengerjaan (contoh: "Potong panjang 4 cm rapi") dan unggah foto pakaian jika ada instruksi khusus.' }
    ],
    button_badges_store: [
      { label: 'Butuh Alteration / Permak', color: 'rose', icon: 'Scissors' },
      { label: 'No. ID Form Alter Store *', color: 'purple', icon: 'FileText' }
    ],
    store_notes: '⚠️ Sistem akan memblokir pendaftaran jika kotak alter dicentang namun kolom No. ID Form Alter dibiarkan kosong.',

    keywords: ['alter', 'alteration', 'id form alter', 'no id', 'manual', 'store', 'wajib', 'kosong', 'spk', 'penjahit', 'potong', 'permak'],
    view_count: 135
  },

  {
    id: 'faq-no-sj-dealpos',
    category: 'stok_dealpos',
    question: 'Apa perbedaan No. Transaksi DealPOS (Store) dengan No. SJ Delivery DealPOS (MKT ➔ Store)?',
    answer: 'No. Transaksi DealPOS adalah nomor struk/invoice penjualan kasir yang wajib diisi oleh Store saat membuat pesanan. Sedangkan No. SJ Delivery DealPOS (MKT ➔ Store) adalah nomor Surat Jalan transfer stok dari Marketplace ke Store yang hanya bisa diisi/diubah oleh Admin WH (Store hanya bisa melihat/view).',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang (WH) memegang akses penuh untuk mengisi dan mengubah No. SJ Delivery DealPOS (MKT ➔ Store) pada item dengan fulfillment "Marketplace" (atau Stok Gudang), baik satuan per pesanan maupun secara massal sekaligus lewat tombol "SJ Massal" di toolbar Rekap Pesanan. Nomor ini terpisah dari No. Transaksi Kasir DealPOS yang diinput oleh Store.',
    action_steps_admin: [
      { step: 1, title: 'Cek Daftar Produk Marketplace di "SJ Massal"', desc: 'Klik tombol "SJ Massal" di toolbar Rekap Pesanan untuk melihat daftar pesanan & rincian produk fulfillment Marketplace yang belum memiliki No. SJ (bisa difilter per Store dan disalin ke clipboard sebagai acuan buat Transfer Order di DealPOS).' },
      { step: 2, title: 'Input SJ Satuan atau Massal (Tabel / CSV)', desc: 'Isi No. SJ langsung pada baris tabel, centang beberapa pesanan untuk menerapkan 1 No. SJ sekaligus ke Store yang sama, tempel berurutan, atau unggah lewat tab Import CSV & Template. Untuk edit satuan, klik "+ Input SJ DealPOS" / "Edit SJ DealPOS" pada baris pesanan.' },
      { step: 3, title: 'Simpan & Notifikasi Otomatis ke Store', desc: 'Klik Simpan. Sistem otomatis memvalidasi agar No. SJ tidak sama dengan No. Transaksi kasir Store, memperbarui status SJ Lengkap, dan mengirim ringkasan notifikasi ke grup Live Chat masing-masing Store.' }
    ],
    button_badges_admin: [
      { label: 'SJ Massal', color: 'indigo', icon: 'FileText' },
      { label: '+ Input SJ DealPOS', color: 'indigo', icon: 'FileText' },
      { label: 'Edit SJ DealPOS', color: 'indigo', icon: 'FileText' }
    ],
    admin_notes: 'ℹ️ Hanya akun Admin WH / Superadmin yang dapat melihat tombol SJ Massal dan Input/Edit SJ DealPOS. Akun Store hanya dapat melihat (view-only) nomor SJ yang sudah diinput Admin WH.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Saat membuat pesanan, Tim Store WAJIB mengisi "No. Transaksi DealPOS" (nomor struk penjualan kasir toko). Adapun "No. SJ Delivery DealPOS (MKT ➔ Store)" pada produk fulfillment Marketplace dibuat dan diinput oleh Admin WH — Tim Store hanya perlu memantau (view) nomor SJ tersebut di kartu pesanan.',
    action_steps_store: [
      { step: 1, title: 'Isi No. Transaksi DealPOS (Struk Kasir)', desc: 'Pada bagian Data Pengirim (Store), masukkan nomor struk transaksi penjualan DealPOS toko Anda (wajib diisi).' },
      { step: 2, title: 'Pantau Status SJ Delivery (MKT ➔ Store)', desc: 'Untuk produk yang diambil dari stok Marketplace, status awal akan tertulis "Menunggu No. SJ DealPOS".' },
      { step: 3, title: 'Lihat & Salin SJ Setelah Diinput Admin WH', desc: 'Setelah Admin WH memproses transfer stok, nomor SJ Delivery akan tampil pada kotak Produk dari Marketplace dan dapat Anda lihat/salin.' }
    ],
    button_badges_store: [
      { label: 'Menunggu No. SJ DealPOS (View Only)', color: 'amber', icon: 'Clock' }
    ],
    store_notes: '💡 Store tidak perlu dan tidak dapat mengedit No. SJ Delivery (MKT ➔ Store) karena dokumen transfer tersebut diterbitkan oleh Admin WH.',

    keywords: ['dealpos', 'no sj', 'sj massal', 'surat jalan', 'transaksi dealpos', 'marketplace', 'alokasi', 'pos', 'kasir', 'view only', 'import csv'],
    view_count: 88
  },

  {
    id: 'faq-search-product-not-found',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Kenapa nama atau SKU produk tidak muncul saat diketik di kolom item pesanan / alterasi?',
    answer: 'Input pesanan Manual Shipment dan Alteration membutuhkan seluruh daftar produk master lengkap (nama dan SKU). Lokasi rak fisik dan stok gudang tidak ditampilkan saat input pesanan karena baru diperlukan nanti pada tahap Picking List oleh tim gudang.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang bertugas memastikan master produk lengkap di database. Input item pesanan oleh Store difokuskan pada identitas produk (nama, SKU, size). Informasi lokasi rak gudang dan stok fisik sengaja tidak dimunculkan di form pesanan Store agar proses entri cepat dan bersih, karena alokasi lokasi rak fisik diatur terpisah pada antrean Tugas Picking Gudang. Jika ada artikel baru diunggah di master, klik tombol "Sinkronkan" untuk memuat daftar produk terbaru.',
    action_steps_admin: [
      { step: 1, title: 'Ketik Minimal 2 Huruf', desc: 'Ketik minimal 2 karakter pada kolom pencarian (misal: "MAXTON" atau SKU "F26..."). Sistem akan mencari dari seluruh daftar produk master.' },
      { step: 2, title: 'Pilih Produk dari Daftar', desc: 'Pilih artikel sesuai nama dan ukuran. Informasi rak fisik akan otomatis ditentukan saat diteruskan ke Tugas Picking.' },
      { step: 3, title: 'Klik Tombol [Sinkronkan]', desc: 'Jika ada produk baru ditambahkan di master katalog, klik tombol "Sinkronkan" di samping header Item Pesanan untuk memperbarui daftar produk.' }
    ],
    button_badges_admin: [
      { label: 'Sinkronkan Katalog', color: 'indigo', icon: 'RefreshCw' }
    ],
    admin_notes: 'ℹ️ Seluruh produk master otomatis dapat dicari saat input pesanan. Penentuan lokasi rak fisik dilakukan pada tahap Picking List.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Untuk Tim Store, Anda hanya perlu memilih nama pakaian dan ukuran yang dipesan customer. Anda tidak perlu mengetahui lokasi rak gudang tempat barang disimpan, karena pencarian rak fisik akan diatur oleh tim picker gudang di Tugas Picking. Jika nama barang belum muncul, pastikan mengetik minimal 2 huruf atau klik tombol "Sinkronkan".',
    action_steps_store: [
      { step: 1, title: 'Ketik Nama Produk / SKU', desc: 'Ketik nama baju (misal "MAXTON" atau "DARLENE") di kolom scan/cari. Sistem akan menampilkan daftar produk yang cocok.' },
      { step: 2, title: 'Klik Tombol [Sinkronkan] Jika Belum Muncul', desc: 'Jika produk baru rilis dan belum muncul di browser Anda, klik tombol "Sinkronkan" di samping header Item Pesanan untuk mengunduh daftar produk terbaru.' },
      { step: 3, title: 'Khusus Alteration (Koleksi Lama)', desc: 'Jika pakaian yang di-alter merupakan koleksi lama yang tidak terdaftar di katalog, klik tombol "Produk Seri Lama / Non-Katalog" untuk mengisi deskripsi manual.' }
    ],
    button_badges_store: [
      { label: 'Sinkronkan (Katalog)', color: 'blue', icon: 'RefreshCw' },
      { label: 'Produk Seri Lama', color: 'amber', icon: 'HelpCircle' }
    ],
    store_notes: '💡 Tips Store: Anda cukup fokus memilih nama produk & SKU yang benar. Tim gudang yang akan mencari lokasi raknya saat proses picking.',

    keywords: ['tidak muncul', 'produk tidak ada', 'cari produk', 'sku hilang', 'maxton', 'darlene', 'katalog kosong', 'dropsearch', 'sinkronkan', 'katalog', 'live'],
    view_count: 210
  },

  {
    id: 'faq-ig-live-workflow',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Bagaimana alur kerja penanganan pesanan IG Live (Sinkronisasi GSheet, Picking List, Cetak Label A6, dan Resi)?',
    answer: 'Modul IG Live menghubungkan Google Sheets rekapan live dengan operasional WMS gudang secara 2-arah: data pesanan ditarik otomatis, digabungkan per Order ID, dicetak lembar picking & label thermal A6, dan resi kurir otomatis tersinkron balik ke Google Sheet.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Admin Gudang mengelola antrean pesanan dari sesi Instagram Live di menu Pesanan Saya ➔ Tab "IG Live". Seluruh pesanan disinkronkan dari Google Sheet (tab "Pesanan LIVE") melalui integrasi Web App Google Apps Script. Saat pesanan masuk, Admin dapat mengelompokkan barang ke Lembar Picking Massal (Wave Picking terurut rak A001-A100), mencetak Label Thermal A6 (lengkap QR Code & detail item), dan menginput nomor resi (satuan atau massal barcode). Setiap nomor resi dan status yang diperbarui di WMS otomatis tersinkron balik ke kolom P (Resi) dan kolom N (Status) pada Google Spreadsheet.',
    action_steps_admin: [
      { step: 1, title: 'Buka Tab IG Live & Sinkronkan', desc: 'Buka menu Pesanan Saya ➔ Tab "IG Live". Klik tombol "Sinkronkan GAS" di kanan atas untuk memuat pesanan terbaru dari sheet Pesanan LIVE.' },
      { step: 2, title: 'Cetak Picking List Massal', desc: 'Buka subtab "Picking & Packing" lalu klik "Cetak Picking List". Sistem otomatis mengurutkan barang berdasarkan prioritas rak fisik gudang.' },
      { step: 3, title: 'Klik [Selesaikan Picking]', desc: 'Setelah barang diambil dari rak fisik, klik "Selesaikan Picking". Status pesanan akan otomatis berubah menjadi "Sedang Dipacking".' },
      { step: 4, title: 'Cetak Label Pengiriman A6', desc: 'Pilih pesanan yang siap dikirim, lalu klik "Cetak Label (A6)". Tempelkan label thermal 105x148mm ke paket customer.' },
      { step: 5, title: 'Input Resi (Satuan atau Massal)', desc: 'Scan atau ketik nomor resi kurir di kolom Resi atau via tombol "Update Resi Massal". Resi dan status "Dikirim" otomatis terkirim dan tercatat di Google Sheet.' }
    ],
    button_badges_admin: [
      { label: 'Sinkronkan GAS', color: 'pink', icon: 'RefreshCw' },
      { label: 'Cetak Picking List', color: 'indigo', icon: 'Printer' },
      { label: 'Cetak Label (A6)', color: 'blue', icon: 'Tag' },
      { label: 'Update Resi Massal', color: 'emerald', icon: 'FileSpreadsheet' }
    ],
    admin_notes: '🚀 Integrasi 2-arah: Nomor resi yang Anda input di WMS otomatis tersimpan di kolom P Google Sheets tanpa perlu admin mengetik manual lagi di sheet.',

    // PERSPEKTIF TIM STORE / OUTLET / HOST LIVE
    answer_store: 'Tim Host / Admin Live cukup fokus merekap pesanan customer di Google Sheets tab "TRANSAKSI". Sistem sinkronisasi otomatis akan mengunci Order ID permanen di tab "Pesanan LIVE" dan mengirimkannya ke layar tim Gudang untuk segera dipacking. Ketika paket telah selesai dipacking dan dikirim, nomor resi kurir akan otomatis muncul di kolom P spreadsheet Anda.',
    action_steps_store: [
      { step: 1, title: 'Input Data Sesi Live di GSheet', desc: 'Isi nama customer, nomor WhatsApp, alamat, kode barang, ukuran, dan harga di tab TRANSAKSI spreadsheet.' },
      { step: 2, title: 'Order ID Terkunci Otomatis', desc: 'Script otomatis membuat Order ID permanen (ORD-YYMMDD-XXX) sehingga multi-item dari customer yang sama otomatis tergabung.' },
      { step: 3, title: 'Pantau Status & Resi', desc: 'Ketika tim gudang mencetak label dan memasukkan nomor resi ekspedisi, kolom Status dan Resi di spreadsheet akan otomatis terisi secara real-time.' }
    ],
    button_badges_store: [
      { label: 'Sheet: Pesanan LIVE', color: 'indigo', icon: 'FileSpreadsheet' },
      { label: 'Auto-Update Resi', color: 'emerald', icon: 'CheckCircle2' }
    ],
    store_notes: '💡 Tim Live tidak perlu repot menanyakan nomor resi satu per satu ke gudang, karena nomor resi otomatis terisi di spreadsheet.',

    keywords: ['ig live', 'instagram live', 'order id', 'picking list ig live', 'label a6', 'thermal a6', 'sinkronkan gas', 'update resi', 'pesanan live'],
    view_count: 140
  },

  {
    id: 'faq-two-step-print-diproses',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Bagaimana aturan perpindahan dari "Baru" ke "Diproses", penanda Batch pesanan, serta auto-kirim 1x ke Tugas Picking saat Cetak Picking A4 pada Manual Shipment & Alter?',
    answer: 'Pada Manual Shipment & Alter berlaku prinsip 2-cetak klasik dengan penanda batch: pesanan di tab "Baru" berpindah otomatis ke tab "Diproses" setelah Admin mencetak KEDUANYA yaitu Picking List A4 DAN Label Paket A6, dengan tetap menggunakan Batch Pesanan (MS-YYMMDD-Bxx-...) & #No. Urut Harian (#1, #2, ...) sebagai penanda resmi. Saat Admin klik "Cetak Picking A4", item fulfillment Gudang/Marketplace otomatis terkirim ke App Tugas Picking maksimal 1 kali per batch (dilindungi anti-kirim 2x apabila Admin mencetak ulang SJ batch tersebut).',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Sebagai Admin Gudang / Superadmin, Manual Shipment & Alter memakai prinsip lama 2-cetak dengan Batch sebagai penanda: (1) Pesanan baru dari form Manual Shipment maupun Alterasi tetap berada di tab "Baru" bersama estimasi #No. Urut Harian. (2) Klik "Cetak Picking A4" (atau tombol utama per baris) akan mengunci Batch Pesanan (MS-...) & #No. Urut Harian, mencetak Picking A4 ber-QR #OUT [invoice_picking] per batch, dan OTOMATIS mengirim item Gudang/Marketplace ke App Tugas Picking hanya 1 kali (cetak ulang SJ A4 / sebagian / klik ganda / lewat "Ceklis / Batch" dicegah mengirim 2x dan tidak akan menimpa progres picker). (3) Pesanan berpindah otomatis dari "Baru" ke "Diproses" setelah Picking List A4 DAN Label Paket A6 selesai dicetak.',
    action_steps_admin: [
      { step: 1, title: 'Cetak Picking A4 dari Tab "Baru" (Otomatis Buat Batch & Tugas Picking 1x)', desc: 'Centang pesanan di tab "Baru" lalu klik "Cetak Picking A4" (atau klik tombol aksi "Cetak Picking A4" pada baris pesanan). Sistem mengunci penanda Batch (MS-...) + #Urut Harian dan otomatis mengirim item Gudang ke App Tugas Picking sekali saja.' },
      { step: 2, title: 'Cetak Label A6 agar Otomatis Pindah ke "Diproses"', desc: 'Setelah Picking A4 dan Label A6 keduanya selesai dicetak, status pesanan otomatis berpindah ke tab "Diproses" dengan penanda Batch tetap terjaga pada dokumen A4 maupun A6.' },
      { step: 3, title: 'Cetak Ulang Aman Tanpa Kirim 2x ke Tugas Picking', desc: 'Jika Admin mencetak ulang SJ Picking A4, mencetak per-batch via "Cetak Ulang SJ Picking", atau membuka modal "Ceklis / Batch", sistem mengenali batch/invoice yang sudah ada sehingga Tugas Picking tidak dibuat ganda dan progres scan tidak ter-reset.' },
      { step: 4, title: 'Opsional: Modal "Ceklis / Batch" & Pengiriman WA', desc: 'Gunakan tombol "Ceklis / Batch" bila ingin mencetak Lembar Ceklis Admin A4, mengirim salinan ke Grup WA Picking, atau memastikan pengiriman Tugas App dalam satu panel.' }
    ],
    button_badges_admin: [
      { label: 'Cetak Picking A4 (Auto Tugas App 1x)', color: 'indigo', icon: 'Printer' },
      { label: 'Label A6 (Selesaikan 2-Cetak)', color: 'slate', icon: 'Tag' },
      { label: 'Ceklis / Batch', color: 'slate', icon: 'Layers' },
      { label: 'Cetak Ulang SJ Picking (Anti-2x)', color: 'emerald', icon: 'QrCode' }
    ],
    admin_notes: '💡 Hanya item fulfillment Gudang / Marketplace yang otomatis masuk ke Tugas Picking saat Cetak Picking A4. Item dari Store tetap tampil di tabel & dokumen A4 sebagai panduan penerimaan barang toko di WH, dan tidak dibuatkan tugas picking gudang.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Tim Store dapat memantau penanda #No. Urut Harian (#1, #2, ...) serta kode Batch (MS-...) dan status pencetakan dokumen Gudang di Rekap Pesanan. Pesanan yang baru disubmit berada di tab "Baru" dan otomatis berpindah ke tab "Diproses" setelah Admin Gudang mencetak Picking List A4 dan Label Paket A6. Tim Store cukup mencetak "SJ Struk Rangkap 2" dan klik "Kirim ke Gudang" apabila mengirimkan fisik barang dari toko ke gudang.',
    action_steps_store: [
      { step: 1, title: 'Pantau #No. Urut, Penanda Batch & Status (View-Only)', desc: 'Pada tab Rekap Pesanan, Anda dapat melihat #No. Urut Harian, penanda Batch pesanan, status tahapan (Baru / Diproses / Selesai), serta progres penerimaan barang toko di Gudang.' },
      { step: 2, title: 'Otomatis Pindah ke Tab "Diproses" Setelah 2 Cetak Gudang', desc: 'Setelah Admin Gudang mencetak Picking A4 dan Label A6 untuk batch pesanan Anda, status pesanan otomatis berpindah ke tab "Diproses".' },
      { step: 3, title: 'Cetak SJ Struk & Konfirmasi Kirim ke Gudang (Khusus Barang Toko)', desc: 'Jika pesanan menggunakan stok fisik dari toko Anda, cetak "SJ Struk" untuk pengantaran ke gudang dan klik "Kirim ke Gudang" saat barang dikirim.' }
    ],
    button_badges_store: [
      { label: '#No. Urut & Batch (View Only)', color: 'indigo', icon: 'Hash' },
      { label: 'Diproses Setelah Picking + Label', color: 'blue', icon: 'Clock' },
      { label: 'SJ Struk (Khusus Store)', color: 'amber', icon: 'Printer' }
    ],
    store_notes: 'ℹ️ Pencetakan Picking A4, Label A6, dan pengiriman Tugas Picking ke tim gudang dikelola khusus oleh Admin Gudang. Tim Store cukup memantau progres dan mengirim fisik barang toko bila ada.',

    keywords: ['2 cetak', 'picking a4', 'label a6', 'batch pesanan', 'penanda batch', 'no urut', 'daily seq', 'ceklis batch', 'sj picking', 'qr out', 'tugas picking', 'anti double', 'cetak ulang sj', 'pesanan baru', 'sedang diproses'],
    view_count: 155
  },

  {
    id: 'faq-custom-sort-rekap-pesanan',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Bagaimana cara menggunakan tampilan Tabel 12-Kolom gaya Marketplace, Filter Opsi Pengiriman, dan menu Aksi di Rekap Manual Shipment & Alter?',
    answer: 'Rekap Manual Shipment kini menggunakan tata letak Tabel 12-Kolom dan panel Filter seragam dengan Marketplace Fulfilment (lengkap dengan pill Opsi Pengiriman: Semua, Instan, Same Day, JNE, Kirim Store, Lainnya, serta filter Store, Resi, SJ DealPOS, Tgl Proses, dan Batch). Di pojok kanan atas tersedia 2 opsi tampilan: "Tabel" (tabel 12-kolom per baris SKU di desktop & daftar ringkas pas layar di HP) dan "Kartu".',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Sebagai Admin Gudang / CS, tampilan Tabel Desktop menampilkan 12 kolom terstruktur ala Marketplace: (1) No & #Urut Harian sticky kiri, (2) No. Pesanan, Store & Batch, (3) Opsi Pengiriman, (4) Waktu & Target Alterasi, (5) Status, Live Picking, Resi & SJ DealPOS, (6) Nama Cust, (7) No HP, (8) SKU & status picking per item, (9) Nama Produk (Master Produk), badge Alterasi & tombol Sold Out, (10) Qty, (11) Lokasi Rak Gudang live atau status Terima WH Store, serta (12) Aksi (1 tombol utama kontekstual + menu "⋯"). Panel Filter mendukung filter cepat Opsi Pengiriman, Store, Resi, SJ DealPOS, Tgl Proses (#Urut), dan Batch.',
    action_steps_admin: [
      { step: 1, title: 'Pilih Tab Status (Baru / Diproses / Selesai / Batal / Semua)', desc: 'Gunakan 5 pill tab tahapan di bagian atas untuk memantau antrean pesanan baru maupun batch yang sedang diproses.' },
      { step: 2, title: 'Gunakan Panel Filter Gaya Marketplace', desc: 'Klik tombol "Filter" untuk menyaring berdasarkan pill Opsi Pengiriman (Instan / Same Day / JNE / Kirim Store / Lainnya), Store Pengirim, Status Resi, SJ DealPOS, Tgl Proses, Kode Batch, atau Status Stok.' },
      { step: 3, title: 'Pantau Lokasi Rak Live & Status Picking di Tabel 12-Kolom', desc: 'Setiap baris SKU menampilkan lokasi rak gudang live (mis. A001 [5]) atau tombol "Terima WH" untuk item Store, beserta badge progres Tugas Picking secara realtime.' },
      { step: 4, title: 'Gunakan Tombol Aksi Utama & Menu [⋯]', desc: 'Klik tombol aksi utama di kolom kanan (Reminder Store, Terima WH, Cetak Picking A4, Cetak Label A6, atau Input Resi), atau klik "⋯" untuk membuka seluruh opsi cetak dan pengelolaan.' }
    ],
    button_badges_admin: [
      { label: 'Tabel | Kartu', color: 'indigo', icon: 'Table' },
      { label: 'Filter (Kurir / Batch / Tgl Proses)', color: 'blue', icon: 'Filter' },
      { label: 'Aksi (⋯)', color: 'slate', icon: 'MoreHorizontal' },
      { label: 'Reset', color: 'rose', icon: 'RefreshCw' }
    ],
    admin_notes: '💡 Pesanan dengan lebih dari 2 SKU otomatis diringkas rapi dan dapat dibuka langsung di dalam tabel dengan klik tombol "+N produk lainnya".',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Tim Store dapat memilih tampilan "Kartu" (nyaman di HP) atau "Tabel" (tabel 12-kolom di komputer & daftar ringkas pas layar di HP tanpa geser kiri-kanan) di pojok kanan atas Rekap Pesanan. Gunakan tombol Filter untuk menyaring pesanan berdasarkan Opsi Pengiriman (Instan, Same Day, JNE, Kirim Store), status Resi, atau tanggal pesanan, serta ketuk tombol utama ("Kirim ke Gudang" / "WA Customer") atau tombol "Aksi (⋯)" untuk cetak SJ Struk, Chat Gudang, atau mengajukan pembatalan ke Admin.',
    action_steps_store: [
      { step: 1, title: 'Buka Tab Rekap Pesanan & Pilih Tab Status', desc: 'Masuk ke menu Pesanan Saya ➔ Store ➔ pilih tab status (Baru, Diproses, Selesai, Batal, atau Semua).' },
      { step: 2, title: 'Pilih Mode [Kartu] atau [Tabel]', desc: 'Gunakan tombol "Tabel | Kartu" di pojok kanan atas sesuai kenyamanan layar HP atau komputer Anda.' },
      { step: 3, title: 'Saring dengan Filter Opsi Pengiriman & Pencarian', desc: 'Buka panel "Filter" untuk menyaring cepat pesanan Instan, Same Day, JNE, atau Kirim Store, maupun mencari berdasarkan nama customer, SKU, dan nomor resi.' },
      { step: 4, title: 'Gunakan Tombol Utama & Menu [Aksi ⋯]', desc: 'Ketuk tombol aksi utama pada baris/kartu pesanan, atau ketuk ikon "⋯" untuk cetak SJ Struk, Chat Gudang, atau Ajukan Pembatalan ke Admin.' }
    ],
    button_badges_store: [
      { label: 'Tabel | Kartu', color: 'indigo', icon: 'LayoutGrid' },
      { label: 'Filter', color: 'blue', icon: 'Filter' },
      { label: 'Aksi (⋯)', color: 'slate', icon: 'MoreHorizontal' }
    ],
    store_notes: 'ℹ️ Di tampilan HP, mode Tabel tetap dirancang pas lebar layar tanpa geser samping — cukup ketuk baris pesanan untuk membuka detail lengkap.',

    keywords: ['sort', 'urutkan', 'sorting', 'terlama', 'terbaru', 'fifo', 'urut toko', 'per toko', 'urut customer', 'urut kurir', 'rekap pesanan', 'rekap retur', 'tabel', 'kartu', 'aksi', '12 kolom', 'filter kurir', 'batch'],
    view_count: 115
  },

  {
    id: 'faq-auto-picking-marketplace-submit',
    category: 'manual_shipment',
    is_pinned: true,
    question: 'Kapan item fulfillment Gudang/Marketplace pada Manual Shipment & Alter otomatis masuk ke Tugas Picking, dan bagaimana pencegahannya agar tidak terkirim 2x?',
    answer: 'Pada Manual Shipment & Request Alteration/Repair, pesanan yang baru disubmit masuk ke tab "Baru" terlebih dahulu dan item fulfillment Gudang/Marketplace otomatis terkirim ke menu Tugas Picking (kategori Manual shipment/alter) tepat saat Admin Gudang mengklik "Cetak Picking A4" (atau memproses Batch). Sistem mengunci Batch & invoice_picking per batch sehingga cetak ulang SJ A4 dijamin tidak pernah mengirim tugas 2x atau menimpa progres picker.',
    target_audience: 'all',

    // PERSPEKTIF ADMIN GUDANG
    answer_admin: 'Saat Admin Gudang mengklik "Cetak Picking A4" pada Manual Shipment / Alter, sistem melakukan 3 hal sekaligus secara aman: (1) Mengunci penanda Batch (MS-...) & #No. Urut Harian per kelompok kurir; (2) Menyaring hanya item fulfillment Marketplace/Gudang (item Store dikecualikan) beserta lokasi rak fisik prioritas terbaru dari Supabase lalu membuatkan 1 Tugas Picking di menu Tugas Picking ➔ kategori "Manual shipment/alter"; (3) Menjalankan penjagaan anti-duplikat (cek inflight + cek no_sj batch & invoice_picking eksisting) sehingga jika Admin mencetak ulang Picking A4 untuk batch yang sama atau klik via "Ceklis / Batch", tugas picking tidak dibuat 2x dan progres scan tidak terganggu. Jika pesanan aktif yang sudah punya tugas picking kemudian diedit, Sold Out, atau dibatalkan sebelum dipick (qty_picked = 0), sistem menyinkronkan tugas terkait secara otomatis.',
    action_steps_admin: [
      { step: 1, title: 'Cetak Picking A4 dari Tab "Baru"', desc: 'Submit pesanan baru masuk ke tab "Baru". Klik "Cetak Picking A4" untuk mengunci Batch & otomatis membuat Tugas Picking item Gudang/Marketplace di App.' },
      { step: 2, title: 'Kerjakan Antrean di Menu Tugas Picking', desc: 'Masuk ke menu Tugas Picking dan pilih filter kategori "Manual shipment/alter". Tugas tampil sesuai Batch SJ (MS-...) atau kode invoice_picking (WA...MNS...).' },
      { step: 3, title: 'Aman Saat Cetak Ulang / Edit / Batal', desc: 'Cetak ulang SJ A4 menggunakan invoice_picking batch yang sama (anti-kirim 2x). Perubahan item / Sold Out / Batal pada pesanan yang sudah masuk picking (selama qty_picked = 0) otomatis tersinkronisasi.' }
    ],
    button_badges_admin: [
      { label: 'Cetak Picking A4 ➔ Auto Tugas', color: 'indigo', icon: 'Printer' },
      { label: 'Tugas Picking (Anti-2x)', color: 'emerald', icon: 'PackageCheck' }
    ],
    admin_notes: 'ℹ️ Item fulfillment Store tidak dimasukkan ke antrean Tugas Picking gudang karena barang dikirim oleh Store terkait melalui alur Live Chat WMS.',

    // PERSPEKTIF TIM STORE / OUTLET
    answer_store: 'Saat Tim Store mensubmit pesanan Manual Shipment dengan fulfillment "Marketplace" (atau membuat tiket Alter & Repair dengan sumber "Ambil Stok Gudang"), pesanan Anda masuk terlebih dahulu ke daftar "Baru" untuk diverifikasi Admin Gudang. Begitu Admin Gudang mencetak Picking List A4, item gudang otomatis diteruskan ke perangkat tim picker gudang — Tim Store tidak perlu langkah tambahan apa pun untuk memicu picking.',
    action_steps_store: [
      { step: 1, title: 'Pilih Fulfillment "Marketplace" / "Stok Gudang"', desc: 'Pada form Manual Shipment pilih Fulfillment "Marketplace" untuk item yang diambil dari gudang, atau pilih "Ambil Stok Gudang" pada form Alter & Repair.' },
      { step: 2, title: 'Klik [Submit Pesanan]', desc: 'Pesanan masuk ke tab "Baru". Ketika Admin Gudang mencetak Picking A4, batch & antrean picking otomatis terbentuk untuk tim gudang.' },
      { step: 3, title: 'Pantau di Rekap Pesanan & Live Chat WMS', desc: 'Anda cukup memantau #No. Urut, penanda Batch, status (Baru ➔ Diproses setelah Picking A4 + Label A6 dicetak), dan nomor resi di Rekap Pesanan atau Live Chat WMS.' }
    ],
    button_badges_store: [
      { label: 'Fulfillment: Marketplace', color: 'emerald', icon: 'Store' },
      { label: 'Submit Pesanan', color: 'indigo', icon: 'Send' }
    ],
    store_notes: '💡 Jika dalam 1 pesanan ada item dari Marketplace dan item dari Store (Split Fulfil), hanya item Marketplace yang masuk ke Tugas Picking Gudang saat Admin mencetak Picking A4; item Store tetap perlu Anda siapkan dan kirim dari toko.',

    keywords: ['auto picking', 'cetak picking a4', 'anti 2x', 'tugas picking', 'otomatis', 'marketplace', 'manual shipment', 'alter', 'submit pesanan', 'picking list', 'stok gudang'],
    view_count: 100
  },

  {
    id: 'faq-store-label-paket',
    category: 'manual_shipment',
    is_pinned: false,
    question: 'Bagaimana cara mencetak Label Paket A6, mengisi Nama PIC Store, dan melihat Histori Label?',
    answer: 'Buka menu Pesanan Saya ➔ Store ➔ tab "Layanan Store" ➔ sub-tab "Label Paket". Isi ID Paket secara manual dan ketik Nama PIC Store (nama staf penginput; tidak ikut tercetak di label A6 namun tercatat di rekap histori). Gunakan "Simpan ke Histori" atau "Simpan & Cetak A6". Seluruh Histori Label dan daftar alamat Auto-Fill terisolasi per akun yang sedang login.',
    target_audience: 'all',

    answer_admin: 'Admin dan tim Warehouse membuka "Layanan Store" ➔ "Label Paket". Default tampilan Histori Label menampilkan "Data Saya", dan tersedia toggle "Semua Store" beserta filter Store untuk audit lintas cabang. Daftar Auto-Fill selalu terisolasi per akun login. ID Paket dan Nama PIC Store wajib diisi (PIC tidak tercetak di label A6).',
    action_steps_admin: [
      { step: 1, title: 'Buka Layanan Store ➔ Label Paket', desc: 'Masuk ke Pesanan Saya ➔ Store ➔ tab "Layanan Store" ➔ pilih "Label Paket".' },
      { step: 2, title: 'Pilih Store Pengirim & Isi Nama PIC', desc: 'Pilih cabang pada "Pilih Store Pengirim" (opsional), lalu isi "ID Paket" manual dan "Nama PIC Store" (nama staf penginput).' },
      { step: 3, title: 'Simpan ke Histori atau Cetak A6', desc: 'Gunakan "Tambah ke Antrean Cetak" (atau "Import CSV"), lalu klik "Simpan ke Histori" atau "Simpan & Cetak A6".' },
      { step: 4, title: 'Kelola Rekap di Tab Histori Label', desc: 'Beralih ke tab "Histori Label", pilih toggle "Data Saya" atau "Semua Store" untuk cetak ulang satuan/massal, edit, duplikat, atau Export CSV Rekap.' }
    ],
    button_badges_admin: [
      { label: 'Simpan & Cetak A6', color: 'indigo', icon: 'Printer' },
      { label: 'Histori Label', color: 'slate', icon: 'History' },
      { label: 'Auto-Fill', color: 'amber', icon: 'Bookmark' }
    ],
    admin_notes: 'ℹ️ Sesi cetak Label Paket Store terisolasi tunggal (#print-area-paket-store) dan dipakai bersama oleh tab Buat Label maupun Cetak Ulang dari Histori Label. Nama PIC Store tidak pernah dirender di markup cetak A6.',

    answer_store: 'Tim Store dapat membuat, menyimpan histori, dan mencetak ulang label paket A6 langsung dari Layanan Store. ID Paket dan Nama PIC Store (nama staf pribadi, bukan nama toko) wajib diisi. Nama PIC Store tidak ikut tercetak pada stiker paket, tetapi tersimpan di tab Histori Label. Seluruh histori dan Auto-Fill hanya terlihat oleh akun Store yang sedang login.',
    action_steps_store: [
      { step: 1, title: 'Buka Layanan Store ➔ Label Paket', desc: 'Masuk ke Pesanan Saya ➔ Store ➔ tab "Layanan Store" ➔ pilih "Label Paket".' },
      { step: 2, title: 'Isi ID Paket & Nama PIC Store', desc: 'Ketik ID Paket manual dan Nama PIC Store (nama staf yang menginput). Nama & No. Telp Pengirim otomatis mengikuti akun Store.' },
      { step: 3, title: 'Gunakan Auto-Fill atau Import CSV (Opsional)', desc: 'Pilih alamat tersimpan pribadi dari "Auto-Fill", atau unduh "Template CSV" (kolom nama_pic_store) untuk impor massal.' },
      { step: 4, title: 'Simpan Histori & Cetak A6', desc: 'Klik "Tambah ke Antrean Cetak", lalu pilih "Simpan ke Histori" (cetak nanti) atau "Simpan & Cetak A6". Gunakan tab "Histori Label" untuk cetak ulang, edit, duplikat, atau Export CSV.' }
    ],
    button_badges_store: [
      { label: 'Simpan & Cetak A6', color: 'indigo', icon: 'Printer' },
      { label: 'Histori Label', color: 'slate', icon: 'History' },
      { label: 'Auto-Fill', color: 'amber', icon: 'Bookmark' }
    ],
    store_notes: '💡 Nama PIC Store dipertahankan di form setelah menambah label agar Anda tidak perlu mengetik ulang untuk paket berikutnya. Jika mengimpor CSV tanpa kolom PIC, gunakan tombol cepat "Terapkan PIC" di atas antrean.',

    keywords: ['label paket store', 'layanan store', 'id paket manual', 'nama pic store', 'histori label', 'cetak ulang label', 'cetak label a6', 'template csv', 'import csv', 'auto fill terisolasi'],
    view_count: 1
  },

  {
    id: 'faq-store-cek-sj',
    category: 'manual_shipment',
    is_pinned: false,
    question: 'Bagaimana cara scan, menangani barang lebih/ekstra, dan reset scan di Cek Surat Jalan Store?',
    answer: 'Buka menu Pesanan Saya ➔ Manual Shipment ➔ tab "Layanan Store" ➔ sub-tab "Cek Surat Jalan". Gunakan scanner USB/Bluetooth (mendukung akhiran Enter maupun Tab) atau tombol "Kamera HP". Setiap produk yang discan otomatis naik ke urutan paling atas daftar produk lengkap dengan kartu konfirmasi "Baru Discan" dan tombol cepat "-1". Barang di luar SJ otomatis masuk kartu "Di Luar SJ / Ekstra", sedangkan barang melebihi Qty SJ masuk kartu "Lebih dari SJ" lengkap dengan bunyi peringatan. Untuk mengulang hitungan dari nol, klik "Reset Scan" lalu "Simpan".',
    target_audience: 'all',

    answer_admin: 'Admin dan tim Warehouse dapat memfilter atau mengimpor Surat Jalan untuk cabang tertentu di sub-tab "Cek Surat Jalan" pada Layanan Store. Setiap dokumen bersifat privat per Store. Input scan terisolasi agar tetap ringan pada SJ berisi ratusan SKU, mendukung suffix Enter & Tab serta Kamera HP, otomatis menaikkan produk yang baru discan ke baris paling atas lengkap dengan kartu konfirmasi "Baru Discan" dan tombol cepat "-1" (tersedia toggle "Scan Terbaru di Atas" / "Urutan SJ"), dan menampilkan Panel Anomali Atas (Di Luar SJ / Ekstra & Lebih dari SJ). Perubahan tersimpan sebagai draft lokal di browser hingga tombol "Simpan" ditekan.',
    action_steps_admin: [
      { step: 1, title: 'Buka Layanan Store ➔ Cek Surat Jalan', desc: 'Masuk ke Pesanan Saya ➔ Manual Shipment ➔ tab "Layanan Store" ➔ pilih "Cek Surat Jalan", lalu pilih dokumen atau klik "Import SJ (CSV / Excel)".' },
      { step: 2, title: 'Scan dengan USB Scanner atau Kamera HP', desc: 'Arahkan kursor ke kolom scan dan pindai barcode (Enter/Tab) atau klik "Kamera HP". Setiap produk yang discan otomatis +1 fisik, naik ke paling atas daftar, dan tampil di kartu "Baru Discan" lengkap dengan tombol cepat "-1".' },
      { step: 3, title: 'Pantau Panel Anomali Atas', desc: 'SKU di luar SJ otomatis tercatat di kartu "Di Luar SJ / Ekstra" (bisa dikurangi ke 0 atau klik "Hapus"). SKU melebihi Qty SJ tercatat di kartu "Lebih dari SJ" dengan tombol cepat "= Qty SJ".' },
      { step: 4, title: 'Reset Scan atau Simpan Hasil', desc: 'Untuk mengulang dari awal, klik "Reset Scan" ➔ "Ya, Reset ke 0". Setelah selesai memeriksa, klik "Simpan" agar hasil tersimpan ke server dan hapus draft lokal.' }
    ],
    button_badges_admin: [
      { label: 'Kamera HP', color: 'indigo', icon: 'Camera' },
      { label: 'Reset Scan', color: 'slate', icon: 'RotateCcw' },
      { label: 'Simpan', color: 'indigo', icon: 'Save' }
    ],
    admin_notes: 'ℹ️ Progres scan tersimpan otomatis di IndexedDB & draft lokal (0 egress), termasuk saat offline. Impor CSV/Excel dan tombol Simpan tetap jalan offline via antrean outbox + auto-sync saat online (terhubung ke bar proteksi offline global). Unggah foto Google Drive & Live Chat membutuhkan internet; Salin Selisih WA tetap jalan offline.',

    answer_store: 'Tim Store dapat memeriksa barang masuk dari Surat Jalan secara mandiri dan privat di menu Layanan Store ➔ Cek Surat Jalan. Pindai barcode produk menggunakan alat scanner (Enter/Tab) atau Kamera HP. Setiap produk yang baru discan otomatis naik ke urutan paling atas daftar produk lengkap dengan kartu "Baru Discan" dan tombol cepat "-1". Jika ada barang tidak terdaftar di SJ atau jumlahnya lebih, sistem akan membunyikan alarm peringatan dan menampilkannya di bagian atas agar mudah dicek ulang.',
    action_steps_store: [
      { step: 1, title: 'Buka Cek Surat Jalan', desc: 'Masuk ke Pesanan Saya ➔ Manual Shipment ➔ tab "Layanan Store" ➔ pilih "Cek Surat Jalan", lalu klik "Buka Cek" pada nomor SJ Anda.' },
      { step: 2, title: 'Pindai Barcode Produk', desc: 'Scan dengan barcode scanner (Enter/Tab) atau klik tombol "Kamera HP". Produk yang baru discan otomatis naik ke paling atas daftar dan tampil di kartu "Baru Discan" lengkap dengan produk, size, progres SJ vs Fisik, dan tombol cepat "-1".' },
      { step: 3, title: 'Cek Barang Tidak Ada di SJ / Lebih', desc: 'Item di luar SJ masuk kartu merah "Di Luar SJ / Ekstra" (klik "Hapus" jika salah scan). Item melebihi SJ masuk kartu kuning "Lebih dari SJ" (klik tombol "= X" untuk menyamakan ke Qty SJ).' },
      { step: 4, title: 'Reset Scan jika Perlu & Klik Simpan', desc: 'Bila ingin mengulang hitungan dari awal, klik "Reset Scan" ➔ "Ya, Reset ke 0". Setelah selesai, klik "Simpan" lalu kirim laporan lewat "Salin Selisih WA" atau "Chat Langsung Warehouse".' }
    ],
    button_badges_store: [
      { label: 'Kamera HP', color: 'indigo', icon: 'Camera' },
      { label: 'Reset Scan', color: 'slate', icon: 'RotateCcw' },
      { label: 'Simpan', color: 'indigo', icon: 'Save' }
    ],
    store_notes: '💡 Mode Offline didukung penuh untuk scan, ubah qty, Reset Scan, impor CSV/Excel, dan tombol Simpan (disimpan di IndexedDB dan otomatis disinkronkan saat internet kembali). Khusus unggah foto Google Drive & Live Chat memerlukan internet — gunakan "Salin Selisih WA" jika sedang offline.',

    keywords: ['cek surat jalan store', 'scan tidak masuk', 'barcode sj store', 'barang ekstra', 'di luar sj', 'lebih dari sj', 'over scan', 'reset scan', 'draft lokal', 'mode offline', 'indexeddb', 'kamera hp'],
    view_count: 1
  }
];



