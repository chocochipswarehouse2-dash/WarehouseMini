import {
  expandWmsCodes2D,
  RackSlotSummary,
  WarehouseFloorSpec,
  WarehouseObjItem,
} from '../components/inventory/Warehouse2DFloorplanEditor';

export type Export3DAngleKey = 'iso_front' | 'iso_back' | 'interior' | 'top' | 'current';
export type ExportImageLayoutMode =
  | 'BOARD_2D_3X3D'
  | 'GALLERY_3X3D'
  | 'SEPARATE_2D_3X3D'
  | 'COMBINED_2D_1X3D'
  | '2D_ONLY';
export type ExportResolutionKey = 'FHD' | 'QHD';
export type ExportCameraPreset = Export3DAngleKey;

export interface Capture3DShotRequest {
  key: string;
  floor: number | 'ALL';
  angle: Export3DAngleKey;
  width: number;
  height: number;
}

export const ANGLE_LABEL_MAP: Record<Export3DAngleKey, string> = {
  iso_front: 'Sudut 1 · Isometrik Depan',
  iso_back: 'Sudut 2 · Isometrik Belakang',
  interior: 'Sudut 3 · Perspektif Interior',
  top: 'Tampak Atas 3D',
  current: 'Kamera Saat Ini',
};

export interface GeneratedFloorAsset {
  id: string;
  fileName: string;
  title: string;
  subtitle: string;
  floorIdx: number | 'ALL';
  kind: 'BOARD_2D_3X3D' | 'GALLERY_3X3D' | 'WHOLE_DUAL_3D' | 'COMBINED' | '2D' | '3D';
  dataUrl: string;
  width: number;
  height: number;
}

export const RESOLUTION_MAP: Record<ExportResolutionKey, { width: number; height: number; label: string }> = {
  QHD: { width: 2560, height: 1440, label: 'Ultra HD 2K (2560×1440)' },
  FHD: { width: 1920, height: 1080, label: 'Full HD (1920×1080)' },
};

const STORAGE_TYPES = new Set(['shelf', 'rack', 'koli', 'sewrack', 'shoerack']);
const ARCH_TYPES = new Set(['wall', 'door', 'window', 'stairs', 'room', 'bath', 'walkway', 'packing_area']);
const SILENT_ACCESSORY_TYPES = new Set(['laptop', 'printer', 'chair']);

const DEFAULT_COLOR_BY_TYPE: Record<string, string> = {
  shelf: '#c9a26b',
  rack: '#8d939a',
  koli: '#0ea5e9',
  shoerack: '#8a6a4a',
  sewrack: '#d9d2c5',
  zone: '#3b82f6',
  qc_desk: '#64748b',
  packing_area: '#94a3b8',
  table: '#a9774b',
  chair: '#2f3a4a',
  bench: '#6d4c2f',
  laptop: '#9aa3ad',
  printer: '#cbd5e1',
  sewing: '#cfd6dc',
  serger: '#8aa0b4',
  walkway: '#cbd5e1',
  wall: '#334155',
  door: '#7a5230',
  window: '#0284c7',
  stairs: '#94a3b8',
  room: '#e2e8f0',
  bath: '#bae6fd',
};

const TYPE_SHORT_LABEL: Record<string, string> = {
  shelf: 'Rak',
  rack: 'Rak',
  koli: 'Koli',
  shoerack: 'Sepatu',
  sewrack: 'Jahit',
  zone: 'Zona',
  qc_desk: 'Meja QC',
  packing_area: 'Packing',
  table: 'Meja',
  chair: 'Kursi',
  bench: 'Bangku',
  laptop: 'Laptop',
  printer: 'Printer',
  sewing: 'Jahit',
  serger: 'Obras',
  walkway: 'Walkway',
  wall: 'Dinding',
  door: 'Pintu',
  window: 'Jendela',
  stairs: 'Tangga',
  room: 'Ruangan',
  bath: 'KM',
};

export interface FloorObjStats {
  codes: string[];
  curQty: number;
  maxCap: number;
  pct: number;
  bucket: 'OVER' | 'WARN' | 'NORMAL' | 'LOW';
  barHex: string;
  softBgHex: string;
  strokeHex: string;
}

export function computeFloorObjStats(
  o: WarehouseObjItem,
  rackSlotsMap: Record<string, RackSlotSummary>
): FloorObjStats | null {
  const codes = expandWmsCodes2D(o.wmsCode);
  if (codes.length === 0) return null;

  let curQty = 0;
  let maxCap = 0;
  for (const code of codes) {
    const sl = rackSlotsMap[code];
    curQty += sl ? Number(sl.currentQty || 0) : 0;
    maxCap += sl ? Number(sl.maxCapacity || 25) : 25;
  }

  const pct = maxCap > 0 ? Math.round((curQty / maxCap) * 100) : 0;
  if (pct >= 100) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'OVER',
      barHex: '#ef4444',
      softBgHex: '#fee2e2',
      strokeHex: '#dc2626',
    };
  }
  if (pct >= 80) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'WARN',
      barHex: '#f59e0b',
      softBgHex: '#fef3c7',
      strokeHex: '#d97706',
    };
  }
  if (pct >= 10 || curQty > 0) {
    return {
      codes,
      curQty,
      maxCap,
      pct,
      bucket: 'NORMAL',
      barHex: '#10b981',
      softBgHex: '#d1fae5',
      strokeHex: '#059669',
    };
  }
  return {
    codes,
    curQty,
    maxCap,
    pct: 0,
    bucket: 'LOW',
    barHex: '#94a3b8',
    softBgHex: '#f1f5f9',
    strokeHex: '#64748b',
  };
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
  ctx.fill();
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
  ctx.stroke();
}

interface BlueprintTextOpts {
  weight?: number;
  family?: string;
  fill?: string;
  outline?: string;
  outlinePx?: number;
  angleRad?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
}

/**
 * Renders Canvas 2D text in real CSS/device pixels while inside a meter-scaled blueprint transform.
 * Avoids Chromium dropping sub-1px world-space fonts (e.g. `0.18px`) and strictly fits within `maxMeterWidth`.
 */
function drawBlueprintText(
  ctx: CanvasRenderingContext2D,
  scale: number,
  rawText: string,
  mx: number,
  my: number,
  meterFontSize: number,
  maxMeterWidth: number,
  opts: BlueprintTextOpts = {}
) {
  const txt = String(rawText || '').trim();
  if (!txt || scale <= 0) return;
  const weight = opts.weight ?? 800;
  const family = opts.family ?? 'system-ui, -apple-system, sans-serif';
  const fill = opts.fill ?? '#0f172a';
  const outline = opts.outline ?? 'rgba(255,255,255,0.92)';
  const outlinePx = opts.outlinePx ?? 3;
  const maxPx = Math.max(14, maxMeterWidth * scale);

  ctx.save();
  ctx.translate(mx, my);
  if (opts.angleRad) ctx.rotate(opts.angleRad);
  ctx.scale(1 / scale, 1 / scale);

  let fontPx = Math.max(9.5, Math.min(28, Math.round(meterFontSize * scale * 10) / 10));
  ctx.font = `${weight} ${fontPx}px ${family}`;
  let measured = ctx.measureText(txt).width;

  if (measured > maxPx && fontPx > 9) {
    fontPx = Math.max(8.5, Math.floor((fontPx * (maxPx / measured)) * 10) / 10);
    ctx.font = `${weight} ${fontPx}px ${family}`;
    measured = ctx.measureText(txt).width;
  }

  let fitted = txt;
  if (measured > maxPx) {
    let lo = 1;
    let hi = txt.length - 1;
    let best = '';
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cand = `${txt.slice(0, mid)}…`;
      if (ctx.measureText(cand).width <= maxPx) {
        best = cand;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    fitted = best || txt.slice(0, 2);
  }

  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  if (outlinePx > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = outlinePx;
    ctx.strokeStyle = outline;
    ctx.strokeText(fitted, 0, 0, maxPx);
  }
  ctx.fillStyle = fill;
  ctx.fillText(fitted, 0, 0, maxPx);
  ctx.restore();
}

/**
 * Renders top-down architectural CAD blueprint for a single floor into an arbitrary canvas rect.
 */
export function renderFloor2DToCanvas(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; width: number; height: number },
  floorSpec: WarehouseFloorSpec,
  floorObjs: WarehouseObjItem[],
  rackSlotsMap: Record<string, RackSlotSummary>,
  heatmapActive: boolean,
  showLabels: boolean
) {
  const L = Math.max(4, Number(floorSpec.L) || 15);
  const W = Math.max(3, Number(floorSpec.W) || 4);
  const viewW = L + 0.85;
  const viewH = W + 1.0;
  const scale = Math.min(rect.width / viewW, rect.height / viewH);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();

  // Translate so (0,0) meter floor origin sits cleanly in center of rect
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const px = (pixels: number) => pixels / scale;

  // Outer perimeter slab + wall shadow
  ctx.fillStyle = 'rgba(51, 65, 85, 0.14)';
  fillRoundRect(ctx, -L / 2 - 0.12, -W / 2 - 0.12, L + 0.24, W + 0.24, 0.12);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = px(2.5);
  strokeRoundRect(ctx, -L / 2 - 0.12, -W / 2 - 0.12, L + 0.24, W + 0.24, 0.12);

  // Inner floor slab
  ctx.fillStyle = '#ffffff';
  fillRoundRect(ctx, -L / 2, -W / 2, L, W, 0.04);

  // 1m grid lines + meter coordinate ticks
  const halfL = Math.ceil(L / 2);
  const halfW = Math.ceil(W / 2);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = px(1);
  for (let gx = -halfL; gx <= halfL; gx++) {
    if (gx < -L / 2 || gx > L / 2) continue;
    ctx.beginPath();
    ctx.moveTo(gx, -W / 2);
    ctx.lineTo(gx, W / 2);
    ctx.stroke();
  }
  for (let gz = -halfW; gz <= halfW; gz++) {
    if (gz < -W / 2 || gz > W / 2) continue;
    ctx.beginPath();
    ctx.moveTo(-L / 2, gz);
    ctx.lineTo(L / 2, gz);
    ctx.stroke();
  }

  // Axis dimension badge on top perimeter (pixel-space text)
  drawBlueprintText(
    ctx,
    scale,
    `${L.toFixed(1)} m × ${W.toFixed(1)} m`,
    0,
    -W / 2 - 0.16,
    0.26,
    L,
    {
      weight: 700,
      family: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fill: '#64748b',
      outlinePx: 0,
      baseline: 'bottom',
    }
  );

  // Sort objects into CAD z-order layers matching Warehouse2DFloorplanEditor
  const zones: WarehouseObjItem[] = [];
  const archBase: WarehouseObjItem[] = [];
  const archTop: WarehouseObjItem[] = [];
  const furniture: WarehouseObjItem[] = [];
  const storage: WarehouseObjItem[] = [];

  for (const o of floorObjs) {
    if (o.type === 'zone') zones.push(o);
    else if (ARCH_TYPES.has(o.type)) {
      if (o.type === 'room' || o.type === 'bath' || o.type === 'walkway' || o.type === 'packing_area') {
        archBase.push(o);
      } else {
        archTop.push(o);
      }
    } else if (STORAGE_TYPES.has(o.type)) {
      storage.push(o);
    } else {
      furniture.push(o);
    }
  }
  archBase.sort((a, b) => {
    const rank = (t: string) => (t === 'room' || t === 'bath' ? 0 : 1);
    return rank(a.type) - rank(b.type);
  });

  const drawObj = (o: WarehouseObjItem) => {
    const rotRad = -((Number(o.rot) || 0) * Math.PI) / 180;
    const w = Math.max(0.15, Number(o.w) || 0.5);
    const d = Math.max(0.12, Number(o.d) || 0.4);
    const isStorage = STORAGE_TYPES.has(o.type);
    const isZone = o.type === 'zone';
    const stats = isStorage || isZone ? computeFloorObjStats(o, rackSlotsMap) : null;

    ctx.save();
    ctx.translate(o.x, o.z);
    ctx.rotate(rotRad);

    if (o.type === 'walkway') {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.08);
      ctx.save();
      ctx.setLineDash([0.18, 0.12]);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = px(1.5);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.08);
      ctx.restore();
      if (showLabels) {
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        const effH = isRot90 ? w : d;
        const lbl = o.tg || o.n || 'Walkway';
        const vert = effH > effW * 1.35 && lbl.length > 4;
        drawBlueprintText(
          ctx,
          scale,
          lbl,
          0,
          0,
          Math.min(0.22, (vert ? effW : effH) * 0.34),
          (vert ? effH : effW) * 0.9,
          {
            weight: 700,
            fill: '#475569',
            outline: 'rgba(255,255,255,0.88)',
            outlinePx: 2.5,
            angleRad: vert ? -rotRad - Math.PI / 2 : -rotRad,
          }
        );
      }
      ctx.restore();
      return;
    }

    if (o.type === 'packing_area') {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.08);
      ctx.save();
      ctx.setLineDash([0.16, 0.1]);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = px(1.5);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.08);
      ctx.restore();

      ctx.fillStyle = '#cbd5e1';
      fillRoundRect(ctx, -w * 0.36, -d * 0.24, w * 0.42, d * 0.48, 0.04);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = px(1);
      strokeRoundRect(ctx, -w * 0.36, -d * 0.24, w * 0.42, d * 0.48, 0.04);
      ctx.fillStyle = '#e2e8f0';
      const boxW = Math.min(0.4, w * 0.22);
      const boxH = Math.min(0.38, d * 0.44);
      fillRoundRect(ctx, w * 0.14, -d * 0.22, boxW, boxH, 0.03);
      strokeRoundRect(ctx, w * 0.14, -d * 0.22, boxW, boxH, 0.03);

      if (showLabels) {
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        drawBlueprintText(ctx, scale, o.tg || o.n || 'Peti / Packing', 0, 0.02, 0.18, effW * 0.88, {
          fill: '#1e293b',
          outlinePx: 3,
          angleRad: -rotRad,
        });
      }
      ctx.restore();
      return;
    }

    if (o.type === 'qc_desk') {
      ctx.fillStyle = '#e2e8f0';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = px(1.6);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      ctx.fillStyle = '#334155';
      fillRoundRect(ctx, -w * 0.32, -d * 0.26, w * 0.22, d * 0.18, 0.02);
      fillRoundRect(ctx, w * 0.1, -d * 0.26, w * 0.22, d * 0.18, 0.02);
      if (showLabels) {
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        const effH = isRot90 ? w : d;
        const lbl = o.tg || o.n || 'Meja QC';
        const vert = effH > effW * 1.35 && lbl.length > 4;
        drawBlueprintText(
          ctx,
          scale,
          lbl,
          0,
          0.03,
          Math.min(0.17, (vert ? effW : effH) * 0.34),
          (vert ? effH : effW) * 0.88,
          {
            fill: '#0f172a',
            outlinePx: 3,
            angleRad: vert ? -rotRad - Math.PI / 2 : -rotRad,
          }
        );
      }
      ctx.restore();
      return;
    }

    if (o.type === 'stairs') {
      const steps = Math.max(4, Math.min(10, Math.round(d / 0.28)));
      ctx.fillStyle = '#f1f5f9';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.04);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = px(1.5);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.04);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = px(1);
      for (let idx = 0; idx < steps - 1; idx++) {
        const sy = -d / 2 + ((idx + 1) * d) / steps;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 0.04, sy);
        ctx.lineTo(w / 2 - 0.04, sy);
        ctx.stroke();
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = px(1.5);
      ctx.beginPath();
      ctx.moveTo(0, d * 0.3);
      ctx.lineTo(0, -d * 0.3);
      ctx.moveTo(-0.12, -d * 0.18);
      ctx.lineTo(0, -d * 0.3);
      ctx.lineTo(0.12, -d * 0.18);
      ctx.stroke();
      if (showLabels) {
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        drawBlueprintText(ctx, scale, o.tg || 'Tangga', 0, 0.02, 0.16, effW * 0.88, {
          fill: '#0f172a',
          outlinePx: 3,
          angleRad: -rotRad,
        });
      }
      ctx.restore();
      return;
    }

    if (o.type === 'door') {
      const rArc = Math.min(w, 0.9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = px(1.5);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = px(1.8);
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(-w / 2, rArc);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([0.08, 0.06]);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = px(1.1);
      ctx.beginPath();
      ctx.arc(-w / 2, 0, rArc, 0, Math.PI / 2);
      ctx.stroke();
      ctx.restore();
      ctx.restore();
      return;
    }

    if (o.type === 'wall') {
      ctx.fillStyle = '#334155';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.02);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = px(1.2);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.02);
      ctx.restore();
      return;
    }

    if (o.type === 'window') {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = px(1.5);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = px(1);
      ctx.beginPath();
      ctx.moveTo(-w / 2, -d * 0.16);
      ctx.lineTo(w / 2, -d * 0.16);
      ctx.moveTo(-w / 2, d * 0.16);
      ctx.lineTo(w / 2, d * 0.16);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (o.type === 'room') {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = o.c || '#e2e8f0';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      ctx.restore();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = px(2);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      if (showLabels) {
        ctx.save();
        ctx.rotate(-rotRad);
        drawBlueprintText(ctx, scale, o.tg || o.n || 'Ruangan', 0, -d / 2 + 0.24, 0.18, w * 0.88, {
          fill: '#334155',
          outlinePx: 3,
        });
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (o.type === 'bath') {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.5)';
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = px(1.8);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.05);
      // Sink circle
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = px(1);
      ctx.beginPath();
      ctx.arc(-w * 0.24, -d * 0.22, Math.min(0.2, Math.min(w, d) * 0.14), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Toilet ellipse
      ctx.beginPath();
      ctx.ellipse(w * 0.22, -d * 0.2, Math.min(0.18, w * 0.1), Math.min(0.24, d * 0.14), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (showLabels) {
        ctx.save();
        ctx.rotate(-rotRad);
        drawBlueprintText(ctx, scale, o.tg || o.n || 'Kamar Mandi', 0, d * 0.22, 0.16, w * 0.88, {
          fill: '#0369a1',
          outlinePx: 3,
        });
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (isStorage) {
      const useHeat = heatmapActive && Boolean(stats);
      const cardFill = useHeat && stats ? stats.softBgHex : o.wmsCode ? '#ffffff' : '#f1f5f9';
      const cardStroke = useHeat && stats ? stats.strokeHex : o.wmsCode ? '#475569' : '#94a3b8';

      ctx.fillStyle = cardFill;
      fillRoundRect(ctx, -w / 2, -d / 2, w, d, 0.06);
      ctx.strokeStyle = cardStroke;
      ctx.lineWidth = px(1.8);
      strokeRoundRect(ctx, -w / 2, -d / 2, w, d, 0.06);

      if (showLabels) {
        const labelCode = o.wmsCode || o.tg || `#${o.id}`;
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        const effH = isRot90 ? w : d;
        const vert = !stats && effH > effW * 1.35 && labelCode.length > 4;

        if (vert) {
          drawBlueprintText(
            ctx,
            scale,
            labelCode,
            0,
            0,
            Math.min(0.17, effW * 0.34),
            effH * 0.86,
            {
              weight: 900,
              family: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: '#0f172a',
              outlinePx: 2.5,
              angleRad: -rotRad - Math.PI / 2,
            }
          );
        } else {
          const codeFont = Math.min(0.17, Math.max(0.09, effW * 0.2));
          const pctFont = Math.min(0.13, Math.max(0.08, effW * 0.14));
          const barW = Math.max(0.24, effW * 0.78);
          const barH = Math.max(0.05, Math.min(0.08, effH * 0.14));
          const fillRatio = stats ? Math.min(1, Math.max(0, stats.pct / 100)) : 0;

          ctx.save();
          ctx.rotate(-rotRad);
          drawBlueprintText(
            ctx,
            scale,
            labelCode,
            0,
            stats ? -effH * 0.19 : 0,
            codeFont,
            effW * 0.88,
            {
              weight: 900,
              family: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: '#0f172a',
              outlinePx: 2.5,
            }
          );
          if (stats) {
            drawBlueprintText(
              ctx,
              scale,
              stats.bucket === 'OVER' ? `${stats.curQty}/${stats.maxCap}` : `${stats.pct}%`,
              0,
              effH * 0.03,
              pctFont,
              effW * 0.88,
              {
                weight: 800,
                family: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fill: stats.bucket === 'OVER' ? '#be123c' : '#334155',
                outlinePx: 0,
              }
            );
            ctx.fillStyle = '#e2e8f0';
            fillRoundRect(ctx, -barW / 2, effH * 0.19, barW, barH, barH / 2);
            if (fillRatio > 0) {
              ctx.fillStyle = stats.barHex;
              fillRoundRect(ctx, -barW / 2, effH * 0.19, Math.max(barH, barW * fillRatio), barH, barH / 2);
            }
          }
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    // Zone or general furniture/office objects (table, chair, bench, laptop, printer, sewing, serger)
    const defCol = DEFAULT_COLOR_BY_TYPE[o.type] || '#94a3b8';
    const baseColor = isZone ? o.tc || o.c || '#3b82f6' : o.c || defCol;

    ctx.save();
    ctx.globalAlpha = isZone ? 0.14 : 0.62;
    ctx.fillStyle = baseColor;
    fillRoundRect(ctx, -w / 2, -d / 2, w, d, isZone ? 0.09 : 0.04);
    ctx.restore();

    ctx.save();
    if (isZone) ctx.setLineDash([0.14, 0.08]);
    ctx.strokeStyle = isZone ? o.tc || o.c || '#3b82f6' : '#475569';
    ctx.lineWidth = px(isZone ? 1.8 : 1.4);
    strokeRoundRect(ctx, -w / 2, -d / 2, w, d, isZone ? 0.09 : 0.04);
    ctx.restore();

    // Clean minimalist CAD silhouette details for chair/laptop/printer
    if (o.type === 'chair') {
      ctx.fillStyle = '#1e293b';
      fillRoundRect(ctx, -w * 0.38, d * 0.24, w * 0.76, Math.max(0.06, d * 0.18), 0.03);
    } else if (o.type === 'laptop') {
      ctx.fillStyle = '#334155';
      fillRoundRect(ctx, -w * 0.36, -d * 0.32, w * 0.72, d * 0.24, 0.015);
    } else if (o.type === 'printer') {
      ctx.fillStyle = '#ffffff';
      fillRoundRect(ctx, -w * 0.3, d * 0.18, w * 0.6, d * 0.22, 0.015);
    }

    const isElevatedAccessory = Number(o.y || 0) > 0.15;
    if (showLabels && !SILENT_ACCESSORY_TYPES.has(o.type) && !isElevatedAccessory) {
      const lbl = o.wmsCode || o.tg || o.n || TYPE_SHORT_LABEL[o.type] || '';
      if (lbl) {
        const isRot90 = Math.abs((Number(o.rot) || 0) % 180) === 90;
        const effW = isRot90 ? d : w;
        const effH = isRot90 ? w : d;
        const vert = !isZone && effH > effW * 1.35 && lbl.length > 4;
        const availSpan = isZone ? effW * 0.92 : (vert ? effH : effW) * 0.88;
        const fSz = isZone ? 0.22 : Math.max(0.1, Math.min(0.16, (vert ? effW : effH) * 0.36));
        drawBlueprintText(ctx, scale, lbl, 0, 0, fSz, availSpan, {
          fill: '#1e293b',
          outline: 'rgba(255,255,255,0.92)',
          outlinePx: 3,
          angleRad: vert ? -rotRad - Math.PI / 2 : -rotRad,
        });
      }
    }

    ctx.restore();
  };

  for (const o of zones) drawObj(o);
  for (const o of archBase) drawObj(o);
  for (const o of archTop) drawObj(o);
  for (const o of furniture) drawObj(o);
  for (const o of storage) drawObj(o);

  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar 3D hasil render.'));
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rect: { x: number; y: number; width: number; height: number }
) {
  if (!img.width || !img.height) return;
  const imgRatio = img.width / img.height;
  const boxRatio = rect.width / rect.height;
  let drawW = rect.width;
  let drawH = rect.height;
  if (imgRatio < boxRatio) {
    drawH = drawW / imgRatio;
  } else {
    drawW = drawH * imgRatio;
  }
  const dx = rect.x + (rect.width - drawW) / 2;
  const dy = rect.y + (rect.height - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

export function getSlotPixelSizeForMode(
  resolution: ExportResolutionKey,
  slot: 'FULL_3D' | 'HALF_3D' | 'WHOLE_HALF' | 'QUAD_3D' | 'GALLERY_HERO' | 'GALLERY_SIDE',
  includeHeaderFooter = true
): { width: number; height: number } {
  const { width, height } = RESOLUTION_MAP[resolution];
  const s = width / 1920;
  const pad = Math.round(18 * s);
  const headerH = includeHeaderFooter ? Math.round(82 * s) : 0;
  const footerH = includeHeaderFooter ? Math.round(48 * s) : 0;
  const gap = Math.round(14 * s);
  const stageW = width - pad * 2;
  const stageH = height - pad * 2 - (headerH > 0 ? headerH + gap : 0) - (footerH > 0 ? footerH + gap : 0);

  let rawW = stageW - Math.round(8 * s);
  let rawH = stageH - Math.round(8 * s);
  if (slot === 'HALF_3D') {
    rawW = Math.round(stageW * 0.54 - gap / 2) - Math.round(8 * s);
  } else if (slot === 'WHOLE_HALF') {
    rawW = Math.round((stageW - gap) / 2) - Math.round(8 * s);
  } else if (slot === 'QUAD_3D') {
    const innerGap = Math.round(12 * s);
    rawW = Math.round((stageW - innerGap) / 2) - Math.round(8 * s);
    rawH = Math.round((stageH - innerGap) / 2) - Math.round(8 * s);
  } else if (slot === 'GALLERY_HERO') {
    const innerGap = Math.round(12 * s);
    rawW = Math.round(stageW * 0.58 - innerGap / 2) - Math.round(8 * s);
  } else if (slot === 'GALLERY_SIDE') {
    const innerGap = Math.round(12 * s);
    rawW = Math.round(stageW * 0.42 - innerGap / 2) - Math.round(8 * s);
    rawH = Math.round((stageH - innerGap) / 2) - Math.round(8 * s);
  }

  // Ensure crisp resolution matching exact full-bleed panel aspect ratio
  const minTargetW = resolution === 'QHD' ? 1600 : 1280;
  const boost = rawW < minTargetW ? minTargetW / rawW : 1;
  return {
    width: Math.max(640, Math.round((rawW * boost) / 2) * 2),
    height: Math.max(360, Math.round((rawH * boost) / 2) * 2),
  };
}

export interface ComposeHdExportOptions {
  kind: 'BOARD_2D_3X3D' | 'GALLERY_3X3D' | 'WHOLE_DUAL_3D' | 'COMBINED' | '2D' | '3D';
  resolution: ExportResolutionKey;
  buildingName: string;
  floorLabel: string;
  floorSpec?: WarehouseFloorSpec;
  floorObjs: WarehouseObjItem[];
  rackSlotsMap: Record<string, RackSlotSummary>;
  heatmapActive: boolean;
  showLabels2D: boolean;
  image3DDataUrl?: string;
  shots3DByAngle?: Partial<Record<Export3DAngleKey, string>>;
  custom3DBadgeTitle?: string;
  studioMode?: boolean;
  includeHeaderFooter: boolean;
  isAllFloors?: boolean;
  totalFloorsCount?: number;
}

/**
 * Generates a crisp 1920x1080 (Full HD) or 2560x1440 (2K QHD) architectural sheet for sharing.
 */
export async function composeHdExportSheet(opts: ComposeHdExportOptions): Promise<string> {
  const { width, height } = RESOLUTION_MAP[opts.resolution];
  const s = width / 1920; // Scale relative to 1080p baseline
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pembuatan kanvas gambar.');
  }

  const isStudio = opts.studioMode !== false;

  // Clean architectural studio backdrop
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(18 * s);
  const headerH = opts.includeHeaderFooter ? Math.round(82 * s) : 0;
  const footerH = opts.includeHeaderFooter ? Math.round(48 * s) : 0;
  const gap = Math.round(14 * s);

  // Compute floor stats summary from mapped racks
  let totalRacks = 0;
  let totalZones = 0;
  let totalCurQty = 0;
  let totalMaxCap = 0;
  for (const o of opts.floorObjs) {
    if (o.type === 'zone') totalZones++;
    else if (STORAGE_TYPES.has(o.type)) {
      totalRacks++;
      const st = computeFloorObjStats(o, opts.rackSlotsMap);
      if (st) {
        totalCurQty += st.curQty;
        totalMaxCap += st.maxCap;
      }
    }
  }
  const occPct = totalMaxCap > 0 ? Math.round((totalCurQty / totalMaxCap) * 100) : 0;

  if (opts.includeHeaderFooter) {
    ctx.fillStyle = '#ffffff';
    fillRoundRect(ctx, pad, pad, width - pad * 2, headerH, 16 * s);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1.5, 1.5 * s);
    strokeRoundRect(ctx, pad, pad, width - pad * 2, headerH, 16 * s);

    ctx.fillStyle = '#4f46e5';
    fillRoundRect(ctx, pad + 16 * s, pad + 14 * s, 7 * s, headerH - 28 * s, 3.5 * s);

    const maxLeftW = Math.round((width - pad * 2) * 0.64);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 ${Math.round(25 * s)}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.fillText(
      `${opts.buildingName} — ${opts.floorLabel}`,
      pad + 36 * s,
      pad + headerH * 0.36,
      maxLeftW
    );

    const specText = opts.isAllFloors
      ? `Tampak Keseluruhan Gedung · ${opts.totalFloorsCount || 1} Lantai`
      : opts.floorSpec
      ? `Dimensi ${opts.floorSpec.L}m × ${opts.floorSpec.W}m (Tinggi ${opts.floorSpec.H}m · Luas ${(
          opts.floorSpec.L * opts.floorSpec.W
        ).toFixed(0)} m²)`
      : opts.floorLabel;
    const modeTitle =
      opts.kind === 'BOARD_2D_3X3D'
        ? 'Presentasi Denah 2D + 3 Sudut 3D'
        : opts.kind === 'GALLERY_3X3D'
        ? 'Kolase 3 Sudut Visual 3D'
        : opts.kind === 'WHOLE_DUAL_3D'
        ? 'Visual 3D Keseluruhan Gedung (Depan & Belakang)'
        : opts.kind === 'COMBINED'
        ? 'Denah 2D + Visual 3D'
        : opts.kind === '2D'
        ? 'Denah Blueprint 2D'
        : opts.custom3DBadgeTitle || 'Visualisasi 3D Studio';

    ctx.fillStyle = '#475569';
    ctx.font = `600 ${Math.round(14.5 * s)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`${specText}   ·   ${modeTitle}`, pad + 36 * s, pad + headerH * 0.72, maxLeftW);

    const nowStr = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 ${Math.round(13 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(`Diambil: ${nowStr}`, width - pad - 20 * s, pad + headerH * 0.72);

    const occLabel =
      totalMaxCap > 0
        ? `Okupansi: ${totalCurQty.toLocaleString('id-ID')} / ${totalMaxCap.toLocaleString('id-ID')} pcs (${occPct}%)`
        : `${totalRacks} Rak · ${opts.floorObjs.length} Aset`;
    ctx.fillStyle = totalMaxCap > 0 && occPct >= 100 ? '#be123c' : '#4338ca';
    ctx.font = `800 ${Math.round(17 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(occLabel, width - pad - 20 * s, pad + headerH * 0.35);
  }

  const stageTop = pad + (headerH > 0 ? headerH + gap : 0);
  const stageBottom = height - pad - (footerH > 0 ? footerH + gap : 0);
  const stageH = Math.max(200, stageBottom - stageTop);
  const stageW = width - pad * 2;

  const drawOverlayBadge = (
    x: number,
    y: number,
    maxW: number,
    badgeTitle: string,
    darkPill = false,
    compact = false
  ) => {
    const padX = Math.round((compact ? 10 : 12) * s);
    const padTop = Math.round((compact ? 10 : 12) * s);
    const badgeH = Math.round((compact ? 26 : 30) * s);
    ctx.save();
    ctx.font = `800 ${Math.round((compact ? 11.5 : 12.5) * s)}px system-ui, -apple-system, sans-serif`;
    const badgeW = Math.min(maxW - padX * 2, Math.round(ctx.measureText(badgeTitle).width + 22 * s));
    ctx.fillStyle = darkPill ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.9)';
    fillRoundRect(ctx, x + padX, y + padTop, badgeW, badgeH, 8 * s);
    ctx.strokeStyle = darkPill ? '#475569' : '#cbd5e1';
    ctx.lineWidth = Math.max(1, s);
    strokeRoundRect(ctx, x + padX, y + padTop, badgeW, badgeH, 8 * s);
    ctx.fillStyle = darkPill ? '#f8fafc' : '#1e293b';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTitle, x + padX + 11 * s, y + padTop + badgeH / 2);
    ctx.restore();
  };

  const drawPanelFrame = (
    x: number,
    y: number,
    w: number,
    h: number,
    badgeTitle: string,
    is3DPanel = false,
    compact = false
  ) => {
    const bgHex = is3DPanel ? (isStudio ? '#f1f5f9' : '#0f172a') : '#ffffff';
    ctx.fillStyle = bgHex;
    fillRoundRect(ctx, x, y, w, h, (compact ? 14 : 18) * s);
    ctx.strokeStyle = is3DPanel && !isStudio ? '#334155' : '#cbd5e1';
    ctx.lineWidth = Math.max(1.5, 1.5 * s);
    strokeRoundRect(ctx, x, y, w, h, (compact ? 14 : 18) * s);

    if (is3DPanel) {
      const m = Math.round(4 * s);
      return {
        x: x + m,
        y: y + m,
        width: w - m * 2,
        height: h - m * 2,
        outerX: x,
        outerY: y,
        outerW: w,
        badgeTitle,
      };
    }

    const padX = Math.round((compact ? 10 : 14) * s);
    const topBand = Math.round((compact ? 38 : 44) * s);
    drawOverlayBadge(x, y, w, badgeTitle, false, compact);
    return {
      x: x + padX,
      y: y + topBand,
      width: w - padX * 2,
      height: h - topBand - Math.round((compact ? 8 : 12) * s),
      outerX: x,
      outerY: y,
      outerW: w,
      badgeTitle,
    };
  };

  const render3DSlot = async (
    panel: { x: number; y: number; width: number; height: number; outerX: number; outerY: number; outerW: number; badgeTitle: string },
    dataUrl: string,
    compact = false
  ) => {
    const img = await loadImage(dataUrl);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath();
    ctx.roundRect(panel.x, panel.y, panel.width, panel.height, (compact ? 11 : 14) * s);
    ctx.clip();
    drawCoverImage(ctx, img, panel);
    ctx.restore();
    drawOverlayBadge(panel.outerX, panel.outerY, panel.outerW, panel.badgeTitle, !isStudio, compact);
  };

  if (opts.kind === 'BOARD_2D_3X3D' && opts.floorSpec) {
    const innerGap = Math.round(12 * s);
    const cellW = Math.round((stageW - innerGap) / 2);
    const cellH = Math.round((stageH - innerGap) / 2);
    const x2 = pad + cellW + innerGap;
    const y2 = stageTop + cellH + innerGap;

    const r2D = drawPanelFrame(pad, stageTop, cellW, cellH, 'DENAH 2D · TAMPAK ATAS', false, true);
    renderFloor2DToCanvas(
      ctx,
      r2D,
      opts.floorSpec,
      opts.floorObjs,
      opts.rackSlotsMap,
      opts.heatmapActive,
      opts.showLabels2D
    );

    const shots = opts.shots3DByAngle || {};
    if (shots.iso_front) {
      const r1 = drawPanelFrame(x2, stageTop, cellW, cellH, '3D · SUDUT 1 (ISOMETRIK DEPAN)', true, true);
      await render3DSlot(r1, shots.iso_front, true);
    }
    if (shots.iso_back) {
      const r2 = drawPanelFrame(pad, y2, cellW, cellH, '3D · SUDUT 2 (ISOMETRIK BELAKANG)', true, true);
      await render3DSlot(r2, shots.iso_back, true);
    }
    if (shots.interior) {
      const r3 = drawPanelFrame(x2, y2, cellW, cellH, '3D · SUDUT 3 (PERSPEKTIF INTERIOR)', true, true);
      await render3DSlot(r3, shots.interior, true);
    }
  } else if (opts.kind === 'GALLERY_3X3D') {
    const innerGap = Math.round(12 * s);
    const heroW = Math.round(stageW * 0.58 - innerGap / 2);
    const sideX = pad + heroW + innerGap;
    const sideW = stageW - heroW - innerGap;
    const sideH = Math.round((stageH - innerGap) / 2);
    const shots = opts.shots3DByAngle || {};

    if (shots.iso_front) {
      const rHero = drawPanelFrame(pad, stageTop, heroW, stageH, 'SUDUT 1 · ISOMETRIK DEPAN', true, false);
      await render3DSlot(rHero, shots.iso_front, false);
    }
    if (shots.iso_back) {
      const rTop = drawPanelFrame(sideX, stageTop, sideW, sideH, 'SUDUT 2 · ISOMETRIK BELAKANG', true, true);
      await render3DSlot(rTop, shots.iso_back, true);
    }
    if (shots.interior) {
      const rBot = drawPanelFrame(
        sideX,
        stageTop + sideH + innerGap,
        sideW,
        sideH,
        'SUDUT 3 · PERSPEKTIF INTERIOR',
        true,
        true
      );
      await render3DSlot(rBot, shots.interior, true);
    }
  } else if (opts.kind === 'WHOLE_DUAL_3D') {
    const halfW = Math.round((stageW - gap) / 2);
    const rightX = pad + halfW + gap;
    const shots = opts.shots3DByAngle || {};
    if (shots.iso_front) {
      const pL = drawPanelFrame(pad, stageTop, halfW, stageH, 'TAMPAK DEPAN · KESELURUHAN GEDUNG', true, false);
      await render3DSlot(pL, shots.iso_front, false);
    }
    if (shots.iso_back) {
      const pR = drawPanelFrame(rightX, stageTop, stageW - halfW - gap, stageH, 'TAMPAK BELAKANG · KESELURUHAN GEDUNG', true, false);
      await render3DSlot(pR, shots.iso_back, false);
    }
  } else if (opts.kind === 'COMBINED' && opts.floorSpec && opts.image3DDataUrl) {
    const leftW = Math.round(stageW * 0.46 - gap / 2);
    const rightX = pad + leftW + gap;
    const rightW = stageW - leftW - gap;

    const inner2D = drawPanelFrame(pad, stageTop, leftW, stageH, 'DENAH 2D · TAMPAK ATAS', false);
    renderFloor2DToCanvas(
      ctx,
      inner2D,
      opts.floorSpec,
      opts.floorObjs,
      opts.rackSlotsMap,
      opts.heatmapActive,
      opts.showLabels2D
    );

    const inner3D = drawPanelFrame(
      rightX,
      stageTop,
      rightW,
      stageH,
      opts.custom3DBadgeTitle || 'VISUAL 3D · PERSPEKTIF',
      true
    );
    await render3DSlot(inner3D, opts.image3DDataUrl);
  } else if (opts.kind === '2D' && opts.floorSpec) {
    const inner2D = drawPanelFrame(pad, stageTop, stageW, stageH, 'DENAH 2D · TAMPAK ATAS', false);
    renderFloor2DToCanvas(
      ctx,
      inner2D,
      opts.floorSpec,
      opts.floorObjs,
      opts.rackSlotsMap,
      opts.heatmapActive,
      opts.showLabels2D
    );
  } else if (opts.kind === '3D' && opts.image3DDataUrl) {
    const badge =
      opts.custom3DBadgeTitle ||
      (opts.isAllFloors ? 'VISUAL 3D · TAMPAK KESELURUHAN GEDUNG' : 'VISUAL 3D · PERSPEKTIF');
    const inner3D = drawPanelFrame(pad, stageTop, stageW, stageH, badge, true);
    await render3DSlot(inner3D, opts.image3DDataUrl);
  }

  if (opts.includeHeaderFooter) {
    const footY = height - pad - footerH;
    ctx.fillStyle = '#ffffff';
    fillRoundRect(ctx, pad, footY, width - pad * 2, footerH, 14 * s);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1.5, 1.5 * s);
    strokeRoundRect(ctx, pad, footY, width - pad * 2, footerH, 14 * s);

    const legendItems = [
      { label: 'Over (≥100%)', color: '#ef4444' },
      { label: 'Hampir Penuh (80–99%)', color: '#f59e0b' },
      { label: 'Normal (<80%)', color: '#10b981' },
      { label: 'Kosong (<10%)', color: '#94a3b8' },
    ];
    let lx = pad + 22 * s;
    const ly = footY + footerH / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 ${Math.round(13.5 * s)}px system-ui, -apple-system, sans-serif`;

    for (const item of legendItems) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 6.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillText(item.label, lx + 14 * s, ly);
      lx += ctx.measureText(item.label).width + 38 * s;
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${Math.round(13.5 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      `${totalRacks} Rak · ${totalZones} Zona · ${opts.floorObjs.length} Total Aset   |   Chocochips Warehouse WMS`,
      width - pad - 20 * s,
      ly
    );
  }

  return canvas.toDataURL('image/png');
}

export function sanitizeExportFileName(str: string): string {
  return String(str || 'gudang')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'gudang';
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const body = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binStr = atob(body);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function downloadSinglePng(dataUrl: string, fileName: string) {
  const blob = dataUrlToBlob(dataUrl);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  try {
    const blob = dataUrlToBlob(dataUrl);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export async function shareSingleImageNative(
  dataUrl: string,
  fileName: string,
  title: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const blob = dataUrlToBlob(dataUrl);
    const file = new File([blob], fileName, { type: 'image/png' });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({ files: [file], title });
    return true;
  } catch {
    return false;
  }
}

export async function downloadAssetsIndividually(assets: GeneratedFloorAsset[]) {
  for (let i = 0; i < assets.length; i++) {
    downloadSinglePng(assets[i].dataUrl, assets[i].fileName);
    if (i < assets.length - 1) {
      await new Promise((r) => setTimeout(r, 260));
    }
  }
}

export async function downloadAssetsAsZip(assets: GeneratedFloorAsset[], zipFileName: string) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const asset of assets) {
    const base64 = asset.dataUrl.split(',')[1] || '';
    zip.file(asset.fileName, base64, { base64: true });
  }
  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFileName.endsWith('.zip') ? zipFileName : `${zipFileName}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadAssetsAsPdf(assets: GeneratedFloorAsset[], pdfFileName: string) {
  const { jsPDF } = await import('jspdf');
  // 16:9 widescreen format (297mm x 167.0625mm) matching FHD & QHD aspect ratio cleanly
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [297, 167],
    compress: true,
  });
  assets.forEach((asset, idx) => {
    if (idx > 0) pdf.addPage([297, 167], 'landscape');
    pdf.addImage(asset.dataUrl, 'PNG', 0, 0, 297, 167, undefined, 'MEDIUM');
  });
  pdf.save(pdfFileName.endsWith('.pdf') ? pdfFileName : `${pdfFileName}.pdf`);
}
