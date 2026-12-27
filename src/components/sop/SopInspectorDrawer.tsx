import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  Clock,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type { UserSession } from '../../types';
import {
  SOP_PIC_OPTIONS,
  SOP_ZONE_SUGGESTIONS,
  SopGuideStep,
  SopNodeType,
  SopWorkflowModule,
  SopWorkflowNode,
  ensureSopSteps,
  formatSopPics,
  getSopNodeTypeMeta,
  parseSopPics,
  syncSopStepsToNode,
} from '../../data/defaultSopWorkflows';
import { uploadSopStepPhotoToGdrive } from '../../services/sopWorkflowService';
import { MobileExpandingTabs, type ExpandingTabItem } from '../common/MobileExpandingTabs';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import {
  SOP_ANIMATION_OPTIONS,
  SOP_FASHION_ASSET_GALLERY,
  SopAnimatedSvg,
  SopNodeVisual,
} from './SopFieldIllustrations';
import { SopMultiPicPicker } from './SopMultiPicPicker';

export interface SopInspectorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  workflow: SopWorkflowModule;
  node: SopWorkflowNode | null;
  canEdit: boolean;
  localChecks: Record<string, boolean>;
  onToggleCheck: (stepKey: string) => void;
  onUpdateNode: (nodeId: string, updater: (prev: SopWorkflowNode) => SopWorkflowNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onJumpToNode: (nodeId: string) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

type InspTab = 'detail' | 'flow' | 'visual';

export const SopInspectorDrawer: React.FC<SopInspectorDrawerProps> = ({
  isOpen,
  onClose,
  session,
  workflow,
  node,
  canEdit,
  localChecks,
  onToggleCheck,
  onUpdateNode,
  onDeleteNode,
  onJumpToNode,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<InspTab>('detail');
  const [newConnTarget, setNewConnTarget] = useState<string>('');
  const [newConnLabel, setNewConnLabel] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inspTabs: ExpandingTabItem<InspTab>[] = useMemo(
    () => [
      { id: 'detail', label: 'Detail SOP', shortLabel: 'Detail', icon: Wrench },
      { id: 'flow', label: 'Risiko & Alur', shortLabel: 'Alur', icon: AlertTriangle },
      { id: 'visual', label: 'Animasi / Foto', shortLabel: 'Visual', icon: ImageIcon },
    ],
    []
  );

  const sopSteps = useMemo(() => ensureSopSteps(node), [node]);
  const otherNodes = useMemo(
    () => (workflow.nodes || []).filter((n) => n.id !== node?.id),
    [workflow.nodes, node?.id]
  );

  if (!isOpen) return null;

  const meta = node ? getSopNodeTypeMeta(node.type) : getSopNodeTypeMeta('process');

  const moveGuideStep = (fromIdx: number, toIdx: number) => {
    if (!node || fromIdx === toIdx || toIdx < 0 || toIdx >= sopSteps.length) return;
    const next = [...sopSteps];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onUpdateNode(node.id, (prev) => syncSopStepsToNode(prev, next));
  };

  const updateGuideStep = (idx: number, patch: Partial<SopGuideStep>) => {
    if (!node) return;
    const next = sopSteps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onUpdateNode(node.id, (prev) => syncSopStepsToNode(prev, next));
  };

  const addGuideStep = () => {
    if (!node) return;
    const inheritedPics = parseSopPics(node.pic, node.pics);
    const finalPics = inheritedPics.length > 0 ? inheritedPics : ['Admin WH'];
    const next: SopGuideStep[] = [
      ...sopSteps,
      {
        id: `sop_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        text: '',
        pic: formatSopPics(finalPics),
        pics: finalPics,
      },
    ];
    onUpdateNode(node.id, (prev) => syncSopStepsToNode(prev, next));
  };

  const deleteGuideStep = (idx: number) => {
    if (!node) return;
    const next = sopSteps.filter((_, i) => i !== idx);
    onUpdateNode(node.id, (prev) => syncSopStepsToNode(prev, next));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !node || !canEdit) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadSopStepPhotoToGdrive(file, workflow.docCode, node.code, session);
      onUpdateNode(node.id, (prev) => ({ ...prev, customImg: res.url }));
      onNotify('Foto langkah diunggah ke Google Drive', 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Gagal mengunggah foto ke Google Drive', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddConnection = () => {
    if (!node) return;
    const targetId = newConnTarget || otherNodes[0]?.id;
    if (!targetId) return;
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      next: [...(prev.next || []), { targetId, label: newConnLabel.trim() }],
    }));
    setNewConnLabel('');
    onNotify('Koneksi alur ditambahkan', 'success');
  };

  const handleDeleteConnection = (idx: number) => {
    if (!node) return;
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      next: (prev.next || []).filter((_, i) => i !== idx),
    }));
  };

  const nodeTitleMap = new Map((workflow.nodes || []).map((n) => [n.id, n]));

  return (
    <aside
      aria-label={canEdit ? 'Editor Detail SOP' : 'Detail Langkah SOP'}
      className="print:hidden fixed lg:static inset-0 lg:inset-auto z-[70] lg:z-20 w-full lg:w-[395px] xl:w-[425px] shrink-0 bg-white dark:bg-slate-900 lg:border-l border-slate-200 dark:border-slate-800 shadow-2xl lg:shadow-none flex flex-col min-h-0 lg:rounded-2xl lg:border overflow-hidden"
    >
      {/* Top Bar */}
      <div className="shrink-0 bg-slate-900 dark:bg-slate-950 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-800">
        <span className="text-[11px] font-extrabold tracking-wider uppercase text-amber-300">
          {canEdit ? 'Editor Detail SOP' : 'Detail Langkah (Mode Lihat)'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Tutup</span>
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {!node ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
          <p className="text-xs font-semibold">
            Pilih salah satu kartu langkah di Flowchart untuk melihat detail SOP.
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Compact Header */}
          <div className="shrink-0 bg-slate-800 dark:bg-slate-900 px-3.5 py-3 text-white border-b border-slate-700/80">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                  {node.code || 'STEP'}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/15 text-slate-100 shrink-0">
                  {meta.label}
                </span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onDeleteNode(node.id)}
                  className="text-[11px] px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-14 h-10 rounded-lg bg-slate-950 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-xs text-white line-clamp-2 leading-snug">
                  {node.title || 'Tanpa Judul'}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-[10px] text-slate-300">
                  <span className="truncate max-w-[165px]">PIC: {node.pic || '-'}</span>
                  <span>•</span>
                  <span className="text-amber-300 font-semibold">SLA: {node.sla || '-'}</span>
                </div>
              </div>
            </div>

            {node.zone && (
              <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[10px] text-sky-200 font-semibold max-w-full">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{node.zone}</span>
              </div>
            )}
          </div>

          {/* VIEW-ONLY CLEAN READER */}
          {!canEdit ? (
            <div className="flex-1 overflow-y-auto p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] space-y-4">
              <div className="w-full h-36 rounded-xl bg-slate-900 border border-slate-800 p-2 flex items-center justify-center overflow-hidden">
                <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Ringkasan Prosedur
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {node.desc}
                </p>
              </div>

              {node.tools && node.tools.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Alat &amp; Dokumen
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {node.tools.map((t, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Urutan Panduan SOP ({sopSteps.length})
                  </h4>
                  <span className="text-[10px] text-slate-400">Centang tersimpan lokal</span>
                </div>
                {sopSteps.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">Belum ada panduan tertulis.</p>
                ) : (
                  <div className="space-y-1.5">
                    {sopSteps.map((s, idx) => {
                      const key = `${node.id}::${idx}`;
                      const checked = Boolean(localChecks[key]);
                      return (
                        <label
                          key={s.id || key}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                            checked
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                              : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/70'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                              checked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleCheck(key)}
                            className="sr-only"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={`text-xs leading-relaxed ${
                                checked
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              <span className="font-mono font-bold text-slate-400 mr-1">{idx + 1}.</span>
                              {s.text}
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {(parseSopPics(s.pic, s.pics).length > 0
                                ? parseSopPics(s.pic, s.pics)
                                : parseSopPics(node.pic, node.pics)
                              ).map((p) => (
                                <span
                                  key={p}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60"
                                >
                                  <User className="w-2.5 h-2.5" />
                                  {p}
                                </span>
                              ))}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {node.risk && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-900 dark:text-rose-200 leading-relaxed flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <strong>Titik Risiko / Larangan:</strong> {node.risk}
                  </div>
                </div>
              )}

              {(node.next || []).length > 0 && (
                <div className="space-y-2 pt-1">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Lanjutan Alur
                  </h4>
                  <div className="space-y-1.5">
                    {(node.next || []).map((c, idx) => {
                      const target = nodeTitleMap.get(c.targetId);
                      if (!target) return null;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onJumpToNode(target.id)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border border-slate-200 dark:border-slate-700 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            {c.label && (
                              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                {c.label}
                              </div>
                            )}
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              <span className="font-mono mr-1.5">{target.code}</span>
                              {target.title}
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* WAREHOUSE EDITOR */
            <>
              <div className="shrink-0 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
                <MobileExpandingTabs<InspTab>
                  items={inspTabs}
                  activeId={activeTab}
                  onChange={(id) => setActiveTab(id)}
                  ariaLabel="Tab Editor SOP"
                  expandOnMobile={false}
                  fullWidth
                />
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 pb-[calc(6rem+env(safe-area-inset-bottom))] space-y-3.5">
                {activeTab === 'detail' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Judul Langkah Operasional
                      </label>
                      <input
                        type="text"
                        value={node.title}
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({ ...prev, title: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    {/* Editable & Sortable Guide List */}
                    <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            Urutan Panduan SOP
                          </span>
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-900 dark:text-amber-300 font-mono text-[10px] font-bold">
                            {sopSteps.length}
                          </span>
                        </div>
                        <span className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold shrink-0">
                          Geser atau panah
                        </span>
                      </div>

                      <div className="space-y-2">
                        {sopSteps.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 p-3 text-center text-[11px] text-slate-500">
                            Belum ada urutan panduan SOP.
                          </div>
                        ) : (
                          sopSteps.map((step, idx) => {
                            const stepPics = parseSopPics(step.pic, step.pics);
                            return (
                              <div
                                key={step.id || idx}
                                draggable
                                onDragStart={() => setDragFromIdx(idx)}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDragOverIdx(idx);
                                }}
                                onDragEnd={() => {
                                  setDragFromIdx(null);
                                  setDragOverIdx(null);
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  if (dragFromIdx !== null && dragFromIdx !== idx) {
                                    moveGuideStep(dragFromIdx, idx);
                                  }
                                  setDragFromIdx(null);
                                  setDragOverIdx(null);
                                }}
                                className={`rounded-xl border bg-white dark:bg-slate-900 shadow-2xs transition ${
                                  dragOverIdx === idx && dragFromIdx !== idx
                                    ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 rounded-t-xl">
                                  <div className="flex items-center gap-1 min-w-0 flex-1">
                                    <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab shrink-0" />
                                    <span className="w-5 h-5 rounded-full bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900 font-mono text-[10px] font-extrabold flex items-center justify-center shrink-0">
                                      {idx + 1}
                                    </span>
                                    <SopMultiPicPicker
                                      compact
                                      selectedPics={stepPics}
                                      onChange={(nextPics) =>
                                        updateGuideStep(idx, {
                                          pics: nextPics,
                                          pic: formatSopPics(nextPics),
                                        })
                                      }
                                      allOptions={SOP_PIC_OPTIONS}
                                      title={`PIC Urutan #${idx + 1}`}
                                      placeholder="Pilih PIC"
                                    />
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => moveGuideStep(idx, idx - 1)}
                                      className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === sopSteps.length - 1}
                                      onClick={() => moveGuideStep(idx, idx + 1)}
                                      className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteGuideStep(idx)}
                                      className="w-5 h-5 rounded flex items-center justify-center text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                                <div className="p-2">
                                  <textarea
                                    rows={2}
                                    value={step.text}
                                    placeholder={`Tulis panduan urutan ke-${idx + 1}...`}
                                    onChange={(e) => updateGuideStep(idx, { text: e.target.value })}
                                    className="w-full bg-transparent text-xs leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none rounded px-1"
                                  />
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={addGuideStep}
                        className="w-full py-2 px-3 rounded-xl border border-dashed border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-900 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Urutan Panduan</span>
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Ringkasan Prosedur Lapangan
                      </label>
                      <textarea
                        rows={3}
                        value={node.desc}
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({ ...prev, desc: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          PIC Utama Area (Bisa Lebih dari 1)
                        </label>
                        <SopMultiPicPicker
                          selectedPics={parseSopPics(node.pic, node.pics)}
                          onChange={(nextPics) =>
                            onUpdateNode(node.id, (prev) => ({
                              ...prev,
                              pics: nextPics,
                              pic: formatSopPics(nextPics),
                            }))
                          }
                          allOptions={SOP_PIC_OPTIONS}
                          title="PIC Utama Area"
                          placeholder="Pilih 1 atau lebih PIC..."
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Target SLA / Waktu
                        </label>
                        <input
                          type="text"
                          value={node.sla}
                          placeholder="Max 30 Menit"
                          onChange={(e) =>
                            onUpdateNode(node.id, (prev) => ({ ...prev, sla: e.target.value }))
                          }
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Zona Area Fisik
                      </label>
                      <input
                        type="text"
                        list="sop-zone-suggestions-list"
                        value={node.zone}
                        placeholder="Zona Karantina / Loading OUT"
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({ ...prev, zone: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20 text-xs font-semibold text-slate-800 dark:text-slate-100"
                      />
                      <datalist id="sop-zone-suggestions-list">
                        {SOP_ZONE_SUGGESTIONS.map((z) => (
                          <option key={z} value={z} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Alat / Dokumen / Sistem (pisahkan koma)
                      </label>
                      <input
                        type="text"
                        value={(node.tools || []).join(', ')}
                        placeholder="Scanner Barcode, Surat Jalan, DealPOS"
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({
                            ...prev,
                            tools: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 items-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Kode Langkah
                        </label>
                        <input
                          type="text"
                          value={node.code}
                          onChange={(e) =>
                            onUpdateNode(node.id, (prev) => ({ ...prev, code: e.target.value }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Tipe Langkah
                        </label>
                        <ResponsiveSelect
                          ariaLabel="Tipe Langkah"
                          title="Pilih Tipe Langkah"
                          value={node.type}
                          searchable={false}
                          onChange={(val) =>
                            onUpdateNode(node.id, (prev) => ({
                              ...prev,
                              type: val as SopNodeType,
                            }))
                          }
                          options={[
                            { value: 'start', label: 'Mulai (Trigger)' },
                            { value: 'process', label: 'Proses Lapangan' },
                            { value: 'qc', label: 'QC Gate / Verifikasi' },
                            { value: 'decision', label: 'Keputusan / Cabang' },
                            { value: 'system', label: 'Admin / DealPOS' },
                            { value: 'end', label: 'Selesai / Handover' },
                          ]}
                          className="w-full"
                        />
                      </div>
                    </div>
                  </>
                )}

                {activeTab === 'flow' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-rose-700 dark:text-rose-400 mb-1">
                        Titik Risiko / Larangan Lapangan
                      </label>
                      <textarea
                        rows={3}
                        value={node.risk}
                        placeholder="Tulis potensi kesalahan lapangan yang wajib dihindari..."
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({ ...prev, risk: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/40 dark:bg-rose-950/20 text-xs leading-relaxed text-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                      <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        Koneksi Alur Keluar
                      </div>
                      {(node.next || []).length === 0 ? (
                        <p className="text-[11px] text-slate-500 italic">
                          Belum ada panah keluar (langkah akhir).
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {(node.next || []).map((c, idx) => {
                            const target = nodeTitleMap.get(c.targetId);
                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                    → {target ? `${target.code} — ${target.title}` : c.targetId}
                                  </div>
                                  {c.label && (
                                    <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                                      Label: {c.label}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteConnection(idx)}
                                  className="px-1.5 py-1 rounded bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {otherNodes.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Tambah Panah ke Langkah Lain
                          </label>
                          <ResponsiveSelect
                            ariaLabel="Pilih Langkah Tujuan"
                            title="Pilih Langkah Tujuan"
                            searchPlaceholder="Cari kode atau judul langkah..."
                            value={newConnTarget || otherNodes[0]?.id || ''}
                            onChange={(val) => setNewConnTarget(val)}
                            options={otherNodes.map((n) => ({
                              value: n.id,
                              label: n.title,
                              shortLabel: `${n.code} — ${n.title}`,
                              code: n.code,
                            }))}
                            showCodeInTrigger
                            className="w-full"
                          />
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newConnLabel}
                              onChange={(e) => setNewConnLabel(e.target.value)}
                              placeholder="Label panah (mis: Lolos QC)"
                              className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={handleAddConnection}
                              className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white hover:bg-indigo-600 text-white dark:text-slate-900 text-xs font-bold shrink-0 cursor-pointer"
                            >
                              Hubungkan
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {activeTab === 'visual' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide mb-1.5">
                        Pratinjau Visual Aktif
                      </label>
                      <div className="w-full h-36 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden p-2">
                        <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-2">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Unggah Foto Gudang (Google Drive)
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => fileInputRef.current?.click()}
                          className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {uploadingPhoto ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                          <span>{uploadingPhoto ? 'Mengunggah...' : 'Pilih Foto'}</span>
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                        {node.customImg && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateNode(node.id, (prev) => ({ ...prev, customImg: '' }))
                            }
                            className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Foto otomatis dikompres dan disimpan di Google Drive, bukan di database.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                        Galeri Aset Fashion Wanita (Siap Pakai)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {SOP_FASHION_ASSET_GALLERY.map((asset) => {
                          const active = node.customImg === asset.url;
                          return (
                            <button
                              key={asset.id}
                              type="button"
                              onClick={() =>
                                onUpdateNode(node.id, (prev) => ({
                                  ...prev,
                                  customImg: asset.url,
                                }))
                              }
                              className={`rounded-xl border-2 p-1.5 text-left transition cursor-pointer ${
                                active
                                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400'
                              }`}
                            >
                              <div className="w-full h-14 rounded-lg bg-[#FAF7F2] overflow-hidden">
                                <img
                                  src={asset.url}
                                  alt={asset.label}
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="mt-1 text-[10px] font-bold text-slate-800 dark:text-slate-200 truncate text-center">
                                {asset.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                        Pilih Ilustrasi Animasi ({SOP_ANIMATION_OPTIONS.length} Preset)
                      </label>
                      {(
                        [
                          { id: 'qc_fashion', title: 'QC Fashion Wanita & Kerusakan' },
                          { id: 'fabric', title: 'Penanganan Bahan Fashion' },
                          { id: 'ops', title: 'Operasional Gudang' },
                        ] as const
                      ).map((group) => {
                        const opts = SOP_ANIMATION_OPTIONS.filter((o) => o.category === group.id);
                        return (
                          <div key={group.id} className="space-y-1.5">
                            <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                              {group.title}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {opts.map((opt) => {
                                const active = !node.customImg && node.anim === opt.key;
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() =>
                                      onUpdateNode(node.id, (prev) => ({
                                        ...prev,
                                        anim: opt.key,
                                        customImg: '',
                                      }))
                                    }
                                    className={`rounded-xl border-2 p-1.5 text-left transition cursor-pointer ${
                                      active
                                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400'
                                    }`}
                                  >
                                    <div className="w-full h-14 rounded-lg bg-slate-900 overflow-hidden p-1">
                                      <SopAnimatedSvg animKey={opt.key} />
                                    </div>
                                    <div className="mt-1 text-[10px] font-bold text-slate-800 dark:text-slate-200 truncate text-center">
                                      {opt.label}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
