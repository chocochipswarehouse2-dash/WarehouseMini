/**
 * Archive File Extractor (ZIP & RAR4/RAR5) untuk Impor Pesanan Lintas Kanal
 * - Mendukung `.zip` (dynamic `jszip`) dan `.rar` RAR4/RAR5 (dynamic `node-unrar-js` + WASM cache memori)
 * - Mendukung multi-file, nested archive hingga kedalaman 2, dan menyaring otomatis entri sistem (`__MACOSX`, `._*`, folder)
 * - Memberikan pesan kesalahan operasional Bahasa Indonesia yang jelas untuk arsip terenkripsi / multi-volume / rusak.
 */

import unrarWasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';

export const ORDER_IMPORT_ACCEPT = '.xlsx,.xls,.csv,.zip,.rar';
export const IG_LIVE_IMPORT_ACCEPT = '.csv,.xlsx,.xls,.zip,.rar';

export interface ExpandArchiveOptions {
  allowedExtensions?: string[];
  maxDepth?: number;
  maxExtractedFiles?: number;
}

export interface ExpandedImportFilesResult {
  files: File[];
  sourceArchiveNames: string[];
  extractedCount: number;
  skippedCount: number;
  displayFileName: string;
}

const DEFAULT_SPREADSHEET_EXTENSIONS = ['.xlsx', '.xls', '.csv'];
const ARCHIVE_EXTENSIONS = ['.zip', '.rar'];

let cachedUnrarWasmBinary: ArrayBuffer | null = null;

async function loadUnrarWasmBinary(): Promise<ArrayBuffer> {
  if (cachedUnrarWasmBinary) return cachedUnrarWasmBinary;
  const resp = await fetch(unrarWasmUrl);
  if (!resp.ok) {
    throw new Error(`Gagal memuat modul ekstraktor RAR (HTTP ${resp.status}).`);
  }
  const buf = await resp.arrayBuffer();
  cachedUnrarWasmBinary = buf;
  return buf;
}

function getLowerExtension(fileName: string): string {
  const clean = String(fileName || '').trim().toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  return lastDot >= 0 ? clean.slice(lastDot) : '';
}

function getBaseFileName(path: string): string {
  const normalized = String(path || '').replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

function isSystemJunkPath(path: string): boolean {
  const normalized = String(path || '').replace(/\\/g, '/');
  if (!normalized || normalized.endsWith('/')) return true;
  if (normalized.includes('__MACOSX/')) return true;
  const base = getBaseFileName(normalized);
  if (!base || base.startsWith('._') || base === '.DS_Store' || base.toLowerCase() === 'thumbs.db') {
    return true;
  }
  return false;
}

function guessMimeType(ext: string): string {
  switch (ext) {
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.xls':
      return 'application/vnd.ms-excel';
    case '.csv':
      return 'text/csv';
    case '.zip':
      return 'application/zip';
    case '.rar':
      return 'application/vnd.rar';
    default:
      return 'application/octet-stream';
  }
}

function toFriendlyArchiveError(archiveName: string, err: unknown): Error {
  const rawMsg = String((err as any)?.message || err || '').toLowerCase();
  if (
    rawMsg.includes('password') ||
    rawMsg.includes('encrypt') ||
    rawMsg.includes('erar_missing_password') ||
    rawMsg.includes('er_bad_password')
  ) {
    return new Error(
      `Arsip "${archiveName}" terkunci password. Buka kuncinya terlebih dahulu lalu unggah kembali.`
    );
  }
  if (rawMsg.includes('volume') || rawMsg.includes('part') || rawMsg.includes('multivol')) {
    return new Error(
      `Arsip "${archiveName}" merupakan arsip terpecah (multi-volume). Gabungkan menjadi 1 file arsip utuh atau unggah langsung file Excel/CSV-nya.`
    );
  }
  if (rawMsg.includes('corrupt') || rawMsg.includes('bad_data') || rawMsg.includes('end of central directory') || rawMsg.includes('not a valid')) {
    return new Error(
      `Arsip "${archiveName}" tidak dapat dibaca atau rusak. Pastikan file unduhan selesai 100% sebelum diunggah.`
    );
  }
  return new Error(
    `Gagal membuka arsip "${archiveName}": ${(err as any)?.message || 'format arsip tidak didukung'}.`
  );
}

async function extractFilesFromZip(
  zipFile: File,
  allowedSet: Set<string>,
  depth: number,
  maxDepth: number,
  maxExtractedFiles: number,
  state: { files: File[]; skippedCount: number }
): Promise<void> {
  try {
    const JSZipMod = await import('jszip');
    const JSZip = JSZipMod.default || (JSZipMod as any);
    const buffer = await zipFile.arrayBuffer();
    const archive = await JSZip.loadAsync(buffer);
    const entryNames = Object.keys(archive.files).sort();

    for (const entryPath of entryNames) {
      if (state.files.length >= maxExtractedFiles) break;
      const entry = archive.files[entryPath];
      if (!entry || entry.dir || isSystemJunkPath(entryPath)) continue;

      const baseName = getBaseFileName(entryPath);
      const ext = getLowerExtension(baseName);

      if (ARCHIVE_EXTENSIONS.includes(ext) && depth < maxDepth) {
        const nestedBlob = await entry.async('blob');
        const nestedFile = new File([nestedBlob], baseName, { type: guessMimeType(ext) });
        if (ext === '.zip') {
          await extractFilesFromZip(nestedFile, allowedSet, depth + 1, maxDepth, maxExtractedFiles, state);
        } else {
          await extractFilesFromRar(nestedFile, allowedSet, depth + 1, maxDepth, maxExtractedFiles, state);
        }
        continue;
      }

      if (!allowedSet.has(ext)) {
        state.skippedCount += 1;
        continue;
      }

      const uint8 = await entry.async('uint8array');
      const copy = new Uint8Array(uint8.byteLength);
      copy.set(uint8);
      state.files.push(new File([copy], baseName, { type: guessMimeType(ext) }));
    }
  } catch (err) {
    throw toFriendlyArchiveError(zipFile.name, err);
  }
}

async function extractFilesFromRar(
  rarFile: File,
  allowedSet: Set<string>,
  depth: number,
  maxDepth: number,
  maxExtractedFiles: number,
  state: { files: File[]; skippedCount: number }
): Promise<void> {
  try {
    const [wasmBinary, unrarMod, buffer] = await Promise.all([
      loadUnrarWasmBinary(),
      import('node-unrar-js'),
      rarFile.arrayBuffer(),
    ]);
    const createExtractorFromData =
      (unrarMod as any).createExtractorFromData || (unrarMod as any).default?.createExtractorFromData;
    if (typeof createExtractorFromData !== 'function') {
      throw new Error('Modul ekstraktor RAR tidak tersedia di browser ini.');
    }

    const extractor = await createExtractorFromData({
      wasmBinary,
      data: buffer,
    });
    const extracted = extractor.extract();
    const extractedFiles = Array.from(extracted.files || []) as Array<{
      fileHeader?: {
        name?: string;
        flags?: { directory?: boolean; encrypted?: boolean; splitAfter?: boolean };
      };
      extraction?: Uint8Array;
    }>;

    for (const item of extractedFiles) {
      if (state.files.length >= maxExtractedFiles) break;
      const header = item?.fileHeader;
      const entryPath = String(header?.name || '');
      if (header?.flags?.encrypted) {
        throw new Error('encrypted archive');
      }
      if (header?.flags?.splitAfter) {
        throw new Error('multivol archive');
      }
      if (header?.flags?.directory || isSystemJunkPath(entryPath)) continue;

      const baseName = getBaseFileName(entryPath);
      const ext = getLowerExtension(baseName);
      const bytes = item?.extraction;
      if (!bytes || bytes.byteLength === 0) continue;

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);

      if (ARCHIVE_EXTENSIONS.includes(ext) && depth < maxDepth) {
        const nestedFile = new File([copy], baseName, { type: guessMimeType(ext) });
        if (ext === '.zip') {
          await extractFilesFromZip(nestedFile, allowedSet, depth + 1, maxDepth, maxExtractedFiles, state);
        } else {
          await extractFilesFromRar(nestedFile, allowedSet, depth + 1, maxDepth, maxExtractedFiles, state);
        }
        continue;
      }

      if (!allowedSet.has(ext)) {
        state.skippedCount += 1;
        continue;
      }

      state.files.push(new File([copy], baseName, { type: guessMimeType(ext) }));
    }
  } catch (err) {
    throw toFriendlyArchiveError(rarFile.name, err);
  }
}

/**
 * Mengekstrak otomatis file `.zip` dan `.rar` (atau meneruskan langsung `.xlsx`/`.xls`/`.csv`)
 * dari input file tunggal maupun multi-file menjadi array `File[]` spreadsheet siap baca.
 */
export async function expandImportFilesWithArchives(
  inputFiles: FileList | File[],
  options?: ExpandArchiveOptions
): Promise<ExpandedImportFilesResult> {
  const list = Array.from(inputFiles || []).filter(Boolean);
  const allowedExts = (options?.allowedExtensions || DEFAULT_SPREADSHEET_EXTENSIONS).map((e) =>
    e.toLowerCase().startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`
  );
  const allowedSet = new Set(allowedExts);
  const maxDepth = Math.max(0, Math.min(3, options?.maxDepth ?? 2));
  const maxExtractedFiles = Math.max(1, Math.min(100, options?.maxExtractedFiles ?? 40));

  const state = { files: [] as File[], skippedCount: 0 };
  const sourceArchiveNames: string[] = [];

  for (const file of list) {
    const ext = getLowerExtension(file.name);
    if (ext === '.zip') {
      sourceArchiveNames.push(file.name);
      await extractFilesFromZip(file, allowedSet, 0, maxDepth, maxExtractedFiles, state);
    } else if (ext === '.rar') {
      sourceArchiveNames.push(file.name);
      await extractFilesFromRar(file, allowedSet, 0, maxDepth, maxExtractedFiles, state);
    } else if (allowedSet.has(ext)) {
      state.files.push(file);
    } else {
      state.skippedCount += 1;
    }
  }

  if (state.files.length === 0) {
    const allowedLabel = allowedExts.join(', ');
    if (sourceArchiveNames.length > 0) {
      throw new Error(
        `Tidak ditemukan file spreadsheet (${allowedLabel}) di dalam arsip ${sourceArchiveNames.join(', ')}.`
      );
    }
    throw new Error(`Format file tidak didukung. Gunakan file ${allowedLabel}, .zip, atau .rar.`);
  }

  const displayFileName =
    sourceArchiveNames.length === 1 && list.length === 1
      ? `${sourceArchiveNames[0]} (${state.files.length} file)`
      : list.length === 1
        ? list[0].name
        : `${list[0].name} (+${list.length - 1} file)`;

  return {
    files: state.files,
    sourceArchiveNames,
    extractedCount: sourceArchiveNames.length > 0 ? state.files.length : 0,
    skippedCount: state.skippedCount,
    displayFileName,
  };
}
