/**
 * Referensi Data Quality Control (QC) Fashion Wanita — Pure Data Module
 *
 * File ini MURNI berisi data statis & tipe referensi tanpa impor `src/services/*`
 * (aman dari TDZ circular chunk). Digunakan oleh:
 *  - `SopQcFashionGuideModal.tsx` (Panduan Visual QC Fashion Wanita)
 *  - Dokumentasi operasional tim QC (`SOP-QC-01`)
 */

export interface QcWomenCategoryGuide {
  id: string;
  name: string;
  examples: string;
  checkpoints: string[];
  commonDefects: string[];
  foldingAndPacking: string;
  animKey: string;
}

export interface QcFabricHandlingGuide {
  id: string;
  fabricName: string;
  examples: string;
  characteristics: string;
  inspectionTips: string[];
  strictDonts: string[];
  storageAndSteam: string;
  animKey: string;
  badgeColor: string;
}

export type QcDefectSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR';
export type QcSortingBinCode = 'PASS' | 'CC' | 'PMK' | 'DF';

export interface QcDefectCatalogItem {
  id: string;
  severity: QcDefectSeverity;
  aqlLabel: string;
  defectName: string;
  examples: string;
  binCode: QcSortingBinCode;
  actionLabel: string;
  animKey: string;
}

export interface QcSortingBinRule {
  code: QcSortingBinCode;
  label: string;
  colorName: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
  criteria: string;
  nextStep: string;
  tagInstruction: string;
}

export const QC_WOMEN_CATEGORIES: QcWomenCategoryGuide[] = [
  {
    id: 'dress',
    name: 'Dress (Mini / Midi / Maxi)',
    examples: 'A-line dress, slip dress, shirt dress, wrap dress, maxi dress',
    checkpoints: [
      'Cek kesejajaran keliman bawah (depan/belakang/kiri/kanan tidak miring).',
      'Tes naik-turun resleting punggung atau samping sampai ujung tanpa nyangkut.',
      'Cek jahitan pinggang, ketiak, belahan (slit), dan lapisan furing dalam.',
      'Pastikan tali bahu / belt bawaan lengkap dan sama panjang.',
    ],
    commonDefects: ['Noda make-up / lipstik di kerah', 'Resleting macet / bergelombang', 'Keliman bawah tidak rata', 'Furing mencuat keluar'],
    foldingAndPacking: 'Gantung dengan hanger berbusa/bantalan untuk brokat/satin/Imlek, atau lipat datar berlapis kertas tisu agar tidak kusut.',
    animKey: 'qc-garment-check',
  },
  {
    id: 'innerwear',
    name: 'Innerwear / Manset / Camisole',
    examples: 'Camisole, tank top inner, bralette, manset, lining inner dress',
    checkpoints: [
      'Periksa elastisitas tali bahu, karet dada, dan tepi jahitan lembut (tidak menusuk kulit).',
      'Cek kebersihan 100% tanpa bercak noda, bau, atau bulu asing.',
      'Pastikan label ukuran/brand halus (heat transfer atau satin lembut) tidak gatal.',
      'Uji peregangan ringan lalu pastikan kembali ke bentuk awal.',
    ],
    commonDefects: ['Karet melar / tidak simetris', 'Tali tipis lepas atau putus', 'Noda deodoran / kuning samar', 'Benang obras tajam di kulit'],
    foldingAndPacking: 'Lipat rapi di dalam polybag tertutup rapat higienis (wajib tersegel setelah QC PASS).',
    animKey: 'qc-categories-women',
  },
  {
    id: 'top',
    name: 'Top / Blouse / Kemeja',
    examples: 'Blouse sifon, kemeja katun, peplum top, sleeveless top, cropped top',
    checkpoints: [
      'Cek kerah, placket kancing, lubang kancing (tidak sobek/terlalu sempit).',
      'Tarik perlahan semua kancing & kait depan untuk cek kekuatan jahitan.',
      'Cek simetri panjang lengan kiri & kanan serta kerapian manset.',
      'Periksa bagian bawah ketiak dan depan dada dari noda minyak/pena.',
    ],
    commonDefects: ['Noda make-up di area leher', 'Kancing goyang / beda warna', 'Benang obras mencuat di ujung lengan', 'Kerutan placket kancing'],
    foldingAndPacking: 'Lipat seukuran polybag standar dengan bagian kerah rata (gunakan kertas tipis bila warna putih/satin).',
    animKey: 'qc-garment-check',
  },
  {
    id: 'cardigan',
    name: 'Cardigan (Knit / Crop / Long)',
    examples: 'Button cardigan, open cardigan, tweed cardigan, bolero',
    checkpoints: [
      'Cek jumlah, urutan, warna, dan kekuatan kancing kiri-kanan sejajar.',
      'Periksa ujung placket dan tepi bawah rajut tidak melengkung atau terurai.',
      'Raba seluruh permukaan depan & siku lengan untuk mencari benang ketarik (snag).',
      'Cek panjang kedua lengan & kerapatan sambungan bahu.',
    ],
    commonDefects: ['Benang tertarik (snag) / loop lepas', 'Kancing longgar atau miring', 'Bulu halus berlebih (pilling)', 'Ujung rajutan terlepas'],
    foldingAndPacking: 'WAJIB lipat datar (flat fold). Jangan digantung pada hanger tipis agar bahu tidak melar.',
    animKey: 'qc-fabric-knit',
  },
  {
    id: 'knit',
    name: 'Knit / Rajut & Rib',
    examples: 'Sweater rajut, ribbed top, knit dress, vest rajut, turtleneck',
    checkpoints: [
      'Cek sambungan linking di bahu, ketiak, dan kerah dari lubang kecil (dropped stitch).',
      'Bentangkan datar di meja untuk cek apakah jahitan samping melintir (torquing).',
      'Uji kelenturan leher dan manset — harus kembali rata setelah diregangkan perlahan.',
      'Periksa ketebalan & konsistensi serat rajut (tidak ada bagian tipis/botak).',
    ],
    commonDefects: ['Lobang jarum / mata rajut putus', 'Bahu melar bekas hanger', 'Serat menggumpal (pilling)', 'Salah ukuran karena rajut menyusut'],
    foldingAndPacking: 'Lipat datar dengan rapi, hindari menarik keras saat memasukkan ke plastik polybag.',
    animKey: 'qc-fabric-knit',
  },
  {
    id: 'pants',
    name: 'Pants / Celana',
    examples: 'Wide-leg pants, kulot, jeans, tailored trousers, ankle pants',
    checkpoints: [
      'Cek panjang inseam / kaki kiri & kanan sejajar saat dirapatkan.',
      'Cek kekuatan jahitan selangkangan (crotch), saku, dan loop sabuk (bar-tack).',
      'Tes resleting depan/samping, kancing kait, serta elastisitas karet pinggang belakang.',
      'Untuk jeans: cek rivet logam tidak tajam & lakukan uji gosok kain putih (crocking).',
    ],
    commonDefects: ['Kaki celana panjang sebelah', 'Resleting macet / terbuka sendiri', 'Jahitan selangkangan loncat/bolong', 'Bekas lipatan permanen / belang wash'],
    foldingAndPacking: 'Lipat mengikuti garis setrika / jahitan samping, pisahkan warna denim gelap dari stok putih/pastel.',
    animKey: 'qc-fabric-denim',
  },
  {
    id: 'skirt',
    name: 'Skirt / Rok',
    examples: 'Pleated skirt, A-line skirt, satin slip skirt, denim skirt, pencil skirt',
    checkpoints: [
      'Cek kerataan karet/ban pinggang (tidak melintir di dalam jahitan).',
      'Untuk rok lipit (pleats): pastikan lipatan jatuh lurus, rapi, dan simetris.',
      'Cek panjang belahan belakang/samping (slit) dan kekuatan pengunci ujung belahan.',
      'Pastikan furing dalam tidak lebih panjang dari rok luar.',
    ],
    commonDefects: ['Karet pinggang terpelintir', 'Lipatan pleats rusak / patah', 'Keliman bawah bergelombang (roving)', 'Resleting samping menonjol'],
    foldingAndPacking: 'Rok pleats dilipat mengikuti arah lipatan asli; satin/organza diberi pembatas kertas tisu.',
    animKey: 'qc-garment-check',
  },
  {
    id: 'skort',
    name: 'Skort (Rok + Celana Dalam)',
    examples: 'Mini skort, pleated skort, wrap skort, tweed skort',
    checkpoints: [
      'Balik ke dalam: wajib cek sambungan celana dalam (inner shorts) rapi & nyaman.',
      'Cek flap/lipatan rok depan sejajar dan tidak tertarik oleh jahitan inner.',
      'Tes resleting samping/belakang dan kancing pengait pinggang.',
      'Cek kelonggaran bagian paha inner agar tidak terlalu sempit dibanding label size.',
    ],
    commonDefects: ['Jahitan inner shorts miring/bolong', 'Flap rok depan menganga', 'Kancing/kait pengaman hilang', 'Selisih panjang rok vs inner'],
    foldingAndPacking: 'Pastikan inner shorts rata di dalam sebelum dilipat agar tidak membentuk kerutan tajam.',
    animKey: 'qc-categories-women',
  },
  {
    id: 'set',
    name: 'Produk Set (2-in-1 / Co-ord Set)',
    examples: 'Set atasan + bawahan, vest + blouse set, outer + dress set, lounge set',
    checkpoints: [
      'WAJIB cek jumlah komponen lengkap sesuai nama SKU (atasan + bawahan / + belt / + inner).',
      'Cocokkan tone warna & motif antara atasan dan bawahan (anti beda lot / shading).',
      'Pastikan ukuran (size) semua potongan dalam 1 set adalah SAMA (mis. M + M).',
      'Cek mutu fisik masing-masing potongan seperti item terpisah.',
    ],
    commonDefects: ['Komponen set kurang (hilang belt/inner)', 'Size tertukar (atasan S + bawahan M)', 'Warna atas-bawah belang tipis (beda lot)', 'Satu bagian ada noda/cacat'],
    foldingAndPacking: 'Satukan seluruh komponen dalam 1 polybag/ikat hangtag set dengan stiker jumlah potong (mis. "SET 2 PCS").',
    animKey: 'qc-categories-women',
  },
  {
    id: 'jumpsuit',
    name: 'Jumpsuit / Playsuit / Romper',
    examples: 'Belted jumpsuit, wide-leg jumpsuit, linen playsuit, halter jumpsuit',
    checkpoints: [
      'Cek panjang badan atas (torso) & kesejajaran sambungan pinggang kiri-kanan.',
      'Tes resleting panjang punggung / samping melewati sambungan pinggang tanpa tersangkut.',
      'Cek kelengkapan belt/tali serut serta simetri kedua kaki celana.',
      'Periksa jahitan selangkangan & saku samping dari benang terbuka.',
    ],
    commonDefects: ['Resleting macet di sambungan pinggang', 'Torso terlalu pendek/miring', 'Belt bawaan tidak ada', 'Benang selangkangan tertarik'],
    foldingAndPacking: 'Lipat atas & bawah bertemu rapi di garis pinggang, masukkan belt ke dalam saku/selipan agar tidak tercecer.',
    animKey: 'qc-garment-check',
  },
];

export const QC_FABRIC_HANDLING_GUIDES: QcFabricHandlingGuide[] = [
  {
    id: 'denim',
    fabricName: 'Jeans / Denim',
    examples: 'Celana jeans, rok denim, jaket/vest denim, dark indigo',
    characteristics: 'Serat katun twill tebal, memakai hardware logam (rivet/kancing), rentan luntur gesek (crocking) & perbedaan hasil wash.',
    inspectionTips: [
      'Lakukan uji gosok ringan (crocking test): gosok permukaan denim dengan kain putih kering & sedikit lembap — cek apakah warna berpindah.',
      'Cek keseragaman warna/efek wash antara kaki kiri-kanan, saku, dan ban pinggang.',
      'Pastikan rivet logam, kancing jeans, dan gigi resleting kuningan terpasang kuat serta tidak ada bagian tajam.',
      'Cek penguat bar-tack di sudut saku, loop sabuk, dan sambungan selangkangan.',
    ],
    strictDonts: [
      'DILARANG menumpuk denim gelap langsung bersentuhan dengan baju putih/pastel/ivory tanpa pembatas plastik.',
      'DILARANG menggunakan pemutih atau penghilang noda kimia keras pada area wash.',
      'Jangan membiarkan resleting denim terbuka saat melipat (bisa merobek kain lain).',
    ],
    storageAndSteam: 'Lipat rapi di dalam polybag masing-masing. Hindari pemanasan setrika berlebihan pada rivet logam.',
    animKey: 'qc-fabric-denim',
    badgeColor: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
  },
  {
    id: 'knit',
    fabricName: 'Knit / Rajut & Rib',
    examples: 'Cardigan, sweater, knit top, knit dress, ribbed tank',
    characteristics: 'Struktur rajut berlubang elastis, mudah melar memanjang, sensitif terhadap benda tajam (cincin/kuku/velcro/gigi resleting).',
    inspectionTips: [
      'Raba dan sorot lampu dari samping untuk mendeteksi mata rajut putus, lubang kecil, atau benang ketarik (snag).',
      'Cek sambungan linking di bahu, ketiak, dan kerah dari benang terurai.',
      'Bentangkan datar di meja saat memeriksa ukuran (jangan diangkat-angkat atau ditarik vertikal).',
      'Lepaskan cincin, jam tangan kasar, atau kuku panjang saat memegang produk rajut.',
    ],
    strictDonts: [
      'DILARANG menggantung knit/cardigan berat pada hanger tipis (memicu tonjolan & bahu melar permanen).',
      'DILARANG memotong benang snag langsung sampai pangkal — wajib dikembalikan ke jalur permak/kait dalam.',
      'DILARANG menyetrika tekan langsung dengan panas tinggi (membuat serat pipih/mengilap).',
    ],
    storageAndSteam: 'WAJIB lipat datar (flat fold) dan tumpuk sedang. Steam ringan dari jarak aman bila kusut.',
    animKey: 'qc-fabric-knit',
    badgeColor: 'bg-pink-50 text-pink-800 border-pink-200 dark:bg-pink-950/60 dark:text-pink-200 dark:border-pink-800',
  },
  {
    id: 'organic_imlek',
    fabricName: 'Organik / Baju Imlek & Delicate',
    examples: 'Cheongsam, brokat, organza, sutra (silk), satin, renda (lace), payet/bordir',
    characteristics: 'Serat sangat halus, mengilap, bernilai tinggi, mudah meninggalkan bekas tusukan jarum/lipatan, panas, dan bercak air.',
    inspectionTips: [
      'Periksa di bawah lampu putih terang menggunakan tangan bersih & kering (pakai sarung tangan katun tipis bila perlu).',
      'Cek kerah mandarin, kancing shanghai/frog button, payet, atau bordir terpasang rapat dan tidak mudah rontok.',
      'Cek jahitan pinggir (French seam / obras halus) agar tidak ada serat tergelincir (seam slippage).',
      'Periksa bekas tusukan jarum besar atau bercak air/uap pada satin dan sutra.',
    ],
    strictDonts: [
      'DILARANG menempel stiker QC PASS atau selotip langsung di permukaan kain satin/sutra/brokat.',
      'DILARANG menggunakan setrika tekan panas langsung — risiko gosong, mengilap, & payet meleleh.',
      'DILARANG spot-cleaning memakai bahan kimia kuat karena meninggalkan lingkaran bekas air (water ring).',
    ],
    storageAndSteam: 'Gunakan hanger berbusa/padded atau lipat longgar dengan kertas tisu bebas asam. Steam dengan hand-steamer jarak 10–15 cm (balik bagian dalam bila berpayet).',
    animKey: 'qc-fabric-delicate',
    badgeColor: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  },
  {
    id: 'bleed_prone',
    fabricName: 'Bahan Mudah Luntur (High-Dye)',
    examples: 'Merah pekat/maroon, hitam pekat, navy, hijau emerald, motif batik/pewarna alam',
    characteristics: 'Konsentrasi zat warna tinggi sehingga berpotensi melunturkan warna ke label putih, furing, tangan, atau produk warna terang.',
    inspectionTips: [
      'Tes gosok kering menggunakan kain katun putih bersih pada bagian kerah, ketiak, dan keliman dalam.',
      'Cek apakah warna sudah sempat berpindah (color transfer) ke furing, kancing putih, atau hangtag.',
      'Pastikan label peringatan cuci terpisah ("Wash Separately / Cuci Terpisah") terpasang bila dibutuhkan.',
    ],
    strictDonts: [
      'DILARANG meletakkan barang lembap warna pekat berdampingan dengan baju putih/krem/pastel.',
      'DILARANG direndam bersamaan dengan produk lain saat penanganan jalur Cuci (CC).',
    ],
    storageAndSteam: 'Simpan terpisah dalam polybag sendiri. Jika ada indikasi luntur saat uji, beri label catatan khusus untuk tim CS/Live/Packing.',
    animKey: 'qc-defect-stain',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  },
  {
    id: 'wrinkle_prone',
    fabricName: 'Bahan Mudah Kusut (Linen / Rayon)',
    examples: 'Linen, rayon, viscose, katun poplin tipis, tencel',
    characteristics: 'Nyaman & jatuh alami, namun sangat mudah menyimpan garis lipatan tajam, mudah menyusut jika salah cuci, dan rawan tertarik di jahitan.',
    inspectionTips: [
      'Bedakan serat alami linen (slub wajar) dari gumpalan serat kotor / lubang cacat.',
      'Cek keliman bawah, saku, dan kerah apakah sudah rata tanpa kerutan berlebihan (puckering).',
      'Periksa kekuatan kampuh (seam allowance) — kain rayon/linen tipis tidak boleh terlalu mepet pinggir jahitan.',
    ],
    strictDonts: [
      'DILARANG menumpuk terlalu padat/tertekan barang berat (memicu bekas lipatan keras).',
      'DILARANG menyemprotkan air berlebih saat steam karena bisa meninggalkan bercak lembap & kusut baru.',
    ],
    storageAndSteam: 'Steam ringan hingga rata sebelum foto/display/pengiriman penting. Lipat longgar dan pastikan benar-benar kering sebelum masuk polybag.',
    animKey: 'qc-fabric-delicate',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
  },
  {
    id: 'white_pastel',
    fabricName: 'Putih, Ivory & Pastel Cerah',
    examples: 'Kemeja putih, dress ivory, rok broken white, blus baby pink/blue',
    characteristics: 'Noda debu, lipstik, minyak meja, atau serpihan benang hitam dari baju lain sangat mudah menempel dan terlihat jelas.',
    inspectionTips: [
      'Pastikan meja QC sudah dilap bersih & kering sebelum memeriksa batch putih/pastel.',
      'Cek area kerah, dada depan, ujung lengan, dan keliman bawah dengan sudut cahaya miring.',
      'Periksa tidak ada bayangan benang gelap terperangkap di balik kain tipis/furing.',
    ],
    strictDonts: [
      'DILARANG diletakkan terbuka langsung di dekat meja makan/minum, tinta pulpen, atau tumpukan denim/merah.',
      'DILARANG memegang baju putih dengan tangan berminyak atau habis memegang kardus kotor.',
    ],
    storageAndSteam: 'Segera bungkus polybag bersih setelah QC PASS. Wajib diprioritaskan pada keranjang bersih tersendiri.',
    animKey: 'qc-sticker-pass',
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  },
];

export const QC_DEFECT_CATALOG: QcDefectCatalogItem[] = [
  {
    id: 'crit_needle',
    severity: 'CRITICAL',
    aqlLabel: 'AQL 0.0 (Tolak Mutlak)',
    defectName: 'Benda Tajam / Patahan Jarum / Bau Jamur',
    examples: 'Jarum patah tertinggal di kain, ujung rivet/kancing tajam, jamur aktif, bau bahan kimia menyengat',
    binCode: 'DF',
    actionLabel: 'Karantina Merah segera & lapor Kepala Gudang',
    animKey: 'qc-defect-fabric',
  },
  {
    id: 'crit_label',
    severity: 'CRITICAL',
    aqlLabel: 'AQL 0.0 (Tolak Mutlak)',
    defectName: 'Salah Identitas SKU / Size / Komponen Set Hilang',
    examples: 'Hangtag M padahal fisik L, SKU tertukar, set 2-in-1 kurang belt atau bawahan hilang',
    binCode: 'DF',
    actionLabel: 'Hold & eskalasi Admin WH / verifikasi ulang batch',
    animKey: 'qc-categories-women',
  },
  {
    id: 'maj_stain',
    severity: 'MAJOR',
    aqlLabel: 'AQL 2.5',
    defectName: 'Noda Terlihat / Make-up / Minyak / Luntur Ringan',
    examples: 'Bekas lipstik/foundation di kerah, bercak oli mesin, noda kuning, bekas lipatan kusut berat',
    binCode: 'CC',
    actionLabel: 'Tandai panah biru → Keranjang Biru (Cuci / Spot Clean / Steam)',
    animKey: 'qc-defect-stain',
  },
  {
    id: 'maj_seam',
    severity: 'MAJOR',
    aqlLabel: 'AQL 2.5',
    defectName: 'Jahitan Terbuka / Loncat / Resleting Macet / Kancing Lepas',
    examples: 'Jahitan ketiak/selangkangan terbuka, resleting tersangkut/rusak, kancing/kait copot, benang snag bisa dirapikan',
    binCode: 'PMK',
    actionLabel: 'Tandai panah ungu → Keranjang Ungu (Permak / Jahit Ulang)',
    animKey: 'qc-defect-seam',
  },
  {
    id: 'maj_fabric',
    severity: 'MAJOR',
    aqlLabel: 'AQL 2.5',
    defectName: 'Bolong / Sobek Permanen / Belang Warna (Shading)',
    examples: 'Lubang kain di area depan, rajut terurai parah, beda warna jelas antara lengan kiri-kanan, luntur permanen',
    binCode: 'DF',
    actionLabel: 'Foto bukti + tandai merah → Keranjang Merah (Grade B / Klaim)',
    animKey: 'qc-defect-fabric',
  },
  {
    id: 'min_thread',
    severity: 'MINOR',
    aqlLabel: 'AQL 4.0',
    defectName: 'Benang Sisa Pendek / Debu Ringan / Kapur Jahit',
    examples: 'Benang lepas < 5 mm (bisa digunting rapi di meja QC), serbuk benang di permukaan, bekas kapur tipis',
    binCode: 'PASS',
    actionLabel: 'Bersihkan langsung di meja QC → cek ulang → tempel QC PASS',
    animKey: 'qc-sticker-pass',
  },
];

export const QC_SORTING_BINS: QcSortingBinRule[] = [
  {
    code: 'PASS',
    label: 'Keranjang Hijau — QC PASS',
    colorName: 'Hijau',
    borderClass: 'border-emerald-300 dark:border-emerald-700',
    bgClass: 'bg-emerald-50/80 dark:bg-emerald-950/40',
    textClass: 'text-emerald-800 dark:text-emerald-200',
    criteria: '100% bersih, jahitan & hardware aman, ukuran & SKU sesuai, kelengkapan set lengkap.',
    nextStep: 'Tempel stiker QC PASS pada hangtag/polybag → lipat sesuai bahan → siap masuk Distribusi / Rak.',
    tagInstruction: 'Stiker hijau bulat bertanda centang / tulisan QC PASS.',
  },
  {
    code: 'CC',
    label: 'Keranjang Biru — CUCI / STEAM (CC)',
    colorName: 'Biru',
    borderClass: 'border-sky-300 dark:border-sky-700',
    bgClass: 'bg-sky-50/80 dark:bg-sky-950/40',
    textClass: 'text-sky-800 dark:text-sky-200',
    criteria: 'Noda make-up/lipstik/debu/minyak ringan, bau apek, atau kusut berat yang masih bisa dipulihkan.',
    nextStep: 'Pindah ke jalur Perbaikan Cuci (kode lokasi CC###) → wajib QC ulang setelah kering/steam.',
    tagInstruction: 'Tandai titik noda dengan stiker panah biru (di luar permukaan sutra/satin sensitif) + catatan jenis noda.',
  },
  {
    code: 'PMK',
    label: 'Keranjang Ungu — PERMAK (PMK)',
    colorName: 'Ungu',
    borderClass: 'border-purple-300 dark:border-purple-700',
    bgClass: 'bg-purple-50/80 dark:bg-purple-950/40',
    textClass: 'text-purple-800 dark:text-purple-200',
    criteria: 'Jahitan terbuka/loncat, kancing lepas, resleting bisa diganti, keliman miring, benang snag ringan.',
    nextStep: 'Pindah ke jalur Perbaikan Permak (kode lokasi PMK###) → wajib QC ulang pasca-jahit.',
    tagInstruction: 'Tandai titik jahitan/resleting dengan stiker panah ungu + tulis tindakan yang dibutuhkan.',
  },
  {
    code: 'DF',
    label: 'Keranjang Merah — DEFECT (DF)',
    colorName: 'Merah',
    borderClass: 'border-rose-300 dark:border-rose-700',
    bgClass: 'bg-rose-50/80 dark:bg-rose-950/40',
    textClass: 'text-rose-800 dark:text-rose-200',
    criteria: 'Bolong/sobek permanen, belang warna (shading), luntur berat, jamur, atau benda tajam kritikal.',
    nextStep: 'Foto bukti close-up → input Karantina Defect (lokasi DF###) → eskalasi ACC Vendor/Grade B/Damage.',
    tagInstruction: 'Tempel stiker merah pada hangtag/plastik + beri label jenis cacat & kode batch produksi.',
  },
];

export const QC_PASS_STICKER_RULES = {
  doList: [
    'Tempel stiker QC PASS pada kertas HANGTAG atau sudut kanan atas luar PLASTIK POLYBAG.',
    'Pastikan stiker hanya ditempel SETELAH seluruh 7 titik pemeriksaan selesai dan bebas cacat.',
    'Gunakan kode inisial/tanggal tipis (bila diperlukan) agar penanggung jawab pemeriksaan mudah dilacak.',
    'Untuk produk Set (2-in-1 / Co-ord), cek kelengkapan semua potong lalu tempel 1 stiker utama di hangtag/plastik luar set.',
  ],
  dontList: [
    'DILARANG menempel stiker QC PASS atau stiker panah langsung ke kain satin, sutra, brokat, organza, atau rajut halus (lem merusak serat & meninggalkan residu).',
    'DILARANG menempel stiker QC PASS menutupi barcode SKU, harga, atau tulisan ukuran.',
    'DILARANG menempel stiker QC PASS "dulu di awal" sebelum baju selesai dibalik dan diperiksa bagian dalam.',
  ],
};

export const QC_WORKBENCH_TOOLS = [
  'Lampu meja LED putih terang (min. 700–1000 lux)',
  'Gunting benang lancip (thread snips)',
  'Pita ukur (meteran kain) & tabel size spec',
  'Kain katun putih bersih untuk uji gosok warna (crocking test)',
  'Roller pembersih debu/serat (lint roller)',
  'Stiker QC PASS hijau & stiker panah penanda (biru/ungu/merah)',
  '4 keranjang sortir berkode warna (Hijau, Biru, Ungu, Merah)',
  'Hand steamer & kertas tisu bebas asam (untuk bahan Imlek/satin/linen)',
  'HP/Scanner barcode + form/aplikasi Laporan QC WMS',
];
