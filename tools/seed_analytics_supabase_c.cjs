#!/usr/bin/env node
/**
 * Complete Seeder for Supabase C (Analisa & Balancing Stock)
 *
 * 1) Compresses & uploads ALL historical DealPOS CSVs from:
 *    - D:\Antigravity\Tools\Detail Outbound   -> analytics-blobs/monthly/outbound_YYYY-MM.json.gz
 *    - D:\Antigravity\Tools\Detail Transfer   -> analytics-blobs/monthly/transfer_YYYY-MM.json.gz
 *    - D:\Antigravity\Tools\Inventory Saat Ini -> analytics-blobs/monthly/inventory_latest.json.gz
 * 2) Splits `D:\Antigravity\Tools\balancing_analytics_data.json` into 3 compressed `.json.gz`
 *    tiers (latest_core, latest_heavy, latest_sku_history) + `analytics_snapshots` + `analytics_store_config`.
 *
 * Usage:
 *   node tools/seed_analytics_supabase_c.cjs --dry-run
 *   node tools/seed_analytics_supabase_c.cjs --check
 *   node tools/seed_analytics_supabase_c.cjs
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SUPABASE_C_URL = (process.env.VITE_ANALYTICS_SUPABASE_URL || 'https://atdedxyiielpmzjlnriv.supabase.co').replace(/\/+$/, '');
const SUPABASE_C_KEY = process.env.VITE_ANALYTICS_SUPABASE_ANON_KEY || 'sb_publishable_ZoVorqMTbLr9Fj3jif5M3Q_lnuzi0bb';
const BUCKET = 'analytics-blobs';

const TOOLS_DIR = path.resolve('D:/Antigravity/Tools');
const OUTBOUND_DIR = path.join(TOOLS_DIR, 'Detail Outbound');
const TRANSFER_DIR = path.join(TOOLS_DIR, 'Detail Transfer');
const INVENTORY_DIR = path.join(TOOLS_DIR, 'Inventory Saat Ini');
const SOURCE_JSON_PATH = path.join(TOOLS_DIR, 'balancing_analytics_data.json');
const STORE_CONFIG_PATH = path.join(TOOLS_DIR, 'store_config.json');

// Classification rules (exact match to balancingAnalyticsEngine.ts)
const COLOR_GROUPS = {
  'Monokrom (Black & White)': ['black', 'white', 'grey', 'gray', 'charcoal', 'silver', 'ash', 'bw'],
  'Earth Tone': [
    'cream', 'khaki', 'beige', 'brown', 'choco', 'oat', 'latte', 'taupe',
    'nude', 'caramel', 'sand', 'camel', 'mocca', 'coffee', 'tan', 'espresso', 'almond',
  ],
  'Pastel / Soft': [
    'pink', 'lilac', 'lavender', 'baby blue', 'mint', 'sage', 'butter', 'peach',
    'sky', 'mauve', 'powder', 'rose', 'blush', 'vanilla', 'light blue',
  ],
  'Bold & Warm': [
    'red', 'maroon', 'wine', 'cherry', 'brick', 'rust', 'terracotta', 'coral',
    'magenta', 'fuchsia', 'orange', 'mustard', 'marigold', 'yellow', 'ruby',
  ],
  'Cool (Navy & Green)': [
    'navy', 'blue', 'denim', 'indigo', 'forest', 'emerald', 'olive', 'green',
    'matcha', 'army', 'teal', 'pine', 'cyan', 'cobalt', 'electric blue',
  ],
};

const SKU_COLOR_MAP = {
  PI: 'Pastel / Soft', PK: 'Pastel / Soft',
  NV: 'Cool (Navy & Green)', BL: 'Cool (Navy & Green)', DD: 'Cool (Navy & Green)', LD: 'Cool (Navy & Green)', MD: 'Cool (Navy & Green)',
  BK: 'Monokrom (Black & White)', BA: 'Monokrom (Black & White)', BW: 'Monokrom (Black & White)', WH: 'Monokrom (Black & White)', GY: 'Monokrom (Black & White)',
  GR: 'Cool (Navy & Green)', OL: 'Cool (Navy & Green)', SA: 'Pastel / Soft',
  BN: 'Earth Tone', BR: 'Earth Tone', BG: 'Earth Tone', CR: 'Earth Tone', KH: 'Earth Tone', LA: 'Earth Tone', CH: 'Earth Tone',
  RD: 'Bold & Warm', MR: 'Bold & Warm', YE: 'Bold & Warm', OR: 'Bold & Warm', MA: 'Bold & Warm', FU: 'Bold & Warm',
  LI: 'Pastel / Soft', PU: 'Pastel / Soft',
};

const CLUSTERS = {
  'Central Park Jakarta': 'Jabodetabek', 'Gading Serpong Tangerang': 'Jabodetabek',
  'Lippo Mall Puri': 'Jabodetabek', 'By The Sea PIK': 'Jabodetabek',
  'Mall Kelapa Gading': 'Jabodetabek', 'Living World Tangerang': 'Jabodetabek',
  'La Vela Tangerang': 'Jabodetabek', 'Puri Indah Mall': 'Jabodetabek',
  'Neo Soho Jakarta': 'Jabodetabek', 'Bazaar Central Park': 'Jabodetabek',
  'Bazaar Lippo Mall Puri': 'Jabodetabek', 'Ciputra World Surabaya': 'Surabaya',
  'Pakuwon Mall Surabaya': 'Surabaya', 'Paskal Hyper Square Bandung': 'Bandung',
  'Deli Park Medan': 'Medan', 'Sun Plaza Medan': 'Medan', 'Gaia Pontianak': 'Pontianak',
  'Panakkukang Mall Makassar': 'Makassar',
};

function inferClusterSeed(name) {
  const low = String(name || '').toLowerCase();
  if (low.includes('makassar') || low.includes('panakkukang')) return 'Makassar';
  if (low.includes('surabaya') || low.includes('ciputra') || low.includes('pakuwon')) return 'Surabaya';
  if (low.includes('medan') || low.includes('deli park') || low.includes('sun plaza')) return 'Medan';
  if (low.includes('bandung') || low.includes('paskal')) return 'Bandung';
  if (low.includes('pontianak') || low.includes('gaia')) return 'Pontianak';
  return 'Jabodetabek';
}

function inferOutletSeed(name) {
  const low = String(name || '').toLowerCase();
  if (
    low.includes('gudang') || low.includes('warehouse') || low.includes('sample') ||
    low.includes('defect') || low.includes('loss') || low.includes('endorse') ||
    low.includes('buying') || low.includes('kyte')
  ) {
    return { name, cluster: 'Warehouse', type: 'Gudang', status: 'CLOSED', isAutoDetected: true };
  }
  if (
    low.includes('shopee') || low.includes('tiktok') || low.includes('tokopedia') ||
    low.includes('lazada') || low.includes('website') || low.includes('woocommerce') ||
    low.includes('marketplace')
  ) {
    return { name, cluster: 'Online MP', type: 'Online', status: 'CLOSED', isAutoDetected: true };
  }
  const cluster = CLUSTERS[name] || inferClusterSeed(name);
  if (low.includes('bazaar')) {
    return { name, cluster, type: 'Fisik', status: 'CLOSED', isAutoDetected: true };
  }
  return { name, cluster, type: 'Fisik', status: 'ACTIVE', isAutoDetected: true };
}

function getColorGroup(prodName, variantName, skuStr, catStr) {
  const text = `${prodName} ${variantName} ${catStr}`.toLowerCase();
  for (const [grp, kws] of Object.entries(COLOR_GROUPS)) {
    for (const kw of kws) {
      const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${esc}\\b`, 'i').test(text)) return grp;
    }
  }
  const tail = String(skuStr || '').trim().toUpperCase().slice(-5);
  for (const [code, grp] of Object.entries(SKU_COLOR_MAP)) {
    if (tail.includes(code)) return grp;
  }
  return 'One Colour / Solid';
}

function getMacroCategory(catStr, prodStr) {
  const c = String(catStr || '').toUpperCase();
  const p = String(prodStr || '').toUpperCase();
  if (p.includes('BELT') || c.includes('BELT')) return 'BELT';
  if (c.startsWith('SALE')) return 'SALE';
  if (c.includes('ONE SET') || c.includes('SET') || c.includes('ROMPER') || c.includes('JUMPSUIT')) return 'ONE SET';
  if (c.includes('DRESS')) return 'DRESS';
  if (c.includes('TOP') || c.includes('BLOUSE') || c.includes('SHIRT') || c.includes('KNIT') || c.includes('INNERWEAR')) return 'TOP';
  if (c.includes('BOTTOM') || c.includes('PANTS') || c.includes('SKIRT') || c.includes('SHORT') || c.includes('CULOTTE') || c.includes('SKORT')) return 'BOTTOM';
  if (c.includes('OUTER') || c.includes('BLAZER') || c.includes('CARDIGAN') || c.includes('JACKET') || c.includes('VEST')) return 'OUTER';
  return 'LAINNYA';
}

function isSellingProduct(catStr, prodStr, skuStr) {
  const c = String(catStr || '').toUpperCase().trim();
  const p = String(prodStr || '').toUpperCase().trim();
  const s = String(skuStr || '').toUpperCase().trim();
  if (p.includes('BELT') || c.includes('BELT')) return { isSelling: true, macroCategory: 'BELT' };
  if (c.startsWith('NON CLOTHING') || c.startsWith('NON-CLOTHING')) return { isSelling: false, macroCategory: 'Non-Jualan' };
  const nonMerch = ['VIP CARD', 'VIPCARD', 'ANGPAO', 'GREETING CARD', 'PAPERBAG', 'PAPER BAG', 'HANGER', 'PLASTIK', 'POLYMAILER', 'BUBBLE', 'SERAGAM', 'UNIFORM', 'SHIPPING', 'BOX PACKAGING', 'LAKBAN', 'PITA', 'TAG'];
  for (const kw of nonMerch) {
    if (p.includes(kw) || s.includes(kw) || c.includes(kw)) return { isSelling: false, macroCategory: 'Non-Jualan' };
  }
  if (c.startsWith('CLOTHING') || c.startsWith('SALE')) return { isSelling: true, macroCategory: getMacroCategory(catStr, prodStr) };
  return { isSelling: false, macroCategory: 'Non-Jualan' };
}

function parseCsvRows(rawText) {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else if (ch === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field); rows.push(row);
  }
  return rows;
}

function addDaysIso(isoDate, days) {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate.slice(0, 10);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)).toISOString().slice(0, 10);
}

function formatDayMonthShort(isoDate) {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  return `${String(parts[2]).padStart(2, '0')} ${MONTHS[parts[1] - 1] || 'Jan'}`;
}

function buildAllOutboundMonthlyPacks() {
  if (!fs.existsSync(OUTBOUND_DIR)) return { packs: new Map(), rawBytesByPeriod: new Map(), filesCount: 0, totalRawBytes: 0 };
  const files = fs.readdirSync(OUTBOUND_DIR).filter((f) => f.toLowerCase().endsWith('.csv')).sort();
  const packs = new Map();
  const rawBytesByPeriod = new Map();
  const seenKeys = new Set();
  const dailyBuckets = new Map();
  const pbInvoicesByPeriodOutlet = new Map();
  const pbUsageByPeriodOutlet = new Map();
  const daysByPeriod = new Map();
  const filesByPeriod = new Map();
  let totalRawBytes = 0;

  const ensurePack = (periodKey) => {
    let p = packs.get(periodKey);
    if (!p) {
      p = {
        periodKey,
        year: Number(periodKey.slice(0, 4)) || 2026,
        daily: [],
        monthlyTotals: {},
        outletTotals: {},
        paperbagTx: {},
        paperbagDaily: {},
        activeDays: 0,
        minDate: '',
        maxDate: '',
      };
      packs.set(periodKey, p);
      dailyBuckets.set(periodKey, new Map());
      pbInvoicesByPeriodOutlet.set(periodKey, new Map());
      pbUsageByPeriodOutlet.set(periodKey, new Map());
      daysByPeriod.set(periodKey, new Set());
      filesByPeriod.set(periodKey, new Set());
    }
    return p;
  };

  for (const fn of files) {
    const fullPath = path.join(OUTBOUND_DIR, fn);
    const stat = fs.statSync(fullPath);
    totalRawBytes += stat.size;
    const text = fs.readFileSync(fullPath, 'utf8');
    const rows = parseCsvRows(text);
    const touchedPeriods = new Set();

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length <= 10) continue;
      const out = (r[0] || '').trim();
      const invNo = (r[1] || '').trim();
      const dtStr = (r[2] || '').trim();
      const cat = (r[5] || '').trim();
      const prod = (r[6] || '').trim();
      const sku = (r[7] || '').trim();
      const qty = parseFloat((r[8] || '').trim()) || 0;
      const amt = parseFloat((r[10] || '').trim()) || 0;

      const dateIso = dtStr.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) continue;

      const dedupKey = `${invNo}|${sku}|${out}|${dateIso}|${qty}`;
      if (invNo && seenKeys.has(dedupKey)) continue;
      if (invNo) seenKeys.add(dedupKey);

      const periodKey = dateIso.slice(0, 7);
      const monthStr = dateIso.slice(5, 7);
      const pack = ensurePack(periodKey);
      touchedPeriods.add(periodKey);
      filesByPeriod.get(periodKey).add(fn);
      daysByPeriod.get(periodKey).add(dateIso);
      if (!pack.minDate || dateIso < pack.minDate) pack.minDate = dateIso;
      if (!pack.maxDate || dateIso > pack.maxDate) pack.maxDate = dateIso;

      const pbDateMap = pbUsageByPeriodOutlet.get(periodKey);
      let pbOutMap = pbDateMap.get(dateIso);
      if (!pbOutMap) { pbOutMap = new Map(); pbDateMap.set(dateIso, pbOutMap); }
      const prevPb = pbOutMap.get(out) || { txCount: 0, salesQty: 0 };
      prevPb.txCount += 1;
      prevPb.salesQty += qty;
      pbOutMap.set(out, prevPb);

      if (invNo) {
        const pbInvMap = pbInvoicesByPeriodOutlet.get(periodKey);
        let invDateMap = pbInvMap.get(dateIso);
        if (!invDateMap) { invDateMap = new Map(); pbInvMap.set(dateIso, invDateMap); }
        let invSet = invDateMap.get(out);
        if (!invSet) { invSet = new Set(); invDateMap.set(out, invSet); }
        invSet.add(invNo);
      }

      const { isSelling, macroCategory } = isSellingProduct(cat, prod, sku);
      if (!isSelling) continue;

      const colorGroup = getColorGroup(prod, '', sku, cat);
      const mt = pack.monthlyTotals[monthStr] || { qty: 0, amt: 0 };
      mt.qty += qty; mt.amt += amt;
      pack.monthlyTotals[monthStr] = mt;

      const ot = pack.outletTotals[out] || { qty: 0, amt: 0 };
      ot.qty += qty; ot.amt += amt;
      pack.outletTotals[out] = ot;

      const dMap = dailyBuckets.get(periodKey);
      const dailyKey = `${dateIso}|${out}|${sku}`;
      const ex = dMap.get(dailyKey);
      if (ex) { ex[3] += qty; ex[4] += amt; }
      else dMap.set(dailyKey, [dateIso, out, sku, qty, amt, macroCategory, colorGroup]);
    }

    const perShare = touchedPeriods.size > 0 ? Math.round(stat.size / touchedPeriods.size) : stat.size;
    for (const p of touchedPeriods) {
      rawBytesByPeriod.set(p, (rawBytesByPeriod.get(p) || 0) + perShare);
    }
  }

  for (const [periodKey, pack] of packs.entries()) {
    pack.daily = Array.from(dailyBuckets.get(periodKey).values());
    pack.activeDays = daysByPeriod.get(periodKey).size;
    const pbDateMap = pbUsageByPeriodOutlet.get(periodKey);
    const pbInvDateMap = pbInvoicesByPeriodOutlet.get(periodKey);
    for (const [dt, outMap] of pbDateMap.entries()) {
      pack.paperbagDaily[dt] = {};
      const invOutMap = pbInvDateMap.get(dt);
      for (const [out, usage] of outMap.entries()) {
        const invCount = invOutMap?.get(out)?.size || 0;
        const txCount = invCount > 0 ? invCount : usage.txCount;
        pack.paperbagDaily[dt][out] = { txCount, salesQty: usage.salesQty };
        const tot = pack.paperbagTx[out] || { txCount: 0, salesQty: 0 };
        tot.txCount += txCount;
        tot.salesQty += usage.salesQty;
        pack.paperbagTx[out] = tot;
      }
    }
  }

  return { packs, rawBytesByPeriod, filesByPeriod, filesCount: files.length, totalRawBytes };
}

function buildAllTransferMonthlyPacks() {
  if (!fs.existsSync(TRANSFER_DIR)) return { packs: new Map(), rawBytesByPeriod: new Map(), filesByPeriod: new Map(), filesCount: 0, totalRawBytes: 0 };
  const files = fs.readdirSync(TRANSFER_DIR).filter((f) => f.toLowerCase().endsWith('.csv')).sort();
  const packs = new Map();
  const rawBytesByPeriod = new Map();
  const filesByPeriod = new Map();
  const seenTransfers = new Set();
  let totalRawBytes = 0;

  for (const fn of files) {
    const fullPath = path.join(TRANSFER_DIR, fn);
    const stat = fs.statSync(fullPath);
    totalRawBytes += stat.size;
    const rows = parseCsvRows(fs.readFileSync(fullPath, 'utf8'));
    const touchedPeriods = new Set();

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length < 17) continue;
      const src = (r[0] || '').trim();
      const dest = (r[1] || '').trim();
      const trNum = (r[2] || '').trim();
      const logType = (r[4] || '').trim();
      const sku = (r[9] || '').trim();
      const qty = parseFloat((r[11] || '').trim()) || 0;
      const dispDateStr = (r[15] || '').trim() || (r[5] || '').trim();
      const recDateStr = (r[16] || '').trim();

      if (!sku || !dest || (!recDateStr && !dispDateStr)) continue;
      const uniqueKey = `${trNum}|${sku}|${src}|${dest}|${qty}|${dispDateStr}|${recDateStr}`;
      if (trNum && seenTransfers.has(uniqueKey)) continue;
      if (trNum) seenTransfers.add(uniqueKey);

      let eventDate = '';
      let effectiveDate = '';
      let status = 'Received';
      if (recDateStr && /^\d{4}-\d{2}-\d{2}/.test(recDateStr)) {
        eventDate = recDateStr.slice(0, 10);
        effectiveDate = eventDate;
      } else if (dispDateStr && /^\d{4}-\d{2}-\d{2}/.test(dispDateStr)) {
        eventDate = dispDateStr.slice(0, 10);
        const destCluster = CLUSTERS[dest] || 'Jabodetabek';
        const lead = destCluster === 'Pontianak' || destCluster === 'Medan' ? 14 : destCluster === 'Bandung' || destCluster === 'Surabaya' ? 4 : 2;
        effectiveDate = addDaysIso(eventDate, lead);
        status = `Dispatched (Estimasi Tiba: ${formatDayMonthShort(effectiveDate)})`;
      } else {
        continue;
      }

      const periodKey = eventDate.slice(0, 7);
      let pack = packs.get(periodKey);
      if (!pack) {
        pack = { periodKey, year: Number(periodKey.slice(0, 4)) || 2026, events: [], minDate: eventDate, maxDate: eventDate };
        packs.set(periodKey, pack);
        filesByPeriod.set(periodKey, new Set());
      }
      if (!pack.minDate || eventDate < pack.minDate) pack.minDate = eventDate;
      if (!pack.maxDate || eventDate > pack.maxDate) pack.maxDate = eventDate;
      touchedPeriods.add(periodKey);
      filesByPeriod.get(periodKey).add(fn);
      pack.events.push([eventDate, src, dest, sku, qty, logType, status, effectiveDate]);
    }

    const perShare = touchedPeriods.size > 0 ? Math.round(stat.size / touchedPeriods.size) : stat.size;
    for (const p of touchedPeriods) {
      rawBytesByPeriod.set(p, (rawBytesByPeriod.get(p) || 0) + perShare);
    }
  }

  return { packs, rawBytesByPeriod, filesByPeriod, filesCount: files.length, totalRawBytes };
}

function buildInventoryPack() {
  if (!fs.existsSync(INVENTORY_DIR)) return { pack: null, files: [], totalRawBytes: 0 };
  const files = fs.readdirSync(INVENTORY_DIR).filter((f) => f.toLowerCase().endsWith('.csv')).sort();
  const items = {};
  const kecil = {};
  const besar = {};
  const totalPb = {};
  let totalRawBytes = 0;

  for (const fn of files) {
    const fullPath = path.join(INVENTORY_DIR, fn);
    totalRawBytes += fs.statSync(fullPath).size;
    const rows = parseCsvRows(fs.readFileSync(fullPath, 'utf8'));
    if (rows.length < 2) continue;
    const hdr = rows[0].map((h) => h.trim());
    const prodIdx = hdr.indexOf('Product');
    const catIdx = hdr.indexOf('Category');
    const skuIdx = hdr.indexOf('Code');
    const varIdx = hdr.indexOf('Variant');
    const priceIdx = hdr.indexOf('UnitPrice');
    if (prodIdx < 0 || catIdx < 0 || skuIdx < 0 || varIdx < 0 || priceIdx < 0) continue;

    const invCols = [];
    hdr.forEach((h, idx) => {
      if (h.startsWith('Inventory_')) invCols.push({ idx, outlet: h.slice('Inventory_'.length) });
    });
    const maxIdx = Math.max(prodIdx, catIdx, skuIdx, varIdx, priceIdx);

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length <= maxIdx) continue;
      const product = (r[prodIdx] || '').trim();
      const cat = (r[catIdx] || '').trim();
      const sku = (r[skuIdx] || '').trim();
      const variant = (r[varIdx] || '').trim();
      const price = parseFloat((r[priceIdx] || '').trim()) || 0;
      if (!sku) continue;

      const pLow = product.toLowerCase();
      const sLow = sku.toLowerCase();
      if (pLow.includes('paperbag') || pLow.includes('paper bag') || sLow.includes('bagkecil') || sLow.includes('bagbesar')) {
        const isKecil = pLow.includes('kecil') || sLow.includes('kecil');
        const isBesar = pLow.includes('besar') || sLow.includes('besar');
        for (const { idx, outlet } of invCols) {
          const val = parseFloat((r[idx] || '').trim()) || 0;
          if (val !== 0) {
            if (isKecil) kecil[outlet] = (kecil[outlet] || 0) + val;
            else if (isBesar) besar[outlet] = (besar[outlet] || 0) + val;
            totalPb[outlet] = (totalPb[outlet] || 0) + val;
          }
        }
      }

      const { isSelling, macroCategory } = isSellingProduct(cat, product, sku);
      if (!isSelling) continue;
      const colorGroup = getColorGroup(product, variant, sku, cat);
      const stks = {};
      let totStk = 0;
      for (const { idx, outlet } of invCols) {
        const val = parseFloat((r[idx] || '').trim()) || 0;
        if (val !== 0) { stks[outlet] = val; totStk += val; }
      }
      if (items[sku]) {
        for (const [o, q] of Object.entries(stks)) items[sku].stocks[o] = (items[sku].stocks[o] || 0) + q;
        items[sku].totalStock += totStk;
      } else {
        items[sku] = { product, category: cat, macroCategory, colorGroup, variant, price, stocks: stks, totalStock: totStk };
      }
    }
  }

  return {
    pack: { updatedAt: new Date().toISOString(), items, paperbagStock: { kecil, besar, total: totalPb } },
    files,
    totalRawBytes,
  };
}

async function checkSupabaseC() {
  const res = await fetch(`${SUPABASE_C_URL}/rest/v1/analytics_snapshots?select=id,version_tag,updated_at&limit=1`, {
    headers: { apikey: SUPABASE_C_KEY, Authorization: `Bearer ${SUPABASE_C_KEY}` },
  });
  if (!res.ok) {
    console.error(`[CHECK] analytics_snapshots HTTP ${res.status}: ${await res.text()}`);
    return false;
  }
  const bRes = await fetch(`${SUPABASE_C_URL}/storage/v1/object/list/${BUCKET}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefix: '', limit: 1 }),
  });
  if (!bRes.ok) {
    console.error(`[CHECK] Bucket '${BUCKET}' list HTTP ${bRes.status}: ${await bRes.text()}`);
    return false;
  }
  console.log('[CHECK] Supabase C tables & bucket OK!');
  return true;
}

async function uploadGzipBlob(storagePath, gzBuf) {
  const res = await fetch(`${SUPABASE_C_URL}/storage/v1/object/${BUCKET}/${storagePath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
      'Content-Type': 'application/gzip',
      'x-upsert': 'true',
      'cache-control': 'public, max-age=300',
    },
    body: gzBuf,
  });
  if (!res.ok) {
    throw new Error(`Upload ${storagePath} failed (${res.status}): ${await res.text().catch(() => '')}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  if (args.includes('--check')) {
    process.exit((await checkSupabaseC()) ? 0 : 1);
  }

  if (!dryRun) {
    const ready = await checkSupabaseC();
    if (!ready) {
      console.error('\n[STOP] Jalankan terlebih dahulu tools/sql/analytics_balancing_supabase_c.sql di SQL Editor Supabase C!');
      process.exit(1);
    }
  }

  console.log('=== 1. AGREGASI & KOMPRESI PAKET SUMBER (Tools Folders) ===');
  const outRes = buildAllOutboundMonthlyPacks();
  const trRes = buildAllTransferMonthlyPacks();
  const invRes = buildInventoryPack();

  const sourcePackJobs = [];
  for (const [period, pack] of Array.from(outRes.packs.entries()).sort()) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(pack), 'utf8'), { level: 9 });
    sourcePackJobs.push({
      id: `outbound_${period}`,
      pack_type: 'outbound',
      period_key: period,
      file_name: Array.from(outRes.filesByPeriod.get(period) || []).join(', '),
      storage_path: `monthly/outbound_${period}.json.gz`,
      raw_bytes: outRes.rawBytesByPeriod.get(period) || 0,
      compressed_bytes: gz.byteLength,
      row_count: pack.daily.length,
      summary_json: { activeDays: pack.activeDays, minDate: pack.minDate || '', maxDate: pack.maxDate || '' },
      gz,
    });
  }
  for (const [period, pack] of Array.from(trRes.packs.entries()).sort()) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(pack), 'utf8'), { level: 9 });
    sourcePackJobs.push({
      id: `transfer_${period}`,
      pack_type: 'transfer',
      period_key: period,
      file_name: Array.from(trRes.filesByPeriod.get(period) || []).join(', '),
      storage_path: `monthly/transfer_${period}.json.gz`,
      raw_bytes: trRes.rawBytesByPeriod.get(period) || 0,
      compressed_bytes: gz.byteLength,
      row_count: pack.events.length,
      summary_json: { minDate: pack.minDate || '', maxDate: pack.maxDate || '' },
      gz,
    });
  }
  if (invRes.pack) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(invRes.pack), 'utf8'), { level: 9 });
    sourcePackJobs.push({
      id: 'inventory_latest',
      pack_type: 'inventory',
      period_key: 'latest',
      file_name: invRes.files.join(', '),
      storage_path: 'monthly/inventory_latest.json.gz',
      raw_bytes: invRes.totalRawBytes,
      compressed_bytes: gz.byteLength,
      row_count: Object.keys(invRes.pack.items).length,
      summary_json: { skus: Object.keys(invRes.pack.items).length },
      gz,
    });
  }

  const totalRawCsvBytes = outRes.totalRawBytes + trRes.totalRawBytes + invRes.totalRawBytes;
  const totalGzPacksBytes = sourcePackJobs.reduce((s, j) => s + j.compressed_bytes, 0);
  console.log(`Outbound : ${outRes.filesCount} file CSV (${(outRes.totalRawBytes / 1024 / 1024).toFixed(2)} MB) -> ${outRes.packs.size} paket bulan`);
  console.log(`Transfer : ${trRes.filesCount} file CSV (${(trRes.totalRawBytes / 1024 / 1024).toFixed(2)} MB) -> ${trRes.packs.size} paket bulan`);
  console.log(`Inventory: ${invRes.files.length} file CSV (${(invRes.totalRawBytes / 1024 / 1024).toFixed(2)} MB) -> ${invRes.pack ? Object.keys(invRes.pack.items).length : 0} SKU`);
  console.log(`TOTAL SUMBER PACKS: ${(totalRawCsvBytes / 1024 / 1024).toFixed(2)} MB CSV mentah -> ${(totalGzPacksBytes / 1024 / 1024).toFixed(2)} MB Gzip (${((1 - totalGzPacksBytes / Math.max(1, totalRawCsvBytes)) * 100).toFixed(2)}% penghematan!)`);

  if (!fs.existsSync(SOURCE_JSON_PATH)) {
    throw new Error(`Tidak ditemukan: ${SOURCE_JSON_PATH}`);
  }
  const full = JSON.parse(fs.readFileSync(SOURCE_JSON_PATH, 'utf8'));
  const { replenish_mp_recommendations, active_catalog, sku_history, ...core } = full;
  const heavy = {
    replenish_mp_recommendations: replenish_mp_recommendations || [],
    active_catalog: active_catalog || [],
  };
  const history = sku_history || {};
  const gzCore = zlib.gzipSync(Buffer.from(JSON.stringify(core), 'utf8'), { level: 9 });
  const gzHeavy = zlib.gzipSync(Buffer.from(JSON.stringify(heavy), 'utf8'), { level: 9 });
  const gzHist = zlib.gzipSync(Buffer.from(JSON.stringify(history), 'utf8'), { level: 9 });

  console.log('\n=== 2. UKURAN 3 TIER SNAPSHOT DASHBOARD ===');
  console.log(`Core     : ${(gzCore.byteLength / 1024).toFixed(1)} KB gzip`);
  console.log(`Heavy    : ${(gzHeavy.byteLength / 1024).toFixed(1)} KB gzip`);
  console.log(`History  : ${(gzHist.byteLength / 1024).toFixed(1)} KB gzip`);
  console.log(`TOTAL STORAGE DIPAKAI (Packs + Snapshots): ${((totalGzPacksBytes + gzCore.byteLength + gzHeavy.byteLength + gzHist.byteLength) / 1024 / 1024).toFixed(2)} MB dari 1.024 MB kuota Storage Free!`);

  if (dryRun) {
    console.log('\n[DRY-RUN COMPLETE] Tidak ada data yang diunggah.');
    return;
  }

  console.log(`\n=== 3. MENGUNGGAH ${sourcePackJobs.length} PAKET + 3 SNAPSHOT KE SUPABASE C ===`);
  const CONCURRENCY = 4;
  for (let i = 0; i < sourcePackJobs.length; i += CONCURRENCY) {
    const batch = sourcePackJobs.slice(i, i + CONCURRENCY);
    await Promise.all(batch.map((job) => uploadGzipBlob(job.storage_path, job.gz)));
    process.stdout.write(`\rUploaded packs: ${Math.min(i + CONCURRENCY, sourcePackJobs.length)} / ${sourcePackJobs.length}`);
  }
  console.log('');

  const nowIso = new Date().toISOString();
  const packMetaRows = sourcePackJobs.map(({ gz, ...meta }) => ({
    ...meta,
    uploaded_by: 'Seed Script (Full Tools Archive)',
    updated_at: nowIso,
  }));
  for (let i = 0; i < packMetaRows.length; i += 40) {
    const chunk = packMetaRows.slice(i, i + 40);
    const metaRes = await fetch(`${SUPABASE_C_URL}/rest/v1/analytics_source_packs?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_C_KEY,
        Authorization: `Bearer ${SUPABASE_C_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=merge-duplicates',
      },
      body: JSON.stringify(chunk),
    });
    if (!metaRes.ok) throw new Error(`Upsert analytics_source_packs failed (${metaRes.status}): ${await metaRes.text()}`);
  }

  await Promise.all([
    uploadGzipBlob('snapshots/latest_core.json.gz', gzCore),
    uploadGzipBlob('snapshots/latest_heavy.json.gz', gzHeavy),
    uploadGzipBlob('snapshots/latest_sku_history.json.gz', gzHist),
  ]);

  const snapRow = {
    id: 'latest',
    version_tag: `seed-${Date.now()}`,
    reference_date: full.metadata?.reference_date || '',
    generated_at: nowIso,
    generated_by: 'Seed Script (Full Tools Migration)',
    summary_json: full.metadata?.balancing_summary || {},
    core_path: 'snapshots/latest_core.json.gz',
    heavy_path: 'snapshots/latest_heavy.json.gz',
    history_path: 'snapshots/latest_sku_history.json.gz',
    core_bytes: gzCore.byteLength,
    heavy_bytes: gzHeavy.byteLength,
    history_bytes: gzHist.byteLength,
    updated_at: nowIso,
  };
  const snapRes = await fetch(`${SUPABASE_C_URL}/rest/v1/analytics_snapshots?on_conflict=id`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal,resolution=merge-duplicates',
    },
    body: JSON.stringify([snapRow]),
  });
  if (!snapRes.ok) throw new Error(`Upsert analytics_snapshots failed (${snapRes.status}): ${await snapRes.text()}`);

  if (fs.existsSync(STORE_CONFIG_PATH)) {
    const storeCfg = JSON.parse(fs.readFileSync(STORE_CONFIG_PATH, 'utf8'));
    if (invRes.pack) {
      for (const item of Object.values(invRes.pack.items)) {
        for (const out of Object.keys(item.stocks || {})) {
          if (!storeCfg[out]) storeCfg[out] = inferOutletSeed(out);
        }
      }
    }
    await fetch(`${SUPABASE_C_URL}/rest/v1/analytics_store_config?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_C_KEY,
        Authorization: `Bearer ${SUPABASE_C_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=merge-duplicates',
      },
      body: JSON.stringify([
        {
          id: 'default',
          store_config: storeCfg,
          paperbag_lead_times: { Jabodetabek: 2, Bandung: 2, Surabaya: 5, Medan: 7, Pontianak: 10, Makassar: 7 },
          updated_by: 'Seed Script',
          updated_at: nowIso,
        },
      ]),
    });
  }

  console.log('\n✅ SUKSES! Seluruh data Outbound, Transfer, Inventory & Analisa Balancing berhasil diunggah terkompresi ke Supabase C!');
}

main().catch((err) => {
  console.error('\nSEED ERROR:', err);
  process.exit(1);
});
