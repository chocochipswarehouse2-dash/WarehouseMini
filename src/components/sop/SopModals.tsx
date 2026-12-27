import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  History,
  Loader2,
  Map as MapIcon,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import type { UserSession } from '../../types';
import {
  SOP_PHASE_OPTIONS,
  SopReadAckRecord,
  SopWorkflowModule,
  buildSopMarkdown,
  formatTodayIndoDate,
  searchAllSopWorkflows,
} from '../../data/defaultSopWorkflows';
import { fetchAllSopAcknowledgements } from '../../services/sopWorkflowService';
import { ResponsiveSelect } from '../common/ResponsiveSelect';

/* -------------------------------------------------------------------------
   1. PETA LAPANGAN MODAL
   ------------------------------------------------------------------------- */
export const SopFieldMapModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  workflows: SopWorkflowModule[];
  activeWorkflowId: string;
  onSelectWorkflow: (wfId: string) => void;
}> = ({ isOpen, onClose, workflows, activeWorkflowId, onSelectWorkflow }) => {
  if (!isOpen) return null;

  const coreMods = workflows.filter((w) => !w.isRecommendedGap);
  const gapMods = workflows.filter((w) => w.isRecommendedGap);

  const renderCard = (w: SopWorkflowModule) => {
    const active = w.id === activeWorkflowId;
    return (
      <button
        key={w.id}
        type="button"
        onClick={() => {
          onSelectWorkflow(w.id);
          onClose();
        }}
        className={`text-left p-3.5 rounded-2xl border-2 transition flex flex-col justify-between gap-2 cursor-pointer ${
          active
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-sm'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 dark:hover:border-indigo-600'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900">
              {w.docCode}
            </span>
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
              {(w.nodes || []).length} Langkah
            </span>
          </div>
          <h4 className="font-bold text-xs text-slate-900 dark:text-white leading-snug">
            {w.title}
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
            {w.scope}
          </p>
        </div>
        <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="inline-flex items-center gap-1 truncate">
            <User className="w-3 h-3 shrink-0" />
            <span className="truncate">{w.owner}</span>
          </span>
          <span className="inline-flex items-center gap-0.5 shrink-0">
            Buka <ArrowRight className="w-3 h-3" />
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="shrink-0 px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-sm sm:text-base flex items-center gap-2">
              <MapIcon className="w-4 h-4 text-amber-300" />
              <span>Peta Alur Operasional Lapangan</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {coreMods.length} modul utama &amp; {gapMods.length} modul tambahan lapangan
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50 dark:bg-slate-950">
          <div>
            <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2.5">
              Modul Operasional Utama ({coreMods.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{coreMods.map(renderCard)}</div>
          </div>

          {gapMods.length > 0 && (
            <div>
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Modul Tambahan Lapangan ({gapMods.length})</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">{gapMods.map(renderCard)}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   2. GLOBAL SEARCH ACROSS ALL SOP MODULES (0 BYTE EGRESS)
   ------------------------------------------------------------------------- */
export const SopGlobalSearchModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  workflows: SopWorkflowModule[];
  onJumpToStep: (workflowId: string, nodeId: string) => void;
}> = ({ isOpen, onClose, workflows, onJumpToStep }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const results = useMemo(() => searchAllSopWorkflows(workflows, query), [workflows, query]);

  if (!isOpen) return null;

  return (
    <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-20">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <div className="shrink-0 p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari prosedur, PIC, zona, atau alat di semua SOP..."
            className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {!query.trim() ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Ketik kata kunci seperti <strong className="text-slate-600 dark:text-slate-300">CCTV</strong>,{' '}
              <strong className="text-slate-600 dark:text-slate-300">karantina</strong>,{' '}
              <strong className="text-slate-600 dark:text-slate-300">DealPOS</strong>, atau nama PIC.
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Tidak ditemukan langkah SOP untuk &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((r) => (
              <button
                key={`${r.workflowId}_${r.nodeId}`}
                type="button"
                onClick={() => {
                  onJumpToStep(r.workflowId, r.nodeId);
                  onClose();
                }}
                className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900">
                    {r.docCode}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    {r.nodeCode}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {r.pic} • {r.zone}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">{r.nodeTitle}</div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-1">
                  {r.matchSnippet}
                </p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   3. EDIT METADATA / DRAFT BARU + RIWAYAT REVISI
   ------------------------------------------------------------------------- */
export const SopDocMetaModal: React.FC<{
  isOpen: boolean;
  mode: 'new' | 'edit';
  workflow: SopWorkflowModule;
  totalCount: number;
  onClose: () => void;
  onSave: (meta: {
    docCode: string;
    version: string;
    title: string;
    phase: string;
    effectiveDate: string;
    owner: string;
    scope: string;
  }) => void;
  onDelete?: () => void;
}> = ({ isOpen, mode, workflow, totalCount, onClose, onSave, onDelete }) => {
  const [docCode, setDocCode] = useState('');
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [phase, setPhase] = useState('Improvement Design');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [owner, setOwner] = useState('');
  const [scope, setScope] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'new') {
      setDocCode(`SOP-WH-${String(totalCount + 1).padStart(2, '0')}`);
      setVersion('Rev 1.0');
      setTitle('');
      setPhase('Improvement Design');
      setEffectiveDate(formatTodayIndoDate());
      setOwner('Warehouse / Kepala Gudang');
      setScope('');
    } else {
      setDocCode(workflow.docCode);
      setVersion(workflow.version);
      setTitle(workflow.title);
      setPhase(workflow.phase);
      setEffectiveDate(workflow.effectiveDate);
      setOwner(workflow.owner);
      setScope(workflow.scope);
    }
  }, [isOpen, mode, workflow, totalCount]);

  if (!isOpen) return null;

  return (
    <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="shrink-0 px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <h3 className="font-bold text-sm">
            {mode === 'new' ? 'Buat Draft Modul SOP Baru' : 'Edit Informasi Dokumen SOP'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Kode SOP
              </label>
              <input
                type="text"
                value={docCode}
                onChange={(e) => setDocCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Versi / Revisi
              </label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Judul Modul SOP
            </label>
            <input
              type="text"
              value={title}
              placeholder="Contoh: 6. Pengelolaan Sample Event"
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 items-end gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Fase WMS
              </label>
              <ResponsiveSelect
                ariaLabel="Fase WMS"
                title="Pilih Fase WMS"
                value={phase}
                searchable={false}
                onChange={(val) => setPhase(val)}
                options={SOP_PHASE_OPTIONS.map((p) => ({ value: p, label: p }))}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Tanggal Berlaku
              </label>
              <input
                type="text"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Owner / Penanggung Jawab
            </label>
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
              Ruang Lingkup &amp; Tujuan Lapangan
            </label>
            <textarea
              rows={3}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {mode === 'edit' && (workflow.revisionLogs || []).length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Riwayat Revisi Terakhir</span>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {(workflow.revisionLogs || []).slice(0, 6).map((log, i) => (
                  <div
                    key={i}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[10.5px] text-slate-600 dark:text-slate-300"
                  >
                    <strong className="text-slate-800 dark:text-white">{log.version}</strong> · {log.by} ·{' '}
                    {new Date(log.at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {log.note && <div className="text-slate-500 dark:text-slate-400">{log.note}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          {mode === 'edit' && totalCount > 1 && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="px-3 py-1.5 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Modul</span>
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() =>
                onSave({
                  docCode: docCode.trim() || 'SOP-WH-NEW',
                  version: version.trim() || 'Rev 1.0',
                  title: title.trim() || 'Draft Modul SOP Baru',
                  phase,
                  effectiveDate: effectiveDate.trim() || formatTodayIndoDate(),
                  owner: owner.trim() || 'Warehouse / Kepala Gudang',
                  scope: scope.trim() || 'Alur kerja operasional lapangan gudang Chocochips.',
                })
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   4. EXPORT & BACKUP MODAL
   ------------------------------------------------------------------------- */
export const SopExportModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  workflow: SopWorkflowModule;
  allWorkflows: SopWorkflowModule[];
  canEdit: boolean;
  onImportJson: (imported: SopWorkflowModule[]) => void;
  onResetDefaults: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({
  isOpen,
  onClose,
  workflow,
  allWorkflows,
  canEdit,
  onImportJson,
  onResetDefaults,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const markdown = useMemo(() => (isOpen ? buildSopMarkdown(workflow) : ''), [isOpen, workflow]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      onNotify('Teks SOP disalin ke clipboard', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Gagal menyalin otomatis. Pilih teks lalu tekan Ctrl+C', 'warning');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify({ workflows: allWorkflows }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chocochips_wms_sop_backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Backup JSON diunduh', 'success');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (!Array.isArray(parsed.workflows) || parsed.workflows.length === 0) {
          throw new Error('Format tidak valid');
        }
        onImportJson(parsed.workflows);
        onClose();
      } catch {
        onNotify('File JSON tidak valid', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <h3 className="font-bold text-sm">Export, Salin SOP &amp; Backup</h3>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Ringkasan Teks (WhatsApp / Google Docs)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Disalin' : 'Salin Teks'}</span>
              </button>
            </div>
            <textarea
              rows={8}
              readOnly
              value={markdown}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className={`grid items-stretch gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 ${canEdit ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1'}`}>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="px-3 py-2.5 rounded-xl bg-slate-900 dark:bg-white hover:opacity-90 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh JSON</span>
            </button>

            {canEdit && (
              <>
                <label className="cursor-pointer px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import JSON</span>
                  <input type="file" accept=".json,application/json" onChange={handleFileImport} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onResetDefaults();
                  }}
                  className="px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Template Awal</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   5. READ STATUS TIM MODAL (WAREHOUSE ONLY, LAZY ON-DEMAND)
   ------------------------------------------------------------------------- */
export const SopReadStatusModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  session: UserSession | null;
  workflow: SopWorkflowModule;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({ isOpen, onClose, session, workflow, onNotify }) => {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<SopReadAckRecord[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    fetchAllSopAcknowledgements(session, true)
      .then((list) => {
        if (active) setRecords(list);
      })
      .catch(() => {
        if (active) onNotify('Gagal memuat status baca tim', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, session, onNotify]);

  const moduleAcks = useMemo(
    () =>
      records
        .filter((r) => r.workflow_id === workflow.id)
        .sort((a, b) => (b.acknowledged_at || '').localeCompare(a.acknowledged_at || '')),
    [records, workflow.id]
  );

  if (!isOpen) return null;

  const currentVerCount = moduleAcks.filter((r) => r.version === workflow.version).length;

  return (
    <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="shrink-0 px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-300" />
              <span>Status Baca Tim — {workflow.docCode}</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {currentVerCount} konfirmasi pada versi {workflow.version}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat data konfirmasi...</span>
            </div>
          ) : moduleAcks.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Belum ada karyawan yang mengonfirmasi telah membaca modul SOP ini.
            </div>
          ) : (
            <div className="space-y-2">
              {moduleAcks.map((r) => {
                const isLatest = r.version === workflow.version;
                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {r.employee_name || r.username}
                        </span>
                        {r.nik && (
                          <span className="font-mono text-[10px] text-slate-500">{r.nik}</span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {r.divisi || '-'} •{' '}
                        {new Date(r.acknowledged_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 shrink-0 ${
                        isLatest
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {r.version}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------
   6. CONFIRM DIALOG
   ------------------------------------------------------------------------- */
export const SopConfirmDialog: React.FC<{
  isOpen: boolean;
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ isOpen, title, message, onCancel, onConfirm }) => {
  if (!isOpen) return null;
  return (
    <div className="print:hidden fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">{title}</h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            Ya, Lanjutkan
          </button>
        </div>
      </div>
    </div>
  );
};
