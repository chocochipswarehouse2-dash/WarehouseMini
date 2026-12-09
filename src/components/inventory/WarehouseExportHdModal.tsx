import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ImageDown,
  Download,
  Copy,
  Share2,
  FileArchive,
  FileText,
  Layers,
  Check,
  Maximize2,
  Camera,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  RackSlotSummary,
  Warehouse3DLayoutState,
} from './Warehouse2DFloorplanEditor';
import {
  ANGLE_LABEL_MAP,
  Capture3DShotRequest,
  composeHdExportSheet,
  copyDataUrlToClipboard,
  downloadAssetsAsPdf,
  downloadAssetsAsZip,
  downloadAssetsIndividually,
  downloadSinglePng,
  Export3DAngleKey,
  ExportImageLayoutMode,
  ExportResolutionKey,
  GeneratedFloorAsset,
  getSlotPixelSizeForMode,
  RESOLUTION_MAP,
  sanitizeExportFileName,
  shareSingleImageNative,
} from '../../utils/warehouseExportRenderer';

export interface WarehouseExportHdModalProps {
  isOpen: boolean;
  onClose: () => void;
  buildingName: string;
  floorLabels: string[];
  layout: Warehouse3DLayoutState;
  rackSlotsMap: Record<string, RackSlotSummary>;
  defaultHeatmap: boolean;
  defaultShowTags: boolean;
  activeFloor: number | 'ALL';
  onCapture3DFloors: (req: {
    shots: Capture3DShotRequest[];
    studioMode: boolean;
    includeHeatmap: boolean;
    showTags: boolean;
    onProgress?: (done: number, total: number) => void;
  }) => Promise<Record<string, string>>;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const THREE_STUDIO_ANGLES: Export3DAngleKey[] = ['iso_front', 'iso_back', 'interior'];

const LAYOUT_MODE_OPTIONS: ReadonlyArray<{
  id: ExportImageLayoutMode;
  title: string;
  desc: string;
  badge?: string;
}> = [
  {
    id: 'BOARD_2D_3X3D',
    title: 'Presentasi 2D + 3 Sudut 3D',
    desc: 'Grid 2×2: Denah 2D + Isometrik Depan, Belakang & Perspektif Interior',
    badge: 'Rekomendasi Share',
  },
  {
    id: 'GALLERY_3X3D',
    title: 'Kolase 3 Sudut 3D Studio',
    desc: '1 lembar HD memotret ruangan dari 3 sudut berbeda per lantai',
  },
  {
    id: 'SEPARATE_2D_3X3D',
    title: 'Terpisah: 1 Denah 2D + 3 Foto 3D',
    desc: '4 file PNG HD penuh per lantai (nyaman untuk swipe di WhatsApp)',
  },
  {
    id: 'COMBINED_2D_1X3D',
    title: 'Kombinasi 2D + 1 Sudut 3D',
    desc: '1 lembar HD berdampingan Denah 2D & 1 sudut kamera pilihan',
  },
  {
    id: '2D_ONLY',
    title: 'Denah 2D Saja',
    desc: 'Blueprint Denah 2D HD lengkap dengan kode rak & okupansi',
  },
];

export const WarehouseExportHdModal: React.FC<WarehouseExportHdModalProps> = ({
  isOpen,
  onClose,
  buildingName,
  floorLabels,
  layout,
  rackSlotsMap,
  defaultHeatmap,
  activeFloor,
  onCapture3DFloors,
  onNotify,
}) => {
  const floors = layout.floors || [];
  const [layoutMode, setLayoutMode] = useState<ExportImageLayoutMode>('BOARD_2D_3X3D');
  const [resolution, setResolution] = useState<ExportResolutionKey>('QHD');
  const [singleAngle, setSingleAngle] = useState<Export3DAngleKey>('iso_front');
  const [studioMode, setStudioMode] = useState<boolean>(true);
  const [includeHeatmap, setIncludeHeatmap] = useState<boolean>(defaultHeatmap);
  const [include3DTags, setInclude3DTags] = useState<boolean>(false);
  const [includeHeaderFooter, setIncludeHeaderFooter] = useState<boolean>(true);
  const [selectedFloorIdxs, setSelectedFloorIdxs] = useState<number[]>(() =>
    floors.map((_, idx) => idx)
  );
  const [includeWholeBuilding3D, setIncludeWholeBuilding3D] = useState<boolean>(false);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [generatedAssets, setGeneratedAssets] = useState<GeneratedFloorAsset[]>([]);
  const [zoomedAsset, setZoomedAsset] = useState<GeneratedFloorAsset | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isPackingBatch, setIsPackingBatch] = useState<'ZIP' | 'PDF' | null>(null);

  const canNativeShare = useMemo(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    []
  );

  // Sync defaults when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setIncludeHeatmap(defaultHeatmap);
    setSelectedFloorIdxs((layout.floors || []).map((_, idx) => idx));
    setIncludeWholeBuilding3D(activeFloor === 'ALL');
    setGeneratedAssets([]);
    setZoomedAsset(null);
    setProgressText('');
  }, [isOpen, buildingName]);

  if (!isOpen) return null;

  const getFloorLabel = (idx: number) => floorLabels[idx] || `Lantai ${idx + 1}`;
  const needs3D = layoutMode !== '2D_ONLY';
  const sortedFloors = [...selectedFloorIdxs].sort((a, b) => a - b);

  const toggleFloor = (idx: number) => {
    setSelectedFloorIdxs((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleSelectAllFloors = () => setSelectedFloorIdxs(floors.map((_, idx) => idx));

  const handleSelectActiveFloor = () => {
    if (typeof activeFloor === 'number' && activeFloor >= 0 && activeFloor < floors.length) {
      setSelectedFloorIdxs([activeFloor]);
    } else if (floors.length > 0) {
      setSelectedFloorIdxs([0]);
    }
  };

  const filesPerFloor = layoutMode === 'SEPARATE_2D_3X3D' ? 4 : 1;
  const expectedCount =
    sortedFloors.length * filesPerFloor + (needs3D && includeWholeBuilding3D ? 1 : 0);

  const handleGenerate = async () => {
    if (sortedFloors.length === 0 && !(needs3D && includeWholeBuilding3D)) {
      onNotify?.('Pilih minimal 1 lantai untuk di-export.', 'warning');
      return;
    }

    setIsGenerating(true);
    setGeneratedAssets([]);
    try {
      const { width, height } = RESOLUTION_MAP[resolution];
      const safeBuilding = sanitizeExportFileName(buildingName);
      const objs = layout.objs || [];

      let capturedShots: Record<string, string> = {};
      if (needs3D) {
        const shots: Capture3DShotRequest[] = [];
        for (const flIdx of sortedFloors) {
          if (layoutMode === 'BOARD_2D_3X3D') {
            const sz = getSlotPixelSizeForMode(resolution, 'QUAD_3D', includeHeaderFooter);
            for (const ang of THREE_STUDIO_ANGLES) {
              shots.push({ key: `${flIdx}:${ang}`, floor: flIdx, angle: ang, width: sz.width, height: sz.height });
            }
          } else if (layoutMode === 'GALLERY_3X3D') {
            const heroSz = getSlotPixelSizeForMode(resolution, 'GALLERY_HERO', includeHeaderFooter);
            const sideSz = getSlotPixelSizeForMode(resolution, 'GALLERY_SIDE', includeHeaderFooter);
            shots.push({ key: `${flIdx}:iso_front`, floor: flIdx, angle: 'iso_front', width: heroSz.width, height: heroSz.height });
            shots.push({ key: `${flIdx}:iso_back`, floor: flIdx, angle: 'iso_back', width: sideSz.width, height: sideSz.height });
            shots.push({ key: `${flIdx}:interior`, floor: flIdx, angle: 'interior', width: sideSz.width, height: sideSz.height });
          } else if (layoutMode === 'SEPARATE_2D_3X3D') {
            const fullSz = getSlotPixelSizeForMode(resolution, 'FULL_3D', includeHeaderFooter);
            for (const ang of THREE_STUDIO_ANGLES) {
              shots.push({ key: `${flIdx}:${ang}`, floor: flIdx, angle: ang, width: fullSz.width, height: fullSz.height });
            }
          } else if (layoutMode === 'COMBINED_2D_1X3D') {
            const halfSz = getSlotPixelSizeForMode(resolution, 'HALF_3D', includeHeaderFooter);
            shots.push({ key: `${flIdx}:${singleAngle}`, floor: flIdx, angle: singleAngle, width: halfSz.width, height: halfSz.height });
          }
        }

        if (includeWholeBuilding3D) {
          const wholeSz = getSlotPixelSizeForMode(resolution, 'WHOLE_HALF', includeHeaderFooter);
          shots.push({
            key: 'ALL:iso_front',
            floor: 'ALL',
            angle: 'iso_front',
            width: wholeSz.width,
            height: wholeSz.height,
          });
          shots.push({
            key: 'ALL:iso_back',
            floor: 'ALL',
            angle: 'iso_back',
            width: wholeSz.width,
            height: wholeSz.height,
          });
        }

        if (shots.length > 0) {
          setProgressText(`Menyiapkan studio 3D (${shots.length} potret sudut)...`);
          capturedShots = await onCapture3DFloors({
            shots,
            studioMode,
            includeHeatmap,
            showTags: include3DTags,
            onProgress: (done, total) => {
              setProgressText(`Memotret sudut ruang 3D (${done}/${total})...`);
            },
          });
        }
      }

      const results: GeneratedFloorAsset[] = [];
      for (let i = 0; i < sortedFloors.length; i++) {
        const flIdx = sortedFloors[i];
        const flSpec = floors[flIdx];
        const flLabel = getFloorLabel(flIdx);
        const flObjs = objs.filter((o) => o.floor === flIdx);
        const safeFl = sanitizeExportFileName(`lt${flIdx + 1}-${flLabel}`);

        setProgressText(`Menyusun lembar HD ${flLabel} (${i + 1}/${sortedFloors.length})...`);

        if (layoutMode === 'BOARD_2D_3X3D') {
          const dataUrl = await composeHdExportSheet({
            kind: 'BOARD_2D_3X3D',
            resolution,
            buildingName,
            floorLabel: flLabel,
            floorSpec: flSpec,
            floorObjs: flObjs,
            rackSlotsMap,
            heatmapActive: includeHeatmap,
            showLabels2D: true,
            shots3DByAngle: {
              iso_front: capturedShots[`${flIdx}:iso_front`],
              iso_back: capturedShots[`${flIdx}:iso_back`],
              interior: capturedShots[`${flIdx}:interior`],
            },
            studioMode,
            includeHeaderFooter,
          });
          results.push({
            id: `board-${flIdx}`,
            fileName: `${safeBuilding}-${safeFl}-2d-3sudut3d.png`,
            title: `${flLabel} (2D + 3 Sudut 3D)`,
            subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
            floorIdx: flIdx,
            kind: 'BOARD_2D_3X3D',
            dataUrl,
            width,
            height,
          });
        } else if (layoutMode === 'GALLERY_3X3D') {
          const dataUrl = await composeHdExportSheet({
            kind: 'GALLERY_3X3D',
            resolution,
            buildingName,
            floorLabel: flLabel,
            floorSpec: flSpec,
            floorObjs: flObjs,
            rackSlotsMap,
            heatmapActive: includeHeatmap,
            showLabels2D: true,
            shots3DByAngle: {
              iso_front: capturedShots[`${flIdx}:iso_front`],
              iso_back: capturedShots[`${flIdx}:iso_back`],
              interior: capturedShots[`${flIdx}:interior`],
            },
            studioMode,
            includeHeaderFooter,
          });
          results.push({
            id: `gal-${flIdx}`,
            fileName: `${safeBuilding}-${safeFl}-3sudut-3d.png`,
            title: `${flLabel} — 3 Sudut 3D`,
            subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
            floorIdx: flIdx,
            kind: 'GALLERY_3X3D',
            dataUrl,
            width,
            height,
          });
        } else if (layoutMode === 'SEPARATE_2D_3X3D') {
          const url2D = await composeHdExportSheet({
            kind: '2D',
            resolution,
            buildingName,
            floorLabel: flLabel,
            floorSpec: flSpec,
            floorObjs: flObjs,
            rackSlotsMap,
            heatmapActive: includeHeatmap,
            showLabels2D: true,
            studioMode,
            includeHeaderFooter,
          });
          results.push({
            id: `2d-${flIdx}`,
            fileName: `${safeBuilding}-${safeFl}-1-denah-2d.png`,
            title: `${flLabel} — Denah 2D`,
            subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
            floorIdx: flIdx,
            kind: '2D',
            dataUrl: url2D,
            width,
            height,
          });

          for (let aIdx = 0; aIdx < THREE_STUDIO_ANGLES.length; aIdx++) {
            const ang = THREE_STUDIO_ANGLES[aIdx];
            const angSlug = ang === 'iso_front' ? '2-3d-depan' : ang === 'iso_back' ? '3-3d-belakang' : '4-3d-interior';
            const url3D = await composeHdExportSheet({
              kind: '3D',
              resolution,
              buildingName,
              floorLabel: flLabel,
              floorSpec: flSpec,
              floorObjs: flObjs,
              rackSlotsMap,
              heatmapActive: includeHeatmap,
              showLabels2D: true,
              image3DDataUrl: capturedShots[`${flIdx}:${ang}`],
              custom3DBadgeTitle: `VISUAL 3D · ${ANGLE_LABEL_MAP[ang].toUpperCase()}`,
              studioMode,
              includeHeaderFooter,
            });
            results.push({
              id: `3d-${flIdx}-${ang}`,
              fileName: `${safeBuilding}-${safeFl}-${angSlug}.png`,
              title: `${flLabel} — ${ANGLE_LABEL_MAP[ang]}`,
              subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
              floorIdx: flIdx,
              kind: '3D',
              dataUrl: url3D,
              width,
              height,
            });
          }
        } else if (layoutMode === 'COMBINED_2D_1X3D') {
          const dataUrl = await composeHdExportSheet({
            kind: 'COMBINED',
            resolution,
            buildingName,
            floorLabel: flLabel,
            floorSpec: flSpec,
            floorObjs: flObjs,
            rackSlotsMap,
            heatmapActive: includeHeatmap,
            showLabels2D: true,
            image3DDataUrl: capturedShots[`${flIdx}:${singleAngle}`],
            custom3DBadgeTitle: `VISUAL 3D · ${ANGLE_LABEL_MAP[singleAngle].toUpperCase()}`,
            studioMode,
            includeHeaderFooter,
          });
          results.push({
            id: `comb-${flIdx}`,
            fileName: `${safeBuilding}-${safeFl}-2d-3d.png`,
            title: `${flLabel} (2D + ${ANGLE_LABEL_MAP[singleAngle]})`,
            subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
            floorIdx: flIdx,
            kind: 'COMBINED',
            dataUrl,
            width,
            height,
          });
        } else if (layoutMode === '2D_ONLY') {
          const url2D = await composeHdExportSheet({
            kind: '2D',
            resolution,
            buildingName,
            floorLabel: flLabel,
            floorSpec: flSpec,
            floorObjs: flObjs,
            rackSlotsMap,
            heatmapActive: includeHeatmap,
            showLabels2D: true,
            studioMode,
            includeHeaderFooter,
          });
          results.push({
            id: `2d-${flIdx}`,
            fileName: `${safeBuilding}-${safeFl}-denah-2d.png`,
            title: `${flLabel} — Denah 2D`,
            subtitle: `${flSpec ? `${flSpec.L}×${flSpec.W}m` : ''} · ${width}×${height}`,
            floorIdx: flIdx,
            kind: '2D',
            dataUrl: url2D,
            width,
            height,
          });
        }
      }

      if (needs3D && includeWholeBuilding3D && capturedShots['ALL:iso_front']) {
        setProgressText('Menyusun Tampak Keseluruhan Gedung 3D...');
        const urlAll = await composeHdExportSheet({
          kind: 'WHOLE_DUAL_3D',
          resolution,
          buildingName,
          floorLabel: 'Tampak Keseluruhan Gedung',
          floorObjs: objs,
          rackSlotsMap,
          heatmapActive: includeHeatmap,
          showLabels2D: true,
          shots3DByAngle: {
            iso_front: capturedShots['ALL:iso_front'],
            iso_back: capturedShots['ALL:iso_back'] || capturedShots['ALL:iso_front'],
          },
          studioMode,
          includeHeaderFooter,
          isAllFloors: true,
          totalFloorsCount: floors.length,
        });
        results.push({
          id: '3d-ALL',
          fileName: `${safeBuilding}-keseluruhan-gedung-3d.png`,
          title: 'Keseluruhan Gedung — Visual 3D (Depan & Belakang)',
          subtitle: `${floors.length} Lantai · ${width}×${height}`,
          floorIdx: 'ALL',
          kind: 'WHOLE_DUAL_3D',
          dataUrl: urlAll,
          width,
          height,
        });
      }

      setGeneratedAssets(results);
      setProgressText('');
      onNotify?.(`${results.length} gambar HD studio berhasil dibuat dan siap dibagikan.`, 'success');
    } catch (err: any) {
      setProgressText('');
      onNotify?.(err?.message || 'Gagal merender gambar HD.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async (asset: GeneratedFloorAsset) => {
    const ok = await copyDataUrlToClipboard(asset.dataUrl);
    if (ok) {
      setCopiedId(asset.id);
      setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 2000);
      onNotify?.(`Gambar "${asset.title}" disalin ke clipboard. Langsung Ctrl+V di WhatsApp / Chat!`, 'success');
    } else {
      onNotify?.('Clipboard gambar tidak didukung browser ini. Gunakan tombol Unduh PNG.', 'warning');
    }
  };

  const handleNativeShare = async (asset: GeneratedFloorAsset) => {
    const ok = await shareSingleImageNative(
      asset.dataUrl,
      asset.fileName,
      `${buildingName} — ${asset.title}`
    );
    if (!ok) {
      onNotify?.('Menu Share langsung tidak tersedia di browser ini. Gunakan Unduh atau Salin Gambar.', 'info');
    }
  };

  const handleDownloadZip = async () => {
    if (generatedAssets.length === 0) return;
    setIsPackingBatch('ZIP');
    try {
      const zipName = `${sanitizeExportFileName(buildingName)}-denah-hd.zip`;
      await downloadAssetsAsZip(generatedAssets, zipName);
      onNotify?.(`Paket ZIP (${generatedAssets.length} gambar HD) berhasil diunduh.`, 'success');
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal membuat file ZIP.', 'error');
    } finally {
      setIsPackingBatch(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (generatedAssets.length === 0) return;
    setIsPackingBatch('PDF');
    try {
      const pdfName = `${sanitizeExportFileName(buildingName)}-denah-hd.pdf`;
      await downloadAssetsAsPdf(generatedAssets, pdfName);
      onNotify?.(`PDF Presentasi (${generatedAssets.length} halaman HD) berhasil diunduh.`, 'success');
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal membuat file PDF.', 'error');
    } finally {
      setIsPackingBatch(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Export Gambar HD Denah 2D & 3D"
    >
      <div className="bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <ImageDown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Export Studio HD per Lantai — {buildingName}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Potret ruang 3D studio dari 3 sudut berbeda (Depan, Belakang, Interior) + Denah Blueprint 2D
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
            aria-label="Tutup modal export"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Layout Mode & Studio Options */}
            <div className="lg:col-span-7 space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  1. Format Gambar per Lantai
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LAYOUT_MODE_OPTIONS.map((opt) => {
                    const active = layoutMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => setLayoutMode(opt.id)}
                        className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-500 ring-1 ring-indigo-500/30'
                            : 'bg-slate-50/70 dark:bg-[#0E1420] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {opt.title}
                          </span>
                          {opt.badge && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-600 text-white shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Studio Quality & Angle Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800">
                <label className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Resolusi Output
                  </span>
                  <select
                    disabled={isGenerating}
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as ExportResolutionKey)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white cursor-pointer"
                  >
                    <option value="QHD">{RESOLUTION_MAP.QHD.label}</option>
                    <option value="FHD">{RESOLUTION_MAP.FHD.label}</option>
                  </select>
                </label>

                {layoutMode === 'COMBINED_2D_1X3D' ? (
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Camera className="w-3 h-3 text-indigo-500" />
                      <span>Sudut Kamera 3D</span>
                    </span>
                    <select
                      disabled={isGenerating}
                      value={singleAngle}
                      onChange={(e) => setSingleAngle(e.target.value as Export3DAngleKey)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                    >
                      <option value="iso_front">{ANGLE_LABEL_MAP.iso_front}</option>
                      <option value="iso_back">{ANGLE_LABEL_MAP.iso_back}</option>
                      <option value="interior">{ANGLE_LABEL_MAP.interior}</option>
                      <option value="top">{ANGLE_LABEL_MAP.top}</option>
                      <option value="current">{ANGLE_LABEL_MAP.current}</option>
                    </select>
                  </label>
                ) : needs3D ? (
                  <div className="flex flex-col justify-center">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Camera className="w-3 h-3 text-indigo-500" />
                      <span>3 Sudut Otomatis per Lantai</span>
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Isometrik Depan + Belakang 180° + Interior Ruang
                    </span>
                  </div>
                ) : (
                  <div />
                )}

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isGenerating || !needs3D}
                    checked={studioMode}
                    onChange={(e) => setStudioMode(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Gaya Studio Arsitektur Bersih</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isGenerating}
                    checked={includeHeatmap}
                    onChange={(e) => setIncludeHeatmap(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Tampilkan Heatmap Kapasitas</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isGenerating || !needs3D}
                    checked={include3DTags}
                    onChange={(e) => setInclude3DTags(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Tag Melayang di 3D (2D selalu tampil)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isGenerating}
                    checked={includeHeaderFooter}
                    onChange={(e) => setIncludeHeaderFooter(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Sertakan Judul, Tanggal &amp; Legenda</span>
                </label>
              </div>
            </div>

            {/* Right: Floor Selection + Generate CTA */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0E1420] border border-slate-200 dark:border-slate-800">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-indigo-500" />
                    <span>2. Pilih Lantai ({sortedFloors.length}/{floors.length})</span>
                  </span>
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleSelectAllFloors}
                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer"
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleSelectActiveFloor}
                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer"
                    >
                      Lantai Aktif
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {floors.map((fl, idx) => {
                    const checked = selectedFloorIdxs.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => toggleFloor(idx)}
                        className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-white dark:bg-slate-900 border-indigo-400 dark:border-indigo-600 text-slate-900 dark:text-white'
                            : 'bg-slate-100/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="text-xs font-bold truncate">{getFloorLabel(idx)}</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {fl.L}×{fl.W}m
                        </span>
                      </button>
                    );
                  })}
                </div>

                {needs3D && floors.length > 1 && (
                  <label className="pt-1 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isGenerating}
                      checked={includeWholeBuilding3D}
                      onChange={(e) => setIncludeWholeBuilding3D(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>+ Tambahkan 1 gambar Tampak Keseluruhan Gedung (3D)</span>
                  </label>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Total file gambar dihasilkan:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {expectedCount} file PNG HD
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isGenerating || expectedCount === 0}
                  onClick={handleGenerate}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm transition-colors"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{progressText || 'Memproses Gambar HD...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {generatedAssets.length > 0 ? 'Render Ulang Gambar HD' : 'Generate Gambar HD'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Generated Preview & Share Results */}
          {generatedAssets.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Hasil Gambar HD Siap Share ({generatedAssets.length})
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klik pratinjau untuk memperbesar, atau gunakan <b>Salin</b> untuk langsung paste (Ctrl+V) ke WhatsApp Web.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {generatedAssets.length === 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadSinglePng(generatedAssets[0].dataUrl, generatedAssets[0].fileName)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh PNG HD</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(generatedAssets[0])}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-indigo-500" />
                        <span>{copiedId === generatedAssets[0].id ? 'Tersalin!' : 'Salin Gambar'}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(isPackingBatch)}
                        onClick={handleDownloadZip}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-2xs"
                      >
                        <FileArchive className="w-3.5 h-3.5" />
                        <span>{isPackingBatch === 'ZIP' ? 'Mengemas ZIP...' : 'Unduh Semua (.ZIP)'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(isPackingBatch)}
                        onClick={handleDownloadPdf}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        title="Gabungkan semua halaman menjadi 1 file PDF HD untuk dikirim ke WhatsApp"
                      >
                        <FileText className="w-3.5 h-3.5 text-indigo-500" />
                        <span>{isPackingBatch === 'PDF' ? 'Menyusun PDF...' : 'Unduh 1 PDF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadAssetsIndividually(generatedAssets)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-500" />
                        <span>Unduh Satu-satu</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {generatedAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1420] overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setZoomedAsset(asset)}
                      className="relative group aspect-video bg-slate-200 dark:bg-slate-900 overflow-hidden cursor-pointer"
                      title="Klik untuk memperbesar gambar HD"
                    >
                      <img
                        src={asset.dataUrl}
                        alt={asset.title}
                        className="w-full h-full object-contain"
                      />
                      <span className="absolute right-2 bottom-2 px-2 py-1 rounded-lg bg-slate-900/75 text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
                        <Maximize2 className="w-3 h-3" />
                        <span>Perbesar</span>
                      </span>
                    </button>

                    <div className="p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {asset.title}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {asset.subtitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadSinglePng(asset.dataUrl, asset.fileName)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
                          title="Unduh PNG HD"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(asset)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
                          title="Salin ke Clipboard"
                        >
                          {copiedId === asset.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {canNativeShare && (
                          <button
                            type="button"
                            onClick={() => handleNativeShare(asset)}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 cursor-pointer"
                            title="Bagikan langsung"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Thumbnail Inspector Overlay */}
      {zoomedAsset && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/90 p-4 sm:p-8 flex flex-col items-center justify-center gap-3"
          onClick={() => setZoomedAsset(null)}
        >
          <div
            className="w-full max-w-6xl flex items-center justify-between gap-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">{zoomedAsset.title}</div>
              <div className="text-xs font-mono text-slate-300">{zoomedAsset.fileName}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadSinglePng(zoomedAsset.dataUrl, zoomedAsset.fileName)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh PNG</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy(zoomedAsset)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedId === zoomedAsset.id ? 'Tersalin!' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomedAsset(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <img
            src={zoomedAsset.dataUrl}
            alt={zoomedAsset.title}
            className="max-w-full max-h-[82vh] rounded-xl shadow-2xl border border-slate-700 object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
