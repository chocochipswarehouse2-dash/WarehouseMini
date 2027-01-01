#!/usr/bin/env node
/**
 * WMS UI/UX & SOP Static Auditor CLI
 *
 * Checks UI components against WMS UI/UX Design System & Anti-Slop Copy rules:
 *   UI-001: Header Flexbox Collision (flex-row/sm:flex-row without flex-wrap + shrink-0 action group)
 *   UI-002: Floating Widget / FAB Bottom-Right Collision Zone (reserved exclusively for LiveChatFloatingWidget)
 *   UI-003: Form Grid Baseline Alignment / Preset Wrap / Left-Icon Vertical Centering
 *   UI-004: lg:table-fixed without overflow-hidden cell guard
 *   UI-005: Anti-Slop Copy (raw spreadsheet column letters or AI/dev jargon in UI text)
 *   UI-006: Mobile Native <select> Risk (use <ResponsiveSelect> Slide-Up Bottom Sheet instead of raw <select>)
 *   UI-007: Mobile Toolbar Soup (flex-wrap bar with >= 5 mobile-visible buttons/selects)
 *   UI-008: Non-Scrollable Fixed Wide Table (table with w-40..w-64 column lacking overflow-x-auto wrapper)
 *   UI-009: Legacy Form UI Pattern ("-- Pilih ... --" placeholder or fullWidth MobileExpandingTabs inside <form>)
 *
 * Usage:
 *   node tools/wms_ui_audit.cjs scan --target src/components/peminjaman/LiveDisplayTab.tsx --limit 30 --output audit.json
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {
    subcommand: null,
    target: 'src/components',
    limit: null,
    output: null,
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === 'scan') {
      args.subcommand = 'scan';
    } else if (a === '--target' && argv[i + 1]) {
      args.target = argv[++i];
    } else if (a === '--limit' && argv[i + 1]) {
      args.limit = parseInt(argv[++i], 10);
    } else if (a === '--output' && argv[i + 1]) {
      args.output = argv[++i];
    }
  }
  return args;
}

function collectSourceFiles(dirOrFile, list = []) {
  const full = path.resolve(ROOT, dirOrFile);
  if (!fs.existsSync(full)) return list;
  const stat = fs.statSync(full);
  if (stat.isFile()) {
    if (full.endsWith('.tsx') || full.endsWith('.ts')) list.push(full);
    return list;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const child = path.join(full, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(child, list);
    } else if (entry.name.endsWith('.tsx')) {
      list.push(child);
    }
  }
  return list;
}

function getLineNumber(content, index) {
  return content.slice(0, index).split(/\r?\n/).length;
}

function auditFile(filePath) {
  const relPath = path.relative(ROOT, filePath).replace(/\\/g, '/');
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const findings = [];

  // UI-001: Header Flexbox Collision (justify-between row without flex-wrap paired closely with shrink-0 button group)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      /className=.*justify-between/.test(line) &&
      /(flex-row|sm:flex-row|md:flex-row|lg:flex-row)/.test(line) &&
      !/flex-wrap/.test(line) &&
      !/<tr|<td|<th/.test(line)
    ) {
      const windowSlice = lines.slice(i, Math.min(lines.length, i + 20)).join('\n');
      if (/className=["'`][^"'`]*\bflex\b[^"'`]*items-center[^"'`]*gap-[^"'`]*\bshrink-0\b/.test(windowSlice)) {
        findings.push({
          ruleId: 'UI-001',
          severity: 'MEDIUM',
          file: relPath,
          line: i + 1,
          message: 'Row header menggunakan justify-between tanpa flex-wrap sementara grup anak memakai shrink-0; berisiko menjepit judul di layar sedang.',
        });
      }
    }
  }

  // UI-002: Floating Widget / FAB Bottom-Right Collision Zone
  // Reserved exclusively for LiveChatFloatingWidget, ToastContainer, and AppUpdateBanner
  const isAllowedBottomRightOwner =
    relPath.endsWith('LiveChatFloatingWidget.tsx') ||
    relPath.endsWith('ToastContainer.tsx') ||
    relPath.endsWith('AppUpdateBanner.tsx') ||
    relPath.endsWith('MobileLiquidBottomDock.tsx');

  if (!isAllowedBottomRightOwner) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!/className=/.test(line)) continue;
      const isFixed = /\bfixed\b/.test(line) && !/\binset-0\b/.test(line);
      if (!isFixed) continue;

      const hasBottomRightDesktop =
        /(?:^|[\s"'`])(?:lg:)?bottom-(?:[0-9]|1[0-9]|2[0-4])(?![0-9])/.test(line) &&
        /(?:^|[\s"'`])(?:lg:)?right-/.test(line) &&
        !/lg:left-1\/2/.test(line) &&
        !/lg:right-auto/.test(line) &&
        !/inset-x-/.test(line);

      const hasLowMobileRight =
        /(?:^|[\s"'`])bottom-(?:[0-9]|1[0-9]|2[0-8]|\[(?:[0-9]{1,2}|1[0-1][0-9]|120)px\])(?![0-9])/.test(line) &&
        /(?:^|[\s"'`])right-/.test(line) &&
        !/inset-x-/.test(line);

      if (hasBottomRightDesktop || hasLowMobileRight) {
        findings.push({
          ruleId: 'UI-002',
          severity: 'HIGH',
          file: relPath,
          line: i + 1,
          message: 'FAB / widget fixed berada di zona kanan-bawah (reserved untuk LiveChatFloatingWidget "Pesan Baru"). Gunakan lg:left-1/2 lg:-translate-x-1/2 lg:right-auto di desktop dan bottom-[144px]+ di mobile.',
        });
      }
    }
  }

  // UI-003: Form Grid Baseline & Icon Centering
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Multi-column form grid missing items-end/items-start check if children have labels
    if (/className=.*\bgrid\b.*\b(?:sm:|md:|lg:)grid-cols-[234]/.test(line) && !/items-(end|start|center|stretch)/.test(line)) {
      const block = lines.slice(i, Math.min(lines.length, i + 30)).join('\n');
      if (/<label/.test(block) && /<input/.test(block)) {
        findings.push({
          ruleId: 'UI-003',
          severity: 'MEDIUM',
          file: relPath,
          line: i + 1,
          message: 'Grid form multi-kolom dengan <label> & <input> sebaiknya menambahkan items-end + tinggi label seragam agar input sejajar rapi.',
        });
      }
    }
    // Left icon inside relative input wrapper hardcoded with top-3 instead of top-1/2 -translate-y-1/2
    if (/className=.*\babsolute\b.*\bleft-[23]\b.*\btop-[23]\b/.test(line) && !/-translate-y-1\/2/.test(line)) {
      const prevLine = lines[i - 1] || '';
      const nextLine = lines[i + 1] || '';
      if (/relative/.test(prevLine) && /<input|<select/.test(nextLine + (lines[i + 2] || ''))) {
        findings.push({
          ruleId: 'UI-003',
          severity: 'LOW',
          file: relPath,
          line: i + 1,
          message: 'Ikon input memakai top-2/top-3 statis; gunakan top-1/2 -translate-y-1/2 agar presisi di tengah vertikal.',
        });
      }
    }
  }

  // UI-004: lg:table-fixed without overflow-hidden cell guard
  const tableFixedRe = /<table[^>]*className=["'`][^"'`]*lg:table-fixed[^"'`]*["'`]/g;
  let tm;
  while ((tm = tableFixedRe.exec(content)) !== null) {
    if (!/\[&_td\]:overflow-hidden/.test(tm[0]) && !/\[&_th\]:overflow-hidden/.test(tm[0])) {
      findings.push({
        ruleId: 'UI-004',
        severity: 'MEDIUM',
        file: relPath,
        line: getLineNumber(content, tm.index),
        message: 'Tabel lg:table-fixed wajib memakai [&_th]:overflow-hidden [&_td]:overflow-hidden agar konten tidak meluber antar kolom.',
      });
    }
  }

  // UI-005: Anti-Slop Copy in JSX text / attributes (exclude comments)
  const slopPatterns = [
    { re: /Kolom\s+[A-Z]\s+(Kosong|Terisi)/i, label: 'Huruf kolom spreadsheet mentah ("Kolom X Kosong/Terisi")' },
    { re: /\bmemparsing\b/i, label: 'Istilah developer "memparsing"' },
    { re: /\bdiurai ke staging\b/i, label: 'Istilah developer "diurai ke staging"' },
    { re: /\bupsert ke GSheet\b/i, label: 'Istilah developer "upsert ke GSheet"' },
    { re: /\btotal baris GSheet\b/i, label: 'Istilah teknis "total baris GSheet"' },
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
    for (const sp of slopPatterns) {
      if (sp.re.test(line)) {
        findings.push({
          ruleId: 'UI-005',
          severity: 'HIGH',
          file: relPath,
          line: i + 1,
          message: `Anti-Slop Copy dilanggar: ${sp.label}. Gunakan bahasa operasional Indonesia yang natural.`,
        });
      }
    }
  }

  // UI-006: Mobile Native <select> Risk (Android/iOS fullscreen radio modal & truncated triggers)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/<select\b/.test(line)) continue;
    const contextBefore = lines.slice(Math.max(0, i - 10), i + 1).join('\n');
    const contextBlock = lines.slice(i, Math.min(lines.length, i + 14)).join('\n');
    const isDesktopOnly = /\bhidden\s+(?:sm|md|lg|xl):(?:flex|grid|block|inline-flex)\b/.test(contextBefore);
    if (isDesktopOnly) continue;

    const hasLongOptionLabel = /<option[\s\S]{0,180}(?:—|&mdash;|\}\s*-\s*\{)/.test(contextBlock);
    const insideMobileFilterWall = /\bgrid-cols-[23]\b/.test(contextBefore) && (contextBlock.match(/<select\b/g) || []).length >= 2;
    if (hasLongOptionLabel || insideMobileFilterWall) {
      findings.push({
        ruleId: 'UI-006',
        severity: 'HIGH',
        file: relPath,
        line: i + 1,
        message: 'Raw <select> mobile dengan label panjang / grid multi-filter memicu popup native fullscreen & teks terpotong di HP. Wajib ganti ke <ResponsiveSelect> (Slide-Up Bottom Sheet).',
      });
    } else {
      findings.push({
        ruleId: 'UI-006',
        severity: 'MEDIUM',
        file: relPath,
        line: i + 1,
        message: 'Raw <select> terlihat di mobile. Pertimbangkan mengganti dengan <ResponsiveSelect> agar pengalaman HP terasa native seperti Bottom Sheet.',
      });
    }
  }

  // UI-007: Mobile Toolbar Soup (flex-wrap row with >= 5 mobile-visible sibling controls)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/className=/.test(line) || !/\bflex-wrap\b/.test(line)) continue;
    if (/\bhidden\s+(?:sm|md|lg|xl):/.test(line)) continue;
    if (/grid-cols-|space-y-/.test(line)) continue;
    const windowLines = lines.slice(i, Math.min(lines.length, i + 75)).join('\n');
    const selectCount = (windowLines.match(/<select\b/g) || []).length;
    const btnCount = (windowLines.match(/<(?:button|ResponsiveSelect)\b/g) || []).length;
    if (selectCount >= 2 || (selectCount >= 1 && btnCount >= 4)) {
      const mobileHiddenRatio = (windowLines.match(/\bhidden\s+(?:sm|md|lg):/g) || []).length;
      if (mobileHiddenRatio === 0) {
        findings.push({
          ruleId: 'UI-007',
          severity: 'MEDIUM',
          file: relPath,
          line: i + 1,
          message: 'Toolbar flex-wrap menampilkan banyak kontrol sekaligus di layar HP tanpa menyembunyikan aksi sekunder (hidden sm:inline-flex) atau memindahkannya ke Bottom Sheet.',
        });
      }
    }
  }

  // UI-008: Wide fixed-width table column missing overflow-x-auto wrapper
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/<table\b/.test(line)) continue;
    const wrapperBefore = lines.slice(Math.max(0, i - 5), i + 1).join('\n');
    const tableHead = lines.slice(i, Math.min(lines.length, i + 16)).join('\n');
    const hasWideFixedCol = /\bw-(?:40|44|48|52|56|60|64|\[(?:1[6-9][0-9]|[2-9][0-9]{2})px\])\b/.test(tableHead);
    const hasScrollableWrapper = /overflow-x-auto|overflow-auto/.test(wrapperBefore);
    const hasMobileWidthOverride = /\bsm:w-(?:40|44|48|52|56|60|64)\b/.test(tableHead);
    if (hasWideFixedCol && !hasScrollableWrapper && !hasMobileWidthOverride) {
      findings.push({
        ruleId: 'UI-008',
        severity: 'MEDIUM',
        file: relPath,
        line: i + 1,
        message: 'Tabel memiliki kolom lebar tetap (w-40..w-64) tanpa wrapper overflow-x-auto; berisiko terpotong di layar HP.',
      });
    }
  }

  // UI-009: Legacy Form UI Patterns ("-- Pilih ... --" placeholder or fullWidth MobileExpandingTabs inside <form>)
  let insideFormDepth = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isComment = trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');

    if (!isComment) {
      const formOpens = (line.match(/<form\b/g) || []).length;
      const formCloses = (line.match(/<\/form>/g) || []).length;
      insideFormDepth = Math.max(0, insideFormDepth + formOpens - formCloses);

      if (/--\s*Pilih\b/i.test(line)) {
        findings.push({
          ruleId: 'UI-009',
          severity: 'MEDIUM',
          file: relPath,
          line: i + 1,
          message: 'Placeholder "-- Pilih ... --" bergaya HTML lama terdeteksi. Gunakan bahasa natural tanpa strip ganda (mis. "Pilih jasa kirim / ekspedisi") dengan <ResponsiveSelect>.',
        });
      }

      if (insideFormDepth > 0 && /<MobileExpandingTabs\b/.test(line)) {
        const tabBlock = lines.slice(i, Math.min(lines.length, i + 18)).join('\n');
        const hasFullWidth = /\bfullWidth\b/.test(tabBlock);
        const hasLensVariant = /variant=["'{]\s*lens\s*["'}]/.test(tabBlock);
        if (hasFullWidth && !hasLensVariant) {
          findings.push({
            ruleId: 'UI-009',
            severity: 'MEDIUM',
            file: relPath,
            line: i + 1,
            message: '<MobileExpandingTabs fullWidth> di dalam <form> memicu bentrok bentuk kapsul & pill putih menyilaukan di Dark Mode. Gunakan <FormSegmentedControl> untuk toggle segmen di dalam form.',
          });
        }
      }
    }
  }

  return findings;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.subcommand !== 'scan') {
    console.error('Usage: node tools/wms_ui_audit.cjs scan --target <path> [--limit <N>] [--output <file.json>]');
    process.exit(1);
  }

  const files = collectSourceFiles(args.target);
  const allFindings = [];
  for (const f of files) {
    allFindings.push(...auditFile(f));
  }

  const highOrCritical = allFindings.filter((f) => f.severity === 'HIGH' || f.severity === 'CRITICAL');
  const limited = args.limit && args.limit > 0 ? allFindings.slice(0, args.limit) : allFindings;

  const report = {
    scannedAt: new Date().toISOString(),
    target: args.target,
    totalFilesScanned: files.length,
    totalFindings: allFindings.length,
    highOrCriticalCount: highOrCritical.length,
    truncated: limited.length < allFindings.length,
    limit: args.limit,
    passed: highOrCritical.length === 0,
    findings: limited,
  };

  if (args.output) {
    const outPath = path.resolve(ROOT, args.output);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(
      `UI audit written to: ${outPath} (scanned=${report.totalFilesScanned} files, highOrCritical=${report.highOrCriticalCount}, totalFindings=${report.totalFindings})`
    );
  } else {
    console.log(JSON.stringify(report, null, 2));
  }

  if (!report.passed) {
    process.exit(1);
  }
}

main();
