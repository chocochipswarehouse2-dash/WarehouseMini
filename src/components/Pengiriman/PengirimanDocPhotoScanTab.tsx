import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  Camera,
  ImagePlus,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  RefreshCw,
  Save,
  ZoomIn,
  FileCheck2,
  Store,
  Send,
  X,
  Check,
  Zap,
  ZapOff,
  SwitchCamera,
  Box,
} from 'lucide-react';
import {
  LocationStamp,
  PengirimanStoreReport,
  SatuanPengirimanStore,
} from '../../types';
import { applyPhotoWatermark } from '../../services/penerimaanBarang';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import {
  savePengirimanStoreBatch,
  findDuplicateNoSjConflicts,
  DuplicateNoSjConflict,
  estimateKoliFromPcs,
  ESTIMATED_PCS_PER_KOLI,
} from '../../services/pengirimanStore';
import { getLocalDbMeta, setLocalDbMeta } from '../../services/localDb';
import {
  StoreOptionLite,
  PreparedScanPhoto,
  prepareDocumentPhotoForScan,
  parsePenerimaanDocumentPhoto,
} from '../../services/penerimaanDocumentScanService';
import { SearchableSelect } from '../common/SearchableSelect';
import { NumberInput } from '../common/NumberInput';

type CardScanStatus = 'reading' | 'ready' | 'needs_check' | 'error' | 'uploading' | 'saved';

interface PengirimanScanDocCard {
  id: string;
  fileName: string;
  preparedPhoto: PreparedScanPhoto;
  status: CardScanStatus;
  errorMessage?: string;
  selected: boolean;
  storeTujuan: string;
  noSuratJalan: string;
  deskripsi: string;
  qty: number | '';
  satuan: SatuanPengirimanStore;
  keterangan: string;
  warnings: string[];
  uploadedGdriveUrl?: string;
}

interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

interface PengirimanDocPhotoScanTabProps {
  stores: StoreOptionLite[];
  existingReports: PengirimanStoreReport[];
  picNama: string;
  picUsername: string;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onOpenPhotoLightbox: (url: string, title?: string) => void;
  onBatchSaved: (savedCount: number) => void;
}

const PARSE_CONCURRENCY = 3;
const UPLOAD_CONCURRENCY = 3;
const PENGIRIMAN_SCAN_DRAFT_IDB_KEY = 'wms_pengiriman_doc_scan_draft_v1';

function getRearCameraPriorityScore(device: VideoDeviceOption, index: number): number {
  const label = (device.label || '').toLowerCase();
  const isFront = /\b(front|depan|user|selfie|truedepth)\b/i.test(label);
  const isBack = /\b(back|rear|belakang|environment)\b/i.test(label);
  const isCamera0 = /\bcamera\s*(?:2\s+)?0\b/i.test(label);
  const isAux = /\b(ultra[\s-]?wide|wide[\s-]?angle\s*0\.5|macro|telephoto|tele|depth|tof|mono|infrared|ir)\b/i.test(label);
  const numMatch = label.match(/\bcamera\s*(?:2\s+)?(\d+)\b/i);
  const camNum = numMatch ? parseInt(numMatch[1], 10) : 99;

  if (isCamera0 && !isFront) return isBack ? 0 : 1;
  if (isBack && !isFront) return (isAux ? 100 : 10) + Math.min(camNum, 80);
  if (!isFront) return 200 + index;
  return 300 + Math.min(camNum, 80) + index * 0.01;
}

function sortVideoDevicesByRearPriority(devices: MediaDeviceInfo[]): VideoDeviceOption[] {
  return devices
    .filter((d) => d.kind === 'videoinput' && Boolean(d.deviceId))
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `Kamera ${idx + 1}`,
      _score: getRearCameraPriorityScore({ deviceId: d.deviceId, label: d.label }, idx),
    }))
    .sort((a, b) => a._score - b._score)
    .map(({ deviceId, label }) => ({ deviceId, label }));
}

function matchStoreOptionName(rawCandidate: string, stores: StoreOptionLite[]): string {
  const clean = String(rawCandidate || '').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower === 'warehouse' || lower.includes('general affair') || lower.includes('finance')) {
    return '';
  }
  const exact = stores.find((s) => s.nama.trim().toLowerCase() === lower || s.id?.trim().toLowerCase() === lower);
  if (exact) return exact.nama;
  const partial = stores.find(
    (s) => s.nama.trim().toLowerCase().includes(lower) || lower.includes(s.nama.trim().toLowerCase())
  );
  return partial ? partial.nama : '';
}

function getCachedGpsQuick(): Promise<LocationStamp | undefined> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(undefined);
      return;
    }
    let settled = false;
    const finish = (val?: LocationStamp) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(undefined), 2500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        finish({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp).toISOString(),
        });
      },
      () => {
        clearTimeout(timer);
        finish(undefined);
      },
      { enableHighAccuracy: false, timeout: 2200, maximumAge: 300000 }
    );
  });
}

export const PengirimanDocPhotoScanTab: React.FC<PengirimanDocPhotoScanTabProps> = ({
  stores,
  existingReports,
  picNama,
  picUsername,
  onShowToast,
  onOpenPhotoLightbox,
  onBatchSaved,
}) => {
  const [useWatermark, setUseWatermark] = useState<boolean>(true);
  const [cards, setCards] = useState<PengirimanScanDocCard[]>([]);
  const [draftHydrated, setDraftHydrated] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitProgressText, setSubmitProgressText] = useState<string>('');
  const [duplicateSjConfirm, setDuplicateSjConfirm] = useState<DuplicateNoSjConflict[] | null>(null);

  // In-App Live Camera Modal State (aman di Android/iOS PWA tanpa OS tab kill)
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState<boolean>(false);
  const [cameraShotMode, setCameraShotMode] = useState<'multi' | 'single'>('multi');
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);
  const [isCapturingShot, setIsCapturingShot] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [sessionCapturedCount, setSessionCapturedCount] = useState<number>(0);
  const [lastCapturedThumb, setLastCapturedThumb] = useState<string>('');
  const [captureFlashEffect, setCaptureFlashEffect] = useState<boolean>(false);
  const [availableCameras, setAvailableCameras] = useState<VideoDeviceOption[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [isTorchOn, setIsTorchOn] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryFileInputRef = useRef<HTMLInputElement | null>(null);

  const storesRef = useRef(stores);
  useEffect(() => {
    storesRef.current = stores;
  }, [stores]);

  // Hydrate IndexedDB draft
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await getLocalDbMeta<{ updatedAt: number; cards: PengirimanScanDocCard[] }>(
          PENGIRIMAN_SCAN_DRAFT_IDB_KEY
        );
        if (!active) return;
        if (saved && Array.isArray(saved.cards) && saved.cards.length > 0) {
          const ageMs = Date.now() - (Number(saved.updatedAt) || 0);
          if (ageMs < 24 * 60 * 60 * 1000) {
            const normalized = saved.cards
              .filter((c) => Boolean(c?.id && c?.preparedPhoto?.dataUrl))
              .map((c) => ({
                ...c,
                status:
                  c.status === 'reading' || c.status === 'uploading'
                    ? ('needs_check' as CardScanStatus)
                    : c.status,
              }));
            if (normalized.length > 0) setCards(normalized);
          } else {
            await setLocalDbMeta(PENGIRIMAN_SCAN_DRAFT_IDB_KEY, null);
          }
        }
      } catch {
        // optional
      } finally {
        if (active) setDraftHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auto-save IndexedDB draft
  useEffect(() => {
    if (!draftHydrated) return;
    const timer = window.setTimeout(() => {
      const payload =
        cards.length > 0 ? { updatedAt: Date.now(), cards: cards.slice(0, 20) } : null;
      void setLocalDbMeta(PENGIRIMAN_SCAN_DRAFT_IDB_KEY, payload).catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [cards, draftHydrated]);

  const stopLiveCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
      videoRef.current.srcObject = null;
    }
    setIsCameraReady(false);
    setTorchSupported(false);
    setIsTorchOn(false);
  }, []);

  const startLiveCameraStream = useCallback(
    async (requestedDeviceId?: string) => {
      stopLiveCamera();
      setCameraError('');
      setIsCameraReady(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Browser tidak mendukung kamera langsung. Silakan gunakan tombol "Pilih dari Galeri".'
        );
        return;
      }

      const tryGetStream = (videoConstraint: MediaTrackConstraints | boolean) =>
        navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });

      try {
        let preferredId = requestedDeviceId || '';
        if (!preferredId && navigator.mediaDevices.enumerateDevices) {
          try {
            const initialDevs = await navigator.mediaDevices.enumerateDevices();
            const sortedInitial = sortVideoDevicesByRearPriority(initialDevs);
            if (
              sortedInitial.length > 0 &&
              sortedInitial.some((d) => d.label && !d.label.startsWith('Kamera '))
            ) {
              setAvailableCameras(sortedInitial);
              preferredId = sortedInitial[0].deviceId;
            }
          } catch {}
        }

        let mediaStream: MediaStream | null = null;
        const attempts: Array<MediaTrackConstraints | boolean> = preferredId
          ? [
              {
                deviceId: { exact: preferredId },
                width: { ideal: 1600, max: 1920 },
                height: { ideal: 1200, max: 1920 },
              },
              { deviceId: { exact: preferredId } },
              { facingMode: { ideal: 'environment' } },
              true,
            ]
          : [
              {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1600, max: 1920 },
                height: { ideal: 1200, max: 1920 },
              },
              { facingMode: 'environment' },
              true,
            ];

        let lastErr: any = null;
        for (const constraint of attempts) {
          try {
            mediaStream = await tryGetStream(constraint);
            break;
          } catch (err) {
            lastErr = err;
          }
        }
        if (!mediaStream) throw lastErr || new Error('Kamera tidak dapat dibuka.');

        if (navigator.mediaDevices.enumerateDevices) {
          try {
            const devs = await navigator.mediaDevices.enumerateDevices();
            const sorted = sortVideoDevicesByRearPriority(devs);
            if (sorted.length > 0) {
              setAvailableCameras(sorted);
              const currentDeviceId = mediaStream.getVideoTracks()[0]?.getSettings?.()?.deviceId || '';
              if (
                !requestedDeviceId &&
                sorted[0].deviceId &&
                currentDeviceId &&
                sorted[0].deviceId !== currentDeviceId
              ) {
                try {
                  const better = await tryGetStream({
                    deviceId: { exact: sorted[0].deviceId },
                    width: { ideal: 1600, max: 1920 },
                    height: { ideal: 1200, max: 1920 },
                  });
                  mediaStream.getTracks().forEach((t) => t.stop());
                  mediaStream = better;
                } catch {}
              }
            }
          } catch {}
        }

        const activeTrack = mediaStream.getVideoTracks()[0];
        setActiveCameraId(activeTrack?.getSettings?.()?.deviceId || '');
        try {
          const caps = (activeTrack?.getCapabilities?.() || {}) as any;
          if (caps?.torch) setTorchSupported(true);
          if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
            await activeTrack.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as any],
            });
          }
        } catch {}

        streamRef.current = mediaStream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = mediaStream;
          await new Promise<void>((resolve) => {
            const onReady = () => {
              videoEl.removeEventListener('loadedmetadata', onReady);
              resolve();
            };
            if (videoEl.readyState >= 1) resolve();
            else {
              videoEl.addEventListener('loadedmetadata', onReady, { once: true });
              setTimeout(resolve, 1200);
            }
          });
          try {
            await videoEl.play();
          } catch {}
          setIsCameraReady(true);
        }
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('Izin kamera ditolak browser. Aktifkan izin kamera atau pilih foto dari Galeri.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('Kamera tidak ditemukan pada perangkat ini. Silakan pilih foto dari Galeri.');
        } else {
          setCameraError('Kamera gagal dibuka. Gunakan tombol "Pilih dari Galeri" jika sedang dipakai aplikasi lain.');
        }
      }
    },
    [stopLiveCamera]
  );

  useEffect(() => {
    if (!isLiveCameraOpen) {
      stopLiveCamera();
      return;
    }
    setSessionCapturedCount(0);
    setLastCapturedThumb('');
    void startLiveCameraStream();
    return () => stopLiveCamera();
  }, [isLiveCameraOpen, startLiveCameraStream, stopLiveCamera]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const next = !isTorchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] });
      setIsTorchOn(next);
    } catch {
      onShowToast('Senter tidak didukung pada lensa ini.', 'info');
    }
  };

  const handleSwitchCamera = () => {
    if (availableCameras.length < 2) return;
    const idx = availableCameras.findIndex((c) => c.deviceId === activeCameraId);
    const nextCam = availableCameras[(idx + 1) % availableCameras.length];
    if (nextCam) void startLiveCameraStream(nextCam.deviceId);
  };

  const readSingleCard = useCallback(async (cardId: string, prepared: PreparedScanPhoto) => {
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, status: 'reading', errorMessage: undefined, warnings: [] } : c
      )
    );

    try {
      const parsed = await parsePenerimaanDocumentPhoto(prepared, {
        stores: storesRef.current,
        kategoriList: ['Pengiriman Store', 'Transfer Out', 'Mutasi Antar Store'],
      });

      const resolvedTujuan =
        matchStoreOptionName(parsed.up_tujuan, storesRef.current) ||
        matchStoreOptionName(parsed.up_tujuan_raw, storesRef.current) ||
        matchStoreOptionName(parsed.asal_store_nama, storesRef.current) ||
        matchStoreOptionName(parsed.asal_raw, storesRef.current);

      const satuan: SatuanPengirimanStore = parsed.satuan_qty === 'Pcs' ? 'Pcs' : 'Koli';
      const needsCheck =
        parsed.confidence !== 'high' ||
        !resolvedTujuan ||
        !parsed.qty ||
        !parsed.deskripsi.trim() ||
        parsed.warnings.length > 0;

      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                status: needsCheck ? 'needs_check' : 'ready',
                storeTujuan: resolvedTujuan || c.storeTujuan,
                noSuratJalan: parsed.no_surat_jalan || '',
                deskripsi: parsed.deskripsi || '',
                qty: parsed.qty || 1,
                satuan,
                keterangan: parsed.keterangan || '',
                warnings: parsed.warnings || [],
                errorMessage: undefined,
              }
            : c
        )
      );
    } catch (err: any) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? { ...c, status: 'error', errorMessage: err?.message || 'Gagal membaca foto dokumen.' }
            : c
        )
      );
    }
  }, []);

  const enqueueFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter(
        (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)
      );
      if (imageFiles.length === 0) {
        onShowToast('Pilih file foto gambar (JPG/PNG/WebP).', 'warning');
        return;
      }

      const newlyCreated: Array<{ id: string; prepared: PreparedScanPhoto }> = [];
      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        try {
          const prepared = await prepareDocumentPhotoForScan(file);
          const id = `ship_doc_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
          const newCard: PengirimanScanDocCard = {
            id,
            fileName: file.name || `dokumen_${i + 1}.jpg`,
            preparedPhoto: prepared,
            status: 'reading',
            selected: true,
            storeTujuan: '',
            noSuratJalan: '',
            deskripsi: '',
            qty: 1,
            satuan: 'Koli',
            keterangan: '',
            warnings: [],
          };
          setCards((prev) => [...prev, newCard]);
          newlyCreated.push({ id, prepared });
        } catch (err: any) {
          onShowToast(`Gagal memuat foto "${file.name}": ${err?.message || 'File rusak'}`, 'error');
        }
      }

      if (newlyCreated.length === 0) return;

      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(PARSE_CONCURRENCY, newlyCreated.length) },
        async () => {
          while (cursor < newlyCreated.length) {
            const current = newlyCreated[cursor++];
            await readSingleCard(current.id, current.prepared);
          }
        }
      );
      await Promise.all(workers);
    },
    [onShowToast, readSingleCard]
  );

  const handleLiveCameraCapture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || isCapturingShot) return;

    setIsCapturingShot(true);
    setCaptureFlashEffect(true);
    window.setTimeout(() => setCaptureFlashEffect(false), 150);

    try {
      const maxDim = 1400;
      let targetW = video.videoWidth;
      let targetH = video.videoHeight;
      if (targetW > maxDim || targetH > maxDim) {
        if (targetW > targetH) {
          targetH = Math.round((targetH * maxDim) / targetW);
          targetW = maxDim;
        } else {
          targetW = Math.round((targetW * maxDim) / targetH);
          targetH = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      canvas.width = 0;
      canvas.height = 0;

      const prepared = await prepareDocumentPhotoForScan(dataUrl);
      const id = `ship_cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nextCount = sessionCapturedCount + 1;
      setSessionCapturedCount(nextCount);
      setLastCapturedThumb(prepared.dataUrl);

      const newCard: PengirimanScanDocCard = {
        id,
        fileName: `kamera_pengiriman_${nextCount}.jpg`,
        preparedPhoto: prepared,
        status: 'reading',
        selected: true,
        storeTujuan: '',
        noSuratJalan: '',
        deskripsi: '',
        qty: 1,
        satuan: 'Koli',
        keterangan: '',
        warnings: [],
      };
      setCards((prev) => [...prev, newCard]);
      void readSingleCard(id, prepared);

      if (cameraShotMode === 'single') {
        setIsLiveCameraOpen(false);
      }
    } catch {
      onShowToast('Gagal menangkap foto dari kamera.', 'error');
    } finally {
      setIsCapturingShot(false);
    }
  };

  const updateCard = (cardId: string, patch: Partial<PengirimanScanDocCard>) => {
    setCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  };

  const removeCard = (cardId: string) => {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  const stats = useMemo(() => {
    let reading = 0;
    let selected = 0;
    let incompleteSelected = 0;
    let totalKoli = 0;

    for (const c of cards) {
      if (c.status === 'reading' || c.status === 'uploading') reading++;
      if (c.selected) {
        selected++;
        const q = Number(c.qty) || 0;
        totalKoli += c.satuan === 'Pcs' ? estimateKoliFromPcs(q) : Math.max(1, Math.round(q));
        if (!c.storeTujuan.trim() || !c.deskripsi.trim() || q <= 0) {
          incompleteSelected++;
        }
      }
    }
    return { reading, selected, incompleteSelected, totalKoli };
  }, [cards]);

  const handleSubmitBatch = async (skipConflictCheck = false) => {
    const targetCards = cards.filter((c) => c.selected);
    if (targetCards.length === 0) {
      onShowToast('Centang minimal 1 foto dokumen untuk dimasukkan ke Dispatched.', 'warning');
      return;
    }
    if (targetCards.some((c) => c.status === 'reading')) {
      onShowToast('Tunggu sebentar, masih ada foto dokumen yang sedang dibaca.', 'info');
      return;
    }
    const firstInvalid = targetCards.find(
      (c) => !c.storeTujuan.trim() || !c.deskripsi.trim() || !c.qty || Number(c.qty) <= 0
    );
    if (firstInvalid) {
      const idx = cards.findIndex((c) => c.id === firstInvalid.id) + 1;
      onShowToast(
        `Dokumen #${idx} belum lengkap (pastikan Store Tujuan, Deskripsi Barang, dan Qty > 0 terisi).`,
        'warning'
      );
      document.getElementById(`ship-scan-card-${firstInvalid.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return;
    }

    if (!skipConflictCheck) {
      const conflicts = findDuplicateNoSjConflicts(
        targetCards.map((c) => ({ no_surat_jalan: c.noSuratJalan.trim() })),
        existingReports
      );
      if (conflicts.length > 0) {
        setDuplicateSjConfirm(conflicts);
        return;
      }
    }

    setDuplicateSjConfirm(null);
    setIsSubmitting(true);
    setSubmitProgressText('Menyiapkan lokasi & mengunggah foto...');

    try {
      const gpsLocation = await getCachedGpsQuick();
      const uploadedUrlById = new Map<string, string>();
      const failedUploadById = new Map<string, string>();
      let completedUploads = 0;

      setCards((prev) =>
        prev.map((c) => (c.selected ? { ...c, status: 'uploading', errorMessage: undefined } : c))
      );

      let cursor = 0;
      const uploadWorkers = Array.from(
        { length: Math.min(UPLOAD_CONCURRENCY, targetCards.length) },
        async () => {
          while (cursor < targetCards.length) {
            const card = targetCards[cursor++];
            if (card.uploadedGdriveUrl && card.uploadedGdriveUrl.startsWith('http')) {
              uploadedUrlById.set(card.id, card.uploadedGdriveUrl);
              completedUploads++;
              setSubmitProgressText(
                `Mengunggah foto ke Google Drive (${completedUploads}/${targetCards.length})...`
              );
              continue;
            }
            try {
              let dataUrlToUpload = card.preparedPhoto.dataUrl;
              if (useWatermark) {
                dataUrlToUpload = await applyPhotoWatermark(card.preparedPhoto.dataUrl, {
                  title: 'Pengiriman Store',
                  entityName: card.storeTujuan,
                  kategori: 'Pengiriman ke Store',
                  noSuratJalan: card.noSuratJalan.trim() || 'Tidak ada no surat jalan',
                  upTujuan: card.storeTujuan,
                  location: gpsLocation,
                  picName: picNama,
                  picUsername: picUsername,
                  qtyInfo: `${card.qty} ${card.satuan}`,
                });
              }

              const safeSj = (card.noSuratJalan || 'NoSJ').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
              const safeStore = card.storeTujuan.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14) || 'Store';
              const upRes = await uploadImageToGdrive(
                dataUrlToUpload,
                `KirimStore_${safeStore}_${safeSj}_${Date.now()}.jpg`,
                'WMS_Barang_Store'
              );

              if (upRes.success && upRes.url) {
                uploadedUrlById.set(card.id, upRes.url);
                setCards((prev) =>
                  prev.map((c) => (c.id === card.id ? { ...c, uploadedGdriveUrl: upRes.url } : c))
                );
              } else {
                failedUploadById.set(card.id, upRes.error || 'Gagal mengunggah foto ke Google Drive.');
              }
            } catch (err: any) {
              failedUploadById.set(card.id, err?.message || 'Gagal mengunggah foto ke Google Drive.');
            } finally {
              completedUploads++;
              setSubmitProgressText(
                `Mengunggah foto ke Google Drive (${completedUploads}/${targetCards.length})...`
              );
            }
          }
        }
      );

      await Promise.all(uploadWorkers);

      const readyCards = targetCards.filter((c) => uploadedUrlById.has(c.id));
      if (readyCards.length === 0) {
        setCards((prev) =>
          prev.map((c) =>
            failedUploadById.has(c.id)
              ? { ...c, status: 'error', errorMessage: failedUploadById.get(c.id) }
              : c
          )
        );
        onShowToast('Upload foto ke Google Drive gagal. Cek koneksi lalu coba lagi.', 'error');
        return;
      }

      setSubmitProgressText(`Menyimpan ${readyCards.length} barang ke antrean Dispatched...`);
      const res = await savePengirimanStoreBatch({
        items: readyCards.map((c) => ({
          store_tujuan: c.storeTujuan.trim(),
          no_surat_jalan: c.noSuratJalan.trim() || 'Tidak ada no surat jalan',
          deskripsi: c.deskripsi.trim(),
          qty: Number(c.qty) || 1,
          satuan: c.satuan,
          keterangan: c.keterangan.trim(),
          foto_barang: uploadedUrlById.get(c.id) || '',
        })),
        pic_nama: picNama,
        pic_username: picUsername,
        foto_urls: [],
      });

      if (res.success) {
        const savedIds = new Set(readyCards.map((c) => c.id));
        const nextCards = cards.filter((c) => !savedIds.has(c.id));
        setCards(
          nextCards.map((c) =>
            failedUploadById.has(c.id)
              ? { ...c, status: 'error', errorMessage: failedUploadById.get(c.id) }
              : c
          )
        );
        if (nextCards.length === 0) {
          void setLocalDbMeta(PENGIRIMAN_SCAN_DRAFT_IDB_KEY, null).catch(() => {});
        }
        onShowToast(
          `${res.reports.length} laporan pengiriman (${readyCards.length} foto) berhasil masuk ke Dispatched.`,
          'success'
        );
        onBatchSaved(res.reports.length);
      } else {
        onShowToast(res.message || 'Gagal menyimpan batch pengiriman.', 'error');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Terjadi kesalahan saat menyimpan.', 'error');
    } finally {
      setIsSubmitting(false);
      setSubmitProgressText('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3.5">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Scan Foto Dokumen Pengiriman Store</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Foto surat jalan / form mutasi keluar — sistem membaca Store Tujuan, No. SJ, rincian barang, dan Qty secara otomatis lalu memasukkan ke Dispatched.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <input
              type="checkbox"
              checked={useWatermark}
              onChange={(e) => setUseWatermark(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
            />
            <span>Watermark Tanggal &amp; PIC pada Foto</span>
          </label>
        </div>

        {/* Upload & Live Camera Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            const dropped = Array.from(e.dataTransfer.files || []);
            if (dropped.length > 0) void enqueueFiles(dropped);
          }}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors space-y-3 ${
            isDraggingOver
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30'
          }`}
        >
          <input
            ref={galleryFileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = e.target.files;
              if (list && list.length > 0) void enqueueFiles(Array.from(list));
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsLiveCameraOpen(true)}
              className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Buka Kamera Dokumen</span>
            </button>

            <button
              type="button"
              onClick={() => galleryFileInputRef.current?.click()}
              className="h-10 px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Pilih Foto dari Galeri / Komputer</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Atau tarik &amp; lepas (drag &amp; drop) beberapa foto surat jalan ke area ini sekaligus.
          </p>
        </div>

        {/* Review Cards */}
        {cards.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Antrean Dokumen ({cards.length} foto · {stats.selected} dicentang · {stats.totalKoli} est. koli)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCards((prev) => {
                      const allSel = prev.every((c) => c.selected);
                      return prev.map((c) => ({ ...c, selected: !allSel }));
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {cards.every((c) => c.selected) ? 'Lepas Semua' : 'Pilih Semua'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCards([]);
                    void setLocalDbMeta(PENGIRIMAN_SCAN_DRAFT_IDB_KEY, null).catch(() => {});
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 cursor-pointer"
                >
                  Bersihkan Antrean
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {cards.map((card, idx) => (
                <div
                  key={card.id}
                  id={`ship-scan-card-${card.id}`}
                  className={`rounded-2xl border p-3 sm:p-4 transition-colors ${
                    card.status === 'error'
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20'
                      : card.status === 'needs_check'
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/15'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="flex flex-col md:flex-row gap-3.5">
                    {/* Thumbnail */}
                    <div className="flex md:flex-col items-start gap-2.5 shrink-0">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={card.selected}
                          onChange={(e) => updateCard(card.id, { selected: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                        <span>#{idx + 1}</span>
                      </label>

                      <div
                        onClick={() => onOpenPhotoLightbox(card.preparedPhoto.dataUrl, `Dokumen #${idx + 1}`)}
                        className="relative w-24 h-24 md:w-28 md:h-32 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 cursor-pointer group shrink-0"
                      >
                        <img
                          src={card.preparedPhoto.dataUrl}
                          alt={card.fileName}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <ZoomIn className="w-5 h-5" />
                        </div>
                      </div>

                      <div className="flex md:flex-col gap-1">
                        <button
                          type="button"
                          onClick={() => void readSingleCard(card.id, card.preparedPhoto)}
                          disabled={card.status === 'reading' || isSubmitting}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${card.status === 'reading' ? 'animate-spin' : ''}`} />
                          <span>Baca Ulang</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCard(card.id)}
                          disabled={isSubmitting}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>

                    {/* Editable Fields */}
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {card.status === 'reading' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Membaca isi dokumen...
                            </span>
                          )}
                          {card.status === 'ready' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Siap Disimpan
                            </span>
                          )}
                          {card.status === 'needs_check' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <AlertTriangle className="w-3 h-3" />
                              Mohon Periksa Data
                            </span>
                          )}
                          {card.status === 'uploading' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Mengunggah...
                            </span>
                          )}
                          {card.status === 'error' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                              <AlertTriangle className="w-3 h-3" />
                              {card.errorMessage || 'Periksa Ulang'}
                            </span>
                          )}
                        </div>
                        {card.warnings.length > 0 && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                            {card.warnings[0]}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            Store Tujuan *
                          </label>
                          <SearchableSelect
                            options={stores.map((s) => ({ value: s.nama, label: s.nama }))}
                            value={card.storeTujuan}
                            onChange={(val) => updateCard(card.id, { storeTujuan: val })}
                            placeholder="Pilih Store Tujuan..."
                            searchPlaceholder="Cari store..."
                            size="sm"
                            allowCustom={true}
                            icon={<Store className="w-3.5 h-3.5" />}
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            No. Surat Jalan
                          </label>
                          <input
                            type="text"
                            value={card.noSuratJalan}
                            onChange={(e) => updateCard(card.id, { noSuratJalan: e.target.value })}
                            placeholder="Contoh: TO.IWH.26.12..."
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            Qty &amp; Satuan *
                          </label>
                          <div className="flex items-center gap-1.5">
                            <NumberInput
                              min={1}
                              value={card.qty === '' ? 1 : Number(card.qty)}
                              selectOnFocus
                              onValueChange={(v) => updateCard(card.id, { qty: Math.max(1, v) })}
                              className="w-20 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-center text-slate-800 dark:text-white"
                            />
                            <select
                              value={card.satuan}
                              onChange={(e) =>
                                updateCard(card.id, { satuan: e.target.value as SatuanPengirimanStore })
                              }
                              className="flex-1 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
                            >
                              <option value="Koli">Koli</option>
                              <option value="Pcs">Pcs</option>
                            </select>
                          </div>
                          {card.satuan === 'Pcs' && Number(card.qty) > 0 && (
                            <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5 flex items-center gap-1">
                              <Box className="w-3 h-3" />
                              <span>
                                Est. ~{estimateKoliFromPcs(Number(card.qty), ESTIMATED_PCS_PER_KOLI)} Koli
                              </span>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            Keterangan
                          </label>
                          <input
                            type="text"
                            value={card.keterangan}
                            onChange={(e) => updateCard(card.id, { keterangan: e.target.value })}
                            placeholder="Opsional..."
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                          Deskripsi / Rincian Barang *
                        </label>
                        <input
                          type="text"
                          value={card.deskripsi}
                          onChange={(e) => updateCard(card.id, { deskripsi: e.target.value })}
                          placeholder="Nama barang, varian, atau isi koli..."
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Submit Bar */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {submitProgressText ? (
                  <span className="font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {submitProgressText}
                  </span>
                ) : (
                  <span>
                    Siap disimpan: <b>{stats.selected} dokumen</b> ({stats.totalKoli} Koli) ke antrean <b>Dispatched</b>.
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isSubmitting || stats.selected === 0 || stats.reading > 0}
                onClick={() => void handleSubmitBatch(false)}
                className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Simpan ke Dispatched ({stats.selected})</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Duplicate No SJ Confirm Modal */}
      {duplicateSjConfirm && duplicateSjConfirm.length > 0 && (
        <div className="fixed inset-0 z-[10000] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-4 sm:p-5 space-y-3 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  No. Surat Jalan Sudah Terdaftar
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Ditemukan {duplicateSjConfirm.length} No. SJ yang sudah tercatat sebelumnya. Jika tetap dilanjutkan, sistem akan menggabungkan item ke antrean Dispatched terkait jika masih aktif.
                </p>
              </div>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
              {duplicateSjConfirm.map((c, idx) => (
                <div key={idx} className="font-mono font-bold text-amber-800 dark:text-amber-300">
                  • {c.no_sj} ({c.existingReport.store_tujuan} · {c.existingStatus})
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDuplicateSjConfirm(null)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitBatch(true)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Simpan &amp; Gabung</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Live Camera Modal (Zero OS Low-Memory Killer Restart) */}
      {isLiveCameraOpen && (
        <div className="fixed inset-0 z-[10000] bg-slate-950 flex flex-col">
          <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="inline-flex rounded-xl p-0.5 bg-slate-800 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setCameraShotMode('multi')}
                  className={`px-2.5 py-1.5 rounded-lg ${
                    cameraShotMode === 'multi' ? 'bg-indigo-600 text-white' : 'text-slate-300'
                  }`}
                >
                  Banyak Foto
                </button>
                <button
                  type="button"
                  onClick={() => setCameraShotMode('single')}
                  className={`px-2.5 py-1.5 rounded-lg ${
                    cameraShotMode === 'single' ? 'bg-indigo-600 text-white' : 'text-slate-300'
                  }`}
                >
                  1 Foto
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void handleToggleTorch()}
                  className={`p-2 rounded-xl ${
                    isTorchOn ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white'
                  }`}
                >
                  {isTorchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
                </button>
              )}
              {availableCameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="p-2 rounded-xl bg-slate-800 text-white"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsLiveCameraOpen(false)}
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
              >
                <Check className="w-4 h-4" />
                <span>Selesai{sessionCapturedCount > 0 ? ` (${sessionCapturedCount})` : ''}</span>
              </button>
            </div>
          </div>

          <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
            {cameraError ? (
              <div className="p-6 text-center max-w-sm space-y-3">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <p className="text-sm text-white font-semibold">{cameraError}</p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startLiveCameraStream()}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold"
                  >
                    Coba Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLiveCameraOpen(false);
                      galleryFileInputRef.current?.click();
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                  >
                    Pilih dari Galeri
                  </button>
                </div>
              </div>
            ) : (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                {!isCameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/70 text-white gap-2">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
                    <span className="text-xs font-semibold">Menyiapkan kamera belakang...</span>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-5 sm:inset-12 border-2 border-white/55 rounded-2xl">
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-slate-950/80 text-white text-[11px] font-semibold whitespace-nowrap">
                    Posisikan dokumen pengiriman jelas &amp; lurus
                  </div>
                </div>
                {captureFlashEffect && <div className="pointer-events-none absolute inset-0 bg-white/75" />}
              </>
            )}
          </div>

          <div className="px-5 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setIsLiveCameraOpen(false)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span>Tutup</span>
            </button>

            <button
              type="button"
              disabled={Boolean(cameraError) || !isCameraReady || isCapturingShot}
              onClick={() => void handleLiveCameraCapture()}
              className="w-16 h-16 rounded-full bg-white border-4 border-indigo-500 active:scale-95 transition-transform flex items-center justify-center shadow-lg disabled:opacity-40"
              aria-label="Ambil foto dokumen"
            >
              <div className="w-12 h-12 rounded-full bg-indigo-600 flex items-center justify-center text-white">
                {isCapturingShot ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
              </div>
            </button>

            <div className="min-w-[92px] flex items-center justify-end gap-2">
              {lastCapturedThumb && (
                <img
                  src={lastCapturedThumb}
                  alt="Foto terakhir"
                  className="w-9 h-9 rounded-lg object-cover border border-slate-600 shrink-0"
                />
              )}
              <div className="text-right">
                <div className="text-xs font-bold text-white">{sessionCapturedCount} Foto</div>
                <div className="text-[10px] text-slate-400">
                  {stats.reading > 0 ? `Membaca ${stats.reading}...` : 'Siap dicek'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
