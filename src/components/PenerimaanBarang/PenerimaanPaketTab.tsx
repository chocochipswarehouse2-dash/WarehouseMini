import React, { useState, useEffect, useMemo } from 'react';
import { NumberInput } from '../common/NumberInput';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  Package,
  Calendar,
  Truck,
  Camera,
  Save,
  RotateCcw,
  Search,
  Filter,
  Plus,
  Trash2,
  ExternalLink,
  MapPin,
  Clock,
  User,
  CheckCircle2,
  AlertCircle,
  Eye,
  Settings2,
  X,
  Loader2,
  Layers,
  FileText,
  Barcode,
  ZoomIn,
  Table2,
  LayoutGrid,
} from 'lucide-react';
import {
  UserSession,
  PenerimaanPaketItem,
  LocationStamp,
} from '../../types';
import {
  fetchPenerimaanPaketList,
  savePenerimaanPaket,
  deletePenerimaanPaket,
  fetchEkspedisiList,
  saveEkspedisi,
  deleteEkspedisi,
} from '../../services/penerimaanBarang';
import { CameraWatermarkModal } from './CameraWatermarkModal';
import { SearchableSelect } from '../common/SearchableSelect';
import { LoadingDockImageLightbox } from '../common/LoadingDockImageLightbox';

interface PenerimaanPaketTabProps {
  session: UserSession | null;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const PenerimaanPaketTab: React.FC<PenerimaanPaketTabProps> = ({ session, onShowToast }) => {
  const [subTab, setSubTab] = useState<'form' | 'riwayat'>('form');
  const [riwayatViewMode, setRiwayatViewMode] = useState<'table' | 'card'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = sessionStorage.getItem('wms_penerimaan_paket_riwayat_view_mode');
        if (saved === 'table' || saved === 'card') return saved;
      } catch {}
      return window.innerWidth < 768 ? 'card' : 'table';
    }
    return 'table';
  });

  const handleSetRiwayatViewMode = (mode: 'table' | 'card') => {
    setRiwayatViewMode(mode);
    try {
      sessionStorage.setItem('wms_penerimaan_paket_riwayat_view_mode', mode);
    } catch {}
  };

  // Master Ekspedisi Data
  const [ekspedisiList, setEkspedisiList] = useState<string[]>([]);
  const [loadingEkspedisi, setLoadingEkspedisi] = useState<boolean>(false);
  const [isEkspedisiModalOpen, setIsEkspedisiModalOpen] = useState<boolean>(false);
  const [newEkspedisiName, setNewEkspedisiName] = useState<string>('');
  const [savingEkspedisi, setSavingEkspedisi] = useState<boolean>(false);

  // Form State
  const [tanggalDiterima, setTanggalDiterima] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [selectedEkspedisi, setSelectedEkspedisi] = useState<string>('');
  const [noResi, setNoResi] = useState<string>('');
  const [qtyPaket, setQtyPaket] = useState<number | ''>('');
  const [fotoUrls, setFotoUrls] = useState<string[]>([]);
  const [lokasiStamp, setLokasiStamp] = useState<LocationStamp | undefined>(undefined);
  const [picNama, setPicNama] = useState<string>(session?.name || 'Petugas Gudang');
  const [picUsername, setPicUsername] = useState<string>(session?.username || 'operator');
  const [keterangan, setKeterangan] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Camera & Watermark Modal
  const [isCameraModalOpen, setIsCameraModalOpen] = useState<boolean>(false);

  // Lightbox Photo Modal (Preview Gaya Katalog Produk)
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    title?: string;
    subtitle?: string;
    badge?: string;
  } | null>(null);
  const [lightboxAllPhotos, setLightboxAllPhotos] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number>(0);

  const handleOpenPhotoLightbox = (
    url: string,
    all: string[] = [url],
    idx: number = 0,
    title = 'Dokumentasi Foto Paket',
    badge = 'Penerimaan Paket'
  ) => {
    setLightboxAllPhotos(all);
    setLightboxIndex(idx);
    setLightboxPhoto({
      url,
      title,
      badge,
      subtitle: `Foto ${idx + 1} dari ${all.length}`,
    });
  };

  const handleLightboxSelectIndex = (newIdx: number) => {
    if (newIdx >= 0 && newIdx < lightboxAllPhotos.length) {
      setLightboxIndex(newIdx);
      setLightboxPhoto((prev) => ({
        url: lightboxAllPhotos[newIdx],
        title: prev?.title || 'Dokumentasi Foto Paket',
        badge: prev?.badge || 'Penerimaan Paket',
        subtitle: `Foto ${newIdx + 1} dari ${lightboxAllPhotos.length}`,
      }));
    }
  };

  // Riwayat State
  const [riwayatList, setRiwayatList] = useState<PenerimaanPaketItem[]>([]);
  const [isLoadingRiwayat, setIsLoadingRiwayat] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterEkspedisi, setFilterEkspedisi] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [selectedItemDetail, setSelectedItemDetail] = useState<PenerimaanPaketItem | null>(null);

  // Load Ekspedisi & Riwayat on mount
  useEffect(() => {
    loadEkspedisi();
    loadRiwayat();
  }, []);

  useEffect(() => {
    const handleReset = () => {
      loadRiwayat();
    };
    window.addEventListener('wms_loading_dock_data_reset', handleReset);
    return () => window.removeEventListener('wms_loading_dock_data_reset', handleReset);
  }, []);

  // Sync PIC from session
  useEffect(() => {
    if (session) {
      if (session.name) setPicNama(session.name);
      if (session.username) setPicUsername(session.username);
    }
  }, [session]);

  const loadEkspedisi = async () => {
    setLoadingEkspedisi(true);
    try {
      const data = await fetchEkspedisiList();
      setEkspedisiList(data || []);
      if (data && data.length > 0 && !selectedEkspedisi) {
        setSelectedEkspedisi(data[0]);
      }
    } catch (e) {
      console.warn('Gagal load ekspedisi:', e);
    } finally {
      setLoadingEkspedisi(false);
    }
  };

  const loadRiwayat = async () => {
    setIsLoadingRiwayat(true);
    try {
      const data = await fetchPenerimaanPaketList();
      setRiwayatList(data || []);
    } catch (e) {
      console.warn('Gagal load riwayat paket:', e);
    } finally {
      setIsLoadingRiwayat(false);
    }
  };

  // Add new ekspedisi
  const handleAddEkspedisi = async () => {
    if (!newEkspedisiName.trim()) {
      onShowToast('Nama ekspedisi tidak boleh kosong', 'warning');
      return;
    }
    setSavingEkspedisi(true);
    try {
      const res = await saveEkspedisi(newEkspedisiName.trim());
      if (res.success) {
        onShowToast(res.message, 'success');
        setSelectedEkspedisi(newEkspedisiName.trim());
        setNewEkspedisiName('');
        setIsEkspedisiModalOpen(false);
        await loadEkspedisi();
      } else {
        onShowToast(res.message, 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Gagal menambah ekspedisi', 'error');
    } finally {
      setSavingEkspedisi(false);
    }
  };

  // Delete ekspedisi
  const handleDeleteEkspedisi = async (nama: string) => {
    if (!window.confirm(`Yakin ingin menghapus ekspedisi "${nama}"?`)) return;
    try {
      const res = await deleteEkspedisi(nama);
      if (res.success) {
        onShowToast(res.message, 'success');
        await loadEkspedisi();
      }
    } catch (e: any) {
      onShowToast(e.message || 'Gagal menghapus ekspedisi', 'error');
    }
  };

  // Handle Photo upload from modal
  const handlePhotosUploaded = (urls: string[], loc?: LocationStamp) => {
    setFotoUrls((prev) => [...prev, ...urls]);
    if (loc) {
      setLokasiStamp(loc);
    }
    onShowToast(`${urls.length} foto berhasil ditambahkan dengan watermark!`, 'success');
  };

  const removePhoto = (index: number) => {
    setFotoUrls((prev) => prev.filter((_, i) => i !== index));
  };

  // Reset Form
  const handleResetForm = () => {
    setTanggalDiterima(new Date().toISOString().split('T')[0]);
    if (ekspedisiList.length > 0) setSelectedEkspedisi(ekspedisiList[0]);
    setNoResi('');
    setQtyPaket('');
    setFotoUrls([]);
    setLokasiStamp(undefined);
    setKeterangan('');
  };

  // Submit Form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEkspedisi) {
      onShowToast('Pilih Ekspedisi pengirim', 'warning');
      return;
    }
    if (!qtyPaket || Number(qtyPaket) <= 0) {
      onShowToast('Jumlah Qty Paket harus lebih dari 0', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: PenerimaanPaketItem = {
        tanggal_diterima: tanggalDiterima,
        ekspedisi: selectedEkspedisi,
        no_resi: noResi.trim(),
        qty_paket: Number(qtyPaket),
        foto_urls: fotoUrls,
        lokasi_stamp: lokasiStamp,
        pic_nama: picNama,
        pic_username: picUsername,
        timestamp_input: new Date().toISOString(),
        keterangan: keterangan.trim(),
      };

      const res = await savePenerimaanPaket(payload);
      if (res.success) {
        onShowToast('Laporan Penerimaan Paket berhasil disimpan!', 'success');
        handleResetForm();
        await loadRiwayat();
        setSubTab('riwayat');
      } else {
        onShowToast(res.message || 'Gagal menyimpan data', 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Riwayat
  const handleDeleteRiwayat = async (id?: string) => {
    if (!id) return;
    if (!window.confirm('Apakah Anda yakin ingin menghapus data penerimaan paket ini?')) return;
    try {
      const res = await deletePenerimaanPaket(id);
      if (res.success) {
        onShowToast(res.message, 'success');
        await loadRiwayat();
        if (selectedItemDetail?.id === id) setSelectedItemDetail(null);
      } else {
        onShowToast(res.message, 'error');
      }
    } catch (err: any) {
      onShowToast(err.message || 'Gagal menghapus data', 'error');
    }
  };

  // Filtered Riwayat
  const filteredRiwayat = useMemo(() => {
    return riwayatList.filter((item) => {
      const matchQuery =
        !searchQuery ||
        item.ekspedisi.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.no_resi && item.no_resi.toLowerCase().includes(searchQuery.toLowerCase())) ||
        item.pic_nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.keterangan && item.keterangan.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchEkspedisi = !filterEkspedisi || item.ekspedisi === filterEkspedisi;
      const matchDate = !filterDate || item.tanggal_diterima === filterDate;

      return matchQuery && matchEkspedisi && matchDate;
    });
  }, [riwayatList, searchQuery, filterEkspedisi, filterDate]);

  return (
    <div className="space-y-4">
      {/* Sub Tab Switcher: Form Laporan vs Riwayat Laporan */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('form')}
            className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'form'
                ? 'bg-white dark:bg-[#131d31] text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Form Laporan</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('riwayat')}
            className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'riwayat'
                ? 'bg-white dark:bg-[#131d31] text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Riwayat Laporan ({riwayatList.length})</span>
          </button>
        </div>

        {subTab === 'form' && (
          <button
            type="button"
            onClick={() => setIsEkspedisiModalOpen(true)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Kelola Daftar Ekspedisi</span>
          </button>
        )}
      </div>

      {/* VIEW: FORM LAPORAN */}
      {subTab === 'form' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-6 space-y-5"
        >
          <div className="border-b border-slate-100 dark:border-slate-800/80 pb-3 flex items-center gap-1.5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-500" />
              <span>Input Penerimaan Paket Ekspedisi</span>
            </h2>
            <PageInfoButton title="Info Penerimaan Paket">
              <p>
                Form pencatatan penerimaan paket dari kurir ekspedisi (JNE, J&amp;T, SiCepat, dll).
              </p>
            </PageInfoButton>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 1. Tanggal Diterima */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                <span>Tanggal Diterima</span>
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={tanggalDiterima}
                onChange={(e) => setTanggalDiterima(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none font-semibold text-slate-800 dark:text-slate-100"
              />
            </div>

            {/* 2. Ekspedisi */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-blue-500" />
                  <span>Ekspedisi Pengirim</span>
                  <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsEkspedisiModalOpen(true)}
                  className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" /> Tambah / Edit
                </button>
              </div>

              <SearchableSelect
                options={ekspedisiList.map((eksp) => ({ value: eksp, label: eksp }))}
                value={selectedEkspedisi}
                onChange={(val) => setSelectedEkspedisi(val)}
                placeholder="-- Pilih Ekspedisi --"
                searchPlaceholder="Ketik nama ekspedisi..."
                allowCustom={true}
                size="md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 3. Qty Paket */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-blue-500" />
                <span>Qty Paket (Jumlah Paket / Dus)</span>
                <span className="text-rose-500">*</span>
              </label>
              <NumberInput
                min={1}
                allowEmpty
                required
                placeholder="Contoh: 3 Paket"
                value={qtyPaket}
                selectOnFocus
                onStringValueChange={(val) => setQtyPaket(val === '' ? '' : Number(val))}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none font-bold text-slate-800 dark:text-slate-100"
              />
            </div>

            {/* 4. No Resi / Surat Jalan (Opsional) */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Barcode className="w-3.5 h-3.5 text-blue-500" />
                <span>No. Resi / Surat Jalan (Opsional)</span>
              </label>
              <input
                type="text"
                placeholder="Scan atau ketik no resi jika ada..."
                value={noResi}
                onChange={(e) => setNoResi(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-100 font-mono"
              />
            </div>
          </div>

          {/* 5. Catatan / Keterangan */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-500" />
              <span>Catatan Tambahan (Pengirim / Kondisi)</span>
            </label>
            <input
              type="text"
              placeholder="Contoh: Paket dari Supplier Bahan, Kondisi Dus Rapi..."
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-slate-100"
            />
          </div>

          {/* 6. Dokumentasi Foto dengan Timestamp & GPS Location Watermark */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-blue-500" />
                  <span>Dokumentasi Foto Paket (Auto Stamp Waktu & GPS ke GDrive)</span>
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Foto akan otomatis dibubuhi stempel tanggal, koordinat GPS, dan info PIC.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsCameraModalOpen(true)}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Ambil / Upload Foto</span>
              </button>
            </div>

            {/* Photo Previews */}
            {fotoUrls.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                {fotoUrls.map((url, idx) => (
                  <div
                    key={idx}
                    className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-video bg-slate-900 shadow-xs cursor-pointer"
                    onClick={() => handleOpenPhotoLightbox(url, fotoUrls, idx, `Foto Dokumentasi Paket #${idx + 1} (Form Input)`)}
                  >
                    <img
                      src={url}
                      alt={`Dokumentasi ${idx + 1}`}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                      referrerPolicy="no-referrer"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removePhoto(idx);
                      }}
                      className="absolute top-1 right-1 p-1 bg-rose-600/90 text-white rounded-lg opacity-90 hover:opacity-100 transition-opacity z-10"
                      title="Hapus foto ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-slate-900/80 text-[9px] text-white rounded font-mono pointer-events-none">
                      Foto #{idx + 1}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                onClick={() => setIsCameraModalOpen(true)}
                className="border-2 border-dashed border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 text-center cursor-pointer hover:border-blue-500 dark:hover:border-blue-500 transition-colors bg-slate-50/50 dark:bg-slate-800/30"
              >
                <Camera className="w-6 h-6 mx-auto text-slate-400 mb-1" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Belum ada foto dokumentasi paket
                </p>
                <p className="text-[11px] text-slate-500">
                  Klik di sini untuk mengambil foto kamera dengan auto watermark timestamp & GPS
                </p>
              </div>
            )}
          </div>

          {/* 7. PIC & Timestamp Info Bar */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800/60 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <User className="w-4 h-4 text-blue-500 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 block font-bold">PIC Penerima</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {picNama} (@{picUsername})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <Clock className="w-4 h-4 text-blue-500 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 block font-bold">Waktu Input</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {new Date().toLocaleString('id-ID')} WIB (Auto-recorded)
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleResetForm}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-md shadow-blue-600/20 transition-all disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Simpan Laporan Paket</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* VIEW: RIWAYAT LAPORAN (VIEW KARTU) */}
      {subTab === 'riwayat' && (
        <div className="space-y-3">
          {/* Search & Filter Bar */}
          <div className="bg-white dark:bg-[#131d31] p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari ekspedisi, no resi, atau PIC..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="min-w-[180px]">
                <SearchableSelect
                  options={[
                    { value: '', label: 'Semua Ekspedisi' },
                    ...ekspedisiList.map((eksp) => ({ value: eksp, label: eksp })),
                  ]}
                  value={filterEkspedisi}
                  onChange={(val) => setFilterEkspedisi(val)}
                  placeholder="Filter Ekspedisi"
                  searchPlaceholder="Cari ekspedisi..."
                  allowCustom={false}
                  size="sm"
                />
              </div>

              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 outline-none h-[34px]"
              />
              {(filterDate || filterEkspedisi || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterDate('');
                    setFilterEkspedisi('');
                    setSearchQuery('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100"
                  title="Reset Filter"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* 2-Mode Switcher: Tabel & Kartu */}
              <div className="inline-flex p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 h-[34px] items-center">
                <button
                  type="button"
                  onClick={() => handleSetRiwayatViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-full rounded-lg text-xs font-bold transition-colors ${
                    riwayatViewMode === 'table'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Tabel"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetRiwayatViewMode('card')}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-full rounded-lg text-xs font-bold transition-colors ${
                    riwayatViewMode === 'card'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                  title="Tampilan Kartu"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Kartu</span>
                </button>
              </div>
            </div>
          </div>

          {/* List Riwayat (Mode Tabel / Kartu) */}
          {isLoadingRiwayat ? (
            <div className="text-center py-12 bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800">
              <Loader2 className="w-8 h-8 animate-spin text-blue-500 mx-auto mb-2" />
              <p className="text-xs text-slate-500">Memuat riwayat penerimaan paket...</p>
            </div>
          ) : filteredRiwayat.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
              <Package className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Belum ada data penerimaan paket
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {searchQuery || filterDate || filterEkspedisi
                  ? 'Tidak ada data yang sesuai dengan filter pencarian.'
                  : 'Gunakan tab "Form Laporan" untuk mencatat paket ekspedisi baru.'}
              </p>
            </div>
          ) : riwayatViewMode === 'table' ? (
            <>
              {/* Desktop Executive Table */}
              <div className="hidden md:block bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                <div className="w-full overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-3 w-11 text-center border-r border-slate-200/70 dark:border-slate-800">No</th>
                        <th className="py-3 px-3 w-28 border-r border-slate-200/70 dark:border-slate-800">Tanggal</th>
                        <th className="py-3 px-3 w-40 border-r border-slate-200/70 dark:border-slate-800">Ekspedisi</th>
                        <th className="py-3 px-3 w-44 border-r border-slate-200/70 dark:border-slate-800">No. Resi</th>
                        <th className="py-3 px-3 border-r border-slate-200/70 dark:border-slate-800">Catatan / Kondisi</th>
                        <th className="py-3 px-3 w-24 text-right border-r border-slate-200/70 dark:border-slate-800">Qty</th>
                        <th className="py-3 px-3 w-32 border-r border-slate-200/70 dark:border-slate-800">PIC</th>
                        <th className="py-3 px-3 w-20 text-center border-r border-slate-200/70 dark:border-slate-800">Foto</th>
                        <th className="py-3 pl-2 pr-3 w-24 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {filteredRiwayat.map((item, idx) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top"
                        >
                          <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-400 border-r border-slate-100 dark:border-slate-800/60">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap border-r border-slate-100 dark:border-slate-800/60">
                            {item.tanggal_diterima}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white border-r border-slate-100 dark:border-slate-800/60">
                            {item.ekspedisi}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-200 break-all border-r border-slate-100 dark:border-slate-800/60">
                            {item.no_resi || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="py-2.5 px-3 border-r border-slate-100 dark:border-slate-800/60">
                            <p
                              className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2"
                              title={item.keterangan || ''}
                            >
                              {item.keterangan || <span className="text-slate-400 italic">-</span>}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-100 dark:border-slate-800/60">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-mono text-xs font-extrabold border border-blue-200/60 dark:border-blue-800/40">
                              {item.qty_paket} Paket
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800/60">
                            {item.pic_nama}
                          </td>
                          <td className="py-2.5 px-3 text-center border-r border-slate-100 dark:border-slate-800/60">
                            {item.foto_urls && item.foto_urls.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenPhotoLightbox(
                                    item.foto_urls[0],
                                    item.foto_urls,
                                    0,
                                    `Paket ${item.ekspedisi} (Resi: ${item.no_resi})`,
                                    'Penerimaan Paket'
                                  )
                                }
                                className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 hover:ring-2 hover:ring-indigo-500 transition-all"
                                title={`Lihat ${item.foto_urls.length} foto`}
                              >
                                <img
                                  src={item.foto_urls[0]}
                                  alt="Foto"
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                                {item.foto_urls.length > 1 && (
                                  <span className="absolute bottom-0 right-0 px-1 bg-slate-900/85 text-white text-[9px] font-bold rounded-tl">
                                    +{item.foto_urls.length - 1}
                                  </span>
                                )}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedItemDetail(item)}
                                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 rounded-lg transition-colors"
                                title="Lihat Detail & Foto Lengkap"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRiwayat(item.id)}
                                className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-500 rounded-lg transition-colors"
                                title="Hapus Laporan"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    Menampilkan <strong className="text-slate-900 dark:text-white">{filteredRiwayat.length}</strong> data penerimaan paket
                  </span>
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                    Total: {filteredRiwayat.reduce((acc, it) => acc + (Number(it.qty_paket) || 0), 0)} Paket
                  </span>
                </div>
              </div>

              {/* Mobile Native Compact List-Table (ZERO Horizontal Scroll) */}
              <div className="md:hidden bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredRiwayat.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setSelectedItemDetail(item)}
                    className="p-3 flex items-start gap-2.5 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    {item.foto_urls && item.foto_urls.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenPhotoLightbox(
                            item.foto_urls[0],
                            item.foto_urls,
                            0,
                            `Paket ${item.ekspedisi} (Resi: ${item.no_resi})`,
                            'Penerimaan Paket'
                          );
                        }}
                        className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0 mt-0.5 relative"
                      >
                        <img
                          src={item.foto_urls[0]}
                          alt="Foto"
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        {item.foto_urls.length > 1 && (
                          <span className="absolute bottom-0 right-0 px-1 bg-slate-900/85 text-white text-[9px] font-bold rounded-tl">
                            +{item.foto_urls.length - 1}
                          </span>
                        )}
                      </button>
                    )}

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.ekspedisi}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-mono text-[11px] font-extrabold shrink-0">
                          {item.qty_paket} Paket
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{item.tanggal_diterima}</span>
                        {item.no_resi && (
                          <>
                            <span>·</span>
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[160px]">
                              {item.no_resi}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-500 truncate">
                        {item.keterangan ? `${item.keterangan} · ` : ''}
                        {item.pic_nama}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteRiwayat(item.id);
                      }}
                      className="p-2 text-slate-400 hover:text-rose-500 rounded-lg shrink-0"
                      title="Hapus Laporan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredRiwayat.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-[#131d31] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-md transition-all p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    {/* Header Card: Ekspedisi & Tanggal */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                          <Truck className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                            {item.ekspedisi}
                          </h4>
                          <span className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
                            <Calendar className="w-3 h-3" />
                            {item.tanggal_diterima}
                          </span>
                        </div>
                      </div>

                      <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-black border border-blue-200/60 dark:border-blue-800/50 shrink-0">
                        {item.qty_paket} Paket
                      </span>
                    </div>

                    {/* Resi & Catatan */}
                    {item.no_resi && (
                      <div className="flex items-center gap-1.5 text-xs font-mono text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-xl border border-slate-100 dark:border-slate-800">
                        <Barcode className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <span className="truncate">{item.no_resi}</span>
                      </div>
                    )}

                    {item.keterangan && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-800/30 p-2 rounded-xl line-clamp-2">
                        {item.keterangan}
                      </p>
                    )}

                    {/* Photos Preview Thumbnails */}
                    {item.foto_urls && item.foto_urls.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto py-1">
                        {item.foto_urls.slice(0, 3).map((url, i) => (
                          <div
                            key={i}
                            onClick={() => handleOpenPhotoLightbox(url, item.foto_urls, i, `Paket ${item.ekspedisi} (Resi: ${item.no_resi})`, 'Penerimaan Paket')}
                            className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer hover:opacity-80 transition-opacity bg-slate-900 group relative"
                            title="Klik untuk perbesar foto (Full Preview)"
                          >
                            <img
                              src={url}
                              alt="Foto"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        ))}
                        {item.foto_urls.length > 3 && (
                          <div
                            onClick={() => handleOpenPhotoLightbox(item.foto_urls[3], item.foto_urls, 3, `Paket ${item.ekspedisi} (Resi: ${item.no_resi})`, 'Penerimaan Paket')}
                            className="w-14 h-14 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-500 shrink-0 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            title="Lihat semua foto"
                          >
                            +{item.foto_urls.length - 3}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Footer Card: PIC & Actions */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1 text-[11px] text-slate-500">
                      <User className="w-3 h-3 text-slate-400" />
                      <span className="truncate max-w-[120px]">{item.pic_nama}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedItemDetail(item)}
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 rounded-lg transition-colors"
                        title="Lihat Detail & Foto Lengkap"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRiwayat(item.id)}
                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-900/30 text-rose-500 rounded-lg transition-colors"
                        title="Hapus Laporan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: DETAIL LAPORAN & FOTO FULL */}
      {selectedItemDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-[#131d31] w-full max-w-xl rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-500" />
                  <span>Detail Paket: {selectedItemDetail.ekspedisi}</span>
                </h3>
                <span className="text-xs text-slate-500">
                  Tanggal: {selectedItemDetail.tanggal_diterima}
                </span>
              </div>
              <button
                onClick={() => setSelectedItemDetail(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold">Qty Paket</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 text-sm">
                    {selectedItemDetail.qty_paket} Paket
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold">No. Resi</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {selectedItemDetail.no_resi || '-'}
                  </span>
                </div>
                <div className="col-span-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                  <span className="text-[10px] text-slate-400 block font-bold">PIC Penerima</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedItemDetail.pic_nama} (@{selectedItemDetail.pic_username})
                  </span>
                </div>
              </div>

              {selectedItemDetail.keterangan && (
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Catatan / Kondisi:
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                    {selectedItemDetail.keterangan}
                  </p>
                </div>
              )}

              {/* Photos Gallery */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-blue-500" />
                  <span>Dokumentasi Foto Watermark ({selectedItemDetail.foto_urls?.length || 0})</span>
                </span>
                {selectedItemDetail.foto_urls && selectedItemDetail.foto_urls.length > 0 ? (
                  <div className="space-y-3">
                    {selectedItemDetail.foto_urls.map((url, idx) => (
                      <div
                        key={idx}
                        onClick={() => handleOpenPhotoLightbox(url, selectedItemDetail.foto_urls, idx, `Paket ${selectedItemDetail.ekspedisi} (Resi: ${selectedItemDetail.no_resi})`, 'Penerimaan Paket')}
                        className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shadow-sm group cursor-pointer hover:border-blue-500 transition-colors"
                        title="Klik untuk melihat foto ukuran penuh (Zoom/Fullscreen)"
                      >
                        <div className="relative">
                          <img
                            src={url}
                            alt={`Dokumentasi #${idx + 1}`}
                            className="w-full object-contain max-h-80 mx-auto group-hover:scale-105 transition-transform"
                            referrerPolicy="no-referrer"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenPhotoLightbox(url, selectedItemDetail.foto_urls, idx, `Paket ${selectedItemDetail.ekspedisi} (Resi: ${selectedItemDetail.no_resi})`, 'Penerimaan Paket');
                            }}
                            className="absolute bottom-2 right-2 px-2.5 py-1 bg-slate-900/85 hover:bg-blue-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md"
                          >
                            <ZoomIn className="w-3 h-3" />
                            <span>Perbesar Foto</span>
                          </button>
                        </div>
                        <div className="p-2 bg-slate-900/90 text-white flex items-center justify-between text-[11px]">
                          <span>Foto #{idx + 1}</span>
                          <span className="text-slate-400">Klik gambar untuk zoom penuh</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">Tidak ada foto dokumentasi.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: KELOLA DAFTAR EKSPEDISI */}
      {isEkspedisiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-[#131d31] w-full max-w-md rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-blue-500" />
                <span>Daftar Ekspedisi</span>
              </h3>
              <button
                onClick={() => setIsEkspedisiModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Form Tambah Ekspedisi */}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Nama ekspedisi baru (contoh: Pos Indonesia)"
                  value={newEkspedisiName}
                  onChange={(e) => setNewEkspedisiName(e.target.value)}
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleAddEkspedisi}
                  disabled={savingEkspedisi || !newEkspedisiName.trim()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </div>

              {/* List Ekspedisi */}
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl">
                {ekspedisiList.map((eksp, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <span>{eksp}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteEkspedisi(eksp)}
                      className="p-1 text-slate-400 hover:text-rose-500 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CAMERA & WATERMARK MODAL */}
      <CameraWatermarkModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        onPhotosUploaded={handlePhotosUploaded}
        title="Penerimaan Paket"
        entityName={selectedEkspedisi}
        picName={picNama}
        picUsername={picUsername}
        qtyInfo={qtyPaket ? `${qtyPaket} Paket` : undefined}
      />

      {/* LIGHTBOX PREVIEW MODAL (GAYA KATALOG PRODUK) */}
      <LoadingDockImageLightbox
        isOpen={Boolean(lightboxPhoto)}
        onClose={() => setLightboxPhoto(null)}
        photo={lightboxPhoto}
        allPhotos={lightboxAllPhotos}
        currentIndex={lightboxIndex}
        onSelectIndex={handleLightboxSelectIndex}
      />
    </div>
  );
};
