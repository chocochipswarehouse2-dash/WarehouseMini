import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  Camera,
  ImagePlus,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  RefreshCw,
  Save,
  ZoomIn,
  Calendar,
  FileCheck2,
  Layers,
  Store,
  Send,
  Tag,
  X,
  Check,
  Aperture,
  Zap,
  ZapOff,
  SwitchCamera,
} from 'lucide-react';
import {
  PenerimaanMutasiStoreItem,
  SatuanMutasiStore,
  LocationStamp,
} from '../../types';
import {
  saveMutasiStoreBulk,
  applyPhotoWatermark,
} from '../../services/penerimaanBarang';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import { savePengirimanStoreBatch } from '../../services/pengirimanStore';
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

interface ScanDocCard {
  id: string;
  fileName: string;
  preparedPhoto: PreparedScanPhoto;
  status: CardScanStatus;
  errorMessage?: string;
  selected: boolean;
  // Data hasil pembacaan yang dapat disesuaikan operator
  asalStoreNama: string;
  asalStoreId: string;
  asalRaw: string;
  noSuratJalan: string;
  kategoriProduk: string;
  upTujuan: string;
  upTujuanRaw: string;
  deskripsi: string;
  qty: number | '';
  satuanQty: SatuanMutasiStore;
  keterangan: string;
  tanggalDokumen: string;
  warnings: string[];
  // Cache URL GDrive jika sudah terupload (hindari double upload saat retry)
  uploadedGdriveUrl?: string;
}

interface DocumentPhotoBatchScanTabProps {
  stores: StoreOptionLite[];
  kategoriList: string[];
  picNama: string;
  picUsername: string;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onOpenPhotoLightbox: (url: string, all: string[], idx: number, title?: string, badge?: string) => void;
  onBatchSaved: (savedCount: number) => void;
}

interface VideoDeviceOption {
  deviceId: string;
  label: string;
}

const PARSE_CONCURRENCY = 3;
const UPLOAD_CONCURRENCY = 3;
const DOC_SCAN_DRAFT_IDB_KEY = 'wms_doc_scan_draft_v1';

/**
 * Prioritaskan kamera belakang utama ("camera 0, facing back") agar foto dokumen tajam,
 * menghindari lensa ultra-wide / macro / kamera depan sebagai default di HP Android/iOS.
 */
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

function getDefaultUpTujuanForCategory(
  kategori: string,
  currentUpTujuan: string,
  asalStore: string,
  stores: StoreOptionLite[]
): string {
  if (kategori === 'Complementary') return 'GA (General Affair)';
  if (kategori === 'Dokumen / Laporan') return 'Finance/Accounting';
  if (kategori === 'Tarikan MD' || kategori === 'Retur Reject' || kategori === 'Request') {
    return 'Warehouse';
  }
  if (kategori === 'Mutasi Antar Store') {
    if (
      currentUpTujuan &&
      currentUpTujuan !== 'Warehouse' &&
      currentUpTujuan !== 'GA (General Affair)' &&
      currentUpTujuan !== 'Finance/Accounting' &&
      currentUpTujuan !== asalStore
    ) {
      return currentUpTujuan;
    }
    const other = stores.find((s) => s.nama !== asalStore);
    return other ? other.nama : '';
  }
  return currentUpTujuan || 'Warehouse';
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

export const DocumentPhotoBatchScanTab: React.FC<DocumentPhotoBatchScanTabProps> = ({
  stores,
  kategoriList,
  picNama,
  picUsername,
  onShowToast,
  onOpenPhotoLightbox,
  onBatchSaved,
}) => {
  const [tanggalDiterima, setTanggalDiterima] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [useWatermark, setUseWatermark] = useState<boolean>(true);
  const [cards, setCards] = useState<ScanDocCard[]>([]);
  const [draftHydrated, setDraftHydrated] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitProgressText, setSubmitProgressText] = useState<string>('');

  // In-App Live Camera Modal State (aman 100% di Android/iOS PWA — tidak memicu OS kill/restart!)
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

  // Refs untuk nilai terbaru agar worker paralel tidak stale
  const storesRef = useRef(stores);
  const kategoriListRef = useRef(kategoriList);
  useEffect(() => {
    storesRef.current = stores;
  }, [stores]);
  useEffect(() => {
    kategoriListRef.current = kategoriList;
  }, [kategoriList]);

  // Pulihkan antrean foto yang belum disubmit dari IndexedDB (anti hilang jika tab sempat reload)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await getLocalDbMeta<{ updatedAt: number; cards: ScanDocCard[] }>(
          DOC_SCAN_DRAFT_IDB_KEY
        );
        if (!active) return;
        if (saved && Array.isArray(saved.cards) && saved.cards.length > 0) {
          // Hanya pulihkan draft dalam 24 jam terakhir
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
            if (normalized.length > 0) {
              setCards(normalized);
            }
          } else {
            await setLocalDbMeta(DOC_SCAN_DRAFT_IDB_KEY, null);
          }
        }
      } catch {
        // IndexedDB opsional
      } finally {
        if (active) setDraftHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auto-simpan draft antrean ke IndexedDB (debounced 500ms, 0 byte egress, bukan localStorage)
  useEffect(() => {
    if (!draftHydrated) return;
    const timer = window.setTimeout(() => {
      const payload =
        cards.length > 0
          ? { updatedAt: Date.now(), cards: cards.slice(0, 20) }
          : null;
      void setLocalDbMeta(DOC_SCAN_DRAFT_IDB_KEY, payload).catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [cards, draftHydrated]);

  // Stop live camera cleanly on unmount or modal close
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

  // Helper mulai stream kamera dengan fallback progresif & prioritas Camera 0 (rear main)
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

      const tryGetStream = async (videoConstraint: MediaTrackConstraints | boolean) => {
        return navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });
      };

      try {
        let preferredId = requestedDeviceId || '';

        // Cek apakah daftar perangkat sudah punya label (izin pernah diberikan)
        if (!preferredId && navigator.mediaDevices.enumerateDevices) {
          try {
            const initialDevs = await navigator.mediaDevices.enumerateDevices();
            const sortedInitial = sortVideoDevicesByRearPriority(initialDevs);
            if (sortedInitial.length > 0 && sortedInitial.some((d) => d.label && !d.label.startsWith('Kamera '))) {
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

        if (!mediaStream) {
          throw lastErr || new Error('Kamera tidak dapat dibuka.');
        }

        // Setelah izin kamera aktif, periksa daftar lensa dan pastikan Camera 0 rear main terpilih
        if (navigator.mediaDevices.enumerateDevices) {
          try {
            const devs = await navigator.mediaDevices.enumerateDevices();
            const sorted = sortVideoDevicesByRearPriority(devs);
            if (sorted.length > 0) {
              setAvailableCameras(sorted);
              const currentTrack = mediaStream.getVideoTracks()[0];
              const currentDeviceId = currentTrack?.getSettings?.()?.deviceId || '';
              if (!requestedDeviceId && sorted[0].deviceId && currentDeviceId && sorted[0].deviceId !== currentDeviceId) {
                // Auto-switch 1x ke Camera 0 utama bila OS awalnya memilih lensa ultrawide/depan
                try {
                  const betterStream = await tryGetStream({
                    deviceId: { exact: sorted[0].deviceId },
                    width: { ideal: 1600, max: 1920 },
                    height: { ideal: 1200, max: 1920 },
                  });
                  mediaStream.getTracks().forEach((t) => t.stop());
                  mediaStream = betterStream;
                } catch {
                  // Pertahankan stream yang sudah menyala
                }
              }
            }
          } catch {}
        }

        const activeTrack = mediaStream.getVideoTracks()[0];
        const trackDeviceId = activeTrack?.getSettings?.()?.deviceId || '';
        setActiveCameraId(trackDeviceId);

        // Deteksi dukungan senter/flash (torch) & auto-focus berkelanjutan
        try {
          const caps = (activeTrack?.getCapabilities?.() || {}) as any;
          if (caps?.torch) {
            setTorchSupported(true);
          }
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
            if (videoEl.readyState >= 1) {
              resolve();
            } else {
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
          setCameraError(
            'Izin kamera ditolak oleh browser. Aktifkan izin kamera pada pengaturan situs lalu coba lagi, atau pilih foto dari Galeri.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(
            'Kamera tidak ditemukan pada perangkat ini. Silakan pilih foto dari Galeri.'
          );
        } else {
          setCameraError(
            'Kamera langsung gagal dibuka. Pastikan tidak sedang dipakai aplikasi lain, atau gunakan tombol "Pilih dari Galeri".'
          );
        }
      }
    },
    [stopLiveCamera]
  );

  // Buka / tutup modal kamera langsung
  useEffect(() => {
    if (!isLiveCameraOpen) {
      stopLiveCamera();
      return;
    }

    setSessionCapturedCount(0);
    setLastCapturedThumb('');
    void startLiveCameraStream();

    return () => {
      stopLiveCamera();
    };
  }, [isLiveCameraOpen, startLiveCameraStream, stopLiveCamera]);

  // Toggle senter (torch)
  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const nextState = !isTorchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as any],
      });
      setIsTorchOn(nextState);
    } catch {
      onShowToast('Senter kamera tidak didukung pada lensa ini.', 'info');
    }
  };

  // Ganti lensa kamera (jika HP punya beberapa lensa belakang/depan)
  const handleSwitchCamera = () => {
    if (availableCameras.length < 2) return;
    const currIdx = availableCameras.findIndex((c) => c.deviceId === activeCameraId);
    const nextCam = availableCameras[(currIdx + 1) % availableCameras.length];
    if (nextCam) {
      void startLiveCameraStream(nextCam.deviceId);
    }
  };

  // Jalankan pembacaan satu kartu dokumen
  const readSingleCard = useCallback(async (cardId: string, prepared: PreparedScanPhoto) => {
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, status: 'reading', errorMessage: undefined, warnings: [] }
          : c
      )
    );

    try {
      const parsed = await parsePenerimaanDocumentPhoto(prepared, {
        stores: storesRef.current,
        kategoriList: kategoriListRef.current,
      });

      const needsCheck =
        parsed.confidence !== 'high' ||
        !parsed.asal_store_nama ||
        !parsed.up_tujuan ||
        !parsed.qty ||
        parsed.warnings.length > 0;

      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                status: needsCheck ? 'needs_check' : 'ready',
                asalStoreNama: parsed.asal_store_nama,
                asalStoreId: parsed.asal_store_id,
                asalRaw: parsed.asal_raw,
                noSuratJalan: parsed.no_surat_jalan,
                kategoriProduk: parsed.kategori_produk,
                upTujuan: parsed.up_tujuan,
                upTujuanRaw: parsed.up_tujuan_raw,
                deskripsi: parsed.deskripsi,
                qty: parsed.qty,
                satuanQty: parsed.satuan_qty,
                keterangan: parsed.keterangan,
                tanggalDokumen: parsed.tanggal_dokumen,
                warnings: parsed.warnings,
                errorMessage: undefined,
              }
            : c
        )
      );
    } catch (err: any) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                status: 'error',
                errorMessage: err?.message || 'Gagal membaca foto dokumen.',
              }
            : c
        )
      );
    }
  }, []);

  // Proses antrean file dari Galeri / Drag & Drop (1 foto = 1 kartu, paralel berbatas 3)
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
          const id = `doc_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
          const newCard: ScanDocCard = {
            id,
            fileName: file.name || `dokumen_${i + 1}.jpg`,
            preparedPhoto: prepared,
            status: 'reading',
            selected: true,
            asalStoreNama: '',
            asalStoreId: '',
            asalRaw: '',
            noSuratJalan: '',
            kategoriProduk: 'Mutasi Antar Store',
            upTujuan: '',
            upTujuanRaw: '',
            deskripsi: '',
            qty: 1,
            satuanQty: 'Pcs',
            keterangan: '',
            tanggalDokumen: '',
            warnings: [],
          };
          setCards((prev) => [...prev, newCard]);
          newlyCreated.push({ id, prepared });
        } catch (err: any) {
          onShowToast(`Gagal memuat foto "${file.name}": ${err?.message || 'File rusak'}`, 'error');
        }
      }

      if (newlyCreated.length === 0) return;

      // Jalankan pembacaan paralel berbatas (3 sekaligus agar cepat & stabil)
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

  // Tangkap 1 frame tajam dari In-App Live Camera (tanpa pernah meninggalkan browser / anti restart!)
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
      const id = `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nextCount = sessionCapturedCount + 1;
      setSessionCapturedCount(nextCount);
      setLastCapturedThumb(prepared.dataUrl);

      const newCard: ScanDocCard = {
        id,
        fileName: `kamera_dokumen_${nextCount}.jpg`,
        preparedPhoto: prepared,
        status: 'reading',
        selected: true,
        asalStoreNama: '',
        asalStoreId: '',
        asalRaw: '',
        noSuratJalan: '',
        kategoriProduk: 'Mutasi Antar Store',
        upTujuan: '',
        upTujuanRaw: '',
        deskripsi: '',
        qty: 1,
        satuanQty: 'Pcs',
        keterangan: '',
        tanggalDokumen: '',
        warnings: [],
      };

      setCards((prev) => [...prev, newCard]);
      // Langsung mulai pembacaan di background tanpa memblokir jepretan berikutnya
      void readSingleCard(id, prepared);

      // Jika operator memilih mode "1 Foto", langsung tutup kamera menuju kartu review
      if (cameraShotMode === 'single') {
        setIsLiveCameraOpen(false);
      }
    } catch {
      onShowToast('Gagal menangkap foto dari kamera.', 'error');
    } finally {
      setIsCapturingShot(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      void enqueueFiles(Array.from(fileList));
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      void enqueueFiles(dropped);
    }
  };

  const updateCard = (cardId: string, patch: Partial<ScanDocCard>) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== cardId) return c;
        const updated = { ...c, ...patch };
        if (patch.asalStoreNama !== undefined) {
          const found = stores.find((s) => s.nama === patch.asalStoreNama);
          updated.asalStoreId = found?.id || '';
        }
        if (patch.kategoriProduk !== undefined && patch.upTujuan === undefined) {
          updated.upTujuan = getDefaultUpTujuanForCategory(
            patch.kategoriProduk,
            updated.upTujuan,
            updated.asalStoreNama,
            stores
          );
        }
        return updated;
      })
    );
  };

  const removeCard = (cardId: string) => {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  // Deteksi duplikat No. SJ + Asal Store di dalam batch yang sama
  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    cards.forEach((c) => {
      const sj = c.noSuratJalan.trim().toUpperCase();
      const asal = c.asalStoreNama.trim().toUpperCase();
      if (sj && asal) {
        const key = `${asal}::${sj}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    const dupes = new Set<string>();
    counts.forEach((cnt, key) => {
      if (cnt > 1) dupes.add(key);
    });
    return dupes;
  }, [cards]);

  const stats = useMemo(() => {
    let reading = 0;
    let selected = 0;
    let incompleteSelected = 0;
    let totalQty = 0;

    for (const c of cards) {
      if (c.status === 'reading' || c.status === 'uploading') reading++;
      if (c.selected) {
        selected++;
        totalQty += Number(c.qty) || 0;
        const missing =
          !c.asalStoreNama.trim() ||
          !c.upTujuan.trim() ||
          !c.kategoriProduk.trim() ||
          !c.qty ||
          Number(c.qty) <= 0;
        if (missing) incompleteSelected++;
      }
    }

    return { reading, selected, incompleteSelected, totalQty };
  }, [cards]);

  const allPreviewPhotos = useMemo(
    () => cards.map((c) => c.preparedPhoto.dataUrl),
    [cards]
  );

  // Submit Batch (1 Foto = 1 Record Supabase + 1 Foto Google Drive)
  const handleSubmitBatch = async () => {
    const targetCards = cards.filter((c) => c.selected);
    if (targetCards.length === 0) {
      onShowToast('Centang minimal 1 foto dokumen untuk disimpan.', 'warning');
      return;
    }

    if (targetCards.some((c) => c.status === 'reading')) {
      onShowToast('Tunggu sebentar, masih ada foto dokumen yang sedang dibaca.', 'info');
      return;
    }

    const firstInvalid = targetCards.find(
      (c) =>
        !c.asalStoreNama.trim() ||
        !c.upTujuan.trim() ||
        !c.kategoriProduk.trim() ||
        !c.qty ||
        Number(c.qty) <= 0
    );
    if (firstInvalid) {
      const idx = cards.findIndex((c) => c.id === firstInvalid.id) + 1;
      onShowToast(
        `Dokumen #${idx} belum lengkap (pastikan Asal Store, Kategori, UP Tujuan, dan Qty > 0 terisi).`,
        'warning'
      );
      const el = document.getElementById(`scan-doc-card-${firstInvalid.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setIsSubmitting(true);
    setSubmitProgressText('Mengambil lokasi & menyiapkan foto...');

    try {
      const gpsLocation = await getCachedGpsQuick();

      // 1. Upload foto setiap dokumen ke Google Drive (paralel berbatas 3)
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
                  title: 'Mutasi Store',
                  entityName: card.asalStoreNama,
                  kategori: card.kategoriProduk,
                  noSuratJalan: card.noSuratJalan.trim() || 'Tidak ada surat jalan',
                  upTujuan: card.upTujuan,
                  location: gpsLocation,
                  picName: picNama,
                  picUsername: picUsername,
                  qtyInfo: `${card.qty} ${card.satuanQty}`,
                });
              }

              const safeSj = (card.noSuratJalan || 'NoSJ').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
              const safeStore = card.asalStoreNama.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14) || 'Store';
              const gdriveFileName = `Penerimaan_${safeStore}_${safeSj}_${Date.now()}.jpg`;

              const upRes = await uploadImageToGdrive(
                dataUrlToUpload,
                gdriveFileName,
                'Penerimaan Barang'
              );

              if (upRes.success && upRes.url) {
                uploadedUrlById.set(card.id, upRes.url);
                setCards((prev) =>
                  prev.map((c) =>
                    c.id === card.id ? { ...c, uploadedGdriveUrl: upRes.url } : c
                  )
                );
              } else {
                failedUploadById.set(
                  card.id,
                  upRes.error || 'Gagal mengunggah foto ke Google Drive.'
                );
              }
            } catch (err: any) {
              failedUploadById.set(
                card.id,
                err?.message || 'Gagal mengunggah foto ke Google Drive.'
              );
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

      const readyToSaveCards = targetCards.filter((c) => uploadedUrlById.has(c.id));
      if (readyToSaveCards.length === 0) {
        setCards((prev) =>
          prev.map((c) =>
            failedUploadById.has(c.id)
              ? { ...c, status: 'error', errorMessage: failedUploadById.get(c.id) }
              : c
          )
        );
        onShowToast(
          'Semua foto gagal diunggah ke Google Drive. Periksa koneksi lalu klik Simpan lagi.',
          'error'
        );
        return;
      }

      // 2. Simpan batch record ke Supabase (1 foto = 1 data)
      setSubmitProgressText(`Menyimpan ${readyToSaveCards.length} data ke database...`);
      const nowIso = new Date().toISOString();

      const payloads: PenerimaanMutasiStoreItem[] = readyToSaveCards.map((c) => {
        const matchedStore = stores.find((s) => s.nama === c.asalStoreNama);
        const fotoUrl = uploadedUrlById.get(c.id)!;
        return {
          tanggal_diterima: tanggalDiterima,
          asal_store_id: matchedStore?.id || c.asalStoreId || '',
          asal_store_nama: c.asalStoreNama.trim(),
          no_surat_jalan: c.noSuratJalan.trim() || 'Tidak ada surat jalan',
          kategori_produk: c.kategoriProduk.trim(),
          up_tujuan: c.upTujuan.trim(),
          deskripsi: c.deskripsi.trim(),
          qty: Number(c.qty) || 1,
          satuan_qty: c.satuanQty,
          foto_urls: [fotoUrl],
          lokasi_stamp: gpsLocation,
          pic_nama: picNama,
          pic_username: picUsername,
          timestamp_input: nowIso,
          keterangan: c.keterangan.trim(),
        };
      });

      const saveRes = await saveMutasiStoreBulk(payloads);
      if (!saveRes.success) {
        setCards((prev) =>
          prev.map((c) =>
            readyToSaveCards.some((rc) => rc.id === c.id)
              ? { ...c, status: 'ready' }
              : failedUploadById.has(c.id)
              ? { ...c, status: 'error', errorMessage: failedUploadById.get(c.id) }
              : c
          )
        );
        onShowToast(saveRes.message || 'Gagal menyimpan data penerimaan.', 'error');
        return;
      }

      // 3. Auto-sync ke Antrean Dispatched Pengiriman Store khusus kategori 'Mutasi Antar Store'
      const mutasiCards = readyToSaveCards.filter(
        (c) => c.kategoriProduk.trim() === 'Mutasi Antar Store'
      );
      let dispatchNote = '';
      if (mutasiCards.length > 0) {
        setSubmitProgressText('Menyinkronkan Mutasi Antar Store ke Pengiriman...');
        try {
          const dispatchItems = mutasiCards.map((c) => {
            const url = uploadedUrlById.get(c.id)!;
            return {
              store_tujuan: c.upTujuan.trim() || 'Store Tujuan',
              no_surat_jalan: c.noSuratJalan.trim() || 'No Surat Jalan Mutasi',
              deskripsi: c.deskripsi.trim() || 'Barang Mutasi Antar Store',
              qty: Number(c.qty) || 1,
              satuan: (c.satuanQty === 'Koli' ? 'Koli' : 'Pcs') as 'Pcs' | 'Koli',
              keterangan: `[Penerimaan Mutasi Antar Store dari ${c.asalStoreNama.trim()}] ${c.keterangan.trim()}`.trim(),
              foto_barang: url,
              foto_urls: [url],
            };
          });

          const dispatchRes = await savePengirimanStoreBatch({
            items: dispatchItems,
            foto_urls: mutasiCards.map((c) => uploadedUrlById.get(c.id)!),
            pic_nama: picNama,
            pic_username: picUsername,
          });
          if (dispatchRes.success) {
            dispatchNote = ` (${mutasiCards.length} Mutasi Antar Store masuk antrean Pengiriman Store)`;
          }
        } catch (err) {
          console.warn('Auto-dispatch mutasi antar store gagal:', err);
        }
      }

      const savedIds = new Set(readyToSaveCards.map((c) => c.id));
      const remainingCards = cards
        .filter((c) => !savedIds.has(c.id))
        .map((c) =>
          failedUploadById.has(c.id)
            ? { ...c, status: 'error' as CardScanStatus, errorMessage: failedUploadById.get(c.id) }
            : c
        );

      setCards(remainingCards);
      if (remainingCards.length === 0) {
        void setLocalDbMeta(DOC_SCAN_DRAFT_IDB_KEY, null).catch(() => {});
      }

      if (failedUploadById.size > 0) {
        onShowToast(
          `${readyToSaveCards.length} data tersimpan${dispatchNote}. ${failedUploadById.size} foto gagal upload GDrive — silakan coba simpan ulang.`,
          'warning'
        );
      } else {
        onShowToast(
          `${readyToSaveCards.length} data penerimaan + foto Google Drive berhasil disimpan${dispatchNote}.`,
          'success'
        );
        onBatchSaved(readyToSaveCards.length);
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Terjadi kesalahan saat menyimpan data.', 'error');
    } finally {
      setIsSubmitting(false);
      setSubmitProgressText('');
    }
  };

  const storeOptions = useMemo(
    () =>
      stores.map((s) => ({
        value: s.nama,
        label: s.nama,
        secondaryLabel: s.kode ? `Kode: ${s.kode}` : undefined,
      })),
    [stores]
  );

  const kategoriOptions = useMemo(
    () =>
      kategoriList.map((cat) => ({
        value: cat,
        label: cat,
      })),
    [kategoriList]
  );

  return (
    <div className="space-y-4">
      {/* Hidden Gallery Input (tanpa atribut capture agar Android/iOS tidak me-restart tab PWA) */}
      <input
        ref={galleryFileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* PANEL ATAS: TANGGAL + AKSI AMBIL FOTO / UPLOAD GALERI */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDrop}
        className={`bg-white dark:bg-[#131d31] rounded-2xl border-2 transition-colors p-4 sm:p-5 space-y-4 ${
          isDraggingOver
            ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3.5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Scan Foto Dokumen Lampiran</span>
            </h2>
            <PageInfoButton title="Info Scan Foto Dokumen">
              <p>
                Foto form pengiriman atau catatan mutasi (1 foto = 1 data). Kamera langsung di dalam aplikasi agar cepat &amp; bebas reload di HP.
              </p>
            </PageInfoButton>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Tgl Terima:</span>
              </label>
              <input
                type="date"
                value={tanggalDiterima}
                onChange={(e) => setTanggalDiterima(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useWatermark}
                onChange={(e) => setUseWatermark(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Watermark HD</span>
            </label>
          </div>
        </div>

        {/* 2 TOMBOL TANGKAP FOTO UTAMA (1 SOLID PRIMARY + 1 OUTLINE NETRAL, BEBAS RESTART HP) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              setCameraShotMode('multi');
              setIsLiveCameraOpen(true);
            }}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-all disabled:opacity-50"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>Buka Kamera (1 / Banyak Foto)</span>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => galleryFileInputRef.current?.click()}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <ImagePlus className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Pilih dari Galeri (Bisa Banyak)</span>
          </button>
        </div>

        {/* Empty State / Dropzone Hint */}
        {cards.length === 0 && (
          <div
            onClick={() => galleryFileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-200 dark:border-slate-700/80 rounded-2xl p-6 sm:p-8 text-center cursor-pointer hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors bg-slate-50/60 dark:bg-slate-900/30"
          >
            <Upload className="w-8 h-8 mx-auto text-slate-400 mb-2" />
            <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
              Belum ada foto dokumen di antrean
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Tekan &ldquo;Buka Kamera&rdquo; untuk langsung memotret 1 atau beberapa dokumen sekaligus, atau pilih dari Galeri / tarik file ke area ini. Foto akan otomatis diunggah ke Google Drive saat Anda klik Simpan.
            </p>
          </div>
        )}
      </div>

      {/* BAR RINGKASAN & AKSI BATCH */}
      {cards.length > 0 && (
        <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sticky top-2 z-20 shadow-sm">
          <div className="flex items-center gap-3 flex-wrap text-xs">
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>
                {stats.selected} / {cards.length} Foto Dipilih
              </span>
            </span>
            <span className="text-slate-400">•</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Total Qty: <strong className="text-indigo-600 dark:text-indigo-400">{stats.totalQty}</strong>
            </span>
            {stats.reading > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[11px]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Memproses {stats.reading} foto...</span>
              </span>
            )}
            {stats.reading === 0 && stats.incompleteSelected > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold text-[11px]">
                <AlertTriangle className="w-3 h-3" />
                <span>{stats.incompleteSelected} perlu dilengkapi</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setCards([]);
                void setLocalDbMeta(DOC_SCAN_DRAFT_IDB_KEY, null).catch(() => {});
                onShowToast('Antrean foto dokumen dibersihkan.', 'info');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              Bersihkan
            </button>

            <button
              type="button"
              disabled={isSubmitting || stats.selected === 0 || stats.reading > 0}
              onClick={() => void handleSubmitBatch()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{submitProgressText || 'Menyimpan...'}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Simpan Semua ({stats.selected} Data)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* DAFTAR KARTU VERIFIKASI (1 FOTO = 1 DATA) */}
      <div className="space-y-3.5">
        {cards.map((card, index) => {
          const isReading = card.status === 'reading';
          const isUploading = card.status === 'uploading';
          const isMutasiAntarStore = card.kategoriProduk === 'Mutasi Antar Store';
          const dupeKey =
            card.noSuratJalan.trim() && card.asalStoreNama.trim()
              ? `${card.asalStoreNama.trim().toUpperCase()}::${card.noSuratJalan.trim().toUpperCase()}`
              : '';
          const isDuplicate = Boolean(dupeKey && duplicateKeys.has(dupeKey));
          const missingAsal = !card.asalStoreNama.trim();
          const missingTujuan = !card.upTujuan.trim();
          const missingQty = !card.qty || Number(card.qty) <= 0;

          return (
            <div
              key={card.id}
              id={`scan-doc-card-${card.id}`}
              className={`bg-white dark:bg-[#131d31] rounded-2xl border transition-all overflow-hidden ${
                !card.selected
                  ? 'border-slate-200/70 dark:border-slate-800/60 opacity-60'
                  : card.status === 'error'
                  ? 'border-rose-300 dark:border-rose-700/80'
                  : missingAsal || missingTujuan || missingQty
                  ? 'border-amber-300 dark:border-amber-700/70'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {/* Card Header */}
              <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/40 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={card.selected}
                    disabled={isSubmitting}
                    onChange={(e) => updateCard(card.id, { selected: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white font-mono font-bold text-[11px]">
                    #{index + 1}
                  </span>

                  {/* Status Badge */}
                  {isReading && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Membaca dokumen...</span>
                    </span>
                  )}
                  {isUploading && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Upload Google Drive...</span>
                    </span>
                  )}
                  {card.status === 'ready' && !missingAsal && !missingTujuan && !missingQty && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Terbaca Otomatis</span>
                    </span>
                  )}
                  {(card.status === 'needs_check' ||
                    (card.status === 'ready' && (missingAsal || missingTujuan || missingQty))) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Cocokkan Data</span>
                    </span>
                  )}
                  {card.status === 'error' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Perlu Cek / Ulang</span>
                    </span>
                  )}

                  {isDuplicate && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
                      Duplikat No. SJ di antrean
                    </span>
                  )}

                  {(card.asalRaw || card.upTujuanRaw) && !isReading && (
                    <span className="hidden sm:inline-block text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[240px]">
                      Foto: {card.asalRaw || '?'} → {card.upTujuanRaw || '?'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isReading || isSubmitting}
                    onClick={() => void readSingleCard(card.id, card.preparedPhoto)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 disabled:opacity-50"
                    title="Baca ulang foto dokumen ini"
                  >
                    <RefreshCw className={`w-3 h-3 ${isReading ? 'animate-spin' : ''}`} />
                    <span>Baca Ulang</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => removeCard(card.id)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-700 transition-colors disabled:opacity-50"
                    title="Hapus foto ini dari antrean"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Card Body: Responsive Split (Foto Kiri + Form Verifikasi Kanan di Desktop; Foto Atas + Form Bawah di HP) */}
              <div className="p-4 flex flex-col md:flex-row gap-4">
                {/* Preview Foto Dokumen (Klik untuk Zoom Penuh) */}
                <div className="w-full md:w-56 lg:w-64 shrink-0 space-y-2">
                  <div
                    onClick={() =>
                      onOpenPhotoLightbox(
                        card.preparedPhoto.dataUrl,
                        allPreviewPhotos,
                        index,
                        `Dokumen #${index + 1} — ${card.noSuratJalan || card.fileName}`,
                        card.asalStoreNama || 'Scan Dokumen'
                      )
                    }
                    className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 aspect-[4/3] md:aspect-[3/4] cursor-zoom-in"
                  >
                    <img
                      src={card.preparedPhoto.dataUrl}
                      alt={`Dokumen #${index + 1}`}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent p-2.5 flex items-center justify-between text-white">
                      <span className="text-[10px] font-mono truncate max-w-[75%]">
                        {card.tanggalDokumen ? `Tgl Dok: ${card.tanggalDokumen}` : card.fileName}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/20 backdrop-blur-xs text-[10px] font-bold">
                        <ZoomIn className="w-3 h-3" />
                        <span>Zoom</span>
                      </span>
                    </div>
                  </div>

                  {/* Peringatan / Error inline */}
                  {card.errorMessage && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                      {card.errorMessage}
                    </div>
                  )}
                  {!card.errorMessage && card.warnings.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                      {card.warnings.map((w, wi) => (
                        <p key={wi} className="leading-snug">
                          • {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Form Verifikasi Operator */}
                <div className="flex-1 min-w-0 space-y-3">
                  {isReading ? (
                    <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-700">
                      <Loader2 className="w-7 h-7 text-indigo-600 animate-spin mb-2" />
                      <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                        Sedang membaca tulisan pada dokumen #{index + 1}...
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Mencocokkan Asal Store, Tujuan, No. DealPOS, nama barang, dan total Qty.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Baris 1: Asal Store + Kategori + UP Tujuan */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <Store className="w-3 h-3 text-slate-400" />
                              Asal Store (From) <span className="text-rose-500">*</span>
                            </span>
                            {card.asalRaw && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {card.asalRaw}
                              </span>
                            )}
                          </label>
                          <div
                            className={
                              missingAsal
                                ? 'rounded-xl ring-2 ring-amber-400/70'
                                : undefined
                            }
                          >
                            <SearchableSelect
                              options={storeOptions}
                              value={card.asalStoreNama}
                              onChange={(val) => updateCard(card.id, { asalStoreNama: val })}
                              placeholder="Pilih Asal Store..."
                              searchPlaceholder="Cari store / kode..."
                              allowCustom={true}
                              size="sm"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <Tag className="w-3 h-3 text-slate-400" />
                            <span>Kategori Produk</span>
                            <span className="text-rose-500">*</span>
                          </label>
                          <SearchableSelect
                            options={kategoriOptions}
                            value={card.kategoriProduk}
                            onChange={(val) => updateCard(card.id, { kategoriProduk: val })}
                            placeholder="Pilih Kategori..."
                            searchPlaceholder="Cari kategori..."
                            allowCustom={true}
                            size="sm"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <Send className="w-3 h-3 text-slate-400" />
                              UP Tujuan (To) <span className="text-rose-500">*</span>
                            </span>
                            {card.upTujuanRaw && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {card.upTujuanRaw}
                              </span>
                            )}
                          </label>
                          {isMutasiAntarStore ? (
                            <div
                              className={
                                missingTujuan
                                  ? 'rounded-xl ring-2 ring-amber-400/70'
                                  : undefined
                              }
                            >
                              <SearchableSelect
                                options={storeOptions}
                                value={card.upTujuan}
                                onChange={(val) => updateCard(card.id, { upTujuan: val })}
                                placeholder="Pilih Store Tujuan..."
                                searchPlaceholder="Cari store tujuan..."
                                allowCustom={true}
                                size="sm"
                              />
                            </div>
                          ) : (
                            <input
                              type="text"
                              value={card.upTujuan}
                              onChange={(e) => updateCard(card.id, { upTujuan: e.target.value })}
                              placeholder="Warehouse / GA / Finance..."
                              className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500 ${
                                missingTujuan
                                  ? 'border-amber-400'
                                  : 'border-slate-200 dark:border-slate-700'
                              }`}
                            />
                          )}
                        </div>
                      </div>

                      {/* Baris 2: No. DealPOS/SJ + Qty + Satuan */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <FileCheck2 className="w-3 h-3 text-slate-400" />
                            <span>No. Surat Jalan / DealPOS</span>
                          </label>
                          <input
                            type="text"
                            value={card.noSuratJalan}
                            onChange={(e) =>
                              updateCard(card.id, { noSuratJalan: e.target.value })
                            }
                            placeholder="Kosongkan jika tidak ada"
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <Layers className="w-3 h-3 text-slate-400" />
                            <span>Total Qty</span>
                            <span className="text-rose-500">*</span>
                          </label>
                          <NumberInput
                            min={1}
                            allowEmpty
                            selectOnFocus
                            value={card.qty}
                            onStringValueChange={(val) =>
                              updateCard(card.id, { qty: val === '' ? '' : Number(val) })
                            }
                            className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border rounded-xl text-xs font-mono font-bold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500 ${
                              missingQty
                                ? 'border-amber-400'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          />
                        </div>

                        <div className="sm:col-span-4 space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Satuan
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['Pcs', 'Koli', 'Pax'] as SatuanMutasiStore[]).map((sat) => (
                              <button
                                key={sat}
                                type="button"
                                onClick={() => updateCard(card.id, { satuanQty: sat })}
                                className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                                  card.satuanQty === sat
                                    ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600'
                                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {sat}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Baris 3: Deskripsi Barang & Keterangan */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-7 space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Deskripsi / Rincian Barang
                          </label>
                          <textarea
                            rows={2}
                            value={card.deskripsi}
                            onChange={(e) => updateCard(card.id, { deskripsi: e.target.value })}
                            placeholder="Nama produk, warna, ukuran, dan jumlah..."
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Keterangan Tambahan
                          </label>
                          <textarea
                            rows={2}
                            value={card.keterangan}
                            onChange={(e) => updateCard(card.id, { keterangan: e.target.value })}
                            placeholder="Tanggal dokumen, pengirim, catatan..."
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* FOOTER SUBMIT BUTTON (MUDAH DIJANGKAU DI BAWAH DAFTAR PANJANG) */}
      {cards.length > 1 && (
        <div className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-bold text-slate-900 dark:text-white">
              {stats.selected} dokumen terpilih
            </span>{' '}
            (Total {stats.totalQty} Qty). Setiap foto disimpan sebagai 1 data tersendiri ke database dan foto diunggah ke Google Drive.
          </div>

          <button
            type="button"
            disabled={isSubmitting || stats.selected === 0 || stats.reading > 0}
            onClick={() => void handleSubmitBatch()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{submitProgressText || 'Menyimpan...'}</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Simpan Semua ({stats.selected} Data)</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* MODAL IN-APP LIVE CAMERA (100% DI DALAM PWA — ANTI RESTART DI HP ANDROID/iOS) */}
      {isLiveCameraOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-950 flex flex-col">
          {/* Header Kamera */}
          <div className="px-3.5 py-3 bg-slate-950/95 border-b border-slate-800 flex items-center justify-between gap-2 text-white pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div className="min-w-0">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Aperture className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="truncate">Kamera Scan Dokumen</span>
              </h3>
              {/* Toggle Mode 1 Foto vs Multi-Foto */}
              <div className="flex items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => setCameraShotMode('multi')}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                    cameraShotMode === 'multi'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Multi-Foto
                </button>
                <button
                  type="button"
                  onClick={() => setCameraShotMode('single')}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                    cameraShotMode === 'single'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1 Foto Langsung Cek
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void handleToggleTorch()}
                  title={isTorchOn ? 'Matikan Senter' : 'Nyalakan Senter'}
                  className={`p-2 rounded-xl transition-colors ${
                    isTorchOn
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  }`}
                >
                  {isTorchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
                </button>
              )}

              {availableCameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  title="Ganti Lensa Kamera"
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition-colors"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsLiveCameraOpen(false)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
              >
                <Check className="w-4 h-4" />
                <span>Selesai{sessionCapturedCount > 0 ? ` (${sessionCapturedCount})` : ''}</span>
              </button>
            </div>
          </div>

          {/* Viewfinder */}
          <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
            {cameraError ? (
              <div className="p-6 text-center max-w-sm space-y-3">
                <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
                <p className="text-sm text-white font-semibold leading-snug">{cameraError}</p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void startLiveCameraStream()}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
                  >
                    Coba Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLiveCameraOpen(false);
                      galleryFileInputRef.current?.click();
                    }}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Pilih dari Galeri
                  </button>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {!isCameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/70 text-white gap-2">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
                    <span className="text-xs font-semibold">Menyiapkan kamera belakang...</span>
                  </div>
                )}

                {/* Panduan Bingkai Dokumen */}
                <div className="pointer-events-none absolute inset-5 sm:inset-12 border-2 border-white/55 rounded-2xl">
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-slate-950/80 text-white text-[11px] font-semibold whitespace-nowrap">
                    Posisikan form dokumen lurus & jelas
                  </div>
                </div>

                {captureFlashEffect && (
                  <div className="pointer-events-none absolute inset-0 bg-white/75 transition-opacity" />
                )}
              </>
            )}
          </div>

          {/* Kontrol Shutter Bawah */}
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
                {isCapturingShot ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Camera className="w-5 h-5" />
                )}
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
