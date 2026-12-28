import React from 'react';
import { CheckCircle2, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import {
  SopReadAckRecord,
  SopWorkflowModule,
  ensureSopSteps,
  formatSopPics,
  getSopNodeTypeMeta,
  parseSopPics,
} from '../../data/defaultSopWorkflows';
import { SopNodeVisual } from './SopFieldIllustrations';

export interface SopDocumentViewProps {
  workflow: SopWorkflowModule;
  myAckForCurrentVersion?: SopReadAckRecord | null;
  confirmingAck?: boolean;
  onConfirmRead?: () => void;
  onOpenQcGuide?: () => void;
  /** True when rendering inside hidden print-only area */
  printOnly?: boolean;
}

export const SopDocumentView: React.FC<SopDocumentViewProps> = ({
  workflow,
  myAckForCurrentVersion = null,
  confirmingAck = false,
  onConfirmRead,
  onOpenQcGuide,
  printOnly = false,
}) => {
  const nodes = workflow.nodes || [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div
      id={printOnly ? 'printable-sop-workflow-doc' : undefined}
      className={`${
        printOnly
          ? 'hidden print:block bg-white text-slate-900 p-0'
          : 'max-w-4xl mx-auto bg-white text-slate-900 rounded-2xl shadow-sm border border-slate-200 p-3.5 sm:p-8'
      } space-y-5 sm:space-y-6`}
    >
      {/* Header Kop SOP */}
      <div className="border-b-2 border-slate-900 pb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-[220px] flex-1">
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-amber-700">
            Standard Operating Procedure (SOP) — Lapangan Warehouse
          </div>
          <h1 className="font-extrabold text-xl sm:text-2xl text-slate-900 mt-1 leading-tight">
            {workflow.title}
          </h1>
          <p className="text-xs text-slate-600 mt-1.5 max-w-2xl leading-relaxed">
            {workflow.scope}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] space-y-1 min-w-[210px]">
          <div>
            <span className="text-slate-500">No. Dokumen:</span>{' '}
            <strong className="font-mono text-slate-900">{workflow.docCode}</strong>
          </div>
          <div>
            <span className="text-slate-500">Revisi:</span> <strong>{workflow.version}</strong>
          </div>
          <div>
            <span className="text-slate-500">Fase WMS:</span> <strong>{workflow.phase}</strong>
          </div>
          <div>
            <span className="text-slate-500">Owner:</span> <strong>{workflow.owner}</strong>
          </div>
          <div>
            <span className="text-slate-500">Berlaku:</span> <strong>{workflow.effectiveDate}</strong>
          </div>
        </div>
      </div>

      {!printOnly && onOpenQcGuide && (
        <div className="print:hidden rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-[200px] flex-1">
            <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Lampiran Visual &amp; Matriks AQL — SOP Quality Control (QC)</span>
            </div>
            <p className="text-[11px] text-amber-900/80 mt-0.5">
              10 kategori busana, penanganan bahan khusus, contoh kerusakan AQL, stiker QC PASS &amp; 4 keranjang sortir.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenQcGuide}
            className="h-9 px-3.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span>Buka Lampiran Visual</span>
          </button>
        </div>
      )}

      {/* Isi Langkah SOP */}
      <div className="space-y-4">
        {nodes.map((node, idx) => {
          const meta = getSopNodeTypeMeta(node.type);
          const steps = ensureSopSteps(node);
          const nextItems = (node.next || []).map((c) => ({
            label: c.label,
            target: nodeMap.get(c.targetId),
          }));

          return (
            <article
              key={node.id}
              className="rounded-2xl border border-slate-200 overflow-hidden bg-white"
              style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
            >
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-slate-900 text-amber-300 shrink-0">
                    {node.code}
                  </span>
                  <h3 className="font-bold text-sm text-slate-900">
                    {idx + 1}. {node.title}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                  <span className="px-2 py-0.5 rounded-full border border-slate-300 bg-white font-bold text-slate-700">
                    {meta.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-900 font-semibold">
                    Zona: {node.zone || '-'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                    SLA: {node.sla || '-'}
                  </span>
                </div>
              </div>

              <div className="p-4 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4">
                <div className="space-y-2">
                  <div className="w-full h-28 rounded-xl bg-slate-900 p-1.5 flex items-center justify-center overflow-hidden">
                    <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-1">
                    <div>
                      <strong>PIC Area:</strong> {formatSopPics(parseSopPics(node.pic, node.pics)) || '-'}
                    </div>
                    <div>
                      <strong>Alat/Dokumen:</strong> {(node.tools || []).join(', ') || '-'}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <p className="text-slate-700 leading-relaxed">{node.desc}</p>

                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full min-w-[300px] text-left border-collapse text-[11.5px] no-density">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="py-1.5 px-2 text-center w-8 sm:w-9">No</th>
                          <th className="py-1.5 px-2">Urutan Panduan Kerja Lapangan</th>
                          <th className="py-1.5 px-2 w-28 sm:w-44 print:w-44">PIC Kerja</th>
                        </tr>
                      </thead>
                      <tbody>
                        {steps.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="p-2 text-slate-400 italic">
                              Belum ada panduan tertulis.
                            </td>
                          </tr>
                        ) : (
                          steps.map((s, sIdx) => {
                            const sPics = parseSopPics(s.pic, s.pics);
                            const displayPics = sPics.length > 0 ? sPics : parseSopPics(node.pic, node.pics);
                            return (
                              <tr key={s.id || sIdx} className="border-t border-slate-200">
                                <td className="py-1.5 px-2 font-mono font-bold text-slate-700 text-center w-8 sm:w-9">
                                  {sIdx + 1}
                                </td>
                                <td className="py-1.5 px-2 text-slate-800">{s.text}</td>
                                <td className="py-1.5 px-2 font-semibold text-slate-900 bg-slate-50 w-28 sm:w-44 print:w-44">
                                  {displayPics.length > 1 ? (
                                    <div className="space-y-0.5 leading-snug">
                                      {displayPics.map((p) => (
                                        <div key={p}>• {p}</div>
                                      ))}
                                    </div>
                                  ) : (
                                    displayPics[0] || '-'
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {node.risk && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11.5px] text-rose-900">
                      <strong>Titik Risiko / Larangan:</strong> {node.risk}
                    </div>
                  )}

                  {nextItems.length > 0 ? (
                    <div className="text-[11px] text-slate-600">
                      <strong>Lanjutan Alur:</strong>
                      <div className="mt-0.5 space-y-0.5">
                        {nextItems.map((ni, ii) => (
                          <div key={ii}>
                            {ni.label ? <strong>{ni.label}</strong> : null} →{' '}
                            {ni.target ? `${ni.target.code} ${ni.target.title}` : '-'}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] font-bold text-emerald-700">
                      Akhir alur modul ini
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Konfirmasi Baca & Paham SOP (Hanya tampil di layar, tidak ikut cetak) */}
      {!printOnly && onConfirmRead && (
        <div className="print:hidden rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-[220px] flex-1">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                myAckForCurrentVersion
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              {myAckForCurrentVersion ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="text-xs">
              <div className="font-bold text-slate-900">
                {myAckForCurrentVersion
                  ? `Sudah Dikonfirmasi (${workflow.version})`
                  : `Konfirmasi Pemahaman SOP (${workflow.version})`}
              </div>
              <p className="text-slate-600 mt-0.5">
                {myAckForCurrentVersion
                  ? `Dikonfirmasi pada ${new Date(myAckForCurrentVersion.acknowledged_at).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}.`
                  : 'Klik tombol di samping sebagai tanda Anda sudah membaca dan memahami revisi terbaru SOP ini.'}
              </p>
            </div>
          </div>

          {!myAckForCurrentVersion && (
            <button
              type="button"
              onClick={onConfirmRead}
              disabled={confirmingAck}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {confirmingAck ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{confirmingAck ? 'Menyimpan...' : 'Saya Sudah Membaca & Paham'}</span>
            </button>
          )}
        </div>
      )}

      {/* Blok Tanda Tangan Cetak A4 */}
      <div
        className="pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 sm:gap-4 text-center text-xs"
        style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      >
        <div className="p-3 rounded-xl border border-slate-200">
          <div className="text-slate-500 font-semibold">Disusun Oleh</div>
          <div className="h-14" />
          <div className="font-bold text-slate-900 border-t border-slate-300 pt-1">
            Warehouse / Kepala Gudang
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200">
          <div className="text-slate-500 font-semibold">Diperiksa Oleh</div>
          <div className="h-14" />
          <div className="font-bold text-slate-900 border-t border-slate-300 pt-1">
            SPV MD / QA &amp; Ops
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200">
          <div className="text-slate-500 font-semibold">Disetujui Oleh</div>
          <div className="h-14" />
          <div className="font-bold text-slate-900 border-t border-slate-300 pt-1">
            Management Chocochips
          </div>
        </div>
      </div>
    </div>
  );
};
