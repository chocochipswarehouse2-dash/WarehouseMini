import {
  UniversalHandoverSession,
  UniversalPackingRecord,
} from '../services/universalFulfilmentScanService';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatTimeId(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTimeId(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDurationSec(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m <= 0) return `${rem} dtk`;
  return `${m} mnt ${rem} dtk`;
}

export function executeUniversalPrintHtml(html: string): void {
  if (typeof document === 'undefined') return;
  let iframe = document.getElementById('universal-fulfilment-print-iframe') as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'universal-fulfilment-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);
  }

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe?.contentWindow?.focus();
      iframe?.contentWindow?.print();
    } catch (err) {
      console.warn('Gagal memanggil dialog print universal:', err);
    }
  }, 220);
}

export function buildUniversalHandoverSJHtml(session: UniversalHandoverSession): string {
  const channelChips = Object.entries(session.channel_summary || {})
    .map(
      ([label, count]) =>
        `<span style="border:1px solid #1e293b;padding:2px 8px;border-radius:4px;font-size:10px;display:inline-block;margin-right:6px;margin-bottom:4px;"><b>${escapeHtml(label)}</b>: ${count} paket</span>`
    )
    .join('');

  const rowsHtml = session.items
    .map((it, idx) => {
      return `
        <tr>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #334155;padding:5px 6px;font-family:monospace;text-align:center;font-weight:700;">${escapeHtml(formatTimeId(it.scanned_at))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;font-weight:700;">${escapeHtml(it.source_label)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;font-family:monospace;font-weight:700;">${escapeHtml(it.order_no)}${it.daily_seq_no ? ` <span style="color:#475569;">(#${it.daily_seq_no})</span>` : ''}</td>
          <td style="border:1px solid #334155;padding:5px 6px;font-family:monospace;">${escapeHtml(it.tracking_no || '-')}</td>
          <td style="border:1px solid #334155;padding:5px 6px;">${escapeHtml(it.courier_name || '-')}</td>
          <td style="border:1px solid #334155;padding:5px 6px;">${escapeHtml(it.recipient_name || '-')}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${it.total_pcs}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">☐</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light" />
<title>Surat Jalan Kurir - ${escapeHtml(session.handover_no)}</title>
<style>
  :root { color-scheme: light !important; }
  @page { size: A4 portrait; margin: 10mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #ffffff; margin: 0; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
    <div>
      <h1 style="margin:0;font-size:15px;font-weight:900;text-transform:uppercase;">SURAT JALAN / TANDA TERIMA SERAH TERIMA PAKET KURIR</h1>
      <div style="margin-top:3px;font-size:10.5px;color:#334155;">
        No. Dokumen: <b>${escapeHtml(session.handover_no)}</b> · Tanggal: <b>${escapeHtml(session.handover_date)}</b> · Waktu Simpan: <b>${escapeHtml(formatDateTimeId(session.created_at))}</b>
      </div>
      <div style="margin-top:2px;font-size:10.5px;color:#334155;">
        Ekspedisi: <b>${escapeHtml(session.courier_name || '-')}</b> · Driver: <b>${escapeHtml(session.driver_name || '-')}</b> · No. Kendaraan: <b>${escapeHtml(session.vehicle_no || '-')}</b> · Petugas Gudang: <b>${escapeHtml(session.operator_name)}</b>
      </div>
    </div>
    <div style="text-align:right;font-family:monospace;font-size:11px;white-space:nowrap;margin-left:12px;">
      <div>Total Paket: <b>${session.total_packages}</b></div>
      <div>Total Barang: <b>${session.total_pcs} pcs</b></div>
    </div>
  </div>

  ${channelChips ? `<div style="margin-bottom:8px;">${channelChips}</div>` : ''}
  ${session.notes ? `<div style="margin-bottom:8px;padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10px;">Catatan: ${escapeHtml(session.notes)}</div>` : ''}

  <table style="font-size:10px;margin-bottom:18px;">
    <thead>
      <tr style="background:#e2e8f0;">
        <th style="border:1px solid #334155;padding:5px 4px;width:4%;">No</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:9%;">Jam Scan</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:11%;">Channel</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:17%;">No. Pesanan</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:19%;">No. Resi</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:14%;">Ekspedisi</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:16%;">Penerima</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:5%;">Pcs</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:5%;">Cek</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:32px;font-size:10.5px;margin-top:16px;">
    <div style="text-align:center;">
      <div style="font-weight:700;margin-bottom:46px;">Diserahkan Oleh (Gudang / Admin)</div>
      <div style="border-top:1px solid #0f172a;padding-top:4px;font-family:monospace;">${escapeHtml(session.operator_name)}</div>
    </div>
    <div style="text-align:center;">
      <div style="font-weight:700;margin-bottom:46px;">Diterima Oleh (Kurir / Ekspedisi)</div>
      <div style="border-top:1px solid #0f172a;padding-top:4px;font-family:monospace;">${escapeHtml(session.driver_name || '(Nama & Tanda Tangan Kurir)')}</div>
    </div>
  </div>
</body>
</html>`;
}

export function printUniversalHandoverSJ(session: UniversalHandoverSession): void {
  executeUniversalPrintHtml(buildUniversalHandoverSJHtml(session));
}

export function buildUniversalPackingAppealHtml(record: UniversalPackingRecord): string {
  const statusText =
    record.status === 'sesuai'
      ? 'LENGKAP / SESUAI'
      : record.status === 'sebagian'
        ? 'SEBAGIAN (KURANG SCAN)'
        : 'ADA KENDALA';

  const itemsRows = record.expected_items
    .map((it, idx) => {
      const done =
        it.check_mode === 'manual_check'
          ? it.checked_manual
            ? 'Dicek'
            : 'Belum Dicek'
          : it.scanned_qty >= it.expected_qty
            ? 'Sesuai'
            : `Kurang (${it.expected_qty - it.scanned_qty})`;
      return `
        <tr>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #334155;padding:5px 6px;font-family:monospace;font-weight:700;">${escapeHtml(it.sku)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;">${escapeHtml(it.nama_produk)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(it.size)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${it.expected_qty}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${it.check_mode === 'manual_check' ? (it.checked_manual ? it.expected_qty : 0) : it.scanned_qty}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${escapeHtml(done)}</td>
        </tr>
      `;
    })
    .join('');

  const logsRows = record.scanned_logs
    .map((lg) => {
      const resText =
        lg.result === 'ok'
          ? 'Cocok'
          : lg.result === 'wrong_sku'
            ? lg.diagnostic_kind === 'wrong_variant'
              ? 'Beda Size'
              : 'Salah SKU'
            : lg.result === 'unregistered_sku'
              ? 'SKU Tak Terdaftar'
              : lg.result === 'over_qty'
                ? 'Kelebihan Qty'
                : 'Koreksi Manual';
      const prodDisplay =
        lg.size && lg.size !== '-' ? `${lg.nama_produk || '-'} (${lg.size})` : lg.nama_produk || '-';
      return `
        <tr>
          <td style="border:1px solid #334155;padding:4px 6px;text-align:center;">${lg.seq}</td>
          <td style="border:1px solid #334155;padding:4px 6px;font-family:monospace;text-align:center;font-weight:700;">${escapeHtml(formatTimeId(lg.scanned_at))}</td>
          <td style="border:1px solid #334155;padding:4px 6px;font-family:monospace;">${escapeHtml(lg.raw_code || lg.sku)}</td>
          <td style="border:1px solid #334155;padding:4px 6px;">${escapeHtml(prodDisplay)}</td>
          <td style="border:1px solid #334155;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtml(resText)}</td>
          <td style="border:1px solid #334155;padding:4px 6px;">${escapeHtml(lg.note || '-')}</td>
        </tr>
      `;
    })
    .join('');

  const photosHtml =
    record.photo_urls && record.photo_urls.length > 0
      ? `<div style="margin-top:10px;padding:8px;border:1px solid #cbd5e1;border-radius:4px;">
          <div style="font-weight:700;margin-bottom:4px;font-size:10.5px;">Lampiran Foto Bukti Packing (${record.photo_urls.length}):</div>
          ${record.photo_urls
            .map(
              (url, idx) =>
                `<div style="font-size:9.5px;font-family:monospace;word-break:break-all;margin-bottom:2px;">${idx + 1}. ${escapeHtml(url)}</div>`
            )
            .join('')}
        </div>`
      : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light" />
<title>Bukti Packing & Banding - ${escapeHtml(record.order_no)}</title>
<style>
  :root { color-scheme: light !important; }
  @page { size: A4 portrait; margin: 10mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #ffffff; margin: 0; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
    <div>
      <h1 style="margin:0;font-size:15px;font-weight:900;text-transform:uppercase;">CHOCOCHIPS WAREHOUSE — BERITA ACARA & BUKTI PACKING</h1>
      <div style="margin-top:3px;font-size:10.5px;color:#334155;">Dokumen Verifikasi Isi Paket & Audit Timestamp untuk Keperluan Banding Marketplace</div>
    </div>
    <div style="text-align:right;font-family:monospace;">
      <div style="font-weight:900;font-size:12px;">${escapeHtml(record.packing_no)}</div>
      <div style="font-size:10px;font-weight:700;border:1px solid #0f172a;padding:2px 6px;display:inline-block;margin-top:3px;">${escapeHtml(statusText)}</div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;background:#f8fafc;border:1px solid #cbd5e1;padding:8px 10px;border-radius:4px;margin-bottom:12px;font-size:10.5px;">
    <div>
      <div>Channel: <b>${escapeHtml(record.source_label)}</b></div>
      <div>No. Pesanan: <b style="font-family:monospace;">${escapeHtml(record.order_no)}</b></div>
      <div>No. Resi: <b style="font-family:monospace;">${escapeHtml(record.tracking_no || '-')}</b></div>
      <div>Ekspedisi: <b>${escapeHtml(record.courier_name || '-')}</b></div>
      <div>Penerima: <b>${escapeHtml(record.recipient_name || '-')}</b></div>
    </div>
    <div>
      <div>Petugas Packing: <b>${escapeHtml(record.operator_name)}</b> (${escapeHtml(record.station_name || '-')})</div>
      <div>Waktu Mulai Scan: <b style="font-family:monospace;">${escapeHtml(formatDateTimeId(record.started_at))}</b></div>
      <div>Waktu Selesai Scan: <b style="font-family:monospace;">${escapeHtml(formatDateTimeId(record.completed_at))}</b></div>
      <div>Durasi & Total Pcs: <b>${escapeHtml(formatDurationSec(record.duration_sec))}</b> · <b>${record.scanned_qty}/${record.expected_qty} pcs</b></div>
      <div>Serah Terima Kurir: <b>${record.handover_no ? `${escapeHtml(record.handover_no)} (${escapeHtml(formatDateTimeId(record.handed_over_at))})` : 'Belum tercatat di manifest'}</b></div>
    </div>
  </div>

  <div style="font-weight:800;font-size:11px;margin-bottom:4px;">1. Komparasi Item Pesanan vs Scan Aktual</div>
  <table style="font-size:10px;margin-bottom:12px;">
    <thead>
      <tr style="background:#e2e8f0;">
        <th style="border:1px solid #334155;padding:5px 4px;width:5%;">No</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:19%;">SKU</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:38%;">Nama Produk</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:8%;">Size</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:9%;">Pesanan</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:9%;">Hasil Scan</th>
        <th style="border:1px solid #334155;padding:5px 4px;width:12%;">Status</th>
      </tr>
    </thead>
    <tbody>${itemsRows}</tbody>
  </table>

  <div style="font-weight:800;font-size:11px;margin-bottom:4px;">2. Kronologi Scan Barcode Per Detik (${record.scanned_logs.length} log)</div>
  <table style="font-size:10px;margin-bottom:10px;">
    <thead>
      <tr style="background:#e2e8f0;">
        <th style="border:1px solid #334155;padding:4px;width:6%;">Seq</th>
        <th style="border:1px solid #334155;padding:4px;width:14%;">Jam Scan</th>
        <th style="border:1px solid #334155;padding:4px;width:22%;">Kode Barcode</th>
        <th style="border:1px solid #334155;padding:4px;width:30%;">Nama Produk</th>
        <th style="border:1px solid #334155;padding:4px;width:13%;">Hasil</th>
        <th style="border:1px solid #334155;padding:4px;width:15%;">Keterangan</th>
      </tr>
    </thead>
    <tbody>${logsRows || '<tr><td colspan="6" style="border:1px solid #334155;padding:6px;text-align:center;">Tidak ada log scan</td></tr>'}</tbody>
  </table>

  ${record.notes ? `<div style="margin-top:8px;padding:6px 8px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10px;">Catatan Packing: ${escapeHtml(record.notes)}</div>` : ''}
  ${photosHtml}

  <div style="margin-top:20px;display:flex;justify-content:space-between;font-size:10px;color:#334155;">
    <div>Dicetak oleh sistem WMS Chocochips Warehouse · ${escapeHtml(formatDateTimeId(new Date().toISOString()))}</div>
    <div>Petugas Verifikasi: <b>${escapeHtml(record.operator_name)}</b></div>
  </div>
</body>
</html>`;
}

export function printUniversalPackingAppealReport(record: UniversalPackingRecord): void {
  executeUniversalPrintHtml(buildUniversalPackingAppealHtml(record));
}

export function buildMarketplaceAppealText(record: UniversalPackingRecord): string {
  const itemLines = record.expected_items
    .filter((it) => it.item_type !== 'packaging')
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.nama_produk} (${it.size}) [${it.sku}] — Terkirim ${
          it.check_mode === 'manual_check' ? it.expected_qty : it.scanned_qty
        }/${it.expected_qty} pcs`
    )
    .join('\n');

  const logLines = record.scanned_logs
    .filter((l) => l.result === 'ok' || l.result === 'manual_adjust')
    .map(
      (l) =>
        `- ${formatTimeId(l.scanned_at)} | ${l.sku} (${l.nama_produk}) [${
          l.result === 'ok' ? 'Scan Cocok' : 'Dicek Manual'
        }]`
    )
    .join('\n');

  const parts = [
    `BUKTI VERIFIKASI PACKING GUDANG — CHOCOCHIPS`,
    `No. Packing: ${record.packing_no}`,
    `Channel: ${record.source_label}`,
    `No. Pesanan: ${record.order_no}`,
    `No. Resi: ${record.tracking_no || '-'}`,
    `Ekspedisi: ${record.courier_name || '-'}`,
    `Petugas & Meja: ${record.operator_name} (${record.station_name || '-'})`,
    `Waktu Scan Packing: ${formatDateTimeId(record.started_at)} s.d. ${formatDateTimeId(record.completed_at)} (${formatDurationSec(record.duration_sec)})`,
  ];

  if (record.handover_no) {
    parts.push(
      `Serah Terima Kurir: ${record.handover_no} pada ${formatDateTimeId(record.handed_over_at)}`
    );
  }

  parts.push('', `Rincian Barang Terkirim (${record.scanned_qty}/${record.expected_qty} pcs):`, itemLines || '-');
  if (logLines) {
    parts.push('', 'Rekam Waktu Scan Barcode:', logLines);
  }
  if (record.photo_urls && record.photo_urls.length > 0) {
    parts.push('', 'Foto Bukti Packing:', ...record.photo_urls.map((u, i) => `${i + 1}. ${u}`));
  }
  if (record.notes) {
    parts.push('', `Catatan: ${record.notes}`);
  }
  return parts.join('\n');
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const esc = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csvBody = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportHandoverSessionsToCsv(sessions: UniversalHandoverSession[]): void {
  const headers = [
    'No. Dokumen SJ',
    'Tanggal',
    'Waktu Simpan',
    'Jam Scan Paket',
    'Channel',
    'No. Pesanan',
    'No. Resi',
    'Ekspedisi',
    'Driver',
    'No. Kendaraan',
    'Penerima',
    'Pcs',
    'Status Tujuan',
    'Petugas Gudang',
  ];
  const rows: Array<Array<string | number>> = [];
  for (const s of sessions) {
    for (const it of s.items) {
      rows.push([
        s.handover_no,
        s.handover_date,
        formatDateTimeId(s.created_at),
        formatTimeId(it.scanned_at),
        it.source_label,
        it.order_no,
        it.tracking_no,
        it.courier_name || s.courier_name,
        s.driver_name,
        s.vehicle_no,
        it.recipient_name,
        it.total_pcs,
        it.next_status,
        s.operator_name,
      ]);
    }
  }
  downloadCsv(`rekap-serah-terima-kurir-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportPackingRecordsToCsv(records: UniversalPackingRecord[]): void {
  const headers = [
    'No. Packing',
    'Channel',
    'No. Pesanan',
    'No. Resi',
    'Ekspedisi',
    'Penerima',
    'Petugas Packing',
    'Meja',
    'Waktu Mulai',
    'Waktu Selesai',
    'Durasi (Detik)',
    'Status',
    'Scan / Pesan',
    'Salah Scan',
    'Rincian SKU',
    'No. SJ Kurir',
    'Waktu Serah Terima',
    'Link Foto Bukti',
    'Catatan',
  ];
  const rows = records.map((r) => [
    r.packing_no,
    r.source_label,
    r.order_no,
    r.tracking_no,
    r.courier_name,
    r.recipient_name,
    r.operator_name,
    r.station_name,
    formatDateTimeId(r.started_at),
    formatDateTimeId(r.completed_at),
    r.duration_sec,
    r.status.toUpperCase(),
    `${r.scanned_qty}/${r.expected_qty}`,
    r.wrong_scan_count,
    r.expected_items.map((it) => `${it.sku} (${it.scanned_qty}/${it.expected_qty})`).join('; '),
    r.handover_no || '-',
    r.handed_over_at ? formatDateTimeId(r.handed_over_at) : '-',
    (r.photo_urls || []).join(' | '),
    r.notes,
  ]);
  downloadCsv(`rekap-scan-packing-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}
