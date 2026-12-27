import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Clock,
  LayoutGrid,
  MapPin,
  Maximize,
  Maximize2,
  Minimize,
  Minus,
  Plus,
  User,
} from 'lucide-react';
import {
  SOP_NODE_HEIGHT_EST,
  SOP_NODE_WIDTH,
  SopWorkflowModule,
  SopWorkflowNode,
  ensureSopSteps,
  formatSopPics,
  getSopNodeTypeMeta,
  parseSopPics,
} from '../../data/defaultSopWorkflows';
import { SopNodeVisual } from './SopFieldIllustrations';

export interface SopFlowchartCanvasHandle {
  fitToScreen: () => void;
  focusNode: (nodeId: string) => void;
}

export interface SopFlowchartCanvasProps {
  workflow: SopWorkflowModule;
  selectedNodeId: string | null;
  simActiveNodeId: string | null;
  canEdit: boolean;
  highlightNodeIds?: Set<string> | null;
  onSelectNode: (nodeId: string, openInspector?: boolean) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onQuickAddNext: (parentNodeId: string) => void;
  onAddStep: () => void;
  onAutoLayout: () => void;
  externalFullscreen?: boolean;
  onToggleExternalFullscreen?: () => void;
}

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.6;

export const SopFlowchartCanvas = React.forwardRef<SopFlowchartCanvasHandle, SopFlowchartCanvasProps>(
  (
    {
      workflow,
      selectedNodeId,
      simActiveNodeId,
      canEdit,
      highlightNodeIds = null,
      onSelectNode,
      onMoveNode,
      onQuickAddNext,
      onAddStep,
      onAutoLayout,
      externalFullscreen,
      onToggleExternalFullscreen,
    },
    ref
  ) => {
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const [nodeSizes, setNodeSizes] = useState<Map<string, { w: number; h: number }>>(new Map());

    const [zoom, setZoom] = useState(0.9);
    const [pan, setPan] = useState({ x: 24, y: 20 });
    const [internalFullscreen, setInternalFullscreen] = useState(false);

    const isFullscreen =
      typeof externalFullscreen === 'boolean' ? externalFullscreen : internalFullscreen;
    const toggleFullscreen = useCallback(() => {
      if (onToggleExternalFullscreen) {
        onToggleExternalFullscreen();
      } else {
        setInternalFullscreen((v) => !v);
      }
    }, [onToggleExternalFullscreen]);

    const panStateRef = useRef<{
      active: boolean;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
    }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

    const dragNodeRef = useRef<{
      nodeId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      moved: boolean;
    } | null>(null);

    const [draggingPos, setDraggingPos] = useState<{ id: string; x: number; y: number } | null>(null);

    const nodes = useMemo(() => workflow.nodes || [], [workflow.nodes]);

    // Measure actual card heights cleanly when workflow/nodes change
    useEffect(() => {
      const raf = requestAnimationFrame(() => {
        const next = new Map<string, { w: number; h: number }>();
        nodeRefs.current.forEach((el, id) => {
          if (el) {
            next.set(id, {
              w: el.offsetWidth || SOP_NODE_WIDTH,
              h: el.offsetHeight || SOP_NODE_HEIGHT_EST,
            });
          }
        });
        setNodeSizes(next);
      });
      return () => cancelAnimationFrame(raf);
    }, [workflow.id, nodes.length]);

    const getBounds = useCallback(() => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        const sz = nodeSizes.get(n.id);
        const w = sz?.w || SOP_NODE_WIDTH;
        const h = sz?.h || SOP_NODE_HEIGHT_EST;
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + w);
        maxY = Math.max(maxY, n.y + h);
      }
      return { minX, minY, maxX, maxY };
    }, [nodes, nodeSizes]);

    // Readable initial view: prioritize width (~82%-100%), anchored neatly at top
    const initReadableView = useCallback(() => {
      const vp = viewportRef.current;
      if (!vp || nodes.length === 0) return;

      const { minX, minY, maxX, maxY } = getBounds();
      const contentW = Math.max(320, maxX - minX);
      const vpW = Math.max(320, vp.clientWidth);

      const widthScale = (vpW - 64) / contentW;
      const targetScale = Math.min(1.0, Math.max(0.82, widthScale));
      const rounded = Math.round(targetScale * 100) / 100;

      const scaledW = contentW * rounded;
      const nextPanX =
        scaledW <= vpW - 32
          ? Math.round((vpW - scaledW) / 2 - minX * rounded)
          : Math.round(28 - minX * rounded);

      const scaledH = (maxY - minY) * rounded;
      const vpH = Math.max(280, vp.clientHeight);
      const nextPanY =
        scaledH <= vpH - 48
          ? Math.round((vpH - scaledH) / 2 - minY * rounded)
          : Math.round(52 - minY * rounded);

      setZoom(rounded);
      setPan({ x: nextPanX, y: nextPanY });
    }, [nodes.length, getBounds]);

    // Fit full diagram inside viewport (tighter padding for larger fit scale)
    const fitToScreen = useCallback(() => {
      const vp = viewportRef.current;
      if (!vp || nodes.length === 0) return;

      const { minX, minY, maxX, maxY } = getBounds();
      const contentW = Math.max(320, maxX - minX + 40);
      const contentH = Math.max(300, maxY - minY + 72);
      const vpW = Math.max(320, vp.clientWidth);
      const vpH = Math.max(280, vp.clientHeight);

      const fitScale = Math.min(1.0, Math.max(MIN_ZOOM, Math.min(vpW / contentW, vpH / contentH)));
      const rounded = Math.round(fitScale * 100) / 100;
      setZoom(rounded);
      setPan({
        x: Math.round((vpW - (maxX - minX) * rounded) / 2 - minX * rounded),
        y: Math.round(Math.max(44, (vpH - (maxY - minY) * rounded) / 2 - minY * rounded)),
      });
    }, [nodes.length, getBounds]);

    const focusNode = useCallback(
      (nodeId: string) => {
        const vp = viewportRef.current;
        const target = nodes.find((n) => n.id === nodeId);
        if (!vp || !target) return;
        const sz = nodeSizes.get(target.id);
        const w = sz?.w || SOP_NODE_WIDTH;
        const h = sz?.h || SOP_NODE_HEIGHT_EST;
        const targetZoom = Math.max(0.82, Math.min(1.1, zoom));
        setZoom(targetZoom);
        setPan({
          x: Math.round(vp.clientWidth / 2 - (target.x + w / 2) * targetZoom),
          y: Math.round(vp.clientHeight / 2 - (target.y + h / 2) * targetZoom),
        });
      },
      [nodes, nodeSizes, zoom]
    );

    const resetZoom100 = useCallback(() => {
      const vp = viewportRef.current;
      if (!vp || nodes.length === 0) {
        setZoom(1);
        return;
      }
      const target = nodes.find((n) => n.id === selectedNodeId) || nodes[0];
      const sz = nodeSizes.get(target.id);
      const w = sz?.w || SOP_NODE_WIDTH;
      const h = sz?.h || SOP_NODE_HEIGHT_EST;
      setZoom(1);
      setPan({
        x: Math.round(vp.clientWidth / 2 - (target.x + w / 2)),
        y: Math.round(Math.max(52, vp.clientHeight / 2 - (target.y + h / 2))),
      });
    }, [nodes, nodeSizes, selectedNodeId]);

    useImperativeHandle(ref, () => ({ fitToScreen, focusNode }), [fitToScreen, focusNode]);

    // Apply readable default view (~82%-100%) on initial load or module switch
    useEffect(() => {
      const t = window.setTimeout(initReadableView, 70);
      return () => window.clearTimeout(t);
    }, [workflow.id]); // eslint-disable-line react-hooks/exhaustive-deps

    // Exit internal fullscreen on Escape & re-center neatly on fullscreen toggle
    useEffect(() => {
      if (!internalFullscreen || onToggleExternalFullscreen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setInternalFullscreen(false);
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [internalFullscreen, onToggleExternalFullscreen]);

    useEffect(() => {
      const t = window.setTimeout(initReadableView, 60);
      return () => window.clearTimeout(t);
    }, [isFullscreen]); // eslint-disable-line react-hooks/exhaustive-deps

    // Native non-passive wheel handler: scroll pans canvas, Shift+scroll pans X, Ctrl/Cmd+scroll zooms
    useEffect(() => {
      const vp = viewportRef.current;
      if (!vp) return;

      const handleWheel = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.08 : -0.08;
          setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z + delta) * 100) / 100)));
          return;
        }
        e.preventDefault();
        const moveX = e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) ? e.deltaY : e.deltaX;
        const moveY = e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) ? 0 : e.deltaY;
        setPan((prev) => ({
          x: Math.round(prev.x - moveX),
          y: Math.round(prev.y - moveY),
        }));
      };

      vp.addEventListener('wheel', handleWheel, { passive: false });
      return () => vp.removeEventListener('wheel', handleWheel);
    }, []);

    // Panning handlers (mouse + 1-finger touch on background)
    const startPan = (clientX: number, clientY: number) => {
      panStateRef.current = {
        active: true,
        startX: clientX,
        startY: clientY,
        origX: pan.x,
        origY: pan.y,
      };
    };

    useEffect(() => {
      const handleMouseMove = (e: MouseEvent) => {
        if (dragNodeRef.current) {
          const d = dragNodeRef.current;
          const dx = (e.clientX - d.startX) / zoom;
          const dy = (e.clientY - d.startY) / zoom;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
          const nx = Math.max(10, Math.round(d.origX + dx));
          const ny = Math.max(10, Math.round(d.origY + dy));
          setDraggingPos({ id: d.nodeId, x: nx, y: ny });
          return;
        }
        if (panStateRef.current.active) {
          const p = panStateRef.current;
          setPan({
            x: p.origX + (e.clientX - p.startX),
            y: p.origY + (e.clientY - p.startY),
          });
        }
      };

      const handleTouchMove = (e: TouchEvent) => {
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        if (dragNodeRef.current) {
          e.preventDefault();
          const d = dragNodeRef.current;
          const dx = (touch.clientX - d.startX) / zoom;
          const dy = (touch.clientY - d.startY) / zoom;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
          setDraggingPos({
            id: d.nodeId,
            x: Math.max(10, Math.round(d.origX + dx)),
            y: Math.max(10, Math.round(d.origY + dy)),
          });
          return;
        }
        if (panStateRef.current.active) {
          e.preventDefault();
          const p = panStateRef.current;
          setPan({
            x: p.origX + (touch.clientX - p.startX),
            y: p.origY + (touch.clientY - p.startY),
          });
        }
      };

      const handleEnd = () => {
        if (dragNodeRef.current) {
          const d = dragNodeRef.current;
          dragNodeRef.current = null;
          setDraggingPos((prev) => {
            if (prev && prev.id === d.nodeId && d.moved) {
              onMoveNode(d.nodeId, prev.x, prev.y);
            }
            return null;
          });
        }
        panStateRef.current.active = false;
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleEnd);
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('touchend', handleEnd);
      window.addEventListener('touchcancel', handleEnd);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleEnd);
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchend', handleEnd);
        window.removeEventListener('touchcancel', handleEnd);
      };
    }, [zoom, onMoveNode]);

    const getEffectivePos = useCallback(
      (n: SopWorkflowNode) => {
        if (draggingPos && draggingPos.id === n.id) {
          return { x: draggingPos.x, y: draggingPos.y };
        }
        return { x: n.x, y: n.y };
      },
      [draggingPos]
    );

    const edges = useMemo(() => {
      const nodeEntries: Array<{ node: SopWorkflowNode; x: number; y: number; w: number; h: number; cx: number; cy: number }> = [];
      const nodeMap = new Map<string, { node: SopWorkflowNode; x: number; y: number; w: number; h: number; cx: number; cy: number }>();

      for (const n of nodes) {
        const pos = getEffectivePos(n);
        const sz = nodeSizes.get(n.id);
        const w = sz?.w || SOP_NODE_WIDTH;
        const h = sz?.h || SOP_NODE_HEIGHT_EST;
        const entry = { node: n, x: pos.x, y: pos.y, w, h, cx: pos.x + w / 2, cy: pos.y + h / 2 };
        nodeEntries.push(entry);
        nodeMap.set(n.id, entry);
      }

      const list: Array<{
        key: string;
        d: string;
        mx: number;
        my: number;
        label: string;
        isActive: boolean;
      }> = [];

      for (const src of nodes) {
        const s = nodeMap.get(src.id);
        if (!s || !Array.isArray(src.next)) continue;

        src.next.forEach((conn, idx) => {
          const t = nodeMap.get(conn.targetId);
          if (!t) return;

          const dx = t.cx - s.cx;
          const dy = t.cy - s.cy;

          // Detect if a horizontal edge skips across another card on the same row
          const sameRow = Math.abs(dy) < 70;
          const spanMinX = Math.min(s.cx, t.cx);
          const spanMaxX = Math.max(s.cx, t.cx);
          const hasIntermediateCard =
            sameRow &&
            nodeEntries.some(
              (other) =>
                other.node.id !== s.node.id &&
                other.node.id !== t.node.id &&
                other.cx > spanMinX + 40 &&
                other.cx < spanMaxX - 40 &&
                Math.abs(other.cy - s.cy) < 110
            );

          let x1: number, y1: number, x2: number, y2: number, cx1: number, cy1: number, cx2: number, cy2: number;
          let mx: number, my: number;

          if (hasIntermediateCard) {
            // Smart bottom arc so skip edges never slice through intermediate cards
            x1 = s.cx;
            y1 = s.y + s.h;
            x2 = t.cx;
            y2 = t.y + t.h;
            const arcY = Math.max(y1, y2) + 64;
            cx1 = x1;
            cy1 = arcY;
            cx2 = x2;
            cy2 = arcY;
            mx = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
            my = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
          } else if (Math.abs(dx) >= Math.abs(dy)) {
            if (dx >= 0) {
              x1 = s.x + s.w;
              y1 = s.cy;
              x2 = t.x;
              y2 = t.cy;
            } else {
              x1 = s.x;
              y1 = s.cy;
              x2 = t.x + t.w;
              y2 = t.cy;
            }
            const curve = Math.max(48, Math.abs(x2 - x1) * 0.45);
            cx1 = x1 + (dx >= 0 ? curve : -curve);
            cy1 = y1;
            cx2 = x2 - (dx >= 0 ? curve : -curve);
            cy2 = y2;
            mx = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
            my = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
          } else {
            if (dy >= 0) {
              x1 = s.cx;
              y1 = s.y + s.h;
              x2 = t.cx;
              y2 = t.y;
            } else {
              x1 = s.cx;
              y1 = s.y;
              x2 = t.cx;
              y2 = t.y + t.h;
            }
            const curve = Math.max(45, Math.abs(y2 - y1) * 0.45);
            cx1 = x1;
            cy1 = y1 + (dy >= 0 ? curve : -curve);
            cx2 = x2;
            cy2 = y2 - (dy >= 0 ? curve : -curve);
            mx = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
            my = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
          }

          const isActive = src.id === selectedNodeId || src.id === simActiveNodeId;

          list.push({
            key: `${src.id}_${conn.targetId}_${idx}`,
            d: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
            mx,
            my,
            label: conn.label || '',
            isActive,
          });
        });
      }
      return list;
    }, [nodes, nodeSizes, getEffectivePos, selectedNodeId, simActiveNodeId]);

    const glassPillClass =
      'bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm border border-slate-200/90 dark:border-slate-700/90 shadow-sm';

    return (
      <div
        className={`relative flex-1 flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 ${
          !onToggleExternalFullscreen && isFullscreen
            ? 'fixed inset-0 z-[85] rounded-none border-0'
            : 'min-h-[540px] rounded-2xl border border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Top-Left Floating Doc Badge & Subtle Hint */}
        <div className="print:hidden pointer-events-none absolute top-3 left-3 z-30 flex items-center gap-2">
          <div className={`pointer-events-auto px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-[11px] ${glassPillClass}`}>
            <span className="font-mono font-extrabold px-1.5 py-0.5 rounded-md bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900">
              {workflow.docCode}
            </span>
            <span className="hidden md:inline text-slate-500 dark:text-slate-400 font-medium">
              {canEdit
                ? 'Scroll geser • Ctrl+Scroll zoom • Seret kartu'
                : 'Scroll geser • Ctrl+Scroll zoom • Klik kartu'}
            </span>
          </div>
        </div>

        {/* Top-Right Floating Actions (Add, Auto-Layout, Fullscreen) */}
        <div className="print:hidden absolute top-3 right-3 z-30 flex items-center gap-1.5 flex-wrap justify-end">
          {canEdit && (
            <div className={`p-1 rounded-xl flex items-center gap-1 ${glassPillClass}`}>
              <button
                type="button"
                onClick={onAddStep}
                className="h-7 px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Langkah</span>
              </button>
              <button
                type="button"
                onClick={onAutoLayout}
                title="Rapikan posisi kartu otomatis"
                className="h-7 px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Rapikan</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Buka Layar Penuh'}
            className={`h-9 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${glassPillClass}`}
          >
            {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Keluar' : 'Layar Penuh'}</span>
          </button>
        </div>

        {/* Bottom-Right Floating Zoom Controls (Left-aligned on mobile to avoid chat FAB overlap) */}
        <div className={`print:hidden absolute bottom-3 left-3 sm:left-auto sm:right-3 z-30 p-1 rounded-xl flex items-center gap-1 ${glassPillClass}`}>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - 0.1) * 100) / 100))}
            title="Perkecil"
            className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetZoom100}
            title="Klik untuk reset ke 100%"
            className="h-9 sm:h-7 px-2 rounded-lg text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[46px] text-center cursor-pointer tabular-nums"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + 0.1) * 100) / 100))}
            title="Perbesar"
            className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={fitToScreen}
            title="Sesuaikan seluruh alur agar pas di layar"
            className="h-9 sm:h-7 px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pas Layar</span>
          </button>
        </div>

        {/* Viewport */}
        <div
          ref={viewportRef}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('.sop-wf-node') || (e.target as HTMLElement).closest('button')) return;
            startPan(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            if ((e.target as HTMLElement).closest('.sop-wf-node') || (e.target as HTMLElement).closest('button')) return;
            startPan(e.touches[0].clientX, e.touches[0].clientY);
          }}
          className="relative flex-1 overflow-hidden sop-canvas-grid cursor-grab active:cursor-grabbing select-none touch-none"
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{
              width: '2800px',
              height: '1800px',
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {/* SVG Edges */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" style={{ zIndex: 15 }}>
              <defs>
                <marker id="sopArrowNormal" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                </marker>
                <marker id="sopArrowActive" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
                </marker>
              </defs>
              {edges.map((edge) => (
                <path
                  key={edge.key}
                  d={edge.d}
                  fill="none"
                  stroke={edge.isActive ? '#d97706' : '#94a3b8'}
                  strokeWidth={edge.isActive ? 2.8 : 2.1}
                  markerEnd={edge.isActive ? 'url(#sopArrowActive)' : 'url(#sopArrowNormal)'}
                  className="sop-edge-animated"
                />
              ))}
            </svg>

            {/* Nodes */}
            <div className="absolute inset-0">
              {nodes.map((node) => {
                const pos = getEffectivePos(node);
                const meta = getSopNodeTypeMeta(node.type);
                const isSelected = node.id === selectedNodeId;
                const isSimActive = node.id === simActiveNodeId;
                const isDimmed = highlightNodeIds !== null && !highlightNodeIds.has(node.id);
                const sopSteps = ensureSopSteps(node);
                const nodePics = parseSopPics(node.pic, node.pics);
                const allPicSet = new Set<string>(nodePics);
                sopSteps.forEach((s) => parseSopPics(s.pic, s.pics).forEach((p) => allPicSet.add(p)));
                const extraPicCount = Math.max(0, allPicSet.size - 1);
                const primaryPicLabel = nodePics[0] || Array.from(allPicSet)[0] || '-';
                const fullPicTitle = formatSopPics(Array.from(allPicSet)) || '-';

                const cardStateClass = isSimActive
                  ? 'sop-sim-active'
                  : isSelected
                  ? 'border-indigo-500 dark:border-indigo-400 shadow-xl ring-4 ring-indigo-500/15 z-20'
                  : `${meta.borderClass} shadow-md hover:shadow-lg z-10`;

                return (
                  <div
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.id, el);
                      else nodeRefs.current.delete(node.id);
                    }}
                    style={{ left: pos.x, top: pos.y, width: `${SOP_NODE_WIDTH}px` }}
                    onMouseDown={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      e.stopPropagation();
                      onSelectNode(node.id, false);
                      if (canEdit) {
                        dragNodeRef.current = {
                          nodeId: node.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: node.x,
                          origY: node.y,
                          moved: false,
                        };
                      }
                    }}
                    onTouchStart={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      if (e.touches.length !== 1) return;
                      e.stopPropagation();
                      if (canEdit) {
                        dragNodeRef.current = {
                          nodeId: node.id,
                          startX: e.touches[0].clientX,
                          startY: e.touches[0].clientY,
                          origX: node.x,
                          origY: node.y,
                          moved: false,
                        };
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectNode(node.id, true);
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      if (!canEdit) onSelectNode(node.id, false);
                    }}
                    className={`sop-wf-node absolute rounded-2xl bg-white dark:bg-slate-900 border-2 transition-opacity ${
                      canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                    } ${cardStateClass} ${isDimmed ? 'opacity-30' : 'opacity-100'}`}
                  >
                    <div className={`h-1.5 w-full rounded-t-[14px] ${meta.barClass}`} />
                    <div className="p-2.5">
                      <div className="flex items-center justify-between gap-1.5 mb-2">
                        <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-amber-300 dark:text-slate-900">
                          {node.code}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>

                      <div className="w-full h-[104px] rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden p-1.5 mb-2">
                        <SopNodeVisual customImg={node.customImg} animKey={node.anim} alt={node.title} />
                      </div>

                      <h3 className="font-bold text-[12.5px] text-slate-900 dark:text-white leading-snug mb-1.5 line-clamp-2">
                        {node.title}
                      </h3>

                      <div className="space-y-1 mb-2">
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-700 dark:text-slate-300 font-semibold truncate" title={fullPicTitle}>
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {primaryPicLabel}
                            {extraPicCount > 0 ? ` (+${extraPicCount} PIC)` : ''}
                          </span>
                        </div>
                        {node.zone && (
                          <div className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/60 flex items-center gap-1 text-[10px] font-semibold text-sky-900 dark:text-sky-200 truncate">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{node.zone}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[10px]">
                        <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium truncate">
                          <Clock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="text-amber-700 dark:text-amber-300 font-semibold truncate">
                            {node.sla || '-'}
                          </span>
                          <ClipboardList className="w-2.5 h-2.5 shrink-0 ml-0.5" />
                          <span>{sopSteps.length}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectNode(node.id, true);
                            }}
                            className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-800 font-bold transition cursor-pointer"
                          >
                            {canEdit ? 'SOP' : 'Detail'}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onQuickAddNext(node.id);
                              }}
                              className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-slate-200 hover:text-white dark:hover:text-slate-900 font-bold transition cursor-pointer"
                            >
                              + Next
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Edge Labels Top Layer */}
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 25 }}>
              {edges.map(
                (edge) =>
                  edge.label && (
                    <div
                      key={`lbl_${edge.key}`}
                      style={{
                        left: edge.mx,
                        top: edge.my,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className={`absolute px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shadow-xs border ${
                        edge.isActive
                          ? 'bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-600'
                          : 'bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {edge.label}
                    </div>
                  )
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

SopFlowchartCanvas.displayName = 'SopFlowchartCanvas';
