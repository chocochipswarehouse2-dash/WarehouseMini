import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Download,
  Edit3,
  FileText,
  Filter,
  GitBranch,
  Loader2,
  Lock,
  Map as MapIcon,
  Maximize,
  Minimize,
  MoreHorizontal,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import type { UserSession } from '../../types';
import { canEditSopWorkflow, canViewSopWorkflow } from '../../services/permissions';
import {
  clearLocalSopChecklist,
  confirmSopReadAcknowledgement,
  fetchMySopAcknowledgements,
  fetchSopWorkflows,
  loadLocalSopChecklist,
  saveLocalSopChecklist,
  saveSopWorkflowModules,
  seedDefaultSopWorkflowsToCloud,
} from '../../services/sopWorkflowService';
import {
  SOP_PIC_OPTIONS,
  SopReadAckRecord,
  SopWorkflowModule,
  SopWorkflowNode,
  autoLayoutSopWorkflow,
  cloneDefaultSopWorkflows,
  computeSopSimOrder,
  ensureSopSteps,
  formatSopPics,
  parseSopPics,
  sanitizeWorkflowNoBase64,
} from '../../data/defaultSopWorkflows';
import { MobileExpandingTabs, type ExpandingTabItem } from '../common/MobileExpandingTabs';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import { ResponsiveSelect, type ResponsiveSelectOption } from '../common/ResponsiveSelect';
import { PageInfoButton } from '../common/PageInfoButton';
import { SopFlowchartCanvas, type SopFlowchartCanvasHandle } from './SopFlowchartCanvas';
import { SopStepTimelineView } from './SopStepTimelineView';
import { SopDocumentView } from './SopDocumentView';
import { SopInspectorDrawer } from './SopInspectorDrawer';
import {
  SopConfirmDialog,
  SopDocMetaModal,
  SopExportModal,
  SopFieldMapModal,
  SopGlobalSearchModal,
  SopReadStatusModal,
} from './SopModals';
import { SopAccessSettingsPanel } from './SopAccessSettingsPanel';
import { SopQcFashionGuideModal } from './SopQcFashionGuideModal';

type SopViewMode = 'flow' | 'timeline' | 'doc';

export interface SopWorkflowViewProps {
  session: UserSession | null;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const SopWorkflowView: React.FC<SopWorkflowViewProps> = ({ session, onShowToast }) => {
  const [accessTick, setAccessTick] = useState(0);
  useEffect(() => {
    const onChanged = () => setAccessTick((t) => t + 1);
    window.addEventListener('wms_sop_access_changed', onChanged);
    return () => window.removeEventListener('wms_sop_access_changed', onChanged);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const canView = useMemo(() => canViewSopWorkflow(session), [session, accessTick]);
  const canEdit = useMemo(() => canEditSopWorkflow(session), [session]);

  const [workflows, setWorkflows] = useState<SopWorkflowModule[]>(() => cloneDefaultSopWorkflows());
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [isCloudSeeded, setIsCloudSeeded] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [archivedIds, setArchivedIds] = useState<string[]>([]);

  const [activeWorkflowId, setActiveWorkflowId] = useState<string>('wf-inbound-prod');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('ip1');
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);

  const [viewMode, setViewMode] = useState<SopViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'timeline' : 'flow'
  );

  const [picFilter, setPicFilter] = useState<string>('ALL');
  const [localChecks, setLocalChecks] = useState<Record<string, boolean>>({});

  // Simulation
  const [simRunning, setSimRunning] = useState(false);
  const [simOrder, setSimOrder] = useState<string[]>([]);
  const [simIndex, setSimIndex] = useState(0);

  // Acknowledgements
  const [myAcks, setMyAcks] = useState<SopReadAckRecord[]>([]);
  const [confirmingAck, setConfirmingAck] = useState(false);

  // Modals
  const [isFieldMapOpen, setIsFieldMapOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [metaModal, setMetaModal] = useState<{ open: boolean; mode: 'new' | 'edit' }>({
    open: false,
    mode: 'edit',
  });
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isReadStatusOpen, setIsReadStatusOpen] = useState(false);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isQcGuideOpen, setIsQcGuideOpen] = useState(false);
  const [isWorkspaceFullscreen, setIsWorkspaceFullscreen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<SopFlowchartCanvasHandle | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const toggleWorkspaceFullscreen = useCallback(() => {
    setIsWorkspaceFullscreen((prev) => {
      const next = !prev;
      try {
        if (next) {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
          }
        } else if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isWorkspaceFullscreen) {
        setIsWorkspaceFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isWorkspaceFullscreen]);

  useEffect(() => {
    if (!isWorkspaceFullscreen) return;
    const anyModalOpen =
      isFieldMapOpen ||
      isSearchOpen ||
      metaModal.open ||
      isExportOpen ||
      isReadStatusOpen ||
      isAccessModalOpen ||
      isQcGuideOpen ||
      confirmDialog.open;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyModalOpen) {
        setIsWorkspaceFullscreen(false);
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
        } catch {}
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isWorkspaceFullscreen,
    isFieldMapOpen,
    isSearchOpen,
    metaModal.open,
    isExportOpen,
    isReadStatusOpen,
    isAccessModalOpen,
    isQcGuideOpen,
    confirmDialog.open,
  ]);

  // Snapshot for cancel/discard
  const cloudSnapshotRef = useRef<SopWorkflowModule[]>([]);

  // Initial load (strictly gated by canView -> 0 byte egress when blocked)
  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const [wfRes, acks] = await Promise.all([
          fetchSopWorkflows(session, false),
          session?.username ? fetchMySopAcknowledgements(session.username, false) : Promise.resolve([]),
        ]);
        if (!active) return;
        const list = wfRes.workflows.length > 0 ? wfRes.workflows : cloneDefaultSopWorkflows();
        setWorkflows(list);
        cloudSnapshotRef.current = JSON.parse(JSON.stringify(list));
        setIsCloudSeeded(wfRes.isCloudSeeded);
        setLastSyncedAt(wfRes.lastSyncedAt);
        setMyAcks(acks);

        // Deep link ?doc=SOP-INB-01
        let targetWf = list[0];
        try {
          const docParam = new URLSearchParams(window.location.search).get('doc');
          if (docParam) {
            const found = list.find(
              (w) => w.docCode.toLowerCase() === docParam.trim().toLowerCase()
            );
            if (found) targetWf = found;
          }
        } catch {}

        if (targetWf) {
          setActiveWorkflowId(targetWf.id);
          setSelectedNodeId(targetWf.nodes?.[0]?.id || null);
        }
      } catch (err: any) {
        if (active) onShowToast(err?.message || 'Gagal memuat data SOP', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [canView, session?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === activeWorkflowId) || workflows[0],
    [workflows, activeWorkflowId]
  );

  // Load local checklist for active module (0 byte egress)
  useEffect(() => {
    if (!activeWorkflow?.id) return;
    setLocalChecks(loadLocalSopChecklist(activeWorkflow.id));
  }, [activeWorkflow?.id]);

  const selectedNode = useMemo(
    () => activeWorkflow?.nodes?.find((n) => n.id === selectedNodeId) || null,
    [activeWorkflow, selectedNodeId]
  );

  const availablePicFilterOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (p: string) => {
      const clean = p.trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    };
    SOP_PIC_OPTIONS.forEach(push);
    for (const n of activeWorkflow?.nodes || []) {
      parseSopPics(n.pic, n.pics).forEach(push);
      ensureSopSteps(n).forEach((s) => parseSopPics(s.pic, s.pics).forEach(push));
    }
    return out;
  }, [activeWorkflow]);

  const highlightNodeIds = useMemo(() => {
    if (picFilter === 'ALL' || !activeWorkflow) return null;
    const target = picFilter.toLowerCase();
    const set = new Set<string>();
    for (const n of activeWorkflow.nodes || []) {
      const steps = ensureSopSteps(n);
      const nodeHas = parseSopPics(n.pic, n.pics).some((p) => p.toLowerCase() === target);
      const stepHas = steps.some((s) =>
        parseSopPics(s.pic, s.pics).some((p) => p.toLowerCase() === target)
      );
      if (nodeHas || stepHas) {
        set.add(n.id);
      }
    }
    return set;
  }, [picFilter, activeWorkflow]);

  const simActiveNodeId = simRunning && simOrder.length > 0 ? simOrder[simIndex] : null;
  const simActiveNode = useMemo(
    () => (simActiveNodeId ? activeWorkflow?.nodes?.find((n) => n.id === simActiveNodeId) || null : null),
    [simActiveNodeId, activeWorkflow]
  );

  const myAckForCurrentVersion = useMemo(() => {
    if (!activeWorkflow) return null;
    return (
      myAcks.find(
        (r) => r.workflow_id === activeWorkflow.id && r.version === activeWorkflow.version
      ) || null
    );
  }, [myAcks, activeWorkflow]);

  const viewTabs: ExpandingTabItem<SopViewMode>[] = useMemo(
    () => [
      { id: 'flow', label: 'Flowchart', shortLabel: 'Flowchart', icon: GitBranch },
      { id: 'timeline', label: 'Daftar Langkah', shortLabel: 'Langkah', icon: ClipboardList },
      { id: 'doc', label: 'Dokumen SOP', shortLabel: 'Dokumen', icon: FileText },
    ],
    []
  );

  const workflowSelectOptions: ResponsiveSelectOption[] = useMemo(
    () =>
      workflows.map((w) => ({
        value: w.id,
        label: w.title,
        shortLabel: w.title,
        code: w.docCode,
        meta: `${(w.nodes || []).length} langkah`,
        description: w.scope,
        group: w.isRecommendedGap ? 'Modul Tambahan Lapangan' : 'Modul Operasional Utama',
      })),
    [workflows]
  );

  const picSelectOptions: ResponsiveSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: 'Semua PIC', shortLabel: 'Semua PIC' },
      ...availablePicFilterOptions.map((p) => ({
        value: p,
        label: p,
        shortLabel: p,
      })),
    ],
    [availablePicFilterOptions]
  );

  const hasUnsavedChanges = dirtyIds.size > 0 || archivedIds.length > 0;

  const markDirty = useCallback((wfId: string) => {
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(wfId);
      return next;
    });
  }, []);

  const handleSelectWorkflow = useCallback(
    (wfId: string, jumpNodeId?: string) => {
      const target = workflows.find((w) => w.id === wfId);
      if (!target) return;
      setActiveWorkflowId(target.id);
      setSimRunning(false);
      setSelectedNodeId(jumpNodeId || target.nodes?.[0]?.id || null);
      if (jumpNodeId) {
        setTimeout(() => canvasRef.current?.focusNode(jumpNodeId), 120);
      }
    },
    [workflows]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, updater: (prev: SopWorkflowNode) => SopWorkflowNode) => {
      if (!canEdit || !activeWorkflow) return;
      setWorkflows((prev) =>
        prev.map((wf) =>
          wf.id !== activeWorkflow.id
            ? wf
            : {
                ...wf,
                nodes: (wf.nodes || []).map((n) => (n.id === nodeId ? updater(n) : n)),
              }
        )
      );
      markDirty(activeWorkflow.id);
    },
    [canEdit, activeWorkflow, markDirty]
  );

  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      handleUpdateNode(nodeId, (prev) => ({ ...prev, x, y }));
    },
    [handleUpdateNode]
  );

  const handleAddStep = useCallback(
    (parentNodeId?: string | null) => {
      if (!canEdit || !activeWorkflow) return;
      const nodes = activeWorkflow.nodes || [];
      const parent = parentNodeId ? nodes.find((n) => n.id === parentNodeId) : null;
      const nextNum = nodes.length + 1;
      const prefix = (activeWorkflow.docCode.split('-')[1] || 'STP').toUpperCase();
      const newId = `n_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      const inheritedPics = parent ? parseSopPics(parent.pic, parent.pics) : ['Admin WH'];
      const finalPics = inheritedPics.length > 0 ? inheritedPics : ['Admin WH'];
      const finalPicStr = formatSopPics(finalPics);

      const newNode: SopWorkflowNode = {
        id: newId,
        code: `${prefix}-${String(nextNum).padStart(2, '0')}`,
        type: 'process',
        x: parent ? parent.x + 350 : 60 + ((nextNum - 1) % 3) * 350,
        y: parent ? parent.y + (parent.next || []).length * 305 : 60,
        title: `Langkah Lapangan Baru ${nextNum}`,
        pic: finalPicStr,
        pics: finalPics,
        sla: 'Max 30 Menit',
        zone: parent ? parent.zone : 'Zona Alokasi & Distribusi',
        tools: ['Checklist Lapangan'],
        anim: 'qc-inspect',
        customImg: '',
        desc: 'Tulis ringkasan prosedur kerja lapangan untuk langkah ini.',
        checklist: [`Lakukan pengecekan fisik & verifikasi dokumen [PIC: ${finalPicStr}]`],
        risk: 'Pastikan tidak ada barang tercampur antar zona.',
        next: [],
      };

      setWorkflows((prev) =>
        prev.map((wf) => {
          if (wf.id !== activeWorkflow.id) return wf;
          const updatedNodes = (wf.nodes || []).map((n) =>
            parent && n.id === parent.id
              ? { ...n, next: [...(n.next || []), { targetId: newId, label: 'Lanjut' }] }
              : n
          );
          return { ...wf, nodes: [...updatedNodes, newNode] };
        })
      );
      setSelectedNodeId(newId);
      setInspectorOpen(true);
      markDirty(activeWorkflow.id);
      onShowToast('Langkah baru ditambahkan (belum disimpan ke cloud)', 'info');
    },
    [canEdit, activeWorkflow, markDirty, onShowToast]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      if (!canEdit || !activeWorkflow) return;
      if ((activeWorkflow.nodes || []).length <= 1) {
        onShowToast('Minimal harus ada 1 langkah dalam modul', 'warning');
        return;
      }
      const target = activeWorkflow.nodes.find((n) => n.id === nodeId);
      setConfirmDialog({
        open: true,
        title: 'Hapus Langkah?',
        message: `Langkah "${target?.title || ''}" beserta panah hubungannya akan dihapus.`,
        onConfirm: () => {
          setWorkflows((prev) =>
            prev.map((wf) => {
              if (wf.id !== activeWorkflow.id) return wf;
              const remaining = (wf.nodes || [])
                .filter((n) => n.id !== nodeId)
                .map((n) => ({
                  ...n,
                  next: (n.next || []).filter((c) => c.targetId !== nodeId),
                }));
              setSelectedNodeId(remaining[0]?.id || null);
              return { ...wf, nodes: remaining };
            })
          );
          markDirty(activeWorkflow.id);
          onShowToast('Langkah dihapus (simpan untuk menerapkan ke cloud)', 'info');
        },
      });
    },
    [canEdit, activeWorkflow, markDirty, onShowToast]
  );

  const handleAutoLayout = useCallback(() => {
    if (!canEdit || !activeWorkflow) return;
    setWorkflows((prev) =>
      prev.map((wf) => (wf.id === activeWorkflow.id ? autoLayoutSopWorkflow(wf) : wf))
    );
    markDirty(activeWorkflow.id);
    setTimeout(() => canvasRef.current?.fitToScreen(), 80);
    onShowToast('Posisi kartu dirapikan otomatis', 'success');
  }, [canEdit, activeWorkflow, markDirty, onShowToast]);

  const handleSaveToCloud = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const changed = dirtyIds.size > 0 ? Array.from(dirtyIds) : workflows.map((w) => w.id);
      const res = await saveSopWorkflowModules(
        workflows,
        changed,
        archivedIds,
        session,
        'Pembaruan SOP dari WMS'
      );
      setWorkflows(res.workflows);
      cloudSnapshotRef.current = JSON.parse(JSON.stringify(res.workflows));
      setDirtyIds(new Set());
      setArchivedIds([]);
      setIsCloudSeeded(true);
      setLastSyncedAt(res.lastSyncedAt);
      onShowToast('Perubahan SOP berhasil disimpan ke cloud', 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal menyimpan SOP ke cloud', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardChanges = () => {
    setConfirmDialog({
      open: true,
      title: 'Batalkan Perubahan?',
      message: 'Semua perubahan lokal yang belum disimpan ke cloud akan dikembalikan.',
      onConfirm: () => {
        const snap = JSON.parse(JSON.stringify(cloudSnapshotRef.current)) as SopWorkflowModule[];
        setWorkflows(snap);
        setDirtyIds(new Set());
        setArchivedIds([]);
        if (!snap.some((w) => w.id === activeWorkflowId) && snap[0]) {
          setActiveWorkflowId(snap[0].id);
          setSelectedNodeId(snap[0].nodes?.[0]?.id || null);
        }
        onShowToast('Perubahan lokal dibatalkan', 'info');
      },
    });
  };

  const handleRefreshCloud = async () => {
    setSyncing(true);
    try {
      const res = await fetchSopWorkflows(session, true);
      if (res.workflows.length > 0) {
        setWorkflows(res.workflows);
        cloudSnapshotRef.current = JSON.parse(JSON.stringify(res.workflows));
        setDirtyIds(new Set());
        setArchivedIds([]);
        setIsCloudSeeded(res.isCloudSeeded);
        setLastSyncedAt(res.lastSyncedAt);
      }
      onShowToast('Data SOP diperbarui dari cloud', 'success');
    } catch {
      onShowToast('Gagal sinkronisasi SOP dari cloud', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveMetaModal = (meta: {
    docCode: string;
    version: string;
    title: string;
    phase: string;
    effectiveDate: string;
    owner: string;
    scope: string;
  }) => {
    if (!canEdit) return;
    if (metaModal.mode === 'new') {
      const newId = `wf_${Date.now()}`;
      const newWf: SopWorkflowModule = {
        id: newId,
        isRecommendedGap: false,
        ...meta,
        sortOrder: workflows.length + 1,
        nodes: [
          {
            id: `n_${Date.now()}`,
            code: 'STP-01',
            type: 'start',
            x: 60,
            y: 80,
            title: 'Langkah Awal Lapangan',
            pic: 'Admin WH',
            sla: 'Max 30 Menit',
            zone: 'Zona Loading IN / Receiving',
            tools: ['Form Checklist'],
            anim: 'inbound-cargo',
            customImg: '',
            desc: 'Mulai tuliskan alur kerja lapangan pertama di sini.',
            checklist: ['Lakukan penerimaan dan pencatatan awal [PIC: Admin WH]'],
            risk: 'Pastikan data fisik sesuai dengan dokumen.',
            next: [],
          },
        ],
      };
      setWorkflows((prev) => [...prev, newWf]);
      setActiveWorkflowId(newId);
      setSelectedNodeId(newWf.nodes[0].id);
      setInspectorOpen(true);
      markDirty(newId);
      onShowToast('Draft modul SOP baru dibuat', 'success');
    } else if (activeWorkflow) {
      setWorkflows((prev) =>
        prev.map((w) => (w.id === activeWorkflow.id ? { ...w, ...meta } : w))
      );
      markDirty(activeWorkflow.id);
      onShowToast('Informasi modul SOP diperbarui', 'success');
    }
    setMetaModal({ open: false, mode: 'edit' });
  };

  const handleDeleteActiveWorkflow = () => {
    if (!canEdit || !activeWorkflow || workflows.length <= 1) return;
    setMetaModal({ open: false, mode: 'edit' });
    setConfirmDialog({
      open: true,
      title: 'Hapus Modul SOP?',
      message: `Seluruh langkah dalam "${activeWorkflow.title}" akan dihapus setelah Anda klik Simpan.`,
      onConfirm: () => {
        const delId = activeWorkflow.id;
        const remaining = workflows.filter((w) => w.id !== delId);
        setWorkflows(remaining);
        setArchivedIds((prev) => [...prev, delId]);
        setDirtyIds((prev) => {
          const next = new Set(prev);
          next.delete(delId);
          return next;
        });
        if (remaining[0]) {
          setActiveWorkflowId(remaining[0].id);
          setSelectedNodeId(remaining[0].nodes?.[0]?.id || null);
        }
        onShowToast('Modul dihapus (klik Simpan untuk permanen di cloud)', 'info');
      },
    });
  };

  const handleImportJson = (imported: SopWorkflowModule[]) => {
    if (!canEdit) return;
    const cleaned = imported.map(sanitizeWorkflowNoBase64);
    setWorkflows(cleaned);
    setDirtyIds(new Set(cleaned.map((w) => w.id)));
    if (cleaned[0]) {
      setActiveWorkflowId(cleaned[0].id);
      setSelectedNodeId(cleaned[0].nodes?.[0]?.id || null);
    }
    onShowToast('Backup JSON dimuat. Klik Simpan untuk menyimpan ke cloud', 'info');
  };

  const handleResetDefaults = () => {
    if (!canEdit) return;
    setConfirmDialog({
      open: true,
      title: 'Reset ke Template Awal?',
      message: 'Semua modul akan dikembalikan ke template standar lapangan Chocochips WMS (termasuk SOP QC Fashion Wanita) dan disimpan ke cloud.',
      onConfirm: async () => {
        setSaving(true);
        try {
          const defaults = cloneDefaultSopWorkflows();
          const res = await seedDefaultSopWorkflowsToCloud(defaults, session);
          setWorkflows(res.workflows);
          cloudSnapshotRef.current = JSON.parse(JSON.stringify(res.workflows));
          setDirtyIds(new Set());
          setArchivedIds([]);
          setIsCloudSeeded(true);
          setLastSyncedAt(res.lastSyncedAt);
          setActiveWorkflowId(res.workflows[0].id);
          setSelectedNodeId(res.workflows[0].nodes?.[0]?.id || null);
          onShowToast(`${res.workflows.length} template awal SOP berhasil dipulihkan`, 'success');
        } catch (err: any) {
          onShowToast(err?.message || 'Gagal mereset template SOP', 'error');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleToggleSimulation = () => {
    if (!activeWorkflow) return;
    if (simRunning) {
      setSimRunning(false);
      return;
    }
    const order = computeSopSimOrder(activeWorkflow);
    if (order.length === 0) return;
    setSimOrder(order);
    setSimIndex(0);
    setSelectedNodeId(order[0]);
    setSimRunning(true);
    if (viewMode === 'doc') setViewMode('flow');
    setTimeout(() => canvasRef.current?.focusNode(order[0]), 100);
  };

  const handleSimStep = (delta: number) => {
    if (!simRunning || simOrder.length === 0) return;
    const nextIdx = (simIndex + delta + simOrder.length) % simOrder.length;
    setSimIndex(nextIdx);
    const nid = simOrder[nextIdx];
    setSelectedNodeId(nid);
    canvasRef.current?.focusNode(nid);
  };

  const handleToggleLocalCheck = (stepKey: string) => {
    if (!activeWorkflow) return;
    setLocalChecks((prev) => {
      const next = { ...prev, [stepKey]: !prev[stepKey] };
      saveLocalSopChecklist(activeWorkflow.id, next);
      return next;
    });
  };

  const handleResetLocalChecks = () => {
    if (!activeWorkflow) return;
    clearLocalSopChecklist(activeWorkflow.id);
    setLocalChecks({});
    onShowToast('Ceklis lokal direset', 'info');
  };

  const handleConfirmRead = async () => {
    if (!activeWorkflow) return;
    setConfirmingAck(true);
    try {
      const rec = await confirmSopReadAcknowledgement(activeWorkflow, session);
      setMyAcks((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);
      onShowToast(`Pemahaman SOP ${activeWorkflow.docCode} (${activeWorkflow.version}) tercatat`, 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Gagal mencatat konfirmasi baca', 'error');
    } finally {
      setConfirmingAck(false);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const syncTimeLabel = useMemo(() => {
    if (!lastSyncedAt) return '';
    try {
      return new Date(lastSyncedAt).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [lastSyncedAt]);

  // ACCESS DENIED GUARD
  if (!canView) {
    return (
      <div className="w-full max-w-xl mx-auto mt-10 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Akses Terbatas</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Modul <strong>SOP &amp; Alur Kerja</strong> hanya dapat dilihat oleh karyawan dan pengguna yang dipilih oleh akun <span className="font-mono font-bold">warehouse</span> di Pengaturan.
        </p>
      </div>
    );
  }

  return (
    <div
      className={
        isWorkspaceFullscreen
          ? 'fixed inset-0 z-[90] w-screen h-screen bg-slate-50 dark:bg-slate-950 flex flex-col overflow-hidden px-2.5 sm:px-4 py-2 sm:py-3 gap-2 print:static print:w-auto print:h-auto print:overflow-visible print:bg-white'
          : 'w-full max-w-full px-2.5 sm:px-3 lg:px-4 pb-[calc(140px+env(safe-area-inset-bottom))] lg:pb-3 space-y-2.5'
      }
    >
      {/* Hidden Print-Only Copy so Cetak PDF works cleanly from any tab */}
      {activeWorkflow && <SopDocumentView workflow={activeWorkflow} printOnly />}

      {/* Main Header (Compact on mobile to avoid duplicating Top Bar; full on desktop) */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-x-4 gap-y-2 min-w-0 pt-1">
        {/* Desktop Title Block */}
        <div className="hidden sm:flex items-center gap-3 min-w-[240px] flex-1">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Workflow className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                SOP &amp; Alur Kerja
              </h1>
              <PageInfoButton title="Panduan SOP & Alur Kerja">
                <p>Lihat alur kerja lapangan dalam bentuk Flowchart interaktif, Daftar Langkah harian (ramah HP), atau Dokumen SOP siap cetak A4.</p>
                <p>{canEdit ? 'Anda masuk sebagai editor Warehouse. Editan disimpan lokal sementara sampai Anda klik Simpan.' : 'Akun Anda dalam mode baca. Gunakan centang langkah di tab Daftar Langkah untuk ceklis kerja harian lokal.'}</p>
              </PageInfoButton>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  canEdit
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {canEdit ? 'Editor Warehouse' : 'Mode Lihat'}
              </span>
              {hasUnsavedChanges && canEdit && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                  Belum Disimpan
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <span>{workflows.length} modul</span>
              {activeWorkflow && (
                <span>· {activeWorkflow.version} · {activeWorkflow.phase}</span>
              )}
              {syncTimeLabel && <span>· Sync {syncTimeLabel}</span>}
              {!isCloudSeeded && !loading && (
                <span className="text-amber-600 dark:text-amber-400 font-semibold">· Template awal</span>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Compact Metadata Strip (avoids duplicating top bar title) */}
        <div className="flex sm:hidden items-center gap-1.5 min-w-0 flex-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="truncate">
            {[
              `${workflows.length} modul`,
              activeWorkflow?.version,
              canEdit ? 'Editor' : 'Lihat',
              !isCloudSeeded && !loading ? 'Template awal' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {hasUnsavedChanges && canEdit && (
            <span className="shrink-0 font-bold text-amber-600 dark:text-amber-400">· Belum disimpan</span>
          )}
        </div>

        {/* Action Group (NO shrink-0, max 1 primary solid button; secondary actions collapse into Lainnya on mobile) */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={toggleWorkspaceFullscreen}
            title={isWorkspaceFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Buka Mode Layar Penuh'}
            className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isWorkspaceFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
            <span>{isWorkspaceFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSimulation}
            className={`${simRunning ? 'inline-flex' : 'hidden sm:inline-flex'} h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold items-center gap-1.5 cursor-pointer whitespace-nowrap`}
          >
            {simRunning ? <Square className="w-3.5 h-3.5 text-rose-500" /> : <Play className="w-3.5 h-3.5" />}
            <span>{simRunning ? 'Stop' : 'Simulasi'}</span>
          </button>

          {canEdit && hasUnsavedChanges ? (
            <button
              type="button"
              onClick={handleSaveToCloud}
              disabled={saving}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? 'Menyimpan...' : 'Simpan'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePrintPdf}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak PDF</span>
              <span className="sm:hidden">Cetak</span>
            </button>
          )}

          <button
            ref={moreBtnRef}
            type="button"
            onClick={() => setIsMoreOpen((v) => !v)}
            className="h-9 px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Lainnya</span>
          </button>

          <ResponsiveMenuPopover
            isOpen={isMoreOpen}
            onClose={() => setIsMoreOpen(false)}
            triggerRef={moreBtnRef}
            title="Aksi SOP"
          >
            <div className="p-1.5 space-y-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  handleToggleSimulation();
                }}
                className="sm:hidden w-full px-3 py-2.5 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                {simRunning ? <Square className="w-4 h-4 text-rose-500" /> : <Play className="w-4 h-4 text-indigo-500" />}
                <span>{simRunning ? 'Hentikan Simulasi' : 'Mulai Simulasi Alur'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  toggleWorkspaceFullscreen();
                }}
                className="sm:hidden w-full px-3 py-2.5 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                {isWorkspaceFullscreen ? <Minimize className="w-4 h-4 text-slate-400" /> : <Maximize className="w-4 h-4 text-slate-400" />}
                <span>{isWorkspaceFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  if (activeWorkflowId === 'wf-qc-fashion-wanita') {
                    setIsQcGuideOpen(true);
                  } else {
                    handleSelectWorkflow('wf-qc-fashion-wanita');
                  }
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>
                  {activeWorkflowId === 'wf-qc-fashion-wanita'
                    ? 'Lampiran Visual & AQL (SOP QC)'
                    : 'SOP Quality Control (QC)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsFieldMapOpen(true);
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <MapIcon className="w-4 h-4 text-slate-400" />
                <span>Peta Lapangan ({workflows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsSearchOpen(true);
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <Search className="w-4 h-4 text-slate-400" />
                <span>Cari Lintas SOP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  handlePrintPdf();
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-400" />
                <span>Cetak Dokumen PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsExportOpen(true);
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-400" />
                <span>Export &amp; Salin Teks</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  handleRefreshCloud();
                }}
                className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 text-slate-400 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sinkron dari Cloud</span>
              </button>

              {canEdit && (
                <>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreOpen(false);
                      setMetaModal({ open: true, mode: 'new' });
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-400" />
                    <span>Buat Draft Modul Baru</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreOpen(false);
                      setMetaModal({ open: true, mode: 'edit' });
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 text-slate-400" />
                    <span>Edit Info Dokumen SOP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreOpen(false);
                      setIsReadStatusOpen(true);
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 font-semibold cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-slate-400" />
                    <span>Status Baca Tim</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreOpen(false);
                      setIsAccessModalOpen(true);
                    }}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-2.5 font-semibold cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Atur Akses Lihat</span>
                  </button>
                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreOpen(false);
                        handleDiscardChanges();
                      }}
                      className="w-full px-3 py-2.5 sm:py-2 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Batalkan Perubahan</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </ResponsiveMenuPopover>
        </div>
      </div>

      {/* Control Strip: Native Bottom-Sheet Module Picker + Compact View & Filter Row */}
      <div className="print:hidden space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
        {/* Mobile Row A: Full-Width Module Selector (Desktop joins left cluster) */}
        <div className="flex items-center gap-2 min-w-0 sm:flex-1 sm:flex-wrap">
          <ResponsiveSelect
            ariaLabel="Pilih Modul SOP"
            title="Pilih Modul SOP"
            subtitle={`${workflows.length} modul tersedia · Ketuk untuk membuka`}
            searchPlaceholder="Cari kode atau judul SOP..."
            value={activeWorkflowId}
            onChange={(val) => handleSelectWorkflow(val)}
            options={workflowSelectOptions}
            showCodeInTrigger
            searchable
            desktopWidth={440}
            className="w-full sm:w-auto sm:max-w-[380px] h-10 sm:h-9"
          />

          <button
            type="button"
            onClick={() => setIsFieldMapOpen(true)}
            className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300/80 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Peta Lapangan</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeWorkflowId === 'wf-qc-fashion-wanita') {
                setIsQcGuideOpen(true);
              } else {
                handleSelectWorkflow('wf-qc-fashion-wanita');
              }
            }}
            className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-pink-500" />
            <span>
              {activeWorkflowId === 'wf-qc-fashion-wanita'
                ? 'Lampiran Visual & AQL'
                : 'SOP Quality Control (QC)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            title="Cari di semua SOP"
            className="hidden sm:inline-flex h-9 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold items-center gap-1.5 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Cari SOP</span>
          </button>

          {viewMode !== 'doc' && (
            <div className="hidden sm:block">
              <ResponsiveSelect
                ariaLabel="Filter PIC"
                title="Filter Berdasarkan PIC"
                searchPlaceholder="Cari nama PIC..."
                value={picFilter}
                defaultValue="ALL"
                onChange={(val) => setPicFilter(val)}
                options={picSelectOptions}
                icon={<Filter className="w-3.5 h-3.5" />}
                desktopWidth={240}
                className="max-w-[185px]"
              />
            </div>
          )}
        </div>

        {/* Mobile Row B / Desktop Right: Segmented View Switcher + Mobile Quick Filter/Search Icons */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="flex-1 min-w-0 sm:flex-none">
            <MobileExpandingTabs
              items={viewTabs}
              activeId={viewMode}
              onChange={(next) => {
                setViewMode(next);
                if (next === 'doc') setInspectorOpen(false);
              }}
              ariaLabel="Mode Tampilan SOP"
              expandOnMobile={false}
              fullWidth={false}
            />
          </div>

          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Cari lintas SOP"
            title="Cari di semua SOP"
            className="sm:hidden h-10 w-10 shrink-0 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <Search className="w-4 h-4" />
          </button>

          {viewMode !== 'doc' && (
            <div className="sm:hidden shrink-0">
              <ResponsiveSelect
                ariaLabel="Filter PIC"
                title="Filter Berdasarkan PIC"
                subtitle="Tampilkan langkah milik PIC tertentu"
                searchPlaceholder="Cari nama PIC..."
                value={picFilter}
                defaultValue="ALL"
                onChange={(val) => setPicFilter(val)}
                options={picSelectOptions}
                icon={<Filter className="w-3.5 h-3.5" />}
                compactTrigger
                className="h-10 rounded-full px-3 max-w-[116px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="print:hidden py-20 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          <span>Memuat modul SOP...</span>
        </div>
      ) : activeWorkflow ? (
        <div
          className={`print:hidden flex flex-col lg:flex-row gap-2.5 min-h-0 ${
            isWorkspaceFullscreen ? 'flex-1 overflow-hidden' : ''
          }`}
        >
          {viewMode === 'flow' && (
            <div
              className={`flex-1 min-w-0 flex flex-col min-h-0 ${
                isWorkspaceFullscreen ? 'h-full' : 'min-h-[72vh] lg:h-[calc(100vh-152px)]'
              }`}
            >
              <SopFlowchartCanvas
                ref={canvasRef}
                workflow={activeWorkflow}
                selectedNodeId={selectedNodeId}
                simActiveNodeId={simActiveNodeId}
                canEdit={canEdit}
                highlightNodeIds={highlightNodeIds}
                externalFullscreen={isWorkspaceFullscreen}
                onToggleExternalFullscreen={toggleWorkspaceFullscreen}
                onSelectNode={(nid, openInsp) => {
                  setSelectedNodeId(nid);
                  if (openInsp) setInspectorOpen(true);
                }}
                onMoveNode={handleMoveNode}
                onQuickAddNext={(parentId) => handleAddStep(parentId)}
                onAddStep={() => handleAddStep(selectedNodeId)}
                onAutoLayout={handleAutoLayout}
              />
            </div>
          )}

          {viewMode === 'timeline' && (
            <div
              className={`flex-1 min-w-0 ${
                isWorkspaceFullscreen ? 'h-full overflow-y-auto pr-1 pb-6' : ''
              }`}
            >
              <SopStepTimelineView
                workflow={activeWorkflow}
                selectedNodeId={selectedNodeId}
                simActiveNodeId={simActiveNodeId}
                canEdit={canEdit}
                localChecks={localChecks}
                highlightNodeIds={highlightNodeIds}
                onToggleCheck={handleToggleLocalCheck}
                onResetChecks={handleResetLocalChecks}
                onSelectNode={(nid, openInsp) => {
                  setSelectedNodeId(nid);
                  if (openInsp) setInspectorOpen(true);
                }}
                onOpenQcGuide={
                  activeWorkflow.id === 'wf-qc-fashion-wanita'
                    ? () => setIsQcGuideOpen(true)
                    : undefined
                }
              />
            </div>
          )}

          {viewMode === 'doc' && (
            <div
              className={`flex-1 min-w-0 ${
                isWorkspaceFullscreen ? 'h-full overflow-y-auto pr-1 pb-6' : ''
              }`}
            >
              <SopDocumentView
                workflow={activeWorkflow}
                myAckForCurrentVersion={myAckForCurrentVersion}
                confirmingAck={confirmingAck}
                onConfirmRead={handleConfirmRead}
                onOpenQcGuide={
                  activeWorkflow.id === 'wf-qc-fashion-wanita'
                    ? () => setIsQcGuideOpen(true)
                    : undefined
                }
              />
            </div>
          )}

          {inspectorOpen && viewMode !== 'doc' && (
            <div
              className={`${
                isWorkspaceFullscreen ? 'lg:h-full' : 'lg:h-[calc(100vh-152px)]'
              } lg:flex lg:flex-col shrink-0`}
            >
              <SopInspectorDrawer
                isOpen={inspectorOpen}
                onClose={() => setInspectorOpen(false)}
                session={session}
                workflow={activeWorkflow}
                node={selectedNode}
                canEdit={canEdit}
                localChecks={localChecks}
                onToggleCheck={handleToggleLocalCheck}
                onUpdateNode={handleUpdateNode}
                onDeleteNode={handleDeleteNode}
                onJumpToNode={(nid) => {
                  setSelectedNodeId(nid);
                  canvasRef.current?.focusNode(nid);
                }}
                onNotify={onShowToast}
              />
            </div>
          )}
        </div>
      ) : null}

      {/* Simulation Floating Banner (Bottom Dock Safe Zone) */}
      {simRunning && simActiveNode && (
        <div
          className={`print:hidden fixed ${
            isWorkspaceFullscreen
              ? 'bottom-4'
              : 'bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-4'
          } left-1/2 -translate-x-1/2 z-[95] w-[94%] max-w-2xl rounded-2xl bg-slate-950/95 text-white border border-amber-500/40 shadow-2xl p-3.5`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[10px] font-extrabold">
                  LANGKAH {simIndex + 1}/{simOrder.length} ({simActiveNode.code})
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30 text-[10px] font-bold truncate max-w-[180px]">
                  {simActiveNode.zone || 'Area Gudang'}
                </span>
                <span className="text-[11px] text-amber-200 font-semibold truncate">
                  {simActiveNode.pic || '-'}
                </span>
              </div>
              <h4 className="font-bold text-xs sm:text-sm text-white truncate">
                {simActiveNode.title}
              </h4>
              <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">{simActiveNode.desc}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleSimStep(-1)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleSimStep(1)}
                className="h-8 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Lanjut</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSimRunning(false)}
                className="w-8 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <SopFieldMapModal
        isOpen={isFieldMapOpen}
        onClose={() => setIsFieldMapOpen(false)}
        workflows={workflows}
        activeWorkflowId={activeWorkflowId}
        onSelectWorkflow={(wfId) => handleSelectWorkflow(wfId)}
      />

      <SopGlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        workflows={workflows}
        onJumpToStep={(wfId, nid) => {
          handleSelectWorkflow(wfId, nid);
          if (viewMode === 'doc') setViewMode('timeline');
          setInspectorOpen(true);
        }}
      />

      {activeWorkflow && (
        <>
          <SopDocMetaModal
            isOpen={metaModal.open}
            mode={metaModal.mode}
            workflow={activeWorkflow}
            totalCount={workflows.length}
            onClose={() => setMetaModal({ open: false, mode: 'edit' })}
            onSave={handleSaveMetaModal}
            onDelete={handleDeleteActiveWorkflow}
          />
          <SopExportModal
            isOpen={isExportOpen}
            onClose={() => setIsExportOpen(false)}
            workflow={activeWorkflow}
            allWorkflows={workflows}
            canEdit={canEdit}
            onImportJson={handleImportJson}
            onResetDefaults={handleResetDefaults}
            onNotify={onShowToast}
          />
          <SopReadStatusModal
            isOpen={isReadStatusOpen}
            onClose={() => setIsReadStatusOpen(false)}
            session={session}
            workflow={activeWorkflow}
            onNotify={onShowToast}
          />
        </>
      )}

      {isAccessModalOpen && canEdit && (
        <div className="print:hidden fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="shrink-0 px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-300" />
                <span>Pengaturan Akses SOP &amp; Alur Kerja</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAccessModalOpen(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <SopAccessSettingsPanel
                session={session}
                onNotify={onShowToast}
                onSaved={() => setIsAccessModalOpen(false)}
                compact
              />
            </div>
          </div>
        </div>
      )}

      <SopQcFashionGuideModal
        isOpen={isQcGuideOpen}
        onClose={() => setIsQcGuideOpen(false)}
        activeWorkflowId={activeWorkflowId}
        onOpenQcWorkflow={() => handleSelectWorkflow('wf-qc-fashion-wanita')}
      />

      <SopConfirmDialog
        isOpen={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onCancel={() => setConfirmDialog((d) => ({ ...d, open: false }))}
        onConfirm={() => {
          const fn = confirmDialog.onConfirm;
          setConfirmDialog((d) => ({ ...d, open: false }));
          fn();
        }}
      />
    </div>
  );
};

export default SopWorkflowView;
