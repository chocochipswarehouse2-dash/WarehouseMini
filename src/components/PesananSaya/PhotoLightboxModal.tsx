import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ImageOff,
} from 'lucide-react';
import {
  getGoogleDriveViewerUrl,
  getHighResPhotoUrl,
  normalizePhotoUrlList,
} from '../../utils/alterationUtils';

interface PhotoLightboxModalProps {
  photoUrl: string | null;
  photos?: string[];
  onClose: () => void;
  title?: string;
}

const ZOOM_STEPS = [1, 1.5, 2, 3];

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  photoUrl,
  photos,
  onClose,
  title = 'Dokumentasi Foto Alterasi',
}) => {
  const gallery = useMemo(() => {
    const merged = normalizePhotoUrlList(photos, photoUrl);
    return merged;
  }, [photos, photoUrl]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fallbackRaw, setFallbackRaw] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (!photoUrl) return;
    const idx = gallery.indexOf(photoUrl);
    setCurrentIndex(idx >= 0 ? idx : 0);
    setZoom(1);
    setFallbackRaw(false);
    setImgError(false);
  }, [photoUrl, gallery]);

  useEffect(() => {
    setZoom(1);
    setFallbackRaw(false);
    setImgError(false);
  }, [currentIndex]);

  useEffect(() => {
    if (!photoUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && gallery.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % gallery.length);
      } else if (e.key === 'ArrowLeft' && gallery.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => ZOOM_STEPS.find((s) => s > z) || z);
      } else if (e.key === '-') {
        setZoom((z) => [...ZOOM_STEPS].reverse().find((s) => s < z) || 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photoUrl, gallery.length, onClose]);

  if (!photoUrl || gallery.length === 0) return null;

  const activeRawUrl = gallery[currentIndex] || photoUrl;
  const displaySrc = fallbackRaw ? activeRawUrl : getHighResPhotoUrl(activeRawUrl);
  const driveViewerUrl = getGoogleDriveViewerUrl(activeRawUrl);
  const hasMultiple = gallery.length > 1;

  const handleZoomIn = () => {
    setZoom((z) => ZOOM_STEPS.find((s) => s > z) || z);
  };

  const handleZoomOut = () => {
    setZoom((z) => [...ZOOM_STEPS].reverse().find((s) => s < z) || 1);
  };

  const handleToggleZoom = () => {
    setZoom((z) => (z > 1 ? 1 : 2));
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/92 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[94vh] bg-slate-900 rounded-2xl overflow-hidden border border-slate-700/80 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Toolbar */}
        <div className="px-3 sm:px-4 py-2.5 bg-slate-900/95 border-b border-slate-700/80 flex items-center justify-between gap-2 text-white flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-100 truncate">{title}</span>
            {hasMultiple && (
              <span className="text-[10.5px] font-mono font-bold bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/40 shrink-0">
                {currentIndex + 1} / {gallery.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Zoom Controls */}
            <div className="inline-flex items-center bg-slate-800 rounded-lg border border-slate-700 p-0.5">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= 1}
                className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35 rounded-md hover:bg-slate-700 transition-colors cursor-pointer"
                title="Perkecil"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono font-bold text-slate-200 min-w-[42px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35 rounded-md hover:bg-slate-700 transition-colors cursor-pointer"
                title="Perbesar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="p-1.5 text-slate-300 hover:text-white rounded-md hover:bg-slate-700 transition-colors cursor-pointer"
                  title="Reset 100%"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <a
              href={driveViewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Buka di Drive</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Tutup foto"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Image Viewport */}
        <div className="relative flex-1 min-h-[50vh] overflow-auto p-3 sm:p-4 flex items-center justify-center bg-black/60">
          {hasMultiple && (
            <>
              <button
                type="button"
                onClick={() => setCurrentIndex((prev) => (prev - 1 + gallery.length) % gallery.length)}
                className="fixed sm:absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-slate-900/85 hover:bg-slate-800 text-white border border-slate-600 flex items-center justify-center shadow-lg cursor-pointer"
                aria-label="Foto sebelumnya"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentIndex((prev) => (prev + 1) % gallery.length)}
                className="fixed sm:absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-slate-900/85 hover:bg-slate-800 text-white border border-slate-600 flex items-center justify-center shadow-lg cursor-pointer"
                aria-label="Foto berikutnya"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {imgError ? (
            <div className="flex flex-col items-center justify-center text-center p-6 text-slate-300 space-y-3">
              <ImageOff className="w-10 h-10 text-slate-500" />
              <div className="text-sm font-semibold">Pratinjau foto gagal dimuat di browser</div>
              <a
                href={driveViewerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka File Asli di Google Drive</span>
              </a>
            </div>
          ) : (
            <img
              src={displaySrc}
              alt="Dokumentasi Alterasi"
              onClick={handleToggleZoom}
              onError={() => {
                if (!fallbackRaw && displaySrc !== activeRawUrl) {
                  setFallbackRaw(true);
                } else {
                  setImgError(true);
                }
              }}
              style={
                zoom > 1
                  ? { width: `${zoom * 100}%`, maxWidth: 'none', maxHeight: 'none' }
                  : undefined
              }
              className={`rounded-lg shadow-lg transition-all duration-150 select-none ${
                zoom > 1
                  ? 'cursor-zoom-out h-auto'
                  : 'max-h-[74vh] w-auto max-w-full object-contain cursor-zoom-in'
              }`}
            />
          )}
        </div>

        {/* Thumbnail Strip when multiple photos exist */}
        {hasMultiple && (
          <div className="px-3 py-2 bg-slate-900/95 border-t border-slate-800 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar">
            {gallery.map((url, idx) => (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                className={`relative w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                  idx === currentIndex
                    ? 'border-indigo-400 ring-2 ring-indigo-500/40 scale-105'
                    : 'border-slate-700 opacity-65 hover:opacity-100'
                }`}
              >
                <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
