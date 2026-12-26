/**
 * Pure client-side parser for turning structured operational product lists
 * (Cek SJ discrepancy, Request Barcode, Manual Shipment, Alterasi/SPK, Request Produk)
 * and pasted Markdown pipe / Excel TSV tables inside Live Chat bubbles into clean,
 * readable, 1-click copyable HTML tables (0 byte Supabase egress).
 */

export interface ChatTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
}

export interface ChatTableRow {
  cells: string[];
  subNote?: string;
  tone?: 'minus' | 'plus' | 'neutral';
}

export interface ChatTableBlock {
  type: 'table';
  title?: string;
  headers: ChatTableColumn[];
  rows: ChatTableRow[];
  rawText: string;
  tsvText: string;
}

export interface ChatTextBlock {
  type: 'text';
  text: string;
}

export type ChatContentBlock = ChatTextBlock | ChatTableBlock;

export interface ParsedChatContent {
  blocks: ChatContentBlock[];
  hasTable: boolean;
}

type OpRowSchema =
  | 'sj_diff'
  | 'item_qty_source'
  | 'item_qty';

interface ParsedOpRow {
  schema: OpRowSchema;
  no: string;
  sku: string;
  name: string;
  size: string;
  sj?: string;
  fisik?: string;
  diff?: string;
  isExtra?: boolean;
  qty?: string;
  qtyUnit?: 'pcs' | 'stiker';
  sourceLabel?: 'Sumber' | 'Layanan';
  sourceValue?: string;
  subNotes: string[];
  tone: 'minus' | 'plus' | 'neutral';
  consumedLines: number;
  rawLines: string[];
}

function stripMdBold(s: string): string {
  return String(s || '').replace(/\*([^\r\n*]+)\*/g, '$1').trim();
}

function sanitizeTsvCell(s: string): string {
  return stripMdBold(s).replace(/[\t\r\n]+/g, ' ').trim();
}

function isSectionHeadingLine(line: string): boolean {
  const cleaned = stripMdBold(line).trim();
  if (!cleaned || cleaned.length > 90) return false;
  if (!cleaned.endsWith(':')) return false;
  if (/^\d+\.\s/.test(cleaned)) return false;
  return /^(selisih|daftar\s+produk|daftar\s+item|rincian|item\s+dari|produk\s+kosong|item\s+yang)/i.test(
    cleaned
  );
}

function tryParseOpRow(lines: string[], startIdx: number): ParsedOpRow | null {
  const line1 = lines[startIdx] ?? '';
  const line2 = lines[startIdx + 1] ?? '';

  // 1. Cek SJ Discrepancy 2-line (current format)
  const mSj1 = line1.match(/^\s*(\d+)\.\s+(.+?)(?:\s+[—–-]\s+Size\s+([^\r\n×]+?))?\s*$/i);
  const mSj2 = line2.match(
    /^\s+SKU:\s*([A-Z0-9._-]+)(\s*·\s*Ekstra)?\s*·\s*SJ\s*(\d+)\s*\/\s*Fisik\s*(\d+)\s*\(\*?([+-]?\d+)\s*pcs\*?\)\s*$/i
  );
  if (mSj1 && mSj2) {
    const diffNum = Number(mSj2[5]);
    const diffText = diffNum > 0 ? `+${diffNum}` : String(diffNum);
    return {
      schema: 'sj_diff',
      no: mSj1[1],
      sku: mSj2[1].toUpperCase(),
      name: stripMdBold(mSj1[2]),
      size: stripMdBold(mSj1[3] || '-'),
      sj: mSj2[3],
      fisik: mSj2[4],
      diff: diffText,
      isExtra: Boolean(mSj2[2]),
      subNotes: mSj2[2] ? ['Ekstra'] : [],
      tone: diffNum < 0 ? 'minus' : diffNum > 0 ? 'plus' : 'neutral',
      consumedLines: 2,
      rawLines: [line1, line2],
    };
  }

  // 2. Cek SJ Discrepancy legacy 1-line
  const mSjLegacy = line1.match(
    /^\s*(\d+)\.\s+([A-Z0-9._-]+)\s+[—–-]\s+(.+?)(?:\s+\[([^\]]+)\])?(?:\s+\[EKSTRA\])?\s+\(SJ:\s*(\d+),\s*Fisik:\s*(\d+),\s*(?:Kurang|Lebih):\s*([+-]?\d+)\)\s*$/i
  );
  if (mSjLegacy) {
    const diffNum = Number(mSjLegacy[7]);
    const diffText = diffNum > 0 ? `+${diffNum}` : String(diffNum);
    const hasExtra = /\[EKSTRA\]/i.test(line1);
    return {
      schema: 'sj_diff',
      no: mSjLegacy[1],
      sku: mSjLegacy[2].toUpperCase(),
      name: stripMdBold(mSjLegacy[3]),
      size: stripMdBold(mSjLegacy[4] || '-'),
      sj: mSjLegacy[5],
      fisik: mSjLegacy[6],
      diff: diffText,
      isExtra: hasExtra,
      subNotes: hasExtra ? ['Ekstra'] : [],
      tone: diffNum < 0 ? 'minus' : diffNum > 0 ? 'plus' : 'neutral',
      consumedLines: 1,
      rawLines: [line1],
    };
  }

  // 3. Manual Shipment / Alterasi / Inter-Store / Reminder 2-line (+ optional 3rd+ subNote lines)
  const mOrd1 = line1.match(
    /^\s*(\d+)\.\s+(.+?)(?:\s+[—–-]\s+Size\s+([^×\r\n]+?))?\s*×\s*\*?(\d+)\s*(pcs|stiker)\*?\s*$/i
  );
  const mOrd2 = line2.match(
    /^\s+SKU:\s*([A-Z0-9._-]+)(?:\s*·\s*(Sumber|Layanan):\s*(.+?))?\s*$/i
  );
  if (mOrd1 && mOrd2) {
    const rawLines = [line1, line2];
    const subNotes: string[] = [];
    let consumed = 2;
    while (startIdx + consumed < lines.length) {
      const nextL = lines[startIdx + consumed];
      if (/^\s+(Instruksi[^:]*:|Foto:)\s*(.+)$/i.test(nextL)) {
        subNotes.push(stripMdBold(nextL).trim());
        rawLines.push(nextL);
        consumed++;
      } else {
        break;
      }
    }
    const unitRaw = mOrd1[5].toLowerCase() === 'stiker' ? 'stiker' : 'pcs';
    const sourceLabel = mOrd2[2]
      ? (mOrd2[2].toLowerCase() === 'layanan' ? 'Layanan' : 'Sumber')
      : undefined;
    return {
      schema: sourceLabel ? 'item_qty_source' : 'item_qty',
      no: mOrd1[1],
      sku: mOrd2[1].toUpperCase(),
      name: stripMdBold(mOrd1[2]),
      size: stripMdBold(mOrd1[3] || '-'),
      qty: mOrd1[4],
      qtyUnit: unitRaw,
      sourceLabel,
      sourceValue: mOrd2[3] ? stripMdBold(mOrd2[3]) : undefined,
      subNotes,
      tone: 'neutral',
      consumedLines: consumed,
      rawLines,
    };
  }

  // 4. Barcode Request & Store Product Request 2-line
  const mBrc1 = line1.match(/^\s*(\d+)\.\s+(.+?)(?:\s+[—–-]\s+Size\s+([^\r\n]+?))?\s*$/i);
  const mBrc2 = line2.match(/^\s+SKU:\s*([A-Z0-9._-]+)\s*·\s*\*?(\d+)\s*(stiker|pcs)\*?\s*$/i);
  if (mBrc1 && mBrc2) {
    const unitRaw = mBrc2[3].toLowerCase() === 'stiker' ? 'stiker' : 'pcs';
    return {
      schema: 'item_qty',
      no: mBrc1[1],
      sku: mBrc2[1].toUpperCase(),
      name: stripMdBold(mBrc1[2]),
      size: stripMdBold(mBrc1[3] || '-'),
      qty: mBrc2[2],
      qtyUnit: unitRaw,
      subNotes: [],
      tone: 'neutral',
      consumedLines: 2,
      rawLines: [line1, line2],
    };
  }

  // 5. Legacy 1-line Barcode / Request Produk
  const mBrcLegacy = line1.match(
    /^\s*(\d+)\.\s+([A-Z0-9._-]+)\s*·\s*(.+?)(?:\s+\[([^\]]+)\])?\s*×\s*(\d+)\s*$/i
  );
  if (mBrcLegacy) {
    return {
      schema: 'item_qty',
      no: mBrcLegacy[1],
      sku: mBrcLegacy[2].toUpperCase(),
      name: stripMdBold(mBrcLegacy[3]),
      size: stripMdBold(mBrcLegacy[4] || '-'),
      qty: mBrcLegacy[5],
      qtyUnit: 'pcs',
      subNotes: [],
      tone: 'neutral',
      consumedLines: 1,
      rawLines: [line1],
    };
  }

  return null;
}

function buildOpTableBlock(opRows: ParsedOpRow[], title?: string): ChatTableBlock {
  const schema = opRows[0].schema;
  const rawLines = opRows.flatMap((r) => r.rawLines);
  const rawText = (title ? `${title}\n` : '') + rawLines.map((l) => stripMdBold(l)).join('\n');

  let headers: ChatTableColumn[];
  let rows: ChatTableRow[];

  if (schema === 'sj_diff') {
    headers = [
      { key: 'no', label: 'No', align: 'center', mono: true },
      { key: 'sku', label: 'SKU', align: 'left', mono: true },
      { key: 'name', label: 'Nama Produk', align: 'left' },
      { key: 'size', label: 'Size', align: 'center' },
      { key: 'sj', label: 'SJ', align: 'right', mono: true },
      { key: 'fisik', label: 'Fisik', align: 'right', mono: true },
      { key: 'diff', label: 'Selisih', align: 'right', mono: true },
    ];
    rows = opRows.map((r) => ({
      cells: [r.no, r.sku, r.name, r.size, r.sj || '0', r.fisik || '0', r.diff || '0'],
      subNote: r.subNotes.length > 0 ? r.subNotes.join(' · ') : undefined,
      tone: r.tone,
    }));
  } else if (schema === 'item_qty_source') {
    const sourceColLabel = opRows.some((r) => r.sourceLabel === 'Layanan') ? 'Layanan' : 'Sumber';
    const qtyColLabel = opRows.every((r) => r.qtyUnit === 'stiker') ? 'Stiker' : 'Qty';
    headers = [
      { key: 'no', label: 'No', align: 'center', mono: true },
      { key: 'sku', label: 'SKU', align: 'left', mono: true },
      { key: 'name', label: 'Nama Produk', align: 'left' },
      { key: 'size', label: 'Size', align: 'center' },
      { key: 'qty', label: qtyColLabel, align: 'right', mono: true },
      { key: 'source', label: sourceColLabel, align: 'left' },
    ];
    rows = opRows.map((r) => ({
      cells: [r.no, r.sku, r.name, r.size, r.qty || '1', r.sourceValue || '-'],
      subNote: r.subNotes.length > 0 ? r.subNotes.join(' · ') : undefined,
      tone: 'neutral',
    }));
  } else {
    const qtyColLabel = opRows.every((r) => r.qtyUnit === 'stiker') ? 'Stiker' : 'Qty';
    headers = [
      { key: 'no', label: 'No', align: 'center', mono: true },
      { key: 'sku', label: 'SKU', align: 'left', mono: true },
      { key: 'name', label: 'Nama Produk', align: 'left' },
      { key: 'size', label: 'Size', align: 'center' },
      { key: 'qty', label: qtyColLabel, align: 'right', mono: true },
    ];
    rows = opRows.map((r) => ({
      cells: [r.no, r.sku, r.name, r.size, r.qty || '1'],
      subNote: r.subNotes.length > 0 ? r.subNotes.join(' · ') : undefined,
      tone: 'neutral',
    }));
  }

  const tsvLines = [
    headers.map((h) => sanitizeTsvCell(h.label)).join('\t'),
    ...rows.map((r) => r.cells.map((c) => sanitizeTsvCell(c)).join('\t')),
  ];

  return {
    type: 'table',
    title,
    headers,
    rows,
    rawText,
    tsvText: tsvLines.join('\n'),
  };
}

function splitMarkdownPipeRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => stripMdBold(c).trim());
}

function isMarkdownSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitMarkdownPipeRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function inferColumnMeta(label: string, sampleVals: string[]): ChatTableColumn {
  const low = label.trim().toLowerCase();
  const numericOnly = sampleVals.length > 0 && sampleVals.every((v) => !v || /^[+-]?\d+(?:[.,]\d+)?$/.test(v.trim()));
  if (low === 'no' || low === '#' || low === 'size' || low === 'ukuran') {
    return {
      key: label,
      label,
      align: 'center',
      mono: low === 'no' || low === '#',
    };
  }
  if (low.includes('sku') || low.includes('kode') || low.includes('resi') || low.includes('sj')) {
    return {
      key: label,
      label,
      align: numericOnly ? 'right' : 'left',
      mono: true,
    };
  }
  if (
    numericOnly ||
    low === 'qty' ||
    low === 'fisik' ||
    low === 'selisih' ||
    low === 'stiker' ||
    low === 'stok' ||
    low === 'total'
  ) {
    return {
      key: label,
      label,
      align: 'right',
      mono: true,
    };
  }
  return { key: label, label, align: 'left' };
}

function buildGenericTableBlock(
  headerCells: string[],
  dataMatrix: string[][],
  rawLines: string[],
  title?: string
): ChatTableBlock {
  const colCount = headerCells.length;
  const headers: ChatTableColumn[] = headerCells.map((h, ci) =>
    inferColumnMeta(
      h || `Kolom ${ci + 1}`,
      dataMatrix.map((row) => row[ci] || '')
    )
  );
  const rows: ChatTableRow[] = dataMatrix.map((row) => {
    const padded = Array.from({ length: colCount }, (_, ci) => row[ci] ?? '');
    const lastVal = padded[colCount - 1] || '';
    const lastHdr = (headers[colCount - 1]?.label || '').toLowerCase();
    let tone: 'minus' | 'plus' | 'neutral' = 'neutral';
    if (lastHdr.includes('selisih')) {
      if (/^-\d/.test(lastVal.trim())) tone = 'minus';
      else if (/^\+\d/.test(lastVal.trim())) tone = 'plus';
    }
    return { cells: padded, tone };
  });

  const tsvLines = [
    headers.map((h) => sanitizeTsvCell(h.label)).join('\t'),
    ...rows.map((r) => r.cells.map((c) => sanitizeTsvCell(c)).join('\t')),
  ];

  return {
    type: 'table',
    title,
    headers,
    rows,
    rawText: (title ? `${title}\n` : '') + rawLines.map((l) => stripMdBold(l)).join('\n'),
    tsvText: tsvLines.join('\n'),
  };
}

/**
 * Parses a Live Chat message string into ordered text & copyable table blocks.
 * Pure, deterministic O(N) scan — safe to call per message render.
 */
export function parseChatMessageBlocks(rawText: string): ParsedChatContent {
  if (!rawText || typeof rawText !== 'string') {
    return { blocks: [], hasTable: false };
  }

  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: ChatContentBlock[] = [];
  const pendingTextLines: string[] = [];
  let hasTable = false;

  const flushText = () => {
    if (pendingTextLines.length === 0) return;
    const joined = pendingTextLines.join('\n').replace(/^\n+|\n+$/g, '');
    if (joined.trim().length > 0) {
      blocks.push({ type: 'text', text: joined });
    }
    pendingTextLines.length = 0;
  };

  const popPrecedingHeadingTitle = (): string | undefined => {
    let idx = pendingTextLines.length - 1;
    while (idx >= 0 && !pendingTextLines[idx].trim()) {
      idx--;
    }
    if (idx >= 0 && isSectionHeadingLine(pendingTextLines[idx])) {
      const heading = stripMdBold(pendingTextLines[idx]).replace(/:$/, '').trim();
      pendingTextLines.splice(idx);
      return heading;
    }
    return undefined;
  };

  let i = 0;
  while (i < lines.length) {
    // A. Operational Numbered Product Blocks
    const firstOp = tryParseOpRow(lines, i);
    if (firstOp) {
      const opRows: ParsedOpRow[] = [firstOp];
      let j = i + firstOp.consumedLines;
      while (j < lines.length) {
        if (!lines[j].trim()) {
          // Allow single blank line only if another same-schema op row immediately follows
          const afterBlank = tryParseOpRow(lines, j + 1);
          if (afterBlank && afterBlank.schema === firstOp.schema) {
            j++;
            continue;
          }
          break;
        }
        const nextOp = tryParseOpRow(lines, j);
        if (nextOp && nextOp.schema === firstOp.schema) {
          opRows.push(nextOp);
          j += nextOp.consumedLines;
        } else {
          break;
        }
      }

      const title = popPrecedingHeadingTitle();
      flushText();
      blocks.push(buildOpTableBlock(opRows, title));
      hasTable = true;
      i = j;
      continue;
    }

    // B. Pasted Markdown Pipe Table (| A | B | ... with >= 2 rows)
    const curLine = lines[i];
    if (
      curLine.includes('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('|') &&
      splitMarkdownPipeRow(curLine).length >= 2
    ) {
      const headerCells = splitMarkdownPipeRow(curLine);
      const colCount = headerCells.length;
      const rawLines = [curLine];
      const dataMatrix: string[][] = [];
      let j = i + 1;

      if (isMarkdownSeparatorLine(lines[j])) {
        rawLines.push(lines[j]);
        j++;
      }

      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
        const rowCells = splitMarkdownPipeRow(lines[j]);
        if (rowCells.length !== colCount) break;
        if (!isMarkdownSeparatorLine(lines[j])) {
          dataMatrix.push(rowCells);
        }
        rawLines.push(lines[j]);
        j++;
      }

      if (dataMatrix.length >= 1) {
        const title = popPrecedingHeadingTitle();
        flushText();
        blocks.push(buildGenericTableBlock(headerCells, dataMatrix, rawLines, title));
        hasTable = true;
        i = j;
        continue;
      }
    }

    // C. Pasted Tab-Separated Table (TSV from Excel / Google Sheets, >= 2 lines, >= 2 cols)
    if (curLine.includes('\t')) {
      const firstCells = curLine.split('\t').map((c) => stripMdBold(c).trim());
      if (firstCells.length >= 2 && firstCells.some(Boolean)) {
        const colCount = firstCells.length;
        const rawLines = [curLine];
        const dataMatrix: string[][] = [];
        let j = i + 1;

        while (j < lines.length && lines[j].trim() && lines[j].includes('\t')) {
          const rowCells = lines[j].split('\t').map((c) => stripMdBold(c).trim());
          if (rowCells.length !== colCount) break;
          dataMatrix.push(rowCells);
          rawLines.push(lines[j]);
          j++;
        }

        if (dataMatrix.length >= 1) {
          const title = popPrecedingHeadingTitle();
          flushText();
          blocks.push(buildGenericTableBlock(firstCells, dataMatrix, rawLines, title));
          hasTable = true;
          i = j;
          continue;
        }
      }
    }

    pendingTextLines.push(curLine);
    i++;
  }

  flushText();
  return { blocks, hasTable };
}
