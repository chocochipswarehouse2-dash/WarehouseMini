import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Maximize2,
  Shirt,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  QC_DEFECT_CATALOG,
  QC_FABRIC_HANDLING_GUIDES,
  QC_PASS_STICKER_RULES,
  QC_SORTING_BINS,
  QC_WOMEN_CATEGORIES,
  QC_WORKBENCH_TOOLS,
} from '../../data/qcFashionReferenceData';
import { MobileExpandingTabs, type ExpandingTabItem } from '../common/MobileExpandingTabs';
import { SopAnimatedSvg } from './SopFieldIllustrations';

type GuideTab = 'categories' | 'fabrics' | 'defects' | 'sorting';

export interface SopQcFashionGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeWorkflowId?: string;
  onOpenQcWorkflow?: () => void;
}

export const SopQcFashionGuideModal: React.FC<SopQcFashionGuideModalProps> = ({
  isOpen,
  onClose,
  activeWorkflowId,
  onOpenQcWorkflow,
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>('categories');
  const [lightboxImg, setLightboxImg] = useState<{ url: string; title: string } | null>(null);

  const tabs: ExpandingTabItem<GuideTab>[] = useMemo(
    () => [
      { id: 'categories', label: '10 Kategori Busana', shortLabel: 'Kategori', icon: Shirt },
      { id: 'fabrics', label: 'Penanganan Bahan', shortLabel: 'Bahan', icon: Sparkles },
      { id: 'defects', label: 'Contoh Kerusakan', shortLabel: 'Cacat', icon: AlertTriangle },
      { id: 'sorting', label: 'Stiker & Sortir', shortLabel: 'Sortir', icon: Tag },
    ],
    []
  );

  if (!isOpen) return null;

  const isOnQcSop = activeWorkflowId === 'wf-qc-fashion-wanita';

  return (
    <div className="print:hidden fixed inset-0 z-[115] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-[220px] flex-1">
            <h2 className="font-extrabold text-sm sm:text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>SOP Quality Control (QC)</span>
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-amber-200">
                SOP-QC-01
              </span>
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Standar 10 kategori busana, perawatan bahan khusus, klasifikasi cacat AQL, stiker QC PASS &amp; alur 4 keranjang sortir.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenQcWorkflow && !isOnQcSop && (
              <button
                type="button"
                onClick={() => {
                  onOpenQcWorkflow();
                  onClose();
                }}
                className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Buka Alur SOP-QC-01</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup SOP Quality Control (QC)"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <MobileExpandingTabs
            items={tabs}
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as GuideTab)}
            ariaLabel="Tab SOP Quality Control (QC)"
            expandOnMobile={false}
          />
          <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            Klik gambar poster untuk memperbesar
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/50 dark:bg-slate-950/40 space-y-4">
          {activeTab === 'categories' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxImg({
                    url: '/sop/fashion/qc-women-categories.jpg',
                    title: '10 Kategori Produk Fashion Wanita',
                  })
                }
                className="group relative w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#FAF7F2] overflow-hidden cursor-pointer block"
              >
                <img
                  src="/sop/fashion/qc-women-categories.jpg"
                  alt="10 Kategori Produk Fashion Wanita"
                  className="w-full max-h-[290px] object-contain mx-auto"
                />
                <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[10.5px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                  <Maximize2 className="w-3 h-3" />
                  Perbesar Poster
                </span>
              </button>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {QC_WOMEN_CATEGORIES.map((cat) => (
                  <div
                    key={cat.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-24 h-14 rounded-lg bg-slate-900 p-1 shrink-0 overflow-hidden">
                        <SopAnimatedSvg animKey={cat.animKey} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {cat.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {cat.examples}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1 text-[11.5px] text-slate-700 dark:text-slate-300">
                      <div className="font-bold text-slate-800 dark:text-slate-100 text-[11px] uppercase tracking-wide">
                        Titik Wajib Cek
                      </div>
                      <ul className="space-y-1">
                        {cat.checkpoints.map((cp, idx) => (
                          <li key={idx} className="flex items-start gap-1.5 leading-snug">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{cp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                      <strong>Cacat Sering Muncul:</strong> {cat.commonDefects.join(' • ')}
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">Lipat &amp; Kemas:</strong>{' '}
                      {cat.foldingAndPacking}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'fabrics' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxImg({
                    url: '/sop/fashion/qc-fabric-care.jpg',
                    title: 'Panduan Perawatan & Penanganan Bahan Fashion Wanita',
                  })
                }
                className="group relative w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#FAF7F2] overflow-hidden cursor-pointer block"
              >
                <img
                  src="/sop/fashion/qc-fabric-care.jpg"
                  alt="Panduan Perawatan Bahan Fashion Wanita"
                  className="w-full max-h-[300px] object-contain mx-auto"
                />
                <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[10.5px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                  <Maximize2 className="w-3 h-3" />
                  Perbesar Poster
                </span>
              </button>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {QC_FABRIC_HANDLING_GUIDES.map((fab) => (
                  <div
                    key={fab.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-28 h-16 rounded-lg bg-slate-900 p-1 shrink-0 overflow-hidden">
                        <SopAnimatedSvg animKey={fab.animKey} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${fab.badgeColor}`}>
                          {fab.fabricName}
                        </span>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                          {fab.examples}
                        </p>
                      </div>
                    </div>

                    <p className="text-[11.5px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {fab.characteristics}
                    </p>

                    <div className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                      <div className="font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wide text-[10.5px]">
                        Cara Cek Khusus
                      </div>
                      {fab.inspectionTips.map((tip, i) => (
                        <div key={i} className="flex items-start gap-1.5 leading-snug">
                          <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 p-2.5 space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                      <div className="font-extrabold uppercase tracking-wide text-[10px]">
                        Larangan Keras
                      </div>
                      {fab.strictDonts.map((d, i) => (
                        <div key={i} className="leading-snug">
                          • {d}
                        </div>
                      ))}
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">Simpan &amp; Steam:</strong>{' '}
                      {fab.storageAndSteam}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'defects' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxImg({
                    url: '/sop/fashion/qc-defect-examples.jpg',
                    title: 'Contoh Visual 4 Kerusakan Umum Pakaian Wanita',
                  })
                }
                className="group relative w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#FAF7F2] overflow-hidden cursor-pointer block"
              >
                <img
                  src="/sop/fashion/qc-defect-examples.jpg"
                  alt="Contoh Kerusakan Pakaian Wanita"
                  className="w-full max-h-[300px] object-contain mx-auto"
                />
                <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[10.5px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                  <Maximize2 className="w-3 h-3" />
                  Perbesar Poster
                </span>
              </button>

              {/* 3 Live Animated Defect Previews */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { key: 'qc-defect-stain', title: 'Noda Make-up / Luntur → CC', desc: 'Tandai panah biru & kirim ke jalur Cuci/Steam.' },
                  { key: 'qc-defect-seam', title: 'Jahitan / Resleting → PMK', desc: 'Tandai panah ungu & kirim ke jalur Permak/Jahit.' },
                  { key: 'qc-defect-fabric', title: 'Bolong / Belang Warna → DF', desc: 'Foto close-up & pisahkan di karantina Merah.' },
                ].map((anim) => (
                  <div
                    key={anim.key}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-2"
                  >
                    <div className="w-full h-24 rounded-xl bg-slate-900 p-1 overflow-hidden">
                      <SopAnimatedSvg animKey={anim.key} />
                    </div>
                    <div className="px-1">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {anim.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {anim.desc}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* AQL Classification Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 font-extrabold text-xs text-slate-900 dark:text-white">
                  Matriks Klasifikasi Cacat (Acuan Standar AQL Tekstil)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300 font-bold">
                      <tr>
                        <th className="py-2 px-3">Tingkatan</th>
                        <th className="py-2 px-3">Jenis Kerusakan</th>
                        <th className="py-2 px-3">Contoh Nyata</th>
                        <th className="py-2 px-3">Keputusan Sortir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {QC_DEFECT_CATALOG.map((item) => {
                        const sevBadge =
                          item.severity === 'CRITICAL'
                            ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
                            : item.severity === 'MAJOR'
                            ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800';
                        return (
                          <tr key={item.id}>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${sevBadge}`}>
                                {item.severity}
                              </span>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                                {item.aqlLabel}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top font-bold text-slate-900 dark:text-white min-w-[160px]">
                              {item.defectName}
                            </td>
                            <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-300 min-w-[200px]">
                              {item.examples}
                            </td>
                            <td className="py-2.5 px-3 align-top text-slate-800 dark:text-slate-100 font-semibold min-w-[170px]">
                              <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-1">
                                {item.binCode}
                              </span>
                              {item.actionLabel}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {activeTab === 'sorting' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightboxImg({
                    url: '/sop/fashion/qc-pass-sorting.jpg',
                    title: 'Meja QC, Stiker QC PASS & 4 Keranjang Sortir',
                  })
                }
                className="group relative w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#FAF7F2] overflow-hidden cursor-pointer block"
              >
                <img
                  src="/sop/fashion/qc-pass-sorting.jpg"
                  alt="Meja QC dan 4 Keranjang Sortir"
                  className="w-full max-h-[290px] object-contain mx-auto"
                />
                <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[10.5px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                  <Maximize2 className="w-3 h-3" />
                  Perbesar Poster
                </span>
              </button>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                  <div className="w-full h-28 rounded-xl bg-slate-900 p-1.5 overflow-hidden">
                    <SopAnimatedSvg animKey="qc-sticker-pass" />
                  </div>
                  <h3 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">
                    Aturan Benar Tempel Stiker QC PASS
                  </h3>
                  <ul className="space-y-1 text-[11.5px] text-slate-700 dark:text-slate-300">
                    {QC_PASS_STICKER_RULES.doList.map((txt, i) => (
                      <li key={i} className="flex items-start gap-1.5 leading-snug">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{txt}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 p-2.5 space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                    <div className="font-extrabold uppercase text-[10px]">Dilarang</div>
                    {QC_PASS_STICKER_RULES.dontList.map((txt, i) => (
                      <div key={i} className="leading-snug">
                        • {txt}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                  <div className="w-full h-28 rounded-xl bg-slate-900 p-1.5 overflow-hidden">
                    <SopAnimatedSvg animKey="qc-sorting-bins" />
                  </div>
                  <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wide">
                    Standar Kelengkapan Alat Meja QC
                  </h3>
                  <ul className="grid grid-cols-1 gap-1.5 text-[11.5px] text-slate-700 dark:text-slate-300">
                    {QC_WORKBENCH_TOOLS.map((tool, i) => (
                      <li key={i} className="flex items-start gap-2 leading-snug">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {i + 1}
                        </span>
                        <span>{tool}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {QC_SORTING_BINS.map((bin) => (
                  <div
                    key={bin.code}
                    className={`rounded-2xl border-2 p-3 space-y-2 ${bin.borderClass} ${bin.bgClass}`}
                  >
                    <div className={`text-xs font-extrabold ${bin.textClass}`}>{bin.label}</div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                      {bin.criteria}
                    </p>
                    <div className="text-[10.5px] text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                      <div>
                        <strong>Tanda:</strong> {bin.tagInstruction}
                      </div>
                      <div>
                        <strong>Lanjut:</strong> {bin.nextStep}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lightbox Zoom */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[125] bg-slate-950/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div className="w-full max-w-5xl flex items-center justify-between text-white mb-2">
            <span className="text-sm font-bold">{lightboxImg.title}</span>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={lightboxImg.url}
            alt={lightboxImg.title}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] rounded-xl shadow-2xl object-contain bg-[#FAF7F2]"
          />
        </div>
      )}
    </div>
  );
};
