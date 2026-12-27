/**
 * Default SOP Workflows & Pure Utility Functions — Modul SOP & Alur Kerja Lapangan
 *
 * File ini MURNI berisi tipe data, 9 template operasional lapangan Chocochips WMS,
 * dan helper fungsi murni tanpa impor `src/services/*` (bebas risiko TDZ circular chunk).
 */

export type SopNodeType = 'start' | 'process' | 'qc' | 'decision' | 'system' | 'end';

export interface SopGuideStep {
  id: string;
  text: string;
  pic: string;
  pics?: string[];
}

export interface SopEdgeConnection {
  targetId: string;
  label: string;
}

export interface SopWorkflowNode {
  id: string;
  code: string;
  type: SopNodeType;
  x: number;
  y: number;
  title: string;
  pic: string;
  pics?: string[];
  sla: string;
  zone: string;
  tools: string[];
  anim: string;
  /** URL HTTPS CDN Google Drive (https://lh3.googleusercontent.com/d/...). Dilarang base64 data:image/... */
  customImg?: string;
  desc: string;
  checklist: string[];
  sopSteps?: SopGuideStep[];
  risk: string;
  next: SopEdgeConnection[];
}

export interface SopRevisionLog {
  at: string;
  by: string;
  version: string;
  note: string;
}

export interface SopWorkflowModule {
  id: string;
  isRecommendedGap: boolean;
  docCode: string;
  version: string;
  phase: string;
  title: string;
  owner: string;
  effectiveDate: string;
  scope: string;
  category?: string;
  sortOrder?: number;
  nodes: SopWorkflowNode[];
  revisionLogs?: SopRevisionLog[];
  isArchived?: boolean;
  updatedBy?: string;
  updatedAt?: string;
  createdAt?: string;
}

export interface SopAccessConfig {
  id: string;
  allow_all_employees: boolean;
  allowed_usernames: string[];
  excluded_usernames: string[];
  custom_pic_options?: string[];
  custom_zone_suggestions?: string[];
  updated_by?: string;
  updated_at?: string;
}

export interface SopReadAckRecord {
  id: string;
  workflow_id: string;
  doc_code: string;
  version: string;
  username: string;
  employee_name: string;
  nik: string;
  divisi: string;
  acknowledged_at: string;
  updated_at?: string;
}

export const SOP_PIC_OPTIONS: string[] = [
  'Warehouse / Kepala Gudang',
  'Admin WH',
  'QC 1 & 2 (Picker / Assistant)',
  'QC 3 & 4 (QC Pass)',
  'QC 5 & 6 (New Arrival)',
  'CS Support',
  'CS & CRS',
  'OB / Helper',
  'Tim MD / FD / PA',
  'Penjahit Alter',
  'Driver / Kurir',
];

export const SOP_ZONE_SUGGESTIONS: string[] = [
  'Zona Loading IN / Receiving',
  'Meja QC Sampling & Full',
  'Zona Karantina Bermasalah',
  'Rak Storage / Buffer Alfabetis',
  'Zona Alokasi & Distribusi',
  'Zona Loading OUT (Staging Kirim)',
  'Meja Packing & Ceklis Order',
  'Meja CCTV Unboxing Retur',
  'Area Alterasi / Tailoring',
  'Studio LIVE & Rak Display',
  'Studio Photo / Kontenshot',
  'Zona Perbaikan (Cuci & Permak)',
  'Zona Diskon (Grade B) / Damage',
  'Area Stok Packaging / Consumables',
];

export const SOP_PHASE_OPTIONS: string[] = [
  'Evaluasi',
  'Improvement Design',
  'Alignment',
  'Auto Pilot Project',
  'Scaling (WMS)',
  'Ready for Performance',
];

export const SOP_NODE_TYPE_META: Record<
  SopNodeType,
  {
    label: string;
    barClass: string;
    borderClass: string;
    badgeClass: string;
  }
> = {
  start: {
    label: 'Mulai',
    barClass: 'bg-emerald-500',
    borderClass: 'border-emerald-300 dark:border-emerald-700',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  process: {
    label: 'Proses',
    barClass: 'bg-slate-600 dark:bg-slate-400',
    borderClass: 'border-slate-300 dark:border-slate-700',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  qc: {
    label: 'QC Gate',
    barClass: 'bg-sky-500',
    borderClass: 'border-sky-300 dark:border-sky-700',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  decision: {
    label: 'Keputusan',
    barClass: 'bg-amber-500',
    borderClass: 'border-amber-300 dark:border-amber-700',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  system: {
    label: 'DealPOS',
    barClass: 'bg-indigo-500',
    borderClass: 'border-indigo-300 dark:border-indigo-700',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  end: {
    label: 'Selesai',
    barClass: 'bg-rose-500',
    borderClass: 'border-rose-300 dark:border-rose-700',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

export const SOP_NODE_WIDTH = 264;
export const SOP_NODE_HEIGHT_EST = 265;

export function getSopNodeTypeMeta(type: string) {
  return SOP_NODE_TYPE_META[(type as SopNodeType) || 'process'] || SOP_NODE_TYPE_META.process;
}

export function inferSopStepPic(text: string, fallbackPic?: string): string {
  const t = String(text || '').toLowerCase();
  if (/dealpos|surat jalan|invoice|mutasi|nota|email|tagihan|rekap|arsip|resi/.test(t)) return 'Admin WH';
  if (/penjahit|alter|permak/.test(t)) return 'Penjahit Alter';
  if (/cctv|banding|customer|qiscus|t&c/.test(t)) return 'CS & CRS';
  if (/kurir|driver|pickup/.test(t)) return 'Driver / Kurir';
  if (/hangtag|barcode|wash instruction|sampling|ratio 4/.test(t)) return 'QC 5 & 6 (New Arrival)';
  if (/qc pass|noda|bau|jahitan|make-up/.test(t)) return 'QC 3 & 4 (QC Pass)';
  if (/pick|alfabetis|plot|rak|display live|stiker "live"|steam/.test(t)) return 'QC 1 & 2 (Picker / Assistant)';
  if (/koli|trolley|kemas|kardus|cuci|spot|k3|listrik|consumables/.test(t)) return 'OB / Helper';
  if (/acc|persetujuan|md\/fd|alokasi/.test(t)) return 'Tim MD / FD / PA';
  return fallbackPic || 'Admin WH';
}

export function parseSopPics(pic?: string, pics?: string[]): string[] {
  const source =
    Array.isArray(pics) && pics.length > 0
      ? pics
      : String(pic || '')
          .split(',')
          .map((x) => x.trim());
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of source) {
    const clean = String(item || '').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function formatSopPics(pics: string[]): string {
  return parseSopPics(undefined, pics).join(', ');
}

export function formatSopChecklistLine(step: SopGuideStep): string {
  const cleanText = String(step.text || '').trim();
  const cleanPic = formatSopPics(parseSopPics(step.pic, step.pics));
  if (!cleanText && !cleanPic) return '';
  return cleanPic ? `${cleanText} [PIC: ${cleanPic}]` : cleanText;
}

export function parseSopChecklistLine(line: string, fallbackPic: string, idx: number, nodeId?: string): SopGuideStep {
  const raw = String(line || '').trim();
  const match = raw.match(/^(.*?)\s*\[PIC:\s*([^\]]+)\]\s*$/i);
  const stableId = `sop_${nodeId || 'n'}_${idx}`;
  if (match) {
    const parsedPics = parseSopPics(match[2]);
    return {
      id: stableId,
      text: match[1].trim(),
      pic: formatSopPics(parsedPics),
      pics: parsedPics,
    };
  }
  const inferred = parseSopPics(inferSopStepPic(raw, fallbackPic));
  return {
    id: stableId,
    text: raw,
    pic: formatSopPics(inferred),
    pics: inferred,
  };
}

export function ensureSopSteps(node: SopWorkflowNode | null | undefined): SopGuideStep[] {
  if (!node) return [];
  if (Array.isArray(node.sopSteps) && node.sopSteps.length > 0) {
    return node.sopSteps;
  }
  if (Array.isArray(node.sopSteps) && (!Array.isArray(node.checklist) || node.checklist.length === 0)) {
    return node.sopSteps;
  }
  const rawChecklist = Array.isArray(node.checklist) ? node.checklist : [];
  return rawChecklist.map((line, idx) => parseSopChecklistLine(line, node.pic, idx, node.id));
}

export function syncSopStepsToNode(node: SopWorkflowNode, steps: SopGuideStep[]): SopWorkflowNode {
  return {
    ...node,
    sopSteps: steps,
    checklist: steps.map(formatSopChecklistLine).filter(Boolean),
  };
}

export function formatTodayIndoDate(): string {
  try {
    return new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '27 Desember 2026';
  }
}

export function isValidSopImageUrl(url?: string): boolean {
  if (!url) return false;
  const clean = url.trim();
  return clean.startsWith('https://') || clean.startsWith('http://') || clean.startsWith('/sop/');
}

export function sanitizeWorkflowNoBase64(wf: SopWorkflowModule): SopWorkflowModule {
  return {
    ...wf,
    nodes: (wf.nodes || []).map((n) => ({
      ...n,
      customImg: isValidSopImageUrl(n.customImg) ? n.customImg!.trim() : '',
    })),
  };
}

export function computeSopSimOrder(wf: SopWorkflowModule | null | undefined): string[] {
  if (!wf || !Array.isArray(wf.nodes) || wf.nodes.length === 0) return [];
  const order: string[] = [];
  const visited = new Set<string>();
  const nodeMap = new Map(wf.nodes.map((n) => [n.id, n]));
  const start = wf.nodes.find((n) => n.type === 'start') || wf.nodes[0];

  const dfs = (node: SopWorkflowNode | undefined) => {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);
    order.push(node.id);
    (node.next || []).forEach((c) => {
      dfs(nodeMap.get(c.targetId));
    });
  };
  dfs(start);
  wf.nodes.forEach((n) => {
    if (!visited.has(n.id)) order.push(n.id);
  });
  return order;
}

export function autoLayoutSopWorkflow(wf: SopWorkflowModule): SopWorkflowModule {
  if (!wf.nodes || wf.nodes.length === 0) return wf;
  const nodeMap = new Map(wf.nodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  const columns: Record<number, SopWorkflowNode[]> = {};
  const queue: Array<{ node: SopWorkflowNode; col: number }> = [];

  const startNode = wf.nodes.find((n) => n.type === 'start') || wf.nodes[0];
  queue.push({ node: startNode, col: 0 });
  visited.add(startNode.id);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (!columns[curr.col]) columns[curr.col] = [];
    columns[curr.col].push(curr.node);

    (curr.node.next || []).forEach((c) => {
      const target = nodeMap.get(c.targetId);
      if (target && !visited.has(target.id)) {
        visited.add(target.id);
        queue.push({ node: target, col: curr.col + 1 });
      }
    });
  }

  let maxCol = Math.max(0, ...Object.keys(columns).map(Number));
  wf.nodes.forEach((n) => {
    if (!visited.has(n.id)) {
      maxCol += 1;
      columns[maxCol] = [n];
    }
  });

  const posMap = new Map<string, { x: number; y: number }>();
  Object.keys(columns).forEach((colStr) => {
    const col = Number(colStr);
    columns[col].forEach((n, rowIdx) => {
      posMap.set(n.id, { x: 40 + col * 355, y: 40 + rowIdx * 320 });
    });
  });

  return {
    ...wf,
    nodes: wf.nodes.map((n) => {
      const pos = posMap.get(n.id);
      return pos ? { ...n, x: pos.x, y: pos.y } : n;
    }),
  };
}

export function buildSopMarkdown(wf: SopWorkflowModule): string {
  const lines: string[] = [
    `# ${wf.docCode} — ${wf.title}`,
    `- **Revisi:** ${wf.version} | **Fase:** ${wf.phase}`,
    `- **Owner:** ${wf.owner} | **Berlaku:** ${wf.effectiveDate}`,
    `- **Lingkup:** ${wf.scope}`,
    '',
  ];
  (wf.nodes || []).forEach((n, idx) => {
    const steps = ensureSopSteps(n);
    const nodePicStr = formatSopPics(parseSopPics(n.pic, n.pics)) || '-';
    lines.push(`## ${idx + 1}. [${n.code}] ${n.title}`);
    lines.push(`- **Zona Fisik:** ${n.zone || '-'} | **PIC Utama:** ${nodePicStr} | **SLA:** ${n.sla || '-'}`);
    lines.push(`- **Ringkasan:** ${n.desc}`);
    lines.push(`- **Urutan Panduan SOP:**`);
    steps.forEach((s, si) => {
      const stepPicStr = formatSopPics(parseSopPics(s.pic, s.pics)) || '-';
      lines.push(`  ${si + 1}. ${s.text} *(PIC: ${stepPicStr})*`);
    });
    if (n.risk) lines.push(`- **Risiko/Larangan:** ${n.risk}`);
    lines.push('');
  });
  return lines.join('\n');
}

export interface SopSearchResult {
  workflowId: string;
  docCode: string;
  workflowTitle: string;
  nodeId: string;
  nodeCode: string;
  nodeTitle: string;
  pic: string;
  zone: string;
  matchSnippet: string;
}

export function searchAllSopWorkflows(workflows: SopWorkflowModule[], query: string): SopSearchResult[] {
  const clean = String(query || '').trim().toLowerCase();
  if (!clean) return [];
  const tokens = clean.split(/\s+/).filter(Boolean);
  const results: SopSearchResult[] = [];

  for (const wf of workflows) {
    for (const node of wf.nodes || []) {
      const steps = ensureSopSteps(node);
      const nodePicStr = formatSopPics(parseSopPics(node.pic, node.pics));
      const stepTexts = steps.map((s) => `${s.text} ${formatSopPics(parseSopPics(s.pic, s.pics))}`).join(' ');
      const haystack = [
        wf.docCode,
        wf.title,
        wf.owner,
        node.code,
        node.title,
        nodePicStr,
        node.zone,
        node.sla,
        node.desc,
        node.risk,
        (node.tools || []).join(' '),
        stepTexts,
      ]
        .join(' ')
        .toLowerCase();

      if (tokens.every((tk) => haystack.includes(tk))) {
        const matchedStep = steps.find((s) => {
          const sPic = formatSopPics(parseSopPics(s.pic, s.pics));
          return tokens.some((tk) => `${s.text} ${sPic}`.toLowerCase().includes(tk));
        });
        const snippet = matchedStep
          ? `${matchedStep.text} (${formatSopPics(parseSopPics(matchedStep.pic, matchedStep.pics)) || '-'})`
          : node.desc.slice(0, 110);
        results.push({
          workflowId: wf.id,
          docCode: wf.docCode,
          workflowTitle: wf.title,
          nodeId: node.id,
          nodeCode: node.code,
          nodeTitle: node.title,
          pic: nodePicStr,
          zone: node.zone,
          matchSnippet: snippet,
        });
      }
    }
  }
  return results.slice(0, 50);
}

export function cloneDefaultSopWorkflows(): SopWorkflowModule[] {
  return JSON.parse(JSON.stringify(DEFAULT_SOP_WORKFLOWS)) as SopWorkflowModule[];
}

export const DEFAULT_SOP_WORKFLOWS: SopWorkflowModule[] = [
  /* MODUL 1: INBOUND PRODUKSI */
  {
    id: 'wf-inbound-prod',
    isRecommendedGap: false,
    docCode: 'SOP-INB-01',
    version: 'Rev 2.0',
    phase: 'Improvement Design',
    title: '1. Inbound Produksi (Penerimaan s/d Siap Distribusi)',
    owner: 'Warehouse / Kepala Gudang & QC 5-6',
    effectiveDate: '27 Desember 2026',
    category: 'Inbound',
    sortOrder: 1,
    scope: 'Alur fisik lapangan kedatangan barang produksi Lokal maupun China/Kargo: penerimaan koli, QC sampling 4:10, laporan penerimaan & audit konflik (kondisi/nota/SJ), karantina produk bermasalah, masuk penyimpanan bebas konflik, QC full & pasang tag/barcode, penanganan reject/perbaikan, hingga serah terima ke Distribusi.',
    nodes: [
      {
        id: 'ip1', code: 'INB-01', type: 'start', x: 40, y: 40,
        title: 'Penerimaan Fisik & Bongkar Koli',
        pic: 'Warehouse / Kepala Gudang', sla: 'Hari H Kedatangan',
        zone: 'Zona Loading IN / Receiving',
        tools: ['Surat Jalan Fisik', 'Kamera HP', 'Form Terima Koli'],
        anim: 'inbound-cargo', customImg: '',
        desc: 'Terima barang dari konveksi lokal atau kargo China di area Loading IN. Hitung jumlah koli fisik sesuai Surat Jalan, cek kondisi luar kemasan (basah/sobek/kurang), dan ambil foto dokumentasi koli bersama surat jalan.',
        checklist: [
          'Bongkar koli dari armada vendor/kargo ke Zona Loading IN [PIC: OB / Helper]',
          'Hitung jumlah koli fisik & cocokkan dengan Surat Jalan kurir/vendor [PIC: Warehouse / Kepala Gudang]',
          'Periksa kondisi luar kemasan koli (utuh, kering, tidak robek) & foto bersama SJ [PIC: Admin WH]',
          'Sisihkan 1 pcs sample per varian baru untuk kebutuhan photoshoot [PIC: QC 5 & 6 (New Arrival)]',
        ],
        risk: 'Dilarang tanda tangan terima beres sebelum jumlah koli cocok atau catatan kekurangan/kerusakan ditulis jelas di Surat Jalan.',
        next: [{ targetId: 'ip2', label: 'Bongkar & Cek' }],
      },
      {
        id: 'ip2', code: 'INB-02', type: 'qc', x: 385, y: 40,
        title: 'Proses QC Sampling (Ratio 4 : 10)',
        pic: 'QC 5 & 6 (New Arrival)', sla: 'Max 4 Jam',
        zone: 'Meja QC Sampling & Full',
        tools: ['List Upload MD', 'Sample Referensi BIS', 'Meteran Ukur'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Buka koli secara acak dan lakukan pemeriksaan tahap 1 (partial sampling rasio 4 dari 10 pcs). Cocokkan model, bahan, warna, detail ukuran (khususnya restock/BIS terhadap sample referensi), dan kualitas jahitan dasar.',
        checklist: [
          'Cek kesesuaian model, warna, dan size terhadap list order / sample BIS [PIC: QC 5 & 6 (New Arrival)]',
          'Ambil sampling acak merata antar koli dengan rasio 4 : 10 pcs [PIC: QC 5 & 6 (New Arrival)]',
          'Catat temuan awal: cacat jahitan, noda, salah warna/size, atau qty kurang [PIC: Admin WH]',
        ],
        risk: 'Mengambil sampel hanya dari 1 koli teratas berisiko meloloskan defect massal di koli bawah.',
        next: [{ targetId: 'ip3', label: 'Buat Laporan' }],
      },
      {
        id: 'ip3', code: 'INB-03', type: 'process', x: 730, y: 40,
        title: 'Laporan Penerimaan & Audit Konflik',
        pic: 'Admin WH', sla: 'Hari H / Max H+1',
        zone: 'Zona Loading IN / Receiving',
        tools: ['Email ke MD/Buyer/FD', 'Nota Tagihan', 'Surat Jalan'],
        anim: 'email-notify', customImg: '',
        desc: 'Susun laporan penerimaan resmi ke SPV MD / Buyer / FD. Wajib mencantumkan rincian qty diterima serta seluruh kendala: kondisi penerimaan fisik, kesesuaian dengan nota tagihan, dan konflik Surat Jalan.',
        checklist: [
          'Rekap qty per SKU/warna/size yang diterima secara fisik [PIC: Admin WH]',
          'Laporkan kendala kondisi fisik, selisih nota tagihan, dan konflik Surat Jalan [PIC: Admin WH]',
          'Kirim laporan penerimaan via email ke MD / Buyer & FD untuk verifikasi [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Barang dengan selisih nota atau konflik SJ wajib dihitung ulang bersama saksi agar klaim vendor kuat.',
        next: [{ targetId: 'ip4', label: 'Cek Status Konflik' }],
      },
      {
        id: 'ip4', code: 'INB-04', type: 'decision', x: 730, y: 365,
        title: 'Ada Konflik SJ / Nota / Sampling Gagal?',
        pic: 'Warehouse / Kepala Gudang', sla: 'Real-time',
        zone: 'Zona Loading IN / Receiving',
        tools: ['Berita Acara Selisih', 'Konfirmasi MD/FD'],
        anim: 'decision-gate', customImg: '',
        desc: 'Keputusan gerbang lapangan sebelum barang boleh masuk penyimpanan atau lanjut QC full. Jika ada konflik nota/SJ atau masalah kualitas masif, isolasi ke Zona Karantina.',
        checklist: [
          'Pastikan tidak ada konflik qty, nota, maupun warna/model [PIC: Warehouse / Kepala Gudang]',
          'Konfirmasi arahan tertulis MD/FD bila ditemukan masalah [PIC: Tim MD / FD / PA]',
        ],
        risk: 'Jangan pernah mencampur barang berkonflik dengan stok bebas masalah di rak gudang.',
        next: [
          { targetId: 'ip4b', label: 'Ada Konflik' },
          { targetId: 'ip5', label: 'Clear (Aman)' },
        ],
      },
      {
        id: 'ip4b', code: 'INB-04B', type: 'process', x: 1085, y: 365,
        title: 'Karantina Produk Bermasalah',
        pic: 'Warehouse / Kepala Gudang', sla: 'Sampai Clear MD/FD',
        zone: 'Zona Karantina Bermasalah',
        tools: ['Label HOLD / KARANTINA', 'Area Berbatas Fisik'],
        anim: 'quarantine-zone', customImg: '',
        desc: 'Pindahkan fisik barang bermasalah/konflik ke Zona Karantina terpisah dan tempel stiker "HOLD — KARANTINA" beserta nomor laporan. Tunggu keputusan tertulis dari MD/FD.',
        checklist: [
          'Pindahkan fisik koli/barang ke Zona Karantina terpisah dari stok normal [PIC: OB / Helper]',
          'Tempel label HOLD berisi tanggal, SKU, qty, dan jenis konflik [PIC: Admin WH]',
          'Follow up keputusan MD/FD hingga konflik dinyatakan selesai (Clear) [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Barang karantina tanpa label jelas rawan terambil picker atau terhitung sebagai stok siap jual.',
        next: [{ targetId: 'ip5', label: 'Konflik Selesai' }],
      },
      {
        id: 'ip5', code: 'INB-05', type: 'process', x: 385, y: 365,
        title: 'Kirim ke Area Penyimpanan (Clear)',
        pic: 'OB / Helper', sla: '2 Jam setelah Clear',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Trolley', 'Penanda Kode Kedatangan'],
        anim: 'picking-rack', customImg: '',
        desc: 'Setelah tidak ada konflik nota/SJ/kualitas awal, pindahkan koli yang sudah clear ke area penyimpanan sementara / staging antrean QC Full sesuai prioritas jadwal publish MD.',
        checklist: [
          'Tandai kode penerimaan & jadwal target publish MD pada setiap koli [PIC: Admin WH]',
          'Pindahkan & susun rapi di area penyimpanan staging agar tidak lembab/tertindih [PIC: OB / Helper]',
          'Catat lokasi penyimpanan sementara agar mudah ditarik tim QC [PIC: QC 5 & 6 (New Arrival)]',
        ],
        risk: 'Urutkan posisi koli berdasarkan deadline publish agar barang urgent tidak tertimbun di belakang.',
        next: [{ targetId: 'ip6', label: 'Jadwal QC Full' }],
      },
      {
        id: 'ip6', code: 'INB-06', type: 'qc', x: 40, y: 365,
        title: 'QC Full 100% & Pasang Tag / Barcode',
        pic: 'QC 5 & 6 (New Arrival)', sla: 'Sesuai Deadline MD',
        zone: 'Meja QC Sampling & Full',
        tools: ['Hangtag Reguler/CHIC', 'Stiker Size', 'Barcode', 'Wash Care'],
        anim: 'packing-box', customImg: '',
        desc: 'Pemeriksaan menyeluruh (jahitan, noda, kancing/resleting, bau, kelengkapan). Pasang hangtag (Reguler + CHIC jika kategori CHIC), stiker size, barcode rapi, sisipkan Wash Instruction (warna gelap/rajut), lalu lipat rapi dengan plastik seal bersih.',
        checklist: [
          'Cek fisik 100% sesuai standar QC PASS dan potong benang lebih [PIC: QC 5 & 6 (New Arrival)]',
          'Pasang Hangtag (+ tag CHIC), stiker size, dan barcode produk dengan rapi [PIC: QC 5 & 6 (New Arrival)]',
          'Sisipkan form Wash Instruction untuk warna pekat / bahan rajut [PIC: QC 5 & 6 (New Arrival)]',
          'Lipat rapi & ganti plastik seal bila lusuh; pasang identitas juga pada barang reject [PIC: QC 5 & 6 (New Arrival)]',
        ],
        risk: 'Salah tempel barcode atau stiker size menyebabkan salah kirim massal ke toko dan marketplace.',
        next: [{ targetId: 'ip7', label: 'Sortir Hasil QC' }],
      },
      {
        id: 'ip7', code: 'INB-07', type: 'decision', x: 40, y: 690,
        title: 'Sortir Fisik: Lolos vs Reject/Defect?',
        pic: 'QC 5 & 6 (New Arrival)', sla: 'Real-time',
        zone: 'Meja QC Sampling & Full',
        tools: ['Keranjang PASS', 'Keranjang REJECT'],
        anim: 'decision-gate', customImg: '',
        desc: 'Pisahkan fisik produk lulus 100% (PASS) untuk masuk persiapan Distribusi & mutasi stok, sedangkan produk reject diarahkan ke jalur Perbaikan/Defect.',
        checklist: [
          'Hitung total pcs PASS dan total pcs REJECT per SKU/size [PIC: QC 5 & 6 (New Arrival)]',
          'Serahkan angka final QC ke Admin WH untuk mutasi masuk DealPOS [PIC: Admin WH]',
        ],
        risk: 'Pastikan (PASS + REJECT) cocok 100% dengan qty penerimaan awal.',
        next: [
          { targetId: 'ip8', label: 'Lolos -> Distribusi' },
          { targetId: 'ip7b', label: 'Reject / Defect' },
        ],
      },
      {
        id: 'ip7b', code: 'INB-07B', type: 'process', x: 385, y: 690,
        title: 'Penanganan Reject/Defect [Perbaikan]',
        pic: 'Warehouse / Kepala Gudang', sla: 'Max 2 Hari Kerja',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Form Defect', 'SJ Retur Vendor', 'Modul Perbaikan'],
        anim: 'repair-wash', customImg: '',
        desc: 'Pindahkan fisik barang reject ke Zona Perbaikan. Kelompokkan: bisa diperbaiki internal (Cuci/Permak), retur vendor konveksi, atau pengajuan ACC Defect (lihat Modul 5).',
        checklist: [
          'Catat jenis defect, jumlah, dan penyebab untuk laporan ke tim FD [PIC: Admin WH]',
          'Pisahkan jalur fisik: Cuci/Permak Internal vs Retur Vendor vs Defect Permanen [PIC: Warehouse / Kepala Gudang]',
          'Barang selesai perbaikan wajib lolos QC ulang sebelum masuk stok [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Menumpuk barang reject terlalu lama menghambat pelaporan produksi dan modal tertahan.',
        next: [{ targetId: 'ip8', label: 'Selesai Perbaikan' }],
      },
      {
        id: 'ip8', code: 'INB-08', type: 'end', x: 730, y: 690,
        title: 'Serah Terima ke Area Distribusi',
        pic: 'Admin WH', sla: 'Hari H Selesai QC',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['DealPOS (Mutasi Masuk)', 'Laporan Akhir QC'],
        anim: 'loading-out', customImg: '',
        desc: 'Stok yang sudah PASS, ber-barcode, dan terdata di DealPOS diserahkan fisik ke Zona Alokasi & Distribusi (lanjut Modul 2) untuk dibagi ke Store dan rak buffer.',
        checklist: [
          'Input mutasi stok masuk sesuai qty PASS final di DealPOS [PIC: Admin WH]',
          'Serahkan fisik barang + rekap qty final ke PIC Distribusi [PIC: OB / Helper]',
          'Kirim email selesai pengerjaan New Arrival ke MD & FD [PIC: Admin WH]',
        ],
        risk: 'Distribusi fisik tidak boleh berjalan sebelum qty PASS final dicocokkan dengan mutasi masuk.',
        next: [],
      },
    ],
  },

  /* MODUL 2: DISTRIBUSI */
  {
    id: 'wf-distribusi',
    isRecommendedGap: false,
    docCode: 'SOP-DST-01',
    version: 'Rev 2.0',
    phase: 'Improvement Design',
    title: '2. Distribusi Store (Alokasi, Loading OUT & Buffer)',
    owner: 'Admin WH & QC Assistant / OB',
    effectiveDate: '27 Desember 2026',
    category: 'Distribusi',
    sortOrder: 2,
    scope: 'Alur fisik pembagian stok NewUP dan Refill ke seluruh Boutique Store serta penyimpanan sisa stok buffer ke rak storage: persiapan alokasi, scan pengecekan keluar, cetak Surat Jalan sesuai hasil cek, packing & marking tujuan, staging Loading OUT, dan putaway buffer.',
    nodes: [
      {
        id: 'd1', code: 'DST-01', type: 'start', x: 40, y: 50,
        title: 'Persiapan Pembagian Stok Sesuai Alokasi',
        pic: 'Admin WH', sla: 'Max 2 Jam',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['Sheet Alokasi MD', 'Keranjang Per Store'],
        anim: 'picking-rack', customImg: '',
        desc: 'Terima list alokasi distribusi (NewUP/Refill) dari tim MD. Siapkan keranjang/area fisik terpisah per store tujuan (MKG, La Vela, dll.) dan bagi fisik produk sesuai SKU, warna, size, serta qty alokasi.',
        checklist: [
          'Cetak/buka daftar alokasi distribusi per store dari tim MD [PIC: Admin WH]',
          'Siapkan keranjang/tumpukan fisik berlabel nama store & bagi sesuai alokasi [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Pisahkan stok alokasi store dari sisa stock buffer gudang [PIC: QC 1 & 2 (Picker / Assistant)]',
        ],
        risk: 'Jika fisik stok kurang dari rencana alokasi MD, konfirmasi MD dulu sebelum barang dipacking.',
        next: [
          { targetId: 'd2', label: 'Stok Alokasi Store' },
          { targetId: 'd6', label: 'Sisa Stock Buffer' },
        ],
      },
      {
        id: 'd2', code: 'DST-02', type: 'qc', x: 390, y: 50,
        title: 'Scan Pengecekan Keluar Barang',
        pic: 'Admin WH', sla: '30 Menit / Store',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['Scanner Barcode', 'Sheet / DealPOS Scan Out'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Lakukan SCAN OUT setiap pcs barang yang sudah disiapkan per store. Pastikan hasil scan fisik cocok 100% dengan SKU, warna, size, dan qty—hindari hitung mata saja.',
        checklist: [
          'Scan barcode setiap pcs barang keluar per tujuan store [PIC: Admin WH]',
          'Verifikasi total qty scan cocok dengan hitungan fisik & daftar alokasi [PIC: Admin WH]',
          'Pastikan hangtag, stiker size, dan plastik seal terpasang rapi [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Salah size/SKU tanpa scan memicu klaim selisih penerimaan saat tiba di store.',
        next: [{ targetId: 'd3', label: 'Hasil Scan Valid' }],
      },
      {
        id: 'd3', code: 'DST-03', type: 'system', x: 745, y: 50,
        title: 'Buat Dokumen Surat Jalan (Sesuai Hasil Cek)',
        pic: 'Admin WH', sla: '15 Menit / Store',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['DealPOS', 'Printer Surat Jalan'],
        anim: 'dealpos-sync', customImg: '',
        desc: 'Terbitkan dan cetak Surat Jalan / Transfer Order di DealPOS berdasarkan hasil aktual SCAN OUT (bukan estimasi awal). Lampirkan 1 rangkap SJ di paket dan 1 arsip tanda terima driver.',
        checklist: [
          'Buat Surat Jalan di DealPOS sesuai data aktual hasil scan keluar [PIC: Admin WH]',
          'Cetak dokumen Surat Jalan & cek ulang nama store serta total pcs [PIC: Admin WH]',
          'Serahkan fisik barang + Surat Jalan kepada OB/Helper untuk packing [PIC: OB / Helper]',
        ],
        risk: 'Dilarang mencetak Surat Jalan sebelum scan fisik selesai dilakukan.',
        next: [{ targetId: 'd4', label: 'Serah ke Packing' }],
      },
      {
        id: 'd4', code: 'DST-04', type: 'process', x: 745, y: 375,
        title: 'Packing & Marking Sesuai Tujuan',
        pic: 'OB / Helper', sla: '30 Menit / Store',
        zone: 'Meja Packing & Ceklis Order',
        tools: ['Kardus/Karung Packing', 'Label Marking', 'Lakban'],
        anim: 'packing-box', customImg: '',
        desc: 'Kemas barang per store dengan rapi dan aman. Pasang marking/label tujuan jelas pada setiap koli: Nama Store Tujuan, Nomor Surat Jalan, dan Urutan Koli (contoh: "MKG — Koli 1/3").',
        checklist: [
          'Kemas barang per store tanpa mencampur barang store lain [PIC: OB / Helper]',
          'Sertakan dokumen Surat Jalan sesuai paket tujuan [PIC: Admin WH]',
          'Tempel marking jelas: Nama Store, No. SJ, dan Jumlah Koli (1/N) [PIC: OB / Helper]',
        ],
        risk: 'Koli tanpa nomor urut (1/3, 2/3, 3/3) rawan tertinggal sebagian saat muat.',
        next: [{ targetId: 'd5', label: 'Pindah ke Bay Kirim' }],
      },
      {
        id: 'd5', code: 'DST-05', type: 'end', x: 390, y: 375,
        title: 'Simpan di Loading OUT & Tunggu Jadwal Kirim',
        pic: 'OB / Helper', sla: 'Sesuai Jadwal Driver',
        zone: 'Zona Loading OUT (Staging Kirim)',
        tools: ['Gsheet Pengiriman', 'Buku Serah Terima Kurir'],
        anim: 'loading-out', customImg: '',
        desc: 'Susun seluruh koli siap kirim di Zona Loading OUT terkelompok per rute/store. Catat di Gsheet pengiriman. Saat jadwal kirim tiba, hitung koli bersama driver/kurir dan minta tanda tangan serah terima.',
        checklist: [
          'Susun koli di Zona Loading OUT sesuai kelompok rute/store tujuan [PIC: OB / Helper]',
          'Catat daftar koli siap kirim & nomor SJ pada log/Gsheet pengiriman [PIC: Admin WH]',
          'Serah terima fisik koli bersama driver dengan tanda tangan & foto muat [PIC: Driver / Kurir]',
        ],
        risk: 'Jangan meletakkan barang inbound atau barang belum dicek di area Loading OUT.',
        next: [],
      },
      {
        id: 'd6', code: 'DST-06', type: 'end', x: 40, y: 375,
        title: 'Stock Buffer Simpan ke Rak Penyimpanan',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: 'Hari H Alokasi',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Label Rak Alfabetis', 'Form Lokasi Stok'],
        anim: 'picking-rack', customImg: '',
        desc: 'Sisa stok yang tidak didistribusikan ke store (Stock Buffer / Stok Online) disimpan rapi ke rak penyimpanan sesuai aturan ploting alfabetis nama produk.',
        checklist: [
          'Ploting produk buffer berdasarkan urutan alfabetis nama/identitas produk [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Gabungkan ke plot eksisting jika stok varian yang sama masih ada di rak [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Pastikan label nama produk/SKU menghadap depan agar mudah picking [PIC: QC 1 & 2 (Picker / Assistant)]',
        ],
        risk: 'Menaruh buffer di rak acak non-alfabetis memperlambat picking dan menimbulkan status stok hilang.',
        next: [],
      },
    ],
  },

  /* MODUL 3A: PESANAN (MARKETPLACE, MANUAL/ALTER & INTERNAL) */
  {
    id: 'wf-pesanan-outbound',
    isRecommendedGap: false,
    docCode: 'SOP-ORD-01',
    version: 'Rev 2.0',
    phase: 'Scaling (WMS)',
    title: '3A. Pesanan: Marketplace, Manual/Alter & Internal Request',
    owner: 'CS Support, Admin WH & Picker/QC',
    effectiveDate: '27 Desember 2026',
    category: 'Outbound',
    sortOrder: 3,
    scope: 'Alur fisik lapangan untuk 3 jalur pesanan keluar: (1) Marketplace/Web, (2) Manual Store & Alterasi Tailoring (MSLVT/MSMKG), dan (3) Internal Request (PR Seeding KOL, Hampers Box Pink, Endorsement HO).',
    nodes: [
      {
        id: 'o1', code: 'ORD-01', type: 'start', x: 40, y: 345,
        title: 'Sortir Jalur Pesanan Masuk',
        pic: 'CS Support', sla: 'Tiap 1 Jam',
        zone: 'Meja Packing & Ceklis Order',
        tools: ['WMS Chocochips', 'Email Store/PA', 'Printer Resi'],
        anim: 'order-sync', customImg: '',
        desc: 'Pilah pesanan keluar berdasarkan sumber & prioritas pengerjaan lapangan: Jalur Marketplace (Instant/Sameday/Reguler), Jalur Manual/Alter Store, atau Jalur Internal Request.',
        checklist: [
          'Kelompokkan prioritas: Instant/Sameday dulu sebelum Reguler [PIC: CS Support]',
          'Pisahkan Pick List Marketplace, Form Manual/Alter, dan Request Internal [PIC: CS Support]',
          'Verifikasi alamat, notes khusus (jam pickup GoSend/alterasi), dan status bayar [PIC: Admin WH]',
        ],
        risk: 'Order Manual/Internal yang tercampur di tumpukan pick list marketplace berisiko terlewat deadline.',
        next: [
          { targetId: 'o2a', label: 'Marketplace' },
          { targetId: 'o2b', label: 'Manual / Alter' },
          { targetId: 'o2c', label: 'Internal Request' },
        ],
      },
      {
        id: 'o2a', code: 'ORD-2A', type: 'process', x: 395, y: 30,
        title: 'Jalur Marketplace: Batching & Picking Rak',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: '20 Menit / Batch',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Pick List Batch', 'Keranjang Ekspedisi'],
        anim: 'picking-rack', customImg: '',
        desc: 'Picker mengambil barang dari rak alfabetis sesuai Pick List per batch (B1-INSTAN, B2-SAMEDAY, B3-SPX, B4-JNE). Sortir keranjang Waiting List QC PASS berdasarkan ekspedisi.',
        checklist: [
          'Ambil SKU, warna, size, dan qty persis sesuai Pick List [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Pisahkan fisik keranjang berdasarkan kurir/prioritas cut-off [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Lapor Admin WH segera jika fisik stok di rak tidak ditemukan [PIC: Admin WH]',
        ],
        risk: 'Mengambil stok tanpa mengikuti urutan prioritas batch membuat kurir Instant/Sameday terlambat.',
        next: [{ targetId: 'o3', label: 'Masuk Meja QC' }],
      },
      {
        id: 'o2b', code: 'ORD-2B', type: 'process', x: 395, y: 345,
        title: 'Jalur Manual / Alter (Boutique Tailoring)',
        pic: 'Admin WH', sla: 'Sesuai Jadwal Store',
        zone: 'Area Alterasi / Tailoring',
        tools: ['Form Store Order (MSLVT/MSMKG)', 'DealPOS', 'Penjahit Alter'],
        anim: 'repair-wash', customImg: '',
        desc: 'Pick barang pesanan manual store. Jika ada permintaan alterasi (potong/kecilkan), tempel kartu instruksi ukuran alter yang jelas, serahkan ke penjahit tailoring, dan catat jadwal selesai.',
        checklist: [
          'Picking SKU sesuai Order ID Store & lakukan mutasi DealPOS [PIC: Admin WH]',
          'Lampirkan detail ukuran alter & nama customer/PIC store lalu kerjakan jahit [PIC: Penjahit Alter]',
          'Ukur ulang hasil jahitan alterasi terhadap catatan PIC Store sebelum QC PASS [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Jangan mengirim pesanan alter tanpa mengukur ulang hasil jahitan penjahit.',
        next: [{ targetId: 'o3', label: 'Selesai Alter -> QC' }],
      },
      {
        id: 'o2c', code: 'ORD-2C', type: 'process', x: 395, y: 660,
        title: 'Jalur Internal Request (PR Seeding / Hampers)',
        pic: 'Admin WH', sla: 'Hari H Request',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['Email PA/Marketing', 'DealPOS (#TO.OMP)', 'Box Pink KOL'],
        anim: 'dealpos-sync', customImg: '',
        desc: 'Pick barang untuk PR Seeding KOL, Hampers, atau kebutuhan HO. Terbitkan Transfer Order DealPOS (#TO.OMP). Cek email terakhir untuk memastikan tidak ada revisi alamat.',
        checklist: [
          'Picking & SCAN OUT fisik barang sesuai request PA/Marketing [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Buat Transfer Order DealPOS (#TO.OMP) sebelum dikemas [PIC: Admin WH]',
          'Cek revisi alamat terakhir di email & siapkan Box Pink/Hampers bila diminta [PIC: Admin WH]',
        ],
        risk: 'PR Seeding KOL sering ada revisi alamat mendadak di email—wajib cek balasan terakhir.',
        next: [{ targetId: 'o3', label: 'Masuk Meja QC' }],
      },
      {
        id: 'o3', code: 'ORD-03', type: 'qc', x: 750, y: 345,
        title: 'QC PASS Ketat & Ceklis Akhir',
        pic: 'QC 3 & 4 (QC Pass)', sla: '3-5 Menit / Pcs',
        zone: 'Meja QC Sampling & Full',
        tools: ['Stiker QC PASS', 'Form Wash Care', 'Label Resi'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Periksa identitas (hangtag, barcode, stiker size, set atasan+bawahan) dan kualitas fisik (jahitan, noda, bau, kancing/resleting). WAJIB tempel stiker "QC PASS" untuk order online lalu ceklis 1-per-1 dengan label resi.',
        checklist: [
          'Pastikan SKU, warna, dan size fisik cocok 100% dengan resi/dokumen kirim [PIC: QC 3 & 4 (QC Pass)]',
          'Cek noda, jahitan, bau parfum/rokok, aksesoris, dan sisipkan Wash Instruction [PIC: QC 3 & 4 (QC Pass)]',
          'Tempel stiker "QC PASS" (wajib order online) sebelum masuk plastik/box [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Bila ditemukan reject saat QC PASS, segera tarik stok pengganti atau info CS (Pending).',
        next: [{ targetId: 'o4', label: 'Lulus Ceklis' }],
      },
      {
        id: 'o4', code: 'ORD-04', type: 'process', x: 1105, y: 175,
        title: 'Packing Standar / Khusus (Box Pink)',
        pic: 'CS Support', sla: '15 Menit / Batch',
        zone: 'Meja Packing & Ceklis Order',
        tools: ['Plastik Seal', 'Box Pink / Hampers', 'Lakban & Resi'],
        anim: 'packing-box', customImg: '',
        desc: 'Lipat pakaian rapi, pastikan plastik seal bersih & merekat. Kemas sesuai jalur (polymailer marketplace, boutique manual, atau Box Pink KOL/Hampers), lalu tempel resi.',
        checklist: [
          'Selesaikan packing 1 pesanan tuntas sebelum membuka pesanan lain (anti-tukar resi) [PIC: CS Support]',
          'Pastikan kemasan khusus (Box Pink/Hampers) sesuai instruksi [PIC: OB / Helper]',
          'Tempel label resi datar & barcode terbaca jelas [PIC: CS Support]',
        ],
        risk: 'Menumpuk beberapa baju dan resi sekaligus di meja packing adalah penyebab utama paket tertukar.',
        next: [{ targetId: 'o5', label: 'Siap Pickup' }],
      },
      {
        id: 'o5', code: 'ORD-05', type: 'end', x: 1105, y: 515,
        title: 'Loading OUT, Serah Kurir & Cut-Off Harian',
        pic: 'CS Support', sla: 'Cut-Off 17.00 WIB',
        zone: 'Zona Loading OUT (Staging Kirim)',
        tools: ['Manifest Ekspedisi', 'Email Laporan Cut-Off'],
        anim: 'shipping-courier', customImg: '',
        desc: 'Letakkan paket siap pickup di Zona Loading OUT terpisah per kurir (SPX, JNE, GoSend/Grab). Serahkan dengan scan/manifest kurir, balas resi Manual/Internal via email, dan kirim Laporan Cut-Off Harian.',
        checklist: [
          'Kelompokkan fisik paket di Loading OUT sesuai ekspedisi (SPX/JNE/Instant) [PIC: OB / Helper]',
          'Dokumentasikan serah terima pickup bersama kurir ekspedisi [PIC: Driver / Kurir]',
          'Update resi Manual/PR Seeding ke PIC terkait & kirim PDF Laporan Cut-Off Harian [PIC: CS Support]',
        ],
        risk: 'Paket gagal ter-pickup hari ini wajib dipisahkan dari tumpukan besok dan dilaporkan.',
        next: [],
      },
    ],
  },

  /* MODUL 3B: PESANAN — RETUR & GAGAL KIRIM */
  {
    id: 'wf-pesanan-retur',
    isRecommendedGap: false,
    docCode: 'SOP-RTR-01',
    version: 'Rev 2.0',
    phase: 'Scaling (WMS)',
    title: '3B. Pesanan Retur & Paket Gagal Kirim (CCTV s/d Pengganti)',
    owner: 'CS & CRS / Admin WH / QC',
    effectiveDate: '27 Desember 2026',
    category: 'Retur',
    sortOrder: 4,
    scope: 'Alur fisik lapangan penerimaan barang retur customer (RTR) maupun paket gagal kirim/RTS dari ekspedisi: terima paket, unboxing wajib bawah CCTV, QC kelayakan T&C, banding vs restock/perbaikan, hingga kirim pengganti.',
    nodes: [
      {
        id: 'r1', code: 'RTR-01', type: 'start', x: 40, y: 50,
        title: 'Terima Paket Retur/RTS & Catat Kurir',
        pic: 'CS & CRS', sla: 'Hari H Terima',
        zone: 'Meja CCTV Unboxing Retur',
        tools: ['Buku Terima Paket Retur', 'Tiket RTR'],
        anim: 'inbound-cargo', customImg: '',
        desc: 'Terima fisik paket retur customer maupun paket Gagal Kirim (RTS) dari kurir. Pisahkan langsung ke Meja Retur agar tidak tercampur paket produksi atau outbound.',
        checklist: [
          'Foto kondisi paket tersegel + resi asal sebelum dibuka [PIC: CS & CRS]',
          'Cocokkan nomor pesanan / tiket RTR dengan daftar pengajuan CS [PIC: CS & CRS]',
          'Pisahkan keranjang Retur Customer vs Paket Gagal Kirim (RTS) [PIC: OB / Helper]',
        ],
        risk: 'Paket retur di area umum rawan dibuka tanpa rekaman CCTV.',
        next: [{ targetId: 'r2', label: 'Buka Bawah CCTV' }],
      },
      {
        id: 'r2', code: 'RTR-02', type: 'process', x: 390, y: 50,
        title: 'Unboxing Wajib Bawah CCTV & Scan SKU',
        pic: 'CS & CRS', sla: 'Hari H Terima',
        zone: 'Meja CCTV Unboxing Retur',
        tools: ['Kamera CCTV Aktif', 'Scanner Barcode', 'Rekap Pengembalian'],
        anim: 'return-cctv', customImg: '',
        desc: 'Buka paket tepat di titik sorot CCTV dengan memperlihatkan resi dan isi paket jelas. Catat Tanggal Terima, Tanggal Buka Paket, dan Jam CCTV tepat menitnya, lalu scan barcode produk.',
        checklist: [
          'Tunjukkan resi paket ke arah CCTV sebelum menggunting kemasan [PIC: CS & CRS]',
          'Catat Tanggal Buka Paket & Jam CCTV pada rekap pengembalian harian [PIC: CS & CRS]',
          'Scan barcode fisik produk & cocokkan SKU, warna, size, dan qty [PIC: Admin WH]',
        ],
        risk: 'Tanpa catatan jam CCTV, klaim/banding paket kosong atau salah barang akan ditolak.',
        next: [{ targetId: 'r3', label: 'Periksa Fisik' }],
      },
      {
        id: 'r3', code: 'RTR-03', type: 'qc', x: 740, y: 50,
        title: 'QC Kondisi Fisik & Cek T&C Retur',
        pic: 'QC 3 & 4 (QC Pass)', sla: '15 Menit / Paket',
        zone: 'Meja QC Sampling & Full',
        tools: ['Standar T&C Retur', 'Form Klasifikasi'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Cek kelayakan fisik barang retur: hangtag utuh, belum dipakai/dicuci, bebas bau parfum/rokok/badan, dan tidak rusak karena pemakaian. Klasifikasikan: Layak Jual / Perbaikan / Defect.',
        checklist: [
          'Periksa keutuhan hangtag, label brand, dan kelengkapan aksesoris [PIC: QC 3 & 4 (QC Pass)]',
          'Cek indikasi bekas pakai (bau parfum, noda make-up, deodoran) [PIC: QC 3 & 4 (QC Pass)]',
          'Tentukan status fisik: Layak Jual / Perbaikan / Defect / Tolak T&C [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Barang retur yang masuk rak tanpa QC bau/noda memicu komplain parah pembeli berikutnya.',
        next: [{ targetId: 'r4', label: 'Keputusan Lapangan' }],
      },
      {
        id: 'r4', code: 'RTR-04', type: 'decision', x: 740, y: 375,
        title: 'Sesuai T&C & Kondisi Layak?',
        pic: 'CS & CRS', sla: 'Max 2 Jam',
        zone: 'Meja CCTV Unboxing Retur',
        tools: ['Rekaman CCTV', 'Seller Center'],
        anim: 'decision-gate', customImg: '',
        desc: 'Putuskan arah fisik barang dan tindak lanjut customer: lolos T&C (proses retur/pengganti & restock/perbaikan) atau tidak sesuai T&C (ajukan banding dengan klip CCTV).',
        checklist: [
          'Verifikasi hasil QC terhadap alasan klaim customer [PIC: CS & CRS]',
          'Pisahkan fisik barang yang diajukan banding di rak arsip bukti [PIC: Admin WH]',
        ],
        risk: 'Batas waktu banding marketplace singkat—keputusan wajib diambil hari yang sama.',
        next: [
          { targetId: 'r5', label: 'Sesuai T&C' },
          { targetId: 'r4b', label: 'Tolak (Banding)' },
        ],
      },
      {
        id: 'r4b', code: 'RTR-04B', type: 'end', x: 1090, y: 375,
        title: 'Karantina Bukti & Ajukan Banding',
        pic: 'CS & CRS', sla: 'Sebelum Deadline MP',
        zone: 'Zona Karantina Bermasalah',
        tools: ['Klip Video CCTV', 'Foto Bukti', 'Qiscus'],
        anim: 'quarantine-zone', customImg: '',
        desc: 'Simpan fisik barang di Zona Karantina Bukti sampai banding selesai. Potong rekaman CCTV buka paket dan submit banding ke marketplace atau komunikasikan ke customer.',
        checklist: [
          'Simpan fisik paket lengkap kemasan asalnya sebagai bukti [PIC: Admin WH]',
          'Ekspor video CCTV & foto kondisi untuk bukti banding [PIC: CS & CRS]',
          'Pantau hasil banding hingga keputusan final keluar [PIC: CS & CRS]',
        ],
        risk: 'Jangan membuang kemasan/label pengiriman asal sebelum kasus banding ditutup.',
        next: [],
      },
      {
        id: 'r5', code: 'RTR-05', type: 'system', x: 390, y: 375,
        title: 'Putaway Stok Kembali / Kirim ke Perbaikan',
        pic: 'Admin WH', sla: 'Max 4 Jam',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['DealPOS (SJ & Inv Return)', 'Modul Perbaikan'],
        anim: 'dealpos-sync', customImg: '',
        desc: 'Input SJ DealPOS (to Gudang Retur) & Invoice Return. Secara fisik: barang Layak Jual (ganti plastik bersih) kembali ke rak alfabetis; barang kotor/cacat ke Zona Perbaikan (Modul 5).',
        checklist: [
          'Buat SJ & Invoice Return DealPOS sesuai klasifikasi kondisi [PIC: Admin WH]',
          'Kembalikan fisik barang Layak Jual ke plot rak alfabetis [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Serahkan fisik barang bernoda/cacat ke Zona Perbaikan [PIC: OB / Helper]',
        ],
        risk: 'Pisahkan mutasi masuk stok normal vs gudang retur/reject agar stok online akurat.',
        next: [{ targetId: 'r6', label: 'Jika Tukar Barang' }],
      },
      {
        id: 'r6', code: 'RTR-06', type: 'end', x: 40, y: 375,
        title: 'Pick, QC & Kirim Barang Pengganti',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: 'Max H+1',
        zone: 'Zona Loading OUT (Staging Kirim)',
        tools: ['Tiket RTR', 'Stiker QC PASS', 'Resi JNE'],
        anim: 'shipping-courier', customImg: '',
        desc: 'Jika tukar size/model: verifikasi bukti bayar ongkir/selisih harga (bila tanggungan customer), pick SKU pengganti, double-check QC PASS, packing rapi, kirim via kurir, dan input resi untuk menutup tiket RTR.',
        checklist: [
          'Pastikan pembayaran ongkir/selisih harga (jika ada) sudah dikonfirmasi [PIC: CS & CRS]',
          'Picking SKU pengganti & jalankan double-check QC PASS (zero defect) [PIC: QC 3 & 4 (QC Pass)]',
          'Serah terima kurir di Loading OUT & input No. Resi agar tiket CLOSED [PIC: Admin WH]',
        ],
        risk: 'Kesalahan kirim atau defect pada barang pengganti retur sangat merusak kepercayaan customer.',
        next: [],
      },
    ],
  },

  /* MODUL 4: PEMINJAMAN */
  {
    id: 'wf-peminjaman',
    isRecommendedGap: false,
    docCode: 'SOP-LND-01',
    version: 'Rev 2.0',
    phase: 'Auto Pilot Project',
    title: '4. Peminjaman (LIVE Shopee/TikTok/IGLive & Photo/Konten)',
    owner: 'Admin WH, Live Assistant & Creative Assistant',
    effectiveDate: '27 Desember 2026',
    category: 'Peminjaman',
    sortOrder: 5,
    scope: 'Alur fisik keluar-masuk barang pinjaman gudang tanpa transaksi jual: (1) LIVE Shopee, TikTok, dan IGLive, serta (2) Studio Photo & Kontenshot, hingga QC kebersihan pasca-pakai sebelum boleh kembali ke rak.',
    nodes: [
      {
        id: 'l1', code: 'LND-01', type: 'start', x: 40, y: 205,
        title: 'Terima Request & Verifikasi Dokumen SPS',
        pic: 'Admin WH', sla: 'Max 30 Menit',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['Form SPS (Surat Peminjaman)', 'List Display LIVE MD'],
        anim: 'order-sync', customImg: '',
        desc: 'Terima form peminjaman / list display dari MD, Marketing, atau Host LIVE. Pastikan lengkap: keperluan (LIVE vs Photo), daftar SKU/warna/size/qty, tanggal pinjam, batas kembali, dan PIC.',
        checklist: [
          'Verifikasi daftar SKU, warna, size, qty, dan nama PIC peminjam [PIC: Admin WH]',
          'Tetapkan tanggal wajib kembali pada Surat Peminjaman Sementara (SPS) [PIC: Admin WH]',
          'Cek ketersediaan stok fisik (hindari meminjam stok terakhir yang sedang dipesan) [PIC: QC 1 & 2 (Picker / Assistant)]',
        ],
        risk: 'Dilarang mengeluarkan barang secara lisan tanpa SPS/List LIVE karena sering hilang tak terlacak.',
        next: [{ targetId: 'l2', label: 'Terbitkan SPS' }],
      },
      {
        id: 'l2', code: 'LND-02', type: 'process', x: 390, y: 205,
        title: 'Picking Rak & SCAN OUT Peminjaman',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: '20 Menit',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['SPS Fisik', 'Scanner Barcode', 'Log Peminjaman'],
        anim: 'picking-rack', customImg: '',
        desc: 'Ambil barang dari rak sesuai SPS/List LIVE, serahkan ke Admin WH untuk SCAN OUT pencatatan keluar sementara, dan minta tanda tangan PIC peminjam.',
        checklist: [
          'Picking barang sesuai SKU & cek kelengkapan aksesoris (belt/tali/inner) [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Catat keluar sementara (SCAN OUT) di log peminjaman Admin WH [PIC: Admin WH]',
          'Dapatkan tanda tangan PIC peminjam pada formulir SPS [PIC: Tim MD / FD / PA]',
        ],
        risk: 'Status lokasi harus tercatat "Dipinjam Studio" agar picker online tahu keberadaan stok.',
        next: [
          { targetId: 'l3a', label: 'Jalur LIVE' },
          { targetId: 'l3b', label: 'Photo / Kontenshot' },
        ],
      },
      {
        id: 'l3a', code: 'LND-3A', type: 'process', x: 740, y: 35,
        title: 'Operasional LIVE (Shopee, TikTok, IGLive)',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: 'Selama Sesi LIVE',
        zone: 'Studio LIVE & Rak Display',
        tools: ['Stiker LIVE', 'Steamer', 'Gawangan Display'],
        anim: 'live-studio', customImg: '',
        desc: 'WAJIB tempel stiker "LIVE" pada hangtag/plastik sample. Steam baju agar rapi, gantung sesuai urutan etalase. Jaga kebersihan pakaian saat dicoba host (hindari noda make-up).',
        checklist: [
          'Tempel stiker "LIVE" pada setiap produk display studio [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Steam/setrika rapi & tata gantung sesuai daftar produk LIVE MD [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Jaga hangtag tetap utuh & pakaian terhindar dari noda make-up host [PIC: Tim MD / FD / PA]',
        ],
        risk: 'Pakaian display LIVE bernoda make-up tidak boleh langsung dikembalikan ke rak jual.',
        next: [{ targetId: 'l4', label: 'Selesai Sesi' }],
      },
      {
        id: 'l3b', code: 'LND-3B', type: 'process', x: 740, y: 365,
        title: 'Operasional Studio Photo & Kontenshot',
        pic: 'Tim MD / FD / PA', sla: 'Sesuai Jadwal SPS',
        zone: 'Studio Photo / Kontenshot',
        tools: ['Steamer', 'Daftar Aksesoris', 'SPS'],
        anim: 'packing-box', customImg: '',
        desc: 'Creative Assistant menyiapkan produk per PIC, men-steam pakaian, menjaga kelengkapan aksesoris/hangtag selama event photoshoot, dan mengemas ulang sesuai SPS setelah selesai.',
        checklist: [
          'Kelompokkan barang pinjaman per PIC / konsep pemotretan [PIC: Tim MD / FD / PA]',
          'Pastikan aksesoris tambahan (belt, kancing, inner) tidak tertinggal [PIC: Tim MD / FD / PA]',
          'Ingatkan PIC peminjam sebelum jatuh tempo pengembalian SPS [PIC: Admin WH]',
        ],
        risk: 'Photoshoot di luar kantor berisiko tinggi kehilangan aksesoris dan terlambat kembali.',
        next: [{ targetId: 'l4', label: 'Pengembalian Fisik' }],
      },
      {
        id: 'l4', code: 'LND-04', type: 'qc', x: 1090, y: 205,
        title: 'Pengembalian Fisik & QC Kondisi Pasca-Pakai',
        pic: 'QC 3 & 4 (QC Pass)', sla: 'Hari H Kembali',
        zone: 'Meja QC Sampling & Full',
        tools: ['SPS Asal', 'Standar QC PASS', 'Plastik Seal Baru'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Admin WH cocokkan qty & SKU kembali dengan SPS. Tim QC WAJIB cek fisik: noda make-up/kotor di kerah/ketiak, bau parfum/keringat, jahitan ketarik, dan kelengkapan hangtag.',
        checklist: [
          'Cocokkan jumlah & SKU kembali dengan dokumen SPS [PIC: Admin WH]',
          'Cek teliti kerah/ketiak/bawah dari noda make-up, debu, dan bau [PIC: QC 3 & 4 (QC Pass)]',
          'Pastikan hangtag, barcode, stiker size, dan aksesoris masih lengkap [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Barang bekas dicoba host/model TIDAK BOLEH langsung ke rak sebelum lulus QC kebersihan.',
        next: [{ targetId: 'l5', label: 'Evaluasi Kondisi' }],
      },
      {
        id: 'l5', code: 'LND-05', type: 'decision', x: 1090, y: 530,
        title: 'Kondisi Bersih & Layak Jual?',
        pic: 'QC 3 & 4 (QC Pass)', sla: 'Real-time',
        zone: 'Meja QC Sampling & Full',
        tools: ['Keranjang Ready', 'Keranjang Cuci/Permak'],
        anim: 'decision-gate', customImg: '',
        desc: 'Putuskan apakah barang pinjaman bisa langsung dilipat ulang masuk rak siap jual, atau masuk Modul 5 (Proses Perbaikan: Cuci/Permak/Defect).',
        checklist: [
          'Pisahkan barang bersih vs barang bernoda/bau/lepas jahitan [PIC: QC 3 & 4 (QC Pass)]',
          'Catat berita acara bila rusak akibat kelalaian peminjaman [PIC: Admin WH]',
        ],
        risk: 'Meloloskan noda make-up tipis ke stok ready menurunkan reputasi kualitas Chocochips.',
        next: [
          { targetId: 'l6a', label: 'Bersih -> Rak' },
          { targetId: 'l6b', label: 'Kotor -> Perbaikan' },
        ],
      },
      {
        id: 'l6a', code: 'LND-6A', type: 'end', x: 740, y: 690,
        title: 'Lipat Rapi, Ganti Plastik & Return ke Rak',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: 'Hari H Kembali',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Plastik Seal Baru', 'Arsip SPS'],
        anim: 'picking-rack', customImg: '',
        desc: 'Lepas stiker LIVE (jika selesai tayang), lipat rapi dengan plastik seal baru bersih, kembalikan tepat ke plot rak alfabetis asalnya, dan arsipkan SPS.',
        checklist: [
          'Ganti plastik packaging jika kusut/robek selama sesi LIVE/Photo [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Kembalikan fisik barang ke plot rak alfabetis asalnya [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Update log peminjaman Selesai & arsipkan SPS [PIC: Admin WH]',
        ],
        risk: 'Pastikan fisik sudah benar-benar di rak sebelum dihitung sebagai stok ready.',
        next: [],
      },
      {
        id: 'l6b', code: 'LND-6B', type: 'end', x: 1445, y: 530,
        title: 'Serahkan ke Jalur Perbaikan (Cuci/Permak)',
        pic: 'Admin WH', sla: 'Hari H Kembali',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Tag Kerusakan', 'Modul 5: Perbaikan'],
        anim: 'repair-wash', customImg: '',
        desc: 'Tempel tag keterangan masalah (misal: "Noda Make-up Kerah — Bekas LIVE") dan serahkan fisik barang ke Zona Perbaikan (Modul 5).',
        checklist: [
          'Tandai titik noda/kerusakan dengan stiker panah kecil [PIC: QC 3 & 4 (QC Pass)]',
          'Catat perpindahan fisik ke log Zona Perbaikan [PIC: Admin WH]',
          'Monitor hingga selesai dicuci/dipermak & lulus QC ulang [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Noda make-up yang didiamkan terlalu lama akan menjadi permanen.',
        next: [],
      },
    ],
  },

  /* MODUL 5: PROSES PERBAIKAN */
  {
    id: 'wf-perbaikan',
    isRecommendedGap: false,
    docCode: 'SOP-RPR-01',
    version: 'Rev 2.0',
    phase: 'Improvement Design',
    title: '5. Proses Perbaikan (Cuci, Permak, Defect & ACC Diskon/Damage)',
    owner: 'Warehouse / Kepala Gudang & Tim QA/FD',
    effectiveDate: '27 Desember 2026',
    category: 'Perbaikan',
    sortOrder: 6,
    scope: 'Alur fisik penanganan seluruh barang bermasalah (dari Inbound, Retur, Store, atau LIVE): sortir diagnosa, pengerjaan Cuci dan Permak, QC ulang, hingga klasifikasi Defect permanen dan pengajuan ACC ke Diskon (Grade B) atau Damage (Afkir).',
    nodes: [
      {
        id: 'p1', code: 'RPR-01', type: 'start', x: 40, y: 330,
        title: 'Terima & Sortir Diagnosa Barang Bermasalah',
        pic: 'Warehouse / Kepala Gudang', sla: 'Max 1 Hari Kerja',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Log Barang Perbaikan', 'Stiker Penanda Titik Cacat'],
        anim: 'quarantine-zone', customImg: '',
        desc: 'Kumpulkan seluruh barang bermasalah di Zona Perbaikan. Diagnosa fisik satu per satu untuk memisahkan ke 3 keranjang tindakan: Cuci, Permak, atau langsung Defect Berat.',
        checklist: [
          'Catat sumber barang (Inbound / Retur / Store / LIVE) & SKU/size [PIC: Admin WH]',
          'Tempel stiker penanda tepat di titik noda atau kerusakan jahitan [PIC: QC 3 & 4 (QC Pass)]',
          'Pisahkan ke 3 wadah: Keranjang Cuci, Keranjang Permak, Keranjang Defect [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Jangan mencampur pakaian warna gelap/luntur dengan warna putih di keranjang cuci.',
        next: [
          { targetId: 'p2a', label: 'Noda/Bau -> Cuci' },
          { targetId: 'p2b', label: 'Jahitan -> Permak' },
          { targetId: 'p4', label: 'Parah -> Defect' },
        ],
      },
      {
        id: 'p2a', code: 'RPR-2A', type: 'process', x: 395, y: 40,
        title: 'Proses Cuci / Spot Cleaning & Steam',
        pic: 'OB / Helper', sla: '1-2 Hari Kerja',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Spot Cleaner / Laundry', 'Steamer', 'Plastik Pelindung'],
        anim: 'repair-wash', customImg: '',
        desc: 'Tangani noda (debu, make-up, minyak) atau bau parfum/asap menggunakan spot cleaning atau laundry sesuai karakter bahan (rajut/warna pekat). Keringkan sempurna lalu steam rapi.',
        checklist: [
          'Lepas sementara hangtag kertas agar tidak rusak kena air (simpan bersama kode baju) [PIC: OB / Helper]',
          'Bersihkan noda sesuai jenis kain tanpa merusak serat/warna [PIC: OB / Helper]',
          'Pastikan kering 100%, bebas bau deterjen menyengat, lalu steam rapi [PIC: OB / Helper]',
        ],
        risk: 'Pemutih sembarangan atau suhu setrika terlalu panas bisa menyebabkan cacat permanen.',
        next: [{ targetId: 'p3', label: 'Selesai Cuci -> QC' }],
      },
      {
        id: 'p2b', code: 'RPR-2B', type: 'process', x: 395, y: 345,
        title: 'Proses Permak / Jahit Ulang',
        pic: 'Penjahit Alter', sla: '1-3 Hari Kerja',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Mesin Jahit / Penjahit', 'Kancing/Resleting Cadangan', 'Benang Serasi'],
        anim: 'repair-wash', customImg: '',
        desc: 'Kerjakan perbaikan fisik seperti jahitan lepas/miring, pasang kancing, ganti resleting macet, rapikan lubang kancing, atau buang benang berlebih sesuai warna asli.',
        checklist: [
          'Gunakan benang/kancing/resleting yang serasi dengan fisik produk [PIC: Penjahit Alter]',
          'Pastikan hasil permak rapi, simetris, dan tidak mengubah standar size [PIC: Penjahit Alter]',
          'Catat jumlah/biaya bila menggunakan jasa penjahit luar [PIC: Admin WH]',
        ],
        risk: 'Permak yang mengubah ukuran lingkar badan signifikan tidak boleh lagi memakai size lama.',
        next: [{ targetId: 'p3', label: 'Selesai Permak -> QC' }],
      },
      {
        id: 'p3', code: 'RPR-03', type: 'qc', x: 750, y: 175,
        title: 'QC Ulang Pasca-Perbaikan',
        pic: 'QC 3 & 4 (QC Pass)', sla: 'Hari H Selesai',
        zone: 'Meja QC Sampling & Full',
        tools: ['Standar QC PASS', 'Hangtag & Barcode'],
        anim: 'qc-inspect', customImg: '',
        desc: 'Periksa ulang titik kerusakan awal dan kondisi keseluruhan pakaian pasca-cuci/permak di bawah lampu terang. Pastikan setara barang baru 100%.',
        checklist: [
          'Cek titik noda/jahitan semula di bawah pencahayaan terang [PIC: QC 3 & 4 (QC Pass)]',
          'Pasang kembali hangtag, barcode, stiker size, dan Wash Care jika dilepas [PIC: QC 3 & 4 (QC Pass)]',
          'Putuskan: Lolos 100% (Grade A) atau Gagal (Defect) [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Standar QC pasca-perbaikan harus sama ketatnya dengan barang baru.',
        next: [
          { targetId: 'p3b', label: 'Lolos (Grade A)' },
          { targetId: 'p4', label: 'Gagal -> Defect' },
        ],
      },
      {
        id: 'p3b', code: 'RPR-3B', type: 'end', x: 1105, y: 60,
        title: 'Re-Packing & Kembalikan ke Stok Ready',
        pic: 'Admin WH', sla: 'Hari H Lolos QC',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Plastik Seal Baru', 'DealPOS (Mutasi Kembali)'],
        anim: 'picking-rack', customImg: '',
        desc: 'Lipat rapi dengan plastik seal baru bersih, mutasikan kembali ke stok siap jual di DealPOS, lalu kembalikan fisik barang ke plot rak alfabetis asalnya.',
        checklist: [
          'Lipat rapi dengan plastik seal baru & cek barcode terbaca [PIC: QC 3 & 4 (QC Pass)]',
          'Mutasikan dari Gudang Perbaikan/Reject kembali ke Stok Normal DealPOS [PIC: Admin WH]',
          'Tempatkan di rak storage alfabetis sesuai nama produk [PIC: QC 1 & 2 (Picker / Assistant)]',
        ],
        risk: 'Mutasi sistem dan perpindahan fisik ke rak harus dilakukan bersamaan.',
        next: [],
      },
      {
        id: 'p4', code: 'RPR-04', type: 'process', x: 750, y: 520,
        title: 'Pendataan & Kategorisasi Defect Permanen',
        pic: 'Admin WH', sla: 'Rekap Mingguan',
        zone: 'Zona Karantina Bermasalah',
        tools: ['Form Audit Defect', 'Foto Detail Kerusakan'],
        anim: 'quarantine-zone', customImg: '',
        desc: 'Kelompokkan seluruh produk gagal diperbaiki / cacat permanen. Foto detail cacatnya dan bagi menjadi usulan: Minor (layak dijual Diskon/Bazaar) vs Major (Damage/Afkir).',
        checklist: [
          'Foto titik defect jelas & catat SKU, size, qty, serta asal barang [PIC: Admin WH]',
          'Klasifikasikan usulan: Minor (Diskon/Sale) vs Major (Damage/Afkir) [PIC: Warehouse / Kepala Gudang]',
          'Siapkan daftar pengajuan ACC ke FD / MD / Manajemen [PIC: Admin WH]',
        ],
        risk: 'Barang defect tidak boleh didiskon atau dimusnahkan sepihak tanpa ACC resmi.',
        next: [{ targetId: 'p5', label: 'Ajukan ACC' }],
      },
      {
        id: 'p5', code: 'RPR-05', type: 'decision', x: 1105, y: 520,
        title: 'ACC Defect: Diskon (Grade B) vs Damage?',
        pic: 'Tim MD / FD / PA', sla: 'Review Mingguan',
        zone: 'Zona Diskon (Grade B) / Damage',
        tools: ['Form ACC Disposisi', 'Tanda Tangan Manajemen'],
        anim: 'defect-acc', customImg: '',
        desc: 'FD/MD/Manajemen memeriksa fisik/foto defect dan memberikan ACC tertulis disposisi akhir: diturunkan menjadi stok Diskon/Sale (Grade B) atau ditetapkan Damage/Afkir.',
        checklist: [
          'Dapatkan persetujuan tertulis (ACC) dari MD/FD/Manajemen per SKU [PIC: Tim MD / FD / PA]',
          'Pisahkan jalur fisik sesuai keputusan ACC [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Tanpa arsip ACC tertulis, perubahan nilai stok menjadi temuan audit keuangan.',
        next: [
          { targetId: 'p6a', label: 'ACC -> Diskon' },
          { targetId: 'p6b', label: 'ACC -> Damage' },
        ],
      },
      {
        id: 'p6a', code: 'RPR-6A', type: 'end', x: 1460, y: 350,
        title: 'Zona Stok Diskon / Clearance (Tag Khusus)',
        pic: 'Admin WH', sla: 'Max H+1 ACC',
        zone: 'Zona Diskon (Grade B) / Damage',
        tools: ['Stiker DEFECT SALE', 'DealPOS (Gudang Diskon)'],
        anim: 'packing-box', customImg: '',
        desc: 'Tempel stiker khusus "DEFECT SALE / GRADE B" agar tidak tertukar stok normal, pindahkan fisik ke rak Zona Diskon terpisah, dan mutasikan ke gudang Diskon di DealPOS.',
        checklist: [
          'Tempel penanda jelas "GRADE B / DEFECT SALE" pada plastik & hangtag [PIC: QC 3 & 4 (QC Pass)]',
          'Simpan di rak khusus Zona Diskon terpisah total dari rak alfabetis normal [PIC: OB / Helper]',
          'Mutasikan stok di DealPOS ke gudang/lokasi Diskon [PIC: Admin WH]',
        ],
        risk: 'Isolasi fisik total mencegah picker mengambil barang Grade B untuk order harga normal.',
        next: [],
      },
      {
        id: 'p6b', code: 'RPR-6B', type: 'end', x: 1460, y: 675,
        title: 'Zona Damage / Write-Off (Berita Acara)',
        pic: 'Warehouse / Kepala Gudang', sla: 'Bulanan',
        zone: 'Zona Diskon (Grade B) / Damage',
        tools: ['Berita Acara Damage', 'DealPOS (Adjustment)'],
        anim: 'defect-acc', customImg: '',
        desc: 'Kemas tersegel di Zona Damage/Afkir bersama Berita Acara Damage bertanda tangan Manajemen. Lakukan adjustment keluar dari stok aktif DealPOS.',
        checklist: [
          'Kemas fisik barang Damage dalam koli tersegel bertanda "DAMAGE — ACC" [PIC: OB / Helper]',
          'Buat Berita Acara Write-Off/Donasi/Pemusnahan sesuai kebijakan [PIC: Warehouse / Kepala Gudang]',
          'Proses adjustment keluar di DealPOS & arsipkan dokumen ACC [PIC: Admin WH]',
        ],
        risk: 'Barang Damage yang tidak di-write-off memakan ruang gudang & mengacaukan valuasi stok.',
        next: [],
      },
    ],
  },

  /* TAMBAHAN TERLEWAT #1: INBOUND NON-PRODUKSI (STORE & MUTASI) */
  {
    id: 'wf-gap-store-inbound',
    isRecommendedGap: true,
    docCode: 'SOP-STR-01',
    version: 'Rev 1.0 (Tambahan)',
    phase: 'Improvement Design',
    title: 'Inbound Non-Produksi: Tarikan MD, Mutasi Store & Retur Store',
    owner: 'Admin WH & QC Assistant',
    effectiveDate: '27 Desember 2026',
    category: 'Inbound Tambahan',
    sortOrder: 7,
    scope: 'Barang masuk gudang bukan hanya dari produksi. Alur ini mengatur penerimaan fisik barang dari Store Offline: Tarikan MD (pull-out), Mutasi Antar Store (transit gudang), dan Retur Reject dari Store.',
    nodes: [
      {
        id: 'st1', code: 'STR-01', type: 'start', x: 40, y: 345,
        title: 'Terima Koli dari Store & Cek Kategori SJ',
        pic: 'Admin WH', sla: 'Hari H Terima',
        zone: 'Zona Loading IN / Receiving',
        tools: ['Surat Jalan Store', 'Foto Penerimaan'],
        anim: 'inbound-cargo', customImg: '',
        desc: 'Terima paket/koli kiriman dari Boutique Store (La Vela, MKG, dll.) di zona Loading IN. Cek jumlah koli, foto kondisi terima, dan identifikasi tag kategori SJ (Tarikan MD / Mutasi Transit / Retur Reject Store).',
        checklist: [
          'Cocokkan jumlah koli fisik & asal store dengan Surat Jalan [PIC: OB / Helper]',
          'Identifikasi kategori SJ: Tarikan MD, Mutasi Transit, atau Retur Reject Store [PIC: Admin WH]',
          'Arsipkan tanda terima pengiriman dari driver/ekspedisi [PIC: Admin WH]',
        ],
        risk: 'Koli store yang diletakkan bersama koli konveksi produksi sering terlambat diproses.',
        next: [{ targetId: 'st2', label: 'Bongkar & Scan' }],
      },
      {
        id: 'st2', code: 'STR-02', type: 'qc', x: 395, y: 345,
        title: 'Scan Cocokkan Isi & Konfirmasi Selisih',
        pic: 'Admin WH', sla: 'Max 1x24 Jam',
        zone: 'Zona Loading IN / Receiving',
        tools: ['Scanner Barcode', 'DealPOS Receiving', 'WhatsApp PIC Store'],
        anim: 'dealpos-sync', customImg: '',
        desc: 'Buka koli dan scan seluruh SKU fisik terhadap Surat Jalan Store. Jika ada selisih, WAJIB langsung konfirmasi ke PIC Store pengirim dengan foto bukti sebelum klik Receiving DealPOS.',
        checklist: [
          'Scan 100% fisik barang terhadap rincian SKU pada SJ Store [PIC: Admin WH]',
          'Hubungi PIC Store segera bila ada ketidaksesuaian qty/varian [PIC: Admin WH]',
          'Lakukan Receiving & mutasi DealPOS sesuai kategori [PIC: Admin WH]',
        ],
        risk: 'Klik Receiving DealPOS tanpa cek fisik membuat selisih store berpindah ke gudang.',
        next: [
          { targetId: 'st3a', label: 'Tarikan MD' },
          { targetId: 'st3b', label: 'Mutasi Store' },
          { targetId: 'st3c', label: 'Reject Store' },
        ],
      },
      {
        id: 'st3a', code: 'STR-3A', type: 'end', x: 760, y: 30,
        title: 'Tarikan MD: QC PASS & Putaway Rak Alfabetis',
        pic: 'QC 3 & 4 (QC Pass)', sla: 'Max H+1',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Standar QC PASS', 'Plastik Seal Baru'],
        anim: 'picking-rack', customImg: '',
        desc: 'Barang tarikan MD dari display store wajib melewati QC PASS (cek bekas dicoba customer, debu, kelengkapan hangtag). Produk PASS dilipat rapi dengan plastik baru dan dikembalikan ke rak alfabetis.',
        checklist: [
          'Jalankan QC PASS untuk memastikan barang bekas display store layak jual [PIC: QC 3 & 4 (QC Pass)]',
          'Lipat rapi & pasang plastik seal bersih [PIC: QC 3 & 4 (QC Pass)]',
          'Gabungkan ke plot rak alfabetis eksisting atau buka plot baru [PIC: QC 1 & 2 (Picker / Assistant)]',
        ],
        risk: 'Barang tarikan store sering berbau parfum/tanpa plastik—wajib QC dulu sebelum masuk rak online.',
        next: [],
      },
      {
        id: 'st3b', code: 'STR-3B', type: 'end', x: 760, y: 345,
        title: 'Mutasi Antar Store: Re-Packing ke Loading OUT',
        pic: 'OB / Helper', sla: 'Sesuai Jadwal Kirim',
        zone: 'Zona Loading OUT (Staging Kirim)',
        tools: ['Marking Store Tujuan', 'SJ Mutasi'],
        anim: 'loading-out', customImg: '',
        desc: 'Untuk barang transit mutasi antar store, cabut label store asal, tempel marking & dokumen store tujuan baru, lalu letakkan langsung di Zona Loading OUT sesuai jadwal kirim.',
        checklist: [
          'Cabut atau tutup label/marking store asal agar tidak salah kirim balik [PIC: OB / Helper]',
          'Tempel marking store tujuan baru & lampirkan SJ mutasi [PIC: Admin WH]',
          'Letakkan di bay Loading OUT sesuai rute pengiriman [PIC: OB / Helper]',
        ],
        risk: 'Label alamat lama yang tidak dilepas sering membuat kurir mengembalikan paket ke store pengirim.',
        next: [],
      },
      {
        id: 'st3c', code: 'STR-3C', type: 'end', x: 760, y: 660,
        title: 'Retur Reject Store: Audit & Zona Perbaikan',
        pic: 'Warehouse / Kepala Gudang', sla: 'Max H+1',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Form Audit Reject Store', 'Modul 5: Perbaikan'],
        anim: 'repair-wash', customImg: '',
        desc: 'Audit fisik barang reject kiriman store untuk memastikan penyebab kerusakan (produksi vs display), catat pada laporan audit reject store, lalu teruskan ke Modul 5 (Proses Perbaikan).',
        checklist: [
          'Catat nama store asal, SKU, dan jenis kerusakan pada log audit reject [PIC: Admin WH]',
          'Verifikasi apakah bisa dicuci/dipermak atau defect permanen [PIC: Warehouse / Kepala Gudang]',
          'Serahkan fisik barang ke Zona Perbaikan (Modul 5) [PIC: OB / Helper]',
        ],
        risk: 'Tanpa audit reject store, manajemen tidak bisa memantau tingkat kerusakan display per store.',
        next: [],
      },
    ],
  },

  /* TAMBAHAN TERLEWAT #2: CYCLE COUNT & AUDIT RAK */
  {
    id: 'wf-gap-cycle-count',
    isRecommendedGap: true,
    docCode: 'SOP-INV-01',
    version: 'Rev 1.0 (Tambahan)',
    phase: 'Auto Pilot Project',
    title: 'Kontrol Rak Lapangan: Cycle Count, Audit Selisih & 5R',
    owner: 'Warehouse Manager & Owner Area Rak',
    effectiveDate: '27 Desember 2026',
    category: 'Kontrol Stok',
    sortOrder: 8,
    scope: 'Kunci zero-selisih dan bebas overselling. Mengatur hitung fisik berkala (Blind Cycle Count) tanpa menutup gudang, pelacakan fisik 5 zona rawan selisih, serta penataan 5R rak.',
    nodes: [
      {
        id: 'cc1', code: 'INV-01', type: 'start', x: 40, y: 60,
        title: 'Jadwal Cycle Count (Fast-Moving & Zona Rak)',
        pic: 'Warehouse / Kepala Gudang', sla: 'Harian / Mingguan',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Daftar SKU Fast-Moving', 'Jadwal Blok Abjad A-Z'],
        anim: 'cycle-count', customImg: '',
        desc: 'Tentukan target hitung fisik rutin (prioritas: SKU Best Seller, produk sedang tayang LIVE, dan rotasi blok rak A-Z) agar stok gudang terverifikasi rutin tanpa menunggu SO tahunan.',
        checklist: [
          'Pilih 10-20 SKU Fast-Moving / LIVE tiap minggu + 1 blok rak abjad [PIC: Warehouse / Kepala Gudang]',
          'Jadwalkan di jam tenang (pagi sebelum batch 1 atau sore pasca cut-off) [PIC: Warehouse / Kepala Gudang]',
          'Tunjuk petugas hitung yang berbeda dari admin penginput sistem [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Menunggu SO setahun sekali membuat selisih menumpuk dan mustahil dilacak penyebabnya.',
        next: [{ targetId: 'cc2', label: 'Mulai Hitung' }],
      },
      {
        id: 'cc2', code: 'INV-02', type: 'process', x: 395, y: 60,
        title: 'Blind Count Fisik & Cek Kerapian Plot',
        pic: 'QC 1 & 2 (Picker / Assistant)', sla: '30-60 Menit',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Form Blind Count', 'Scanner Barcode'],
        anim: 'picking-rack', customImg: '',
        desc: 'Hitung fisik barang secara "Blind Count" (petugas tidak diberitahu angka stok sistem dulu agar benar-benar menghitung fisik). Rapikan tumpukan & cek barang nyasar di rak sebelah.',
        checklist: [
          'Hitung fisik per SKU/warna/size tanpa mengintip angka stok DealPOS [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Cek apakah ada barang terselip di bawah rak atau tertukar plot sebelah [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Rapikan label rak yang terlepas atau pudar (5R) [PIC: OB / Helper]',
        ],
        risk: 'Menghitung sambil melihat angka sistem menimbulkan bias sehingga selisih nyata terlewat.',
        next: [{ targetId: 'cc3', label: 'Bandingkan Sistem' }],
      },
      {
        id: 'cc3', code: 'INV-03', type: 'decision', x: 750, y: 60,
        title: 'Fisik Cocok 100% dengan Sistem?',
        pic: 'Admin WH', sla: 'Hari H Hitung',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Laporan Stok DealPOS', 'Form Blind Count'],
        anim: 'decision-gate', customImg: '',
        desc: 'Bandingkan hasil Blind Count dengan stok aktif DealPOS/WMS. Jika cocok 100%, catat lulus akurasi; jika selisih walau 1 pcs, wajib telusuri 5 zona lintas area.',
        checklist: [
          'Rekonsiliasi angka Blind Count vs stok sistem pada jam yang sama [PIC: Admin WH]',
          'Tandai setiap SKU yang memiliki selisih (kurang/lebih) [PIC: Admin WH]',
        ],
        risk: 'Jangan langsung adjustment sebelum melacak keberadaan fisik barang di seluruh zona.',
        next: [
          { targetId: 'cc5', label: 'Cocok 100%' },
          { targetId: 'cc4', label: 'Ada Selisih' },
        ],
      },
      {
        id: 'cc4', code: 'INV-04', type: 'process', x: 750, y: 385,
        title: 'Telusuri 5 Zona Rawan & Berita Acara Selisih',
        pic: 'Warehouse / Kepala Gudang', sla: 'Max 1x24 Jam',
        zone: 'Zona Karantina Bermasalah',
        tools: ['Log LIVE/SPS', 'Log Perbaikan', 'Rekap Pending/Retur'],
        anim: 'quarantine-zone', customImg: '',
        desc: 'Lacak fisik SKU selisih di 5 titik rawan: (1) Studio LIVE/Photo, (2) Zona Perbaikan, (3) Meja Packing/Pending, (4) Loading OUT, dan (5) Zona Karantina/Retur. Bila tetap selisih, buat Berita Acara.',
        checklist: [
          'Cek fisik di 5 zona lintas area: LIVE, Perbaikan, Pending, Loading OUT, Karantina [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Cek mutasi keluar/masuk terakhir di DealPOS (TO, SJ, Invoice Return) [PIC: Admin WH]',
          'Buat Berita Acara Akar Masalah & ajukan persetujuan Adjustment [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Adjustment tanpa mencari akar masalah membuat kesalahan SOP yang sama terus berulang.',
        next: [{ targetId: 'cc5', label: 'Selesai Rekonsiliasi' }],
      },
      {
        id: 'cc5', code: 'INV-05', type: 'end', x: 395, y: 385,
        title: 'Update KPI Akurasi & Perawatan 5R Rak',
        pic: 'Warehouse / Kepala Gudang', sla: 'Mingguan',
        zone: 'Rak Storage / Buffer Alfabetis',
        tools: ['Tracker Akurasi Stok', 'Checklist 5R'],
        anim: 'cycle-count', customImg: '',
        desc: 'Catat persentase akurasi stok mingguan, lakukan penataan 5R area rak (Ringkas, Rapi, Resik, Rawat, Rajin), dan briefing singkat perbaikan ke tim.',
        checklist: [
          'Hitung & catat skor akurasi stok (% SKU akurat vs total dihitung) [PIC: Admin WH]',
          'Pastikan lorong rak bebas kardus kosong & aman sesuai K3 [PIC: OB / Helper]',
          'Evaluasi temuan selisih saat briefing tim warehouse [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Lorong rak penuh tumpukan kardus menghambat picking & rawan kecelakaan kerja.',
        next: [],
      },
    ],
  },

  /* TAMBAHAN TERLEWAT #3: PACKAGING, RESI & K3 */
  {
    id: 'wf-gap-support-ops',
    isRecommendedGap: true,
    docCode: 'SOP-SUP-01',
    version: 'Rev 1.0 (Tambahan)',
    phase: 'Alignment',
    title: 'Operasional Pendukung: Packaging, Validasi Resi & K3',
    owner: 'Admin WH & OB / Helper',
    effectiveDate: '27 Desember 2026',
    category: 'Pendukung',
    sortOrder: 9,
    scope: 'Mencegah gudang macet mendadak: kontrol stok minimum packaging/atribut (Hangtag Reguler/CHIC, Barcode, Stiker QC PASS/Size/LIVE, Plastik Seal, Box Pink, Kertas Thermal), validasi tagihan resi JNE & CA Parkir, serta K3 closing.',
    nodes: [
      {
        id: 'sp1', code: 'SUP-01', type: 'start', x: 40, y: 90,
        title: 'Cek Stok Minimum Packaging & Atribut',
        pic: 'OB / Helper', sla: 'Senin & Kamis',
        zone: 'Area Stok Packaging / Consumables',
        tools: ['Kartu Stok Consumables', 'Rak Packaging'],
        anim: 'packing-box', customImg: '',
        desc: 'Cek fisik rutin bahan penunjang lapangan: Plastik Seal (semua ukuran), Hangtag Reguler & CHIC, Stiker Size, Stiker QC PASS, Stiker LIVE, Wash Care, Box Pink KOL, Kertas Thermal, dan Lakban.',
        checklist: [
          'Hitung fisik stok bahan packaging & atribut di Area Consumables [PIC: OB / Helper]',
          'Bandingkan dengan batas Min-Stock (aman untuk 14 hari operasional) [PIC: Admin WH]',
          'Lapor Admin WH segera jika ada item mendekati batas minimum [PIC: OB / Helper]',
        ],
        risk: 'Kehabisan stiker barcode, kertas thermal, atau plastik seal menghentikan total proses kirim harian.',
        next: [{ targetId: 'sp2', label: 'Ada Item < Min-Stock' }],
      },
      {
        id: 'sp2', code: 'SUP-02', type: 'process', x: 395, y: 90,
        title: 'Pengajuan Pembelian & Kontrol Pemakaian',
        pic: 'Admin WH', sla: 'Max H+1 Laporan',
        zone: 'Area Stok Packaging / Consumables',
        tools: ['Form Pengajuan PO', 'Finance / Purchasing'],
        anim: 'email-notify', customImg: '',
        desc: 'Ajukan pembelian/cetak ulang ke Purchasing/Finance sebelum stok habis (perhitungkan lead time cetak hangtag/Box Pink). Cek kualitas cetakan saat barang datang.',
        checklist: [
          'Kirim pengajuan restock lengkap dengan estimasi kebutuhan bulanan [PIC: Admin WH]',
          'Cek fisik & kualitas cetakan saat barang packaging/hangtag baru tiba [PIC: QC 5 & 6 (New Arrival)]',
          'Susun rapi berdasarkan jenis & ukuran di rak consumables [PIC: OB / Helper]',
        ],
        risk: 'Box Pink KOL & Hangtag khusus butuh lead time vendor—ajukan minimal 2-3 minggu sebelum habis.',
        next: [{ targetId: 'sp3', label: 'Operasional Harian' }],
      },
      {
        id: 'sp3', code: 'SUP-03', type: 'process', x: 750, y: 90,
        title: 'Validasi Resi JNE & Cash Advance (CA)',
        pic: 'Admin WH', sla: 'Harian / Bulanan',
        zone: 'Meja Packing & Ceklis Order',
        tools: ['Dashboard CSS JNE', 'Gsheet CA Parkir & Gojek'],
        anim: 'dealpos-sync', customImg: '',
        desc: 'Cek harian resi yang muncul di dashboard CSS JNE terhadap pengiriman aktual (Manual, Retur, PR Seeding, Hampers) untuk mencegah tagihan resi asing. Catat realisasi CA parkir & Gojek/Grab.',
        checklist: [
          'Cocokkan seluruh nomor resi di dashboard CSS JNE dengan log pengiriman gudang [PIC: Admin WH]',
          'Investigasi segera jika ditemukan nomor resi asing bukan paket Chocochips [PIC: Warehouse / Kepala Gudang]',
          'Catat nota parkir/kurir harian & ajukan refill CA bulanan ke Finance [PIC: Admin WH]',
        ],
        risk: 'Resi asing yang lolos dari validasi bulanan JNE langsung membebani biaya logistik perusahaan.',
        next: [{ targetId: 'sp4', label: 'Closing Harian' }],
      },
      {
        id: 'sp4', code: 'SUP-04', type: 'end', x: 1105, y: 90,
        title: 'Protokol K3, Keamanan Stok & Tutup Gudang',
        pic: 'Warehouse / Kepala Gudang', sla: 'Setiap Hari (Closing)',
        zone: 'Zona Loading OUT (Staging Kirim)',
        tools: ['Checklist Closing Gudang', 'CCTV & Kunci'],
        anim: 'return-cctv', customImg: '',
        desc: 'Sebelum pulang/ganti shift: pastikan meja QC & packing bersih, paket belum ter-pickup diamankan dari area luar, steamer/listrik dimatikan, rekaman CCTV aktif, dan pintu terkunci rapat.',
        checklist: [
          'Pastikan tidak ada barang bernilai/paket tertinggal di area terbuka [PIC: OB / Helper]',
          'Matikan steamer, setrika, printer, dan listrik non-24 jam (cegah kebakaran) [PIC: OB / Helper]',
          'Pastikan CCTV meja retur & pintu utama aktif merekam sebelum gudang dikunci [PIC: Warehouse / Kepala Gudang]',
        ],
        risk: 'Lupa mematikan steamer atau mengunci gudang berisiko fatal bagi keamanan aset & K3.',
        next: [],
      },
    ],
  },
  {
    id: 'wf-qc-fashion-wanita',
    isRecommendedGap: false,
    docCode: 'SOP-QC-01',
    version: 'Rev 1.0',
    phase: 'Improvement Design',
    title: '6. SOP Quality Control (QC) Fashion Wanita — Step-by-Step, Sortir & Penanganan Bahan',
    owner: 'QC Lead / Kepala Gudang',
    effectiveDate: '27 Desember 2026',
    scope: 'Panduan langkah demi langkah pemeriksaan kualitas (QC) khusus busana wanita (Dress, Innerwear, Top, Cardigan, Knit, Pants, Skirt, Skort, Set, Jumpsuit), penanganan bahan khusus (Jeans, Knit, Imlek/Organik, Mudah Luntur, Mudah Kusut), penempelan stiker QC PASS, dan pemilahan 4 keranjang sortir.',
    category: 'Quality Control',
    sortOrder: 7,
    nodes: [
      {
        id: 'qc1', code: 'QC-01', type: 'start', x: 40, y: 120,
        title: 'Persiapan Meja QC, Alat & Pencahayaan',
        pic: 'QC 3 & 4 (QC Pass)', sla: '10 Mnt (Awal Shift)',
        zone: 'Meja QC Sampling & Full',
        tools: ['Lampu LED Putih', 'Meteran & Gunting Benang', 'Kain Putih Uji Luntur', '4 Keranjang Warna'],
        anim: 'qc-garment-check', customImg: '/sop/fashion/qc-pass-sorting.jpg',
        desc: 'Siapkan meja pemeriksaan bersih, kering, dan terang (lampu LED putih agar noda samar & belang warna terlihat). Pastikan seluruh alat QC dan 4 keranjang sortir berkode warna sudah siap di posisi masing-masing.',
        checklist: [
          'Lap bersih & keringkan meja QC — terutama sebelum memeriksa batch putih/pastel [PIC: OB / Helper]',
          'Pastikan lampu LED putih menyala rata dan bebas bayangan [PIC: QC 3 & 4 (QC Pass)]',
          'Siapkan gunting benang, meteran kain, lint roller, kain putih uji luntur, stiker QC PASS & stiker panah [PIC: QC 3 & 4 (QC Pass)]',
          'Siapkan 4 keranjang sortir: Hijau (PASS), Biru (CC), Ungu (PMK), Merah (DF) & sampel acuan [PIC: QC 5 & 6 (New Arrival)]',
          'Lepaskan cincin/jam tangan kasar atau aksesori tajam agar tidak menarik benang knit/sutra [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Meja kotor atau lampu kuning menyebabkan noda make-up, debu, dan belang warna (shading) lolos ke pelanggan.',
        next: [{ targetId: 'qc2', label: 'Meja Siap' }],
      },
      {
        id: 'qc2', code: 'QC-02', type: 'qc', x: 395, y: 120,
        title: 'Cek SKU, Size & 10 Kategori Produk Wanita',
        pic: 'QC 3 & 4 (QC Pass)', sla: '30 Detik / Pcs',
        zone: 'Meja QC Sampling & Full',
        tools: ['Sampel Acuan / Size Spec', 'Scanner Barcode', 'Panduan 10 Kategori'],
        anim: 'qc-categories-women', customImg: '/sop/fashion/qc-women-categories.jpg',
        desc: 'Pastikan identitas produk fisik cocok dengan hangtag/SKU/batch: Dress, Innerwear, Top/Blouse, Cardigan, Knit, Pants, Skirt, Skort, Produk Set, atau Jumpsuit. Wajib cocokkan kelengkapan seluruh potong untuk Produk Set.',
        checklist: [
          'Cocokkan nama produk, warna, & ukuran pada label baju vs hangtag vs daftar SJ [PIC: QC 3 & 4 (QC Pass)]',
          'Produk Set (2-in-1 / Co-ord): wajib cek semua potong lengkap, size SAMA, & warna tidak belang [PIC: QC 3 & 4 (QC Pass)]',
          'Dress / Jumpsuit: cek kelengkapan belt, tali bahu, atau inner bawaan [PIC: QC 3 & 4 (QC Pass)]',
          'Skort & Innerwear: balik dalam untuk memastikan inner shorts / label halus terpasang rapi [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Salah ukuran atau komponen set tertukar adalah cacat kritikal (AQL 0.0) yang langsung memicu komplain retur.',
        next: [{ targetId: 'qc3', label: 'Identitas Sesuai' }],
      },
      {
        id: 'qc3', code: 'QC-03', type: 'qc', x: 750, y: 120,
        title: 'Inspeksi Fisik 7 Titik (Luar & Dalam)',
        pic: 'QC 3 & 4 (QC Pass)', sla: '1–2 Mnt / Pcs',
        zone: 'Meja QC Sampling & Full',
        tools: ['Lampu LED Putih', 'Meteran Kain', 'Gunting Benang'],
        anim: 'qc-garment-check', customImg: '',
        desc: 'Periksa berurutan dari atas ke bawah lalu balik bagian dalam: (1) Kerah/bahu, (2) Kancing & kait, (3) Resleting, (4) Lengan & ketiak, (5) Pinggang/saku/furing, (6) Keliman bawah & simetri, (7) Permukaan kain dari noda/lubang/bau.',
        checklist: [
          'Cek kerah, dada depan, & ketiak dari noda make-up, lipstik, deodoran, atau minyak [PIC: QC 3 & 4 (QC Pass)]',
          'Tarik lembut semua kancing/kait & tes naik-turun resleting penuh tanpa nyangkut [PIC: QC 3 & 4 (QC Pass)]',
          'Cek jahitan bahu, ketiak, selangkangan, & keliman dari benang loncat/terbuka [PIC: QC 3 & 4 (QC Pass)]',
          'Balik ke dalam untuk cek furing, karet pinggang (tidak melintir), & sisa benang obras [PIC: QC 3 & 4 (QC Pass)]',
          'Ratakan di meja untuk memastikan kiri-kanan & panjang kaki/lengan simetris [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Melewatkan bagian dalam (furing/selangkangan/inner) membuat cacat jahitan dan benda tajam gagal terdeteksi.',
        next: [{ targetId: 'qc4', label: 'Cek Jenis Bahan' }],
      },
      {
        id: 'qc4', code: 'QC-04', type: 'qc', x: 1105, y: 120,
        title: 'Penanganan Khusus per Jenis Bahan',
        pic: 'QC 5 & 6 (New Arrival)', sla: 'Sesuai Karakter Bahan',
        zone: 'Meja QC Sampling & Full',
        tools: ['Kain Putih Uji Luntur', 'Hand Steamer', 'Kertas Tisu Bebas Asam'],
        anim: 'qc-fabric-delicate', customImg: '/sop/fashion/qc-fabric-care.jpg',
        desc: 'Perlakuan QC berbeda sesuai bahan: Jeans/Denim (uji luntur gesek), Knit/Cardigan (lipat datar anti melar), Organik/Baju Imlek/Brokat/Sutra (tangan kering, steamer jarak aman), Mudah Luntur (pisah warna), & Linen/Rayon (anti lipatan berat).',
        checklist: [
          'Jeans / Denim: lakukan crocking test (gosok kain putih), cek rivet tidak tajam, pisahkan dari warna putih [PIC: QC 5 & 6 (New Arrival)]',
          'Knit / Cardigan: raba serat cari snag/lubang, bentangkan datar, DILARANG digantung hanger tipis [PIC: QC 3 & 4 (QC Pass)]',
          'Baju Imlek / Brokat / Sutra / Satin: pegang kering/sarung tangan, cek payet & obras halus, DILARANG setrika tekan [PIC: QC 5 & 6 (New Arrival)]',
          'Warna Mudah Luntur (Merah/Navy/Hitam/Batik): cek transfer warna & pastikan label cuci terpisah [PIC: QC 5 & 6 (New Arrival)]',
          'Linen / Rayon / Putih: bedakan slub alami vs cacat, hindari tumpuk berat & segera bungkus polybag [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Salah perlakuan (hanger tipis untuk knit, setrika panas untuk brokat/sutra, atau denim menempel baju putih) langsung merusak stok.',
        next: [{ targetId: 'qc5', label: 'Tentukan Status' }],
      },
      {
        id: 'qc5', code: 'QC-05', type: 'decision', x: 1460, y: 120,
        title: 'Klasifikasi Cacat & Pemilahan 4 Keranjang',
        pic: 'QC 3 & 4 (QC Pass)', sla: 'Real-time saat Sortir',
        zone: 'Meja QC Sampling & Full',
        tools: ['Stiker Panah Biru/Ungu/Merah', '4 Keranjang Sortir'],
        anim: 'qc-sorting-bins', customImg: '/sop/fashion/qc-defect-examples.jpg',
        desc: 'Pilah langsung setiap pcs ke keranjang berkode warna sesuai tingkat kerusakan (acuan AQL Kritikal 0.0 / Major 2.5 / Minor 4.0). Benang sisa pendek < 5 mm boleh dirapikan langsung lalu masuk Hijau.',
        checklist: [
          'Lolos bersih / benang minor sudah dirapikan → Keranjang Hijau (QC PASS) [PIC: QC 3 & 4 (QC Pass)]',
          'Noda make-up/minyak/bau/kusut bisa dipulihkan → Keranjang Biru (CC) [PIC: QC 3 & 4 (QC Pass)]',
          'Jahitan terbuka/kancing lepas/resleting/snag ringan → Keranjang Ungu (PMK) [PIC: QC 3 & 4 (QC Pass)]',
          'Bolong/belang warna (shading)/luntur permanen/benda tajam → Keranjang Merah (DF) [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Mencampur barang cacat dengan stok lolos QC akan meloloskan produk reject ke pengiriman customer.',
        next: [
          { targetId: 'qc6', label: 'Hijau: Lolos' },
          { targetId: 'qc7', label: 'Biru: CC Noda' },
          { targetId: 'qc8', label: 'Ungu: PMK Permak' },
          { targetId: 'qc9', label: 'Merah: DF Defect' },
        ],
      },
      {
        id: 'qc6', code: 'QC-06', type: 'process', x: 1815, y: 20,
        title: 'Tempel Stiker QC PASS & Packing Aman Bahan',
        pic: 'QC 3 & 4 (QC Pass)', sla: '30 Detik / Pcs',
        zone: 'Meja QC Sampling & Full',
        tools: ['Stiker QC PASS Hijau', 'Polybag', 'Kertas Tisu / Hanger Busa'],
        anim: 'qc-sticker-pass', customImg: '',
        desc: 'Tempel stiker QC PASS hijau HANYA pada kertas hangtag atau sudut kanan atas luar polybag (dilarang di kain halus dan dilarang menutup barcode). Lipat sesuai karakter bahan.',
        checklist: [
          'Tempel stiker QC PASS di hangtag atau sudut luar polybag (jangan tutup barcode/harga/size) [PIC: QC 3 & 4 (QC Pass)]',
          'DILARANG menempel stiker langsung di kain sutra, satin, brokat, organza, atau rajut halus [PIC: QC 3 & 4 (QC Pass)]',
          'Lipat datar untuk knit/cardigan; beri tisu/hanger busa untuk Imlek/satin/putih; tutup rapat innerwear [PIC: QC 3 & 4 (QC Pass)]',
          'Untuk Produk Set: satukan semua potong dalam 1 polybag + label jumlah potong ("SET X PCS") [PIC: QC 3 & 4 (QC Pass)]',
        ],
        risk: 'Lem stiker pada kain satin/sutra meninggalkan bekas rusak; menempel QC PASS di awal sebelum cek dalam memicu cacat lolos.',
        next: [{ targetId: 'qc10', label: 'Rekap & Serah Terima' }],
      },
      {
        id: 'qc7', code: 'QC-07', type: 'process', x: 1815, y: 255,
        title: 'Jalur Biru (CC): Noda / Cuci / Steam',
        pic: 'OB / Helper', sla: 'Input H+0',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Stiker Panah Biru', 'Hand Steamer', 'Spot Cleaner'],
        anim: 'qc-defect-stain', customImg: '',
        desc: 'Tandai posisi noda dengan stiker panah biru (di luar kain sensitif) lalu pisahkan ke area perbaikan Cuci (lokasi CC###). Warna mudah luntur wajib ditangani terpisah.',
        checklist: [
          'Beri tanda panah biru & catatan jenis noda (lipstik, minyak, debu, atau bau) [PIC: QC 3 & 4 (QC Pass)]',
          'Pisahkan warna pekat/mudah luntur agar tidak merusak produk putih/pastel [PIC: OB / Helper]',
          'Serahkan ke tim Cuci/Steam & catat qty di Laporan QC WMS (wajib QC ulang setelah selesai) [PIC: Admin WH]',
        ],
        risk: 'Mencampur noda luntur saat merendam atau memakai pemutih keras pada denim/Imlek memperparah kerusakan.',
        next: [{ targetId: 'qc10', label: 'Rekap Jalur CC' }],
      },
      {
        id: 'qc8', code: 'QC-08', type: 'process', x: 1815, y: 490,
        title: 'Jalur Ungu (PMK): Permak / Jahit / Hardware',
        pic: 'Penjahit Alter', sla: 'Input H+0',
        zone: 'Zona Perbaikan (Cuci & Permak)',
        tools: ['Stiker Panah Ungu', 'Mesin Jahit / Alat Resleting'],
        anim: 'qc-defect-seam', customImg: '',
        desc: 'Tandai titik jahitan terbuka, resleting macet, kancing lepas, atau benang snag dengan stiker panah ungu dan tulis instruksi jelas sebelum diserahkan ke area Permak (PMK###).',
        checklist: [
          'Beri stiker panah ungu tepat di samping cacat & tulis tindakan yang dibutuhkan [PIC: QC 3 & 4 (QC Pass)]',
          'Jangan menggunting benang snag rajut sampai pangkal — biarkan penjahit mengait ke dalam [PIC: QC 3 & 4 (QC Pass)]',
          'Catat qty di Laporan QC WMS & wajib kembali ke meja QC untuk QC ulang setelah dijahit [PIC: Admin WH]',
        ],
        risk: 'Menggunting benang tertarik pada knit langsung mengubah cacat minor/permak menjadi lubang permanen.',
        next: [{ targetId: 'qc10', label: 'Rekap Jalur PMK' }],
      },
      {
        id: 'qc9', code: 'QC-09', type: 'process', x: 1815, y: 725,
        title: 'Jalur Merah (DF): Karantina Defect Permanen',
        pic: 'Warehouse / Kepala Gudang', sla: 'Foto & Lapor H+0',
        zone: 'Zona Diskon (Grade B) / Damage',
        tools: ['Stiker Merah', 'Kamera HP / WMS', 'Form Klaim Vendor'],
        anim: 'qc-defect-fabric', customImg: '',
        desc: 'Foto bukti close-up untuk setiap cacat permanen/kritikal (bolong, belang warna/shading, luntur berat, jamur, benda tajam). Simpan di karantina DF### untuk keputusan klaim vendor, Grade B, atau write-off.',
        checklist: [
          'Foto close-up cacat & label SKU/kode produksi di cahaya terang [PIC: QC 3 & 4 (QC Pass)]',
          'Pisahkan segera di karantina merah (DF###) jauh dari stok siap jual [PIC: OB / Helper]',
          'Laporkan ke Kepala Gudang & Admin WH untuk eskalasi klaim vendor / ACC Grade B [PIC: Admin WH]',
        ],
        risk: 'Tanpa foto bukti & karantina terpisah, klaim vendor ditolak dan barang reject berisiko tercampur stok reguler.',
        next: [{ targetId: 'qc10', label: 'Rekap Jalur DF' }],
      },
      {
        id: 'qc10', code: 'QC-10', type: 'end', x: 2170, y: 255,
        title: 'Rekap Qty 100%, Serah Terima & 5R Meja QC',
        pic: 'Admin WH', sla: 'Akhir Batch / Closing',
        zone: 'Zona Alokasi & Distribusi',
        tools: ['Aplikasi WMS Laporan QC', 'Checklist 5R'],
        anim: 'cycle-count', customImg: '',
        desc: 'Pastikan total Qty (Hijau + Biru + Ungu + Merah) = 100% Qty awal batch tanpa selisih. Serahkan stok QC PASS ke area Distribusi/Rak dan rapikan meja QC sebelum shift berakhir.',
        checklist: [
          'Verifikasi rumus wajib: Qty Hijau + Biru + Ungu + Merah = Total Qty Diperiksa Batch [PIC: Admin WH]',
          'Input Berita Acara / Laporan QC bila ada selisih atau tingkat defect tinggi [PIC: Admin WH]',
          'Serah terima fisik stok Hijau (QC PASS) ke tim Distribusi / Putaway Rak [PIC: QC 1 & 2 (Picker / Assistant)]',
          'Rapikan gunting, matikan hand steamer, & bersihkan meja QC dari sisa benang/debu (5R) [PIC: OB / Helper]',
        ],
        risk: 'Menutup meja QC tanpa mencocokkan total qty per keranjang menimbulkan selisih stok misterius di akhir bulan.',
        next: [],
      },
    ],
  },
];
