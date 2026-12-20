#!/usr/bin/env node
/**
 * Build & Upload Compressed Order Analytics Snapshot (`.json.gz`) to Supabase C.
 *
 * - Read-only SELECT dari `online_orders` (Supabase B) — NOL perubahan/penghapusan baris operasional!
 * - Bundles pure codec `src/utils/orderAnalyticsSnapshotCodec.ts` via `esbuild` (Single Source of Truth).
 * - Uploads `snapshots/order_analytics_records_v1.json.gz` ke Supabase C Storage (`analytics-blobs`)
 *   dan upserts watermark row `id = 'order_analytics_latest'` di `analytics_snapshots`
 *   (TIDAK menyentuh baris `id = 'latest'` milik Analisa & Balancing Stok).
 *
 * Usage:
 *   node tools/build_order_analytics_snapshot.cjs [--dry-run]
 */

const path = require('path');
const zlib = require('zlib');
const Module = require('module');
const esbuild = require('esbuild');

const SUPABASE_B_URL = (
  process.env.VITE_FULFILMENT_SUPABASE_URL || 'https://vxongwtxmhjixhzeoidp.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_B_KEY =
  process.env.VITE_FULFILMENT_SUPABASE_ANON_KEY ||
  'sb_publishable_XFvjJipUzyi0EuM_tDTTsg_ll7TJ7rA';

const SUPABASE_C_URL = (
  process.env.VITE_ANALYTICS_SUPABASE_URL || 'https://atdedxyiielpmzjlnriv.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_C_KEY =
  process.env.VITE_ANALYTICS_SUPABASE_ANON_KEY ||
  'sb_publishable_ZoVorqMTbLr9Fj3jif5M3Q_lnuzi0bb';

const BUCKET = 'analytics-blobs';
const DRY_RUN = process.argv.includes('--dry-run');
const PAGE_SIZE = 1000;

function loadCodec() {
  const entry = path.resolve(__dirname, '../src/utils/orderAnalyticsSnapshotCodec.ts');
  const bundled = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    write: false,
  });
  const code = bundled.outputFiles[0].text;
  const m = new Module(entry);
  m.filename = entry;
  m.paths = Module._nodeModulePaths(path.dirname(entry));
  m._compile(code, entry);
  return m.exports;
}

async function fetchJsonWithRetry(url, headers, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${txt || res.statusText}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastErr;
}

async function uploadGzipBlob(storagePath, gzBuffer) {
  const clean = String(storagePath || '').replace(/^\/+/, '');
  const endpoint = `${SUPABASE_C_URL}/storage/v1/object/${BUCKET}/${clean}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
      'Content-Type': 'application/gzip',
      'x-upsert': 'true',
      'cache-control': 'public, max-age=300',
    },
    body: gzBuffer,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Upload (${res.status}) ${clean}: ${txt || res.statusText}`);
  }
}

async function main() {
  const t0 = Date.now();
  const codec = loadCodec();
  const {
    ORDER_ANALYTICS_SNAPSHOT_ID,
    ORDER_ANALYTICS_SNAPSHOT_PATH,
    ONLINE_ANALYTICS_SELECT,
    normalizeOnlineRowToAnalyticsCore,
    encodeOnlineRecordsToCompactSnapshot,
    decodeCompactSnapshotToRecords,
    getWibParts,
  } = codec;

  console.log('[ORDER-SNAP] Fetching all online_orders (read-only, order=id.asc)...');
  const headersB = { apikey: SUPABASE_B_KEY, Authorization: `Bearer ${SUPABASE_B_KEY}` };

  // Cek total rows via HEAD count=exact
  const headRes = await fetch(`${SUPABASE_B_URL}/rest/v1/online_orders?select=id`, {
    method: 'HEAD',
    headers: { ...headersB, Prefer: 'count=exact' },
  });
  console.log('[ORDER-SNAP] Live count-range:', headRes.headers.get('content-range'));

  const recordsMap = new Map();
  let rawFetchedRows = 0;
  let duplicatesSkipped = 0;
  let skippedInvalidDate = 0;
  let maxUpdatedAt = '';
  let maxUpdatedMs = 0;

  // Bounded loop 300 halaman = 300.000 baris max
  for (let page = 0; page < 300; page++) {
    const offset = page * PAGE_SIZE;
    const url =
      `${SUPABASE_B_URL}/rest/v1/online_orders` +
      `?select=${ONLINE_ANALYTICS_SELECT}&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`;
    const batch = await fetchJsonWithRetry(url, headersB);
    if (!Array.isArray(batch) || batch.length === 0) break;
    rawFetchedRows += batch.length;

    for (const row of batch) {
      const upd = String(row.updated_at || '');
      if (upd) {
        const ms = Date.parse(upd);
        if (!Number.isNaN(ms) && ms > maxUpdatedMs) {
          maxUpdatedMs = ms;
          maxUpdatedAt = upd;
        }
      }
      const rec = normalizeOnlineRowToAnalyticsCore(row);
      if (!rec) {
        skippedInvalidDate += 1;
        continue;
      }
      const key = `${rec.channel}:${rec.orderNo}`;
      if (rec.orderNo && recordsMap.has(key)) {
        duplicatesSkipped += 1;
      }
      if (rec.orderNo) recordsMap.set(key, rec);
    }

    if ((page + 1) % 10 === 0 || batch.length < PAGE_SIZE) {
      console.log(
        `[ORDER-SNAP]   page ${page + 1} -> fetched ${rawFetchedRows} rows, unique ${recordsMap.size}`
      );
    }
    if (batch.length < PAGE_SIZE) break;
  }

  const allRecords = Array.from(recordsMap.values());
  const generatedAt = new Date().toISOString();
  const compact = encodeOnlineRecordsToCompactSnapshot(allRecords, maxUpdatedAt || generatedAt, generatedAt);
  const rawJson = JSON.stringify(compact);
  const rawBytes = Buffer.byteLength(rawJson, 'utf8');
  const gzBuffer = zlib.gzipSync(Buffer.from(rawJson, 'utf8'), { level: 9 });
  const gzBytes = gzBuffer.length;
  const ratioPct = rawBytes > 0 ? ((1 - gzBytes / rawBytes) * 100).toFixed(1) : '0.0';

  // Round-trip lossless check
  const decoded = decodeCompactSnapshotToRecords(JSON.parse(zlib.gunzipSync(gzBuffer).toString('utf8')));
  const dec12Orig = allRecords.filter((r) => r.dateKeyWib === '2026-12-12').length;
  const dec12Dec = decoded.filter((r) => r.dateKeyWib === '2026-12-12').length;
  const totalQtyOrig = allRecords.reduce((s, r) => s + r.totalQty, 0);
  const totalQtyDec = decoded.reduce((s, r) => s + r.totalQty, 0);
  const completedOrig = allRecords.filter((r) => r.outcome === 'completed').length;
  const completedDec = decoded.filter((r) => r.outcome === 'completed').length;
  const cancelledDec = decoded.filter((r) => r.outcome === 'cancelled').length;
  const returnedDec = decoded.filter((r) => r.outcome === 'returned').length;

  const byMp = {};
  for (const r of decoded) byMp[r.channel] = (byMp[r.channel] || 0) + 1;

  console.log('\n=== ORDER ANALYTICS SNAPSHOT AUDIT ===');
  console.log(`Raw fetched rows   : ${rawFetchedRows}`);
  console.log(`Duplicates skipped : ${duplicatesSkipped} | Invalid dates: ${skippedInvalidDate}`);
  console.log(`Encoded orders     : ${compact.onlineRowCount} | Decoded orders: ${decoded.length}`);
  console.log(`By marketplace     : ${JSON.stringify(byMp)}`);
  console.log(`Total Qty (pcs)    : orig=${totalQtyOrig} | decoded=${totalQtyDec}`);
  console.log(`Outcome counts     : completed=${completedDec} (orig=${completedOrig}), cancelled=${cancelledDec}, returned=${returnedDec}`);
  console.log(`2026-12-12 check   : orig=${dec12Orig} | decoded=${dec12Dec}`);
  console.log(`Max updated_at     : ${compact.maxOnlineUpdatedAt}`);
  console.log(
    `Dict sizes         : sku=${compact.dict.sku.length}, courier=${compact.dict.courier.length}, city=${compact.dict.city.length}, cancelRaw=${compact.dict.cancelRaw.length}, fbName=${compact.dict.fallbackName.length}`
  );
  console.log(
    `Size comparison    : rawCompact=${(rawBytes / 1024 / 1024).toFixed(2)} MB -> gzip=${(gzBytes / 1024 / 1024).toFixed(2)} MB (${Math.round(gzBytes / 1024)} KB, -${ratioPct}%)`
  );
  console.log(`Elapsed            : ${Date.now() - t0} ms`);

  if (decoded.length !== compact.onlineRowCount || totalQtyOrig !== totalQtyDec || dec12Orig !== dec12Dec) {
    throw new Error('Round-trip lossless audit FAILED! Aborting upload.');
  }

  if (gzBytes > 8 * 1024 * 1024) {
    console.warn(`[ORDER-SNAP] WARNING: Compressed snapshot ${(gzBytes / 1024 / 1024).toFixed(2)} MB > 8 MB threshold!`);
    if (!DRY_RUN) {
      throw new Error('Compressed snapshot exceeds 8 MB safety threshold; re-plan required.');
    }
  }

  if (DRY_RUN) {
    console.log('\n[DRY RUN] Skipping upload & analytics_snapshots upsert.');
    return;
  }

  console.log(`\n[ORDER-SNAP] Uploading ${ORDER_ANALYTICS_SNAPSHOT_PATH} (${Math.round(gzBytes / 1024)} KB) to Supabase C...`);
  await uploadGzipBlob(ORDER_ANALYTICS_SNAPSHOT_PATH, gzBuffer);

  const versionTag = `oa-${Date.now()}`;
  const todayWib = getWibParts(Date.now()).dateKeyWib;
  const metaRow = {
    id: ORDER_ANALYTICS_SNAPSHOT_ID,
    version_tag: versionTag,
    reference_date: todayWib,
    generated_at: generatedAt,
    generated_by: 'cli:build_order_analytics_snapshot',
    core_path: ORDER_ANALYTICS_SNAPSHOT_PATH,
    heavy_path: '',
    history_path: '',
    core_bytes: gzBytes,
    heavy_bytes: 0,
    history_bytes: 0,
    summary_json: {
      online_rows: compact.onlineRowCount,
      max_updated_at: compact.maxOnlineUpdatedAt,
      raw_bytes: rawBytes,
      compressed_bytes: gzBytes,
      by_marketplace: byMp,
      total_qty: totalQtyDec,
      is_gzip: true,
    },
    updated_at: generatedAt,
  };

  const upsertRes = await fetch(
    `${SUPABASE_C_URL}/rest/v1/analytics_snapshots?on_conflict=id`,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_C_KEY,
        Authorization: `Bearer ${SUPABASE_C_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=merge-duplicates',
      },
      body: JSON.stringify(metaRow),
    }
  );
  if (!upsertRes.ok) {
    const txt = await upsertRes.text().catch(() => '');
    throw new Error(`Upsert analytics_snapshots (${upsertRes.status}): ${txt}`);
  }

  console.log(`[ORDER-SNAP] SUCCESS! version_tag=${versionTag} | id=${ORDER_ANALYTICS_SNAPSHOT_ID} | bytes=${gzBytes}`);
}

main().catch((err) => {
  console.error('[ORDER-SNAP] FAILED:', err);
  process.exit(1);
});
