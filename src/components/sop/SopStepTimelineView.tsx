import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  RotateCcw,
  Sparkles,
  User,
  Wrench,
} from 'lucide-react';
import {
  SopWorkflowModule,
  computeSopSimOrder,
  ensureSopSteps,
  formatSopPics,
  getSopNodeTypeMeta,
  parseSopPics,
} from '../../data/defaultSopWorkflows';
import { SopNodeVisual } from './SopFieldIllustrations';

export interface SopStepTimelineViewProps {
  workflow: SopWorkflowModule;
  selectedNodeId: string | null;
  simActiveNodeId: string | null;
  canEdit: boolean;
  localChecks: Record<string, boolean>;
  highlightNodeIds?: Set<string> | null;
  onToggleCheck: (stepKey: string) => void;
  onResetChecks: () => void;
  onSelectNode: (nodeId: string, openInspector?: boolean) => void;
  onOpenQcGuide?: () => void;
}

export const SopStepTimelineView: React.FC<SopStepTimelineViewProps> = ({
  workflow,
  selectedNodeId,
  simActiveNodeId,
  canEdit,
  localChecks,
  highlightNodeIds = null,
  onToggleCheck,
  onResetChecks,
  onSelectNode,
  onOpenQcGuide,
}) => {
  const orderedNodes = useMemo(() => {
    const order = computeSopSimOrder(workflow);
    const map = new Map((workflow.nodes || []).map((n) => [n.id, n]));
    return order.map((id) => map.get(id)).filter((n): n is NonNullable<typeof n> => Boolean(n));
  }, [workflow]);

  const nodeTitleMap = useMemo(() => {
    const m = new Map<string, { code: string; title: string }>();
    for (const n of workflow.nodes || []) {
      m.set(n.id, { code: n.code, title: n.title });
    }
    return m;
  }, [workflow.nodes]);

  const { totalSteps, checkedCount } = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const n of orderedNodes) {
      const steps = ensureSopSteps(n);
      total += steps.length;
      steps.forEach((s, idx) => {
        const key = `${n.id}::${idx}`;
        if (localChecks[key]) done += 1;
      });
    }
    return { totalSteps: total, checkedCount: done };
  }, [orderedNodes, localChecks]);

  const pct = totalSteps > 0 ? Math.round((checkedCount / totalSteps) * 100) : 0;

  const jumpToNodeCard = (targetId: string) => {
    onSelectNode(targetId, false);
    const el = document.getElementById(`sop-timeline-node-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Progress Bar Ceklis Harian Lokal (0-Egress) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-[180px] flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 min-w-0 truncate">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate sm:hidden">Ceklis Harian (Lokal)</span>
              <span className="hidden sm:inline">Ceklis Kerja Harian (Lokal Perangkat)</span>
            </span>
            <span className="font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              {checkedCount}/{totalSteps} ({pct}%)
            </span>
          </div>
          <div className="h-1.5 sm:h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        {checkedCount > 0 && (
          <button
            type="button"
            onClick={onResetChecks}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {onOpenQcGuide && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-[200px] flex-1">
            <div className="text-xs font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Lampiran SOP Quality Control (QC)</span>
            </div>
            <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 mt-0.5">
              Poster 10 kategori busana, perawatan bahan khusus, matriks cacat AQL, &amp; aturan 4 keranjang sortir.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenQcGuide}
            className="h-9 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span>Buka Lampiran Visual</span>
          </button>
        </div>
      )}

      {/* Daftar Langkah Vertikal Ramah HP */}
      <div className="space-y-3">
        {orderedNodes.map((node, idx) => {
          const meta = getSopNodeTypeMeta(node.type);
          const steps = ensureSopSteps(node);
          const isSelected = node.id === selectedNodeId;
          const isSim = node.id === simActiveNodeId;
          const isHiddenByFilter = highlightNodeIds !== null && !highlightNodeIds.has(node.id);

          if (isHiddenByFilter) return null;

          return (
            <article
              key={node.id}
              id={`sop-timeline-node-${node.id}`}
              className={`rounded-2xl border bg-white dark:bg-slate-900 overflow-hidden transition ${
                isSim
                  ? 'sop-sim-active'
                  : isSelected
                  ? 'border-indigo-500 dark:border-indigo-400 shadow-sm'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className={`h-1 w-full ${meta.barClass}`} />

              {/* Header */}
              <div className="p-3 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-7 h-7 rounded-full bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900 font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap mb-0.5 text-[10px]">
                      <span className="font-mono font-bold text-slate-500 dark:text-slate-400">
                        {node.code}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {meta.label}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {node.title}
                    </h3>
                  </div>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onSelectNode(node.id, true)}
                    className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {/* Body */}
              <div className="p-3.5 sm:p-4 grid grid-cols-1 md:grid-cols-[210px_1fr] gap-4">
                {/* Visual & Meta */}
                <div className="space-y-2.5">
                  <div className="w-full h-32 rounded-xl bg-slate-900 border border-slate-800 p-2 flex items-center justify-center overflow-hidden">
                    <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
                  </div>
                  <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex items-start gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span><strong>PIC:</strong> {formatSopPics(parseSopPics(node.pic, node.pics)) || '-'}</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                      <span><strong>Zona:</strong> {node.zone || '-'}</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span><strong>SLA:</strong> {node.sla || '-'}</span>
                    </div>
                    {node.tools && node.tools.length > 0 && (
                      <div className="flex items-start gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{node.tools.join(', ')}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Prosedur & Ceklis */}
                <div className="space-y-3 min-w-0">
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {node.desc}
                  </p>

                  {steps.length > 0 && (
                    <div className="space-y-1.5">
                      {steps.map((s, sIdx) => {
                        const key = `${node.id}::${sIdx}`;
                        const done = Boolean(localChecks[key]);
                        return (
                          <label
                            key={s.id || key}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition cursor-pointer ${
                              done
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                                : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 hover:border-indigo-300 dark:hover:border-indigo-700'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition ${
                                done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {done && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => onToggleCheck(key)}
                              className="sr-only"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div
                                className={`text-xs leading-relaxed ${
                                  done
                                    ? 'line-through text-slate-500 dark:text-slate-400'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                <span className="font-mono font-bold text-slate-400 mr-1">{sIdx + 1}.</span>
                                {s.text}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {(parseSopPics(s.pic, s.pics).length > 0
                                  ? parseSopPics(s.pic, s.pics)
                                  : parseSopPics(node.pic, node.pics)
                                ).map((p) => (
                                  <span
                                    key={p}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60"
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

                  {node.risk && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="leading-relaxed">
                        <strong>Titik Risiko:</strong> {node.risk}
                      </div>
                    </div>
                  )}

                  {node.next && node.next.length > 0 ? (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Lanjut ke:
                      </span>
                      {node.next.map((c, ci) => {
                        const target = nodeTitleMap.get(c.targetId);
                        if (!target) return null;
                        return (
                          <button
                            key={`${node.id}_next_${ci}`}
                            type="button"
                            onClick={() => jumpToNodeCard(c.targetId)}
                            className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 text-slate-700 dark:text-slate-200 hover:text-white border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                          >
                            {c.label && <span className="text-amber-700 dark:text-amber-300">{c.label}</span>}
                            <ArrowRight className="w-3 h-3" />
                            <span className="font-mono">{target.code}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      Akhir alur modul ini
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
