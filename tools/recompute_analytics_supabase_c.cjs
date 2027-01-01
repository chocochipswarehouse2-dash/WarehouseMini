#!/usr/bin/env node
/**
 * Live Recompute Script for Supabase C (Analisa & Balancing Stock)
 *
 * Uses `esbuild` to compile `src/utils/balancingAnalyticsEngine.ts` in memory (Single Source of Truth,
 * zero duplicate balancing/distribution formulas), downloads the active 2025-2026 source packs +
 * store_config from Supabase C, runs `computeBalancingAnalytics`, splits into 3 Gzip tiers,
 * uploads them to `analytics-blobs`, and updates `analytics_snapshots` (id=latest).
 *
 * Usage:
 *   node tools/recompute_analytics_supabase_c.cjs [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Module = require('module');
const esbuild = require('esbuild');

const SUPABASE_C_URL = (process.env.VITE_ANALYTICS_SUPABASE_URL || 'https://atdedxyiielpmzjlnriv.supabase.co').replace(/\/+$/, '');
const SUPABASE_C_KEY = process.env.VITE_ANALYTICS_SUPABASE_ANON_KEY || 'sb_publishable_ZoVorqMTbLr9Fj3jif5M3Q_lnuzi0bb';
const BUCKET = 'analytics-blobs';
const DRY_RUN = process.argv.includes('--dry-run');

function loadTsEngine() {
  const engineEntry = path.resolve(__dirname, '../src/utils/balancingAnalyticsEngine.ts');
  const bundled = esbuild.buildSync({
    entryPoints: [engineEntry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    write: false,
  });
  const code = bundled.outputFiles[0].text;
  const m = new Module(engineEntry);
  m.filename = engineEntry;
  m.paths = Module._nodeModulePaths(path.dirname(engineEntry));
  m._compile(code, engineEntry);
  return m.exports;
}

async function fetchJson(endpoint, opts = {}) {
  const res = await fetch(endpoint, {
    ...opts,
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ${endpoint}: ${txt || res.statusText}`);
  }
  if (res.status === 204) return [];
  const txt = await res.text();
  return txt ? JSON.parse(txt) : [];
}

async function downloadGzipJson(storagePath) {
  const clean = String(storagePath || '').replace(/^\/+/, '');
  const endpoint = `${SUPABASE_C_URL}/storage/v1/object/public/${BUCKET}/${clean}`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: SUPABASE_C_KEY,
      Authorization: `Bearer ${SUPABASE_C_KEY}`,
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Download (${res.status}) ${clean}: ${txt || res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const rawStr = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b
    ? zlib.gunzipSync(buf).toString('utf8')
    : buf.toString('utf8');
  return JSON.parse(rawStr);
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

(async () => {
  console.log('[RECOMPUTE] Loading TS engine via esbuild...');
  const engine = loadTsEngine();

  console.log('[RECOMPUTE] Fetching source pack metadata & store_config from Supabase C...');
  const [packRows, cfgRows] = await Promise.all([
    fetchJson(`${SUPABASE_C_URL}/rest/v1/analytics_source_packs?select=id,pack_type,period_key,storage_path,row_count,updated_at&order=pack_type.asc,period_key.desc&limit=500`),
    fetchJson(`${SUPABASE_C_URL}/rest/v1/analytics_store_config?select=id,store_config,paperbag_lead_times&id=eq.default&limit=1`),
  ]);

  const invRow = packRows.find((r) => r.pack_type === 'inventory');
  if (!invRow) throw new Error('inventory_latest source pack not found on Supabase C');

  const years = packRows
    .map((r) => Number(String(r.period_key || '').slice(0, 4)))
    .filter((y) => Number.isFinite(y) && y > 2000);
  const maxYear = years.length > 0 ? Math.max(...years) : new Date().getFullYear();

  const outboundRowsAll = packRows.filter((r) => r.pack_type === 'outbound');
  const transferRowsAll = packRows.filter((r) => r.pack_type === 'transfer');
  const outboundRows = outboundRowsAll.filter((r) => Number(String(r.period_key || '').slice(0, 4)) >= maxYear - 2);
  const transferRows = transferRowsAll.filter((r) => Number(String(r.period_key || '').slice(0, 4)) >= maxYear - 2);

  console.log(`[RECOMPUTE] Active year window: ${maxYear - 2}..${maxYear} (${outboundRows.length} outbound packs, ${transferRows.length} transfer packs)`);

  const maxTs = (rows) => rows.reduce((best, r) => (r.updated_at && (!best || r.updated_at > best) ? r.updated_at : best), '');

  const [inventoryPack, outboundPacks, transferPacks] = await Promise.all([
    downloadGzipJson(invRow.storage_path),
    Promise.all(outboundRows.map((r) => downloadGzipJson(r.storage_path))),
    Promise.all(transferRows.map((r) => downloadGzipJson(r.storage_path))),
  ]);

  const cfgRow = cfgRows && cfgRows[0] ? cfgRows[0] : {};
  const t0 = Date.now();
  const full = engine.computeBalancingAnalytics({
    inventoryPack,
    outboundPacks,
    transferPacks,
    storeConfig: cfgRow.store_config || engine.DEFAULT_ANALYTICS_STORE_CONFIG,
    paperbagLeadTimes: cfgRow.paperbag_lead_times || engine.DEFAULT_PAPERBAG_LEAD_TIMES,
    freshnessHints: {
      inventoryUpdatedAt: invRow.updated_at || '',
      outboundUpdatedAt: maxTs(outboundRowsAll),
      transferUpdatedAt: maxTs(transferRowsAll),
    },
  });
  console.log(`[RECOMPUTE] Computed full analytics in ${Date.now() - t0} ms.`);

  const dist = full.distribution_analytics;
  if (!dist) throw new Error('distribution_analytics missing from computeBalancingAnalytics output!');

  const ds = dist.summary;
  console.log('\n=== DUAL-WAREHOUSE & DISPATCHED AUDIT ===');
  const pkgVer = (() => {
    try { return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).version || 'unknown'; } catch { return 'unknown'; }
  })();
  const bs = full.metadata?.balancing_summary || {};
  const di = full.dispatched_inventory || {};
  console.log(`WH 2 (Warehouse Buffer) Ready : ${ds.wh_stock_qty} pcs | WH 1 (Marketplace Online) Ready : ${ds.mp_stock_qty} pcs`);
  console.log(`Dispatched Active (<=${di.active_window_days || 21}d)    : ${di.active_total_qty || 0} pcs / ${di.active_total_skus || 0} SKU (Store=${di.active_to_store_qty || 0}, WH1=${di.active_to_wh1_qty || 0}, WH2=${di.active_to_wh2_qty || 0})`);
  console.log(`Dispatched Overdue (22-30d)   : ${di.overdue_total_qty || 0} pcs / ${di.overdue_total_skus || 0} SKU | Ghosts Filtered=${di.ghosts_filtered_count || 0} rows (${di.ghosts_filtered_qty || 0} pcs)`);
  console.log(`Top 6 Dispatched Dest         : ${(di.by_destination || []).slice(0, 6).map((d) => `${d.destination}=${d.active_qty}(${d.active_skus}sku)`).join(', ')}`);
  console.log(`Pass 1 Replenish WH 1         : ${bs.replenish_wh1_qty || 0} pcs (${bs.replenish_wh1_lines || 0} rute, ${bs.replenish_wh1_skus || 0} SKU) | WH2=${bs.replenish_wh1_from_wh2_qty || 0}, Store=${bs.replenish_wh1_from_store_qty || 0}`);
  console.log(`Pass 2 Supply Store           : ${bs.replenish_mp_qty || 0} pcs (${bs.replenish_mp_lines || 0} rute, ${bs.replenish_mp_skus || 0} SKU) | WH2=${bs.supply_store_from_wh2_qty || 0}, WH1=${bs.supply_store_from_wh1_qty || 0}`);
  console.log(`Pass 3 Inter-Store            : ${bs.interstore_qty || 0} pcs (${bs.interstore_lines || 0} rute, ${bs.interstore_skus || 0} SKU)`);
  console.log(`Pass 4 Pull -> WH 2 Buffer    : ${bs.pull_qty || 0} pcs (${bs.pull_lines || 0} rute, ${bs.pull_skus || 0} SKU) | Store=${bs.pull_to_wh2_from_store_qty || 0}, WH1=${bs.pull_to_wh2_from_wh1_qty || 0}`);

  // Anti-roundtrip check on WH 1 (Marketplace)
  const wh1InSkus = new Set((full.replenish_wh1_recommendations || []).map((r) => r.sku));
  const wh1OutSupplySkus = new Set((full.replenish_mp_recommendations || []).filter((r) => r.donor_outlet === 'Marketplace').map((r) => r.sku));
  const wh1OutPullSkus = new Set((full.pull_recommendations || []).filter((r) => r.donor_outlet === 'Marketplace').map((r) => r.sku));
  const roundtripSupply = [...wh1InSkus].filter((s) => wh1OutSupplySkus.has(s));
  const roundtripPull = [...wh1InSkus].filter((s) => wh1OutPullSkus.has(s));
  console.log(`Anti-Roundtrip WH 1           : supplyOverlap=${roundtripSupply.length}, pullOverlap=${roundtripPull.length}`);

  console.log('\n=== PAPERBAG OTW & GLOBAL STOCK AUDIT ===');
  const pbActive = full.paperbag_analysis?.paperbag_dispatched_active_qty || 0;
  console.log(`Paperbag Dispatched (<=21d)   : ${pbActive} pcs (overdue 22-30d: ${di.paperbag_overdue_qty || 0} pcs)`);
  const pkwPb = (full.paperbag_analysis?.outlet_analysis || []).find((r) => r.outlet === 'Pakuwon Mall Surabaya');
  if (pkwPb) {
    console.log(`Check Pakuwon Mall Surabaya   : fisik=${pkwPb.total_stock} (K:${pkwPb.stock_kecil}/B:${pkwPb.stock_besar}) + OTW=${pkwPb.otw_total} (K:${pkwPb.otw_kecil}/B:${pkwPb.otw_besar}) = eff=${pkwPb.effective_total} | doc=${pkwPb.days_of_coverage}hr | rec=${pkwPb.recommended_allocation}`);
  }
  const gs = full.global_stock_overview;
  if (gs) {
    const gShareSum = Math.round(gs.groups.reduce((s, g) => s + g.share_pct, 0) * 10) / 10;
    console.log(`Global Stock Effective        : ${gs.total_global_effective_qty} pcs (StaticPos=${gs.total_static_positive_qty}, OTW=${gs.total_dispatched_active_qty}, NegAdj=${gs.total_negative_adjustment_qty}, Net=${gs.total_static_net_qty}, UniqueSKUs=${gs.total_unique_skus_in_stock})`);
    console.log(`Global Groups (${gShareSum}%)        :`, gs.groups.map((g) => `${g.key}=${g.qty}(${g.share_pct}%)`).join(', '));
  }

  console.log('\n=== DISTRIBUTION ANALYTICS AUDIT ===');
  console.log(`Reference Date   : ${ds.reference_date} (${ds.elapsed_weeks} weeks elapsed) | RankingBasis=${ds.ranking_basis || 'ytd'} (${ds.ranking_basis_label || '-'})`);
  console.log(`Supply YTD       : ${ds.supply_ytd_qty} pcs (WH2: ${ds.supply_wh_ytd_qty}, WH1: ${ds.supply_mp_ytd_qty}) | 90d: ${ds.supply_90d_qty || 0} pcs | Avg/mgg: ${ds.avg_weekly_supply_qty} pcs`);
  console.log(`Return YTD       : ${ds.return_ytd_qty} pcs | 90d: ${ds.return_90d_qty || 0} pcs (${ds.return_rate_pct}%) | Avg/mgg: ${ds.avg_weekly_return_qty} pcs | Net YTD: ${ds.net_supply_ytd_qty} pcs`);
  console.log(`Hub Ready Stock  : ${ds.total_hub_stock_qty} pcs (WH2: ${ds.wh_stock_qty}, WH1: ${ds.mp_stock_qty}) | Store Stock: ${ds.total_store_stock_qty} pcs | Active In-Transit (<=${ds.in_transit_window_days || 21}d): ${ds.in_transit_active_qty} pcs`);
  console.log(`Forecast Supply  : 7d = ${ds.forecast_supply_7d_total} pcs | 14d = ${ds.forecast_supply_14d_total} pcs | 30d = ${ds.forecast_supply_30d_total} pcs | SKU Deficit Now = ${ds.sku_deficit_total} pcs`);
  console.log('Return Causes    :', dist.return_causes.buckets.map((b) => `${b.key}=${b.qty} (${b.pct}%)`).join(', '));
  const causeSum = dist.return_causes.buckets.reduce((s, b) => s + b.qty, 0);
  const shareDenom = ds.ranking_basis === 'rolling_90d' ? '90d' : 'ytd';
  const shareSum = Math.round(dist.store_ranking.reduce((s, r) => s + r.supply_share_pct, 0) * 10) / 10;
  const pullEst = (full.pull_recommendations || []).filter((r) => r.basis?.donor?.age_estimated);
  const pullCapped = pullEst.filter((r) => r.basis?.donor?.age_capped_by_release);
  const pullUncapped = pullEst.filter((r) => !r.basis?.donor?.age_capped_by_release);
  const pull730 = (full.pull_recommendations || []).filter((r) => !r.basis?.donor?.age_capped_by_release && r.donor_days_on_shelf >= 700);
  console.log(`Sanity Check     : ReturnCauseSum=${causeSum} vs ReturnCausesTotal=${dist.return_causes.total_return_qty} (${shareDenom}) | StoreSupplyShareSum=${shareSum}%`);
  console.log(`Pull Age Audit   : total=${(full.pull_recommendations || []).length}, est=${pullEst.length} (cappedByRelease=${pullCapped.length}, fullSpan=${pullUncapped.length}), ge700d=${pull730.length}, wh1ToWh2=${bs.pull_to_wh2_from_wh1_qty || 0}`);
  console.log('Top 5 Supplied   :');
  for (const r of dist.store_ranking.slice(0, 5)) {
    const supV = ds.ranking_basis === 'rolling_90d' ? r.supply_90d : r.supply_ytd;
    const slsV = ds.ranking_basis === 'rolling_90d' ? r.sales_90d : r.sales_ytd;
    const retV = ds.ranking_basis === 'rolling_90d' ? r.return_90d : r.return_ytd;
    console.log(`  - ${r.outlet}: Supply(${shareDenom}) ${supV} (${r.supply_share_pct}%, ${r.avg_weekly_supply}/mgg) | Sales ${slsV} (${r.sales_share_pct}%) | Stock ${r.current_stock} (${r.stock_share_pct}%) | Retur ${retV} (${r.return_rate_pct}%) | Gap ${r.share_gap_pct}% | ${r.allocation_status}`);
  }

  const { core, heavy, history } = engine.splitBalancingSnapshot(full);
  const gzCore = zlib.gzipSync(Buffer.from(JSON.stringify(core)));
  const gzHeavy = zlib.gzipSync(Buffer.from(JSON.stringify(heavy)));
  const gzHistory = zlib.gzipSync(Buffer.from(JSON.stringify(history)));

  console.log(`\nCompressed Sizes : Core ${(gzCore.byteLength / 1024).toFixed(1)} KB | Heavy ${(gzHeavy.byteLength / 1024).toFixed(1)} KB | History ${(gzHistory.byteLength / 1024).toFixed(1)} KB`);

  if (DRY_RUN) {
    console.log('[DRY RUN] Skipping upload & analytics_snapshots update.');
    return;
  }

  const nowIso = new Date().toISOString();
  const versionTag = `v-${Date.now()}`;
  const corePath = 'snapshots/latest_core.json.gz';
  const heavyPath = 'snapshots/latest_heavy.json.gz';
  const historyPath = 'snapshots/latest_sku_history.json.gz';

  await Promise.all([
    uploadGzipBlob(corePath, gzCore),
    uploadGzipBlob(heavyPath, gzHeavy),
    uploadGzipBlob(historyPath, gzHistory),
  ]);

  await fetchJson(`${SUPABASE_C_URL}/rest/v1/analytics_snapshots?on_conflict=id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal,resolution=merge-duplicates',
    },
    body: JSON.stringify([
      {
        id: 'latest',
        version_tag: versionTag,
        reference_date: full.metadata?.reference_date || '',
        generated_at: nowIso,
        generated_by: `Recompute CLI (v${pkgVer})`,
        summary_json: full.metadata?.balancing_summary || {},
        core_path: corePath,
        heavy_path: heavyPath,
        history_path: historyPath,
        core_bytes: gzCore.byteLength,
        heavy_bytes: gzHeavy.byteLength,
        history_bytes: gzHistory.byteLength,
        updated_at: nowIso,
      },
    ]),
  });

  console.log(`[RECOMPUTE] Live snapshot published (${versionTag}) at ${nowIso}!`);
})();
