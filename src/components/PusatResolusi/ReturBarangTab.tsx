import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NumberInput } from '../common/NumberInput';
import { ResponsiveMenuPopover } from '../common/ResponsiveMenuPopover';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  ReturOrderViews,
  ReturActionSheetModal,
  ReturStageTab,
  ReturSortBy,
} from './ReturOrderViews';
import {
  RefreshCcw,
  Plus,
  Trash2,
  Send,
  Search,
  Printer,
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  Edit,
  XCircle,
  Settings,
  Mail,
  Upload,
  ExternalLink,
  Copy,
  Check,
  Package,
  Truck,
  ArrowRightLeft,
  ChevronDown,
  MessageSquare,
  Eye,
  X,
  CheckSquare,
  Square,
  Sparkles,
  ShieldCheck,
  Banknote,
  Image as ImageIcon,
  ArrowUpDown,
  LayoutList,
  LayoutGrid,
  MoreHorizontal,
  SlidersHorizontal,
  Download,
  FileSpreadsheet,
  Database,
  RotateCcw,
} from 'lucide-react';
import QRCode from 'qrcode';
import { UserSession, ProductItem } from '../../types';
import { isSuperadmin } from '../../services/permissions';
import { showPushNotification } from '../../services/pushNotification';
import { globalRealtimeStore } from '../../services/store';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import { getFonnteConfig, sendFonnteMessage } from '../../services/whatsapp';
import {
  fetchOutlets,
  OutletItem,
  DEFAULT_OUTLETS,
} from '../../services/gasManualShipment';
import {
  fetchStockForSkus,
  getMemoryStokFisikCache,
  StockRealtimeItem,
  searchActiveProductsLive,
  ensurePickingInvoiceForSjSupabase,
} from '../../services/supabase';
import { lookupProductBySku } from '../../utils/productLookup';
import { isCorruptedColorCodeSize, partialSearchMatch, rankProductPartialMatches } from '../../utils/sortUtils';
import {
  ReturBarangOrder,
  ReturOriginalItem,
  ReturReplacementItem,
  PusatResolusiSettings,
  fetchReturOrders,
  invalidateReturOrdersCache,
  submitReturOrder,
  updateReturOrder,
  deleteReturOrder,
  generateReturOrderId,
  computeReturEffectiveStatus,
  isReturMenungguPickup,
  fetchPusatResolusiSettings,
  savePusatResolusiSettings,
  sendReturNotificationEmail,
  sendTestNotificationEmail,
  DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL,
  DEFAULT_OUTLET_ORDER_OPTIONS,
  DEFAULT_SHIPPING_OPTIONS,
} from '../../services/returBarangService';
import {
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../utils/printSessionGuard';

interface ReturBarangTabProps {
  session: UserSession | null;
  productCatalog?: ProductItem[];
  onNotify: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

/**
 * Komponen Dropsearch Reusable (searchable select + bisa input custom)
 */
const DropsearchSelect: React.FC<{
  label: string;
  required?: boolean;
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder?: string;
  badgeColor?: string;
}> = ({ label, required, value, onChange, options, placeholder = 'Cari atau pilih...', badgeColor }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => opt.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <div
        onClick={() => setIsOpen(prev => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer hover:border-rose-400 focus-within:ring-2 focus-within:ring-rose-500/30 transition-all"
      >
        <span className={value ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-400 dark:text-slate-500 font-normal'}>
          {value || placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </div>

      {isOpen && (
        <div className="absolute z-40 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden animate-in fade-in duration-150">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Ketik untuk mencari atau isi manual..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {filtered.map((opt, idx) => {
              const selected = opt.toLowerCase() === (value || '').toLowerCase();
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onChange(opt);
                    setIsOpen(false);
                    setQuery('');
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer ${
                    selected ? 'bg-rose-50/80 dark:bg-rose-950/60 font-bold text-rose-700 dark:text-rose-300' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span>{opt}</span>
                  {selected && <Check className="w-3.5 h-3.5 text-rose-600" />}
                </button>
              );
            })}
            {query.trim() && !options.some(o => o.toLowerCase() === query.trim().toLowerCase()) && (
              <button
                type="button"
                onClick={() => {
                  onChange(query.trim());
                  setIsOpen(false);
                  setQuery('');
                }}
                className="w-full text-left px-3 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/40 hover:bg-indigo-100/70 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Gunakan &quot;{query.trim()}&quot;</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default function ReturBarangTab({
  session,
  productCatalog = [],
  onNotify,
}: ReturBarangTabProps) {
  const userIsAdmin = useMemo(() => isSuperadmin(session), [session]);
  const actorName = useMemo(
    () => session?.name || session?.username || 'Tim CS',
    [session]
  );

  // Sub-tab: 'form' | 'rekap'
  const [subTab, setSubTab] = useState<'form' | 'rekap'>('rekap');
  // 5 Tahap Rekap Retur seragam Pesanan Saya: 'baru' | 'diproses' | 'selesai' | 'batal' | 'semua'
  const [stageTab, setStageTab] = useState<ReturStageTab>('baru');

  // Dual-mode view ('table' | 'card') seragam Pesanan Saya
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() => {
    try {
      const saved = sessionStorage.getItem('wms_retur_view_mode');
      if (saved === 'table' || saved === 'card') return saved;
    } catch {}
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 'card';
    return 'table';
  });

  const handleSetViewMode = (mode: 'table' | 'card') => {
    setViewMode(mode);
    try {
      sessionStorage.setItem('wms_retur_view_mode', mode);
    } catch {}
  };

  const [orders, setOrders] = useState<ReturBarangOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [outlets, setOutlets] = useState<OutletItem[]>(DEFAULT_OUTLETS);
  const [settings, setSettings] = useState<PusatResolusiSettings | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isUtilsMenuOpen, setIsUtilsMenuOpen] = useState(false);
  const utilsBtnRef = useRef<HTMLButtonElement>(null);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [actionSheetOrder, setActionSheetOrder] = useState<ReturBarangOrder | null>(null);

  // State Pengaturan Modal
  const [emailInputText, setEmailInputText] = useState('');
  const [ccEmailInputText, setCcEmailInputText] = useState('');
  const [fromNameInput, setFromNameInput] = useState('Chocochips - Pusat Resolusi');
  const [autoEmailSubmit, setAutoEmailSubmit] = useState(true);
  const [autoEmailComplete, setAutoEmailComplete] = useState(true);
  const [autoEmailUpdate, setAutoEmailUpdate] = useState(true);
  const [gasEmailUrlInput, setGasEmailUrlInput] = useState('');
  const [waGroupPickingInput, setWaGroupPickingInput] = useState('');
  const [spreadsheetUrlInput, setSpreadsheetUrlInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailTarget, setTestEmailTarget] = useState('');
  const [isResendingEmail, setIsResendingEmail] = useState(false);

  // State Form Input / Edit Retur
  const [editingOrder, setEditingOrder] = useState<ReturBarangOrder | null>(null);
  const [noRetur, setNoRetur] = useState(() => generateReturOrderId('SHO'));
  const [noPesananAsal, setNoPesananAsal] = useState('');
  const [outletOrder, setOutletOrder] = useState('');
  const [kategoriAlasan, setKategoriAlasan] = useState<'tukar_size_model' | 'defect_reject' | 'salah_kirim' | 'lainnya'>('tukar_size_model');
  const [alasanRetur, setAlasanRetur] = useState('');
  const [opsiPengiriman, setOpsiPengiriman] = useState('');
  const [namaCustomer, setNamaCustomer] = useState('');
  const [noHp, setNoHp] = useState('');
  const [alamatLengkap, setAlamatLengkap] = useState('');

  // Produk Pesanan (Diretur) & Produk Pengganti
  const [produkPesanan, setProdukPesanan] = useState<ReturOriginalItem[]>([
    { id: `orig-${Date.now()}`, sku: '', nama_produk: '', size: '', qty: 1 },
  ]);
  const [produkPengganti, setProdukPengganti] = useState<ReturReplacementItem[]>([
    { id: `rep-${Date.now() + 1}`, sku: '', nama_produk: '', size: '', qty: 1, fulfillment: 'Marketplace' },
  ]);

  // Pencarian Katalog Cepat
  const [searchOrigQuery, setSearchOrigQuery] = useState('');
  const [searchOrigResults, setSearchOrigResults] = useState<ProductItem[]>([]);
  const [searchRepQuery, setSearchRepQuery] = useState('');
  const [searchRepResults, setSearchRepResults] = useState<ProductItem[]>([]);

  // Biaya & Lampiran (Opsional di awal)
  const [penanggungBiaya, setPenanggungBiaya] = useState<'customer' | 'toko_free'>('customer');
  const [selisihHarga, setSelisihHarga] = useState<string>('');
  const [ongkirDibayar, setOngkirDibayar] = useState<string>('');
  const [buktiPembayaranUrls, setBuktiPembayaranUrls] = useState<string[]>([]);
  const [fotoKomplainUrls, setFotoKomplainUrls] = useState<string[]>([]);
  const [uploadingBukti, setUploadingBukti] = useState(false);
  const [uploadingKomplain, setUploadingKomplain] = useState(false);

  // Pelacakan Barang Retur Customer
  const [noResiCustomer, setNoResiCustomer] = useState('');
  const [statusBarangRetur, setStatusBarangRetur] = useState<'belum_dikirim' | 'dikirim_customer' | 'diterima_gudang_qc'>('belum_dikirim');

  // Filter & Search di Rekap
  const [searchTerm, setSearchTerm] = useState('');
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const [filterOutlet, setFilterOutlet] = useState('all');
  const [filterPrintStatus, setFilterPrintStatus] = useState<'all' | 'unprinted_label' | 'unprinted_picking' | 'printed_all'>('all');
  const [filterDealposDoc, setFilterDealposDoc] = useState<'all' | 'need_sj_retur' | 'need_invoice_return' | 'complete_doc'>('all');
  const [filterInboundStatus, setFilterInboundStatus] = useState<'all' | 'belum_dikirim' | 'dikirim_customer' | 'diterima_gudang_qc'>('all');
  const [sortBy, setSortBy] = useState<ReturSortBy>('newest');
  const [selectedReturIds, setSelectedReturIds] = useState<Set<string>>(new Set());

  // Modals Aksi Cepat Admin di Rekap
  const [detailModalOrder, setDetailModalOrder] = useState<ReturBarangOrder | null>(null);
  const [sjReturModal, setSjReturModal] = useState<{ order: ReturBarangOrder; value: string } | null>(null);
  const [invoiceReturnModal, setInvoiceReturnModal] = useState<{ order: ReturBarangOrder; value: string } | null>(null);
  const [resiPengirimanModal, setResiPengirimanModal] = useState<{ order: ReturBarangOrder; resi: string; invoiceReturn: string } | null>(null);
  const [paymentModal, setPaymentModal] = useState<{
    order: ReturBarangOrder;
    penanggung: 'customer' | 'toko_free';
    selisih: string;
    ongkir: string;
    urls: string[];
  } | null>(null);
  const [cancelModal, setCancelModal] = useState<{ order: ReturBarangOrder; reason: string } | null>(null);

  // Print State (Label A6 & Picking List)
  const [printPayload, setPrintPayload] = useState<{
    mode: 'LABEL' | 'PICKING_LIST';
    orders: ReturBarangOrder[];
    qrMap: Record<string, string>;
    pickingInvoice?: string;
    pickingQrDataUrl?: string;
    timestamp: number;
  } | null>(null);

  // Lepas printPayload bila halaman/tab lain memulai sesi cetak
  useEffect(() => {
    return subscribePrintSessionClaim('retur_barang', () => {
      setPrintPayload(null);
    });
  }, []);

  // Trigger window.print() otomatis saat printPayload disetel
  useEffect(() => {
    if (!printPayload) return;
    claimPrintSession('retur_barang');
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch (e) {
        console.warn('Auto print error:', e);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [printPayload?.timestamp]);

  // Load initial data
  const loadAllData = async (forceRefresh = false) => {
    setLoading(true);
    try {
      if (forceRefresh) {
        invalidateReturOrdersCache(false);
      }
      const [returData, outletData, cfg] = await Promise.all([
        fetchReturOrders(forceRefresh),
        fetchOutlets(),
        fetchPusatResolusiSettings(),
      ]);
      setOrders(returData);
      if (outletData && outletData.length > 0) setOutlets(outletData);
      setSettings(cfg);
      setEmailInputText((cfg.recipient_emails || []).join(', '));
      setCcEmailInputText((cfg.cc_emails || []).join(', '));
      setFromNameInput(cfg.from_name || 'Chocochips - Pusat Resolusi');
      setAutoEmailSubmit(cfg.auto_email_on_submit ?? true);
      setAutoEmailComplete(cfg.auto_email_on_complete ?? true);
      setAutoEmailUpdate(cfg.auto_email_on_update ?? true);
      setGasEmailUrlInput(cfg.gas_email_url || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL);
      setWaGroupPickingInput(cfg.wa_group_picking || '');
      setSpreadsheetUrlInput(cfg.spreadsheet_url || '');
    } catch (e) {
      console.warn('Load Retur Barang error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData(false);

    const applyReturDraft = (draft: any) => {
      if (!draft || typeof draft !== 'object') return;
      setEditingOrder(null);
      setSubTab('form');
      if (draft.no_pesanan_asal) setNoPesananAsal(String(draft.no_pesanan_asal));
      if (draft.outlet_order) {
        setOutletOrder(String(draft.outlet_order));
        setNoRetur(generateReturOrderId(String(draft.outlet_order)));
      }
      if (
        draft.kategori_alasan &&
        ['tukar_size_model', 'defect_reject', 'salah_kirim', 'lainnya'].includes(draft.kategori_alasan)
      ) {
        setKategoriAlasan(draft.kategori_alasan);
      }
      if (draft.alasan_retur) setAlasanRetur(String(draft.alasan_retur));
      if (draft.opsi_pengiriman) setOpsiPengiriman(String(draft.opsi_pengiriman));
      if (draft.nama_customer) setNamaCustomer(String(draft.nama_customer));
      if (draft.no_hp) setNoHp(String(draft.no_hp));
      if (draft.alamat_lengkap) setAlamatLengkap(String(draft.alamat_lengkap));
      if (draft.no_resi_customer) setNoResiCustomer(String(draft.no_resi_customer));
      if (draft.penanggung_biaya === 'toko_free' || draft.penanggung_biaya === 'customer') {
        setPenanggungBiaya(draft.penanggung_biaya);
      }
      if (Array.isArray(draft.produk_pesanan) && draft.produk_pesanan.length > 0) {
        setProdukPesanan(
          draft.produk_pesanan.map((it: any, idx: number) => ({
            id: `ai-orig-${Date.now()}-${idx}`,
            sku: String(it.sku || '').toUpperCase().trim(),
            nama_produk: String(it.nama_produk || '').trim(),
            size: String(it.size || '-').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
          }))
        );
      }
      if (Array.isArray(draft.produk_pengganti) && draft.produk_pengganti.length > 0) {
        setProdukPengganti(
          draft.produk_pengganti.map((it: any, idx: number) => ({
            id: `ai-rep-${Date.now()}-${idx}`,
            sku: String(it.sku || '').toUpperCase().trim(),
            nama_produk: String(it.nama_produk || '').trim(),
            size: String(it.size || '-').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            fulfillment: String(it.fulfillment || 'Marketplace').trim(),
          }))
        );
      }
      onNotify?.('✨ Draft Pengajuan Retur Barang dari AI berhasil diisikan. Silakan periksa & Submit.', 'info');
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_retur_target;
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_retur_target) {
      applyReturDraft((window as any).__wms_pending_retur_target);
    }

    const handlePrefillRetur = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) applyReturDraft(detail);
    };

    window.addEventListener('wms_prefill_retur_barang_form', handlePrefillRetur);

    const applyReturRekapTarget = (target: any) => {
      const cleanId = String(target?.orderId || '').replace(/^#/, '').trim();
      if (!cleanId) return;
      setSubTab('rekap');
      setStageTab('semua');
      setFilterOutlet('all');
      setFilterPrintStatus('all');
      setFilterDealposDoc('all');
      setFilterInboundStatus('all');
      setSearchTerm(cleanId);
      if (typeof window !== 'undefined') {
        delete (window as any).__wms_pending_retur_rekap_target;
      }
    };

    if (typeof window !== 'undefined' && (window as any).__wms_pending_retur_rekap_target) {
      applyReturRekapTarget((window as any).__wms_pending_retur_rekap_target);
    }
    const handleOpenReturRekap = (e: Event) => {
      applyReturRekapTarget((e as CustomEvent)?.detail);
    };
    window.addEventListener('wms_open_retur_rekap_target', handleOpenReturRekap);

    return () => {
      window.removeEventListener('wms_prefill_retur_barang_form', handlePrefillRetur);
      window.removeEventListener('wms_open_retur_rekap_target', handleOpenReturRekap);
    };
  }, []);

  // Pilihan Outlet Order (Marketplace + Store Outlets)
  const outletOrderOptions = useMemo(() => {
    const base = settings?.outlet_options || DEFAULT_OUTLET_ORDER_OPTIONS;
    const storeNames = outlets.map(o => o.nama).filter(Boolean);
    return Array.from(new Set([...base, ...storeNames]));
  }, [settings, outlets]);

  const shippingOptions = useMemo(() => {
    return settings?.shipping_options || DEFAULT_SHIPPING_OPTIONS;
  }, [settings]);

  const fulfillmentOptions = useMemo(() => {
    const storeNames = outlets.map(o => o.nama).filter(Boolean);
    return ['Marketplace', ...storeNames];
  }, [outlets]);

  // Pencarian Katalog Produk untuk Produk Pesanan (Diretur)
  useEffect(() => {
    const q = searchOrigQuery.trim();
    if (!q || q.length < 2) {
      setSearchOrigResults([]);
      return;
    }
    const localMatches = rankProductPartialMatches(
      q,
      productCatalog || [],
      (p) => ({
        sku: p.k || (p as any).sku || '',
        name: p.p || (p as any).nama_produk || p.n || '',
        size: p.s || (p as any).size || '',
        color: (p as any).warna || (p as any).color || '',
        category: p.category || (p as any).kategori || '',
        location: p.lokasi || '',
      }),
      15
    );
    setSearchOrigResults(localMatches);

    if (localMatches.length < 5) {
      const t = setTimeout(() => {
        searchActiveProductsLive(q).then(live => {
          if (live && live.length > 0) {
            setSearchOrigResults(prev => {
              const map = new Map<string, ProductItem>();
              [...prev, ...live].forEach(it => map.set(it.k || (it as any).sku, it));
              return rankProductPartialMatches(
                q,
                Array.from(map.values()),
                (p) => ({
                  sku: p.k || (p as any).sku || '',
                  name: p.p || (p as any).nama_produk || p.n || '',
                  size: p.s || (p as any).size || '',
                  color: (p as any).warna || (p as any).color || '',
                  category: p.category || (p as any).kategori || '',
                  location: p.lokasi || '',
                }),
                15
              );
            });
          }
        }).catch(() => {});
      }, 280);
      return () => clearTimeout(t);
    }
  }, [searchOrigQuery, productCatalog]);

  // Pencarian Katalog Produk untuk Produk Pengganti
  useEffect(() => {
    const q = searchRepQuery.trim();
    if (!q || q.length < 2) {
      setSearchRepResults([]);
      return;
    }
    const localMatches = rankProductPartialMatches(
      q,
      productCatalog || [],
      (p) => ({
        sku: p.k || (p as any).sku || '',
        name: p.p || (p as any).nama_produk || p.n || '',
        size: p.s || (p as any).size || '',
        color: (p as any).warna || (p as any).color || '',
        category: p.category || (p as any).kategori || '',
        location: p.lokasi || '',
      }),
      15
    );
    setSearchRepResults(localMatches);

    if (localMatches.length < 5) {
      const t = setTimeout(() => {
        searchActiveProductsLive(q).then(live => {
          if (live && live.length > 0) {
            setSearchRepResults(prev => {
              const map = new Map<string, ProductItem>();
              [...prev, ...live].forEach(it => map.set(it.k || (it as any).sku, it));
              return rankProductPartialMatches(
                q,
                Array.from(map.values()),
                (p) => ({
                  sku: p.k || (p as any).sku || '',
                  name: p.p || (p as any).nama_produk || p.n || '',
                  size: p.s || (p as any).size || '',
                  color: (p as any).warna || (p as any).color || '',
                  category: p.category || (p as any).kategori || '',
                  location: p.lokasi || '',
                }),
                15
              );
            });
          }
        }).catch(() => {});
      }, 280);
      return () => clearTimeout(t);
    }
  }, [searchRepQuery, productCatalog]);

  const handleSelectProductForOrig = (prod: ProductItem) => {
    const sku = prod.k || (prod as any).sku || '';
    const baseName = prod.p || (prod as any).nama_produk || prod.n || '';
    const master = lookupProductBySku(sku, productCatalog, baseName, prod.s);
    const resolvedName = master.found ? master.nama_produk : baseName;
    const size = master.found ? (master.size || '-') : '-';
    const fullName = size && size !== '-' && !resolvedName.endsWith(`- ${size}`) ? `${resolvedName} - ${size}` : resolvedName;

    setProdukPesanan(prev => {
      // Jika baris pertama masih kosong, isi baris pertama
      if (prev.length === 1 && !prev[0].sku && !prev[0].nama_produk) {
        return [{ id: prev[0].id, sku, nama_produk: fullName, size, qty: 1 }];
      }
      const existing = prev.find(i => i.sku.toUpperCase() === sku.toUpperCase());
      if (existing) {
        return prev.map(i => (i.id === existing.id ? { ...i, qty: (Number(i.qty) || 1) + 1 } : i));
      }
      return [...prev, { id: `orig-${Date.now()}`, sku, nama_produk: fullName, size, qty: 1 }];
    });
    setSearchOrigQuery('');
    setSearchOrigResults([]);
  };

  const handleSelectProductForRep = (prod: ProductItem) => {
    const sku = prod.k || (prod as any).sku || '';
    const baseName = prod.p || (prod as any).nama_produk || prod.n || '';
    const master = lookupProductBySku(sku, productCatalog, baseName, prod.s);
    const resolvedName = master.found ? master.nama_produk : baseName;
    const size = master.found ? (master.size || '-') : '-';
    const fullName = size && size !== '-' && !resolvedName.endsWith(`- ${size}`) ? `${resolvedName} - ${size}` : resolvedName;

    setProdukPengganti(prev => {
      if (prev.length === 1 && !prev[0].sku && !prev[0].nama_produk) {
        return [{ id: prev[0].id, sku, nama_produk: fullName, size, qty: 1, fulfillment: prev[0].fulfillment || 'Marketplace' }];
      }
      const existing = prev.find(i => i.sku.toUpperCase() === sku.toUpperCase());
      if (existing) {
        return prev.map(i => (i.id === existing.id ? { ...i, qty: (Number(i.qty) || 1) + 1 } : i));
      }
      return [...prev, { id: `rep-${Date.now()}`, sku, nama_produk: fullName, size, qty: 1, fulfillment: 'Marketplace' }];
    });
    setSearchRepQuery('');
    setSearchRepResults([]);
  };

  const handleCopyOrigToReplacement = () => {
    const validOrig = produkPesanan.filter(it => it.nama_produk.trim() || it.sku.trim());
    if (validOrig.length === 0) {
      onNotify('Isi Produk Pesanan terlebih dahulu sebelum menyalin ke Produk Pengganti', 'warning');
      return;
    }
    setProdukPengganti(
      validOrig.map((it, idx) => ({
        id: `rep-${Date.now()}-${idx}`,
        sku: it.sku,
        nama_produk: it.nama_produk,
        size: it.size,
        qty: it.qty,
        fulfillment: 'Marketplace',
      }))
    );
    onNotify('Produk Pesanan disalin ke Produk Pengganti. Silakan sesuaikan Size/SKU & Opsi Fulfillment!', 'info');
  };

  const handleUploadFiles = async (
    files: FileList | null,
    target: 'bukti_bayar' | 'foto_komplain'
  ) => {
    if (!files || files.length === 0) return;
    if (target === 'bukti_bayar') setUploadingBukti(true);
    else setUploadingKomplain(true);

    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const prefix = target === 'bukti_bayar' ? 'BuktiBayarRetur' : 'KomplainRetur';
        const compResult = await compressImage(file);
        const res = await uploadImageToGdrive(compResult.dataUrl, `${prefix}_${noPesananAsal || noRetur}_${Date.now()}_${i + 1}.jpg`);
        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          onNotify(res.error || 'Gagal mengunggah gambar ke Google Drive', 'error');
        }
      }
      if (uploadedUrls.length > 0) {
        if (target === 'bukti_bayar') {
          setBuktiPembayaranUrls(prev => [...prev, ...uploadedUrls]);
          if (paymentModal) {
            setPaymentModal(prev => (prev ? { ...prev, urls: [...prev.urls, ...uploadedUrls] } : null));
          }
        } else {
          setFotoKomplainUrls(prev => [...prev, ...uploadedUrls]);
        }
        onNotify(`${uploadedUrls.length} lampiran berhasil diunggah ke Google Drive!`, 'success');
      }
    } catch (e: any) {
      onNotify(e?.message || 'Gagal mengunggah file', 'error');
    } finally {
      if (target === 'bukti_bayar') setUploadingBukti(false);
      else setUploadingKomplain(false);
    }
  };

  const resetForm = () => {
    setEditingOrder(null);
    setNoRetur(generateReturOrderId(outletOrder || 'SHO'));
    setNoPesananAsal('');
    setOutletOrder('');
    setKategoriAlasan('tukar_size_model');
    setAlasanRetur('');
    setOpsiPengiriman('');
    setNamaCustomer('');
    setNoHp('');
    setAlamatLengkap('');
    setProdukPesanan([{ id: `orig-${Date.now()}`, sku: '', nama_produk: '', size: '', qty: 1 }]);
    setProdukPengganti([{ id: `rep-${Date.now() + 1}`, sku: '', nama_produk: '', size: '', qty: 1, fulfillment: 'Marketplace' }]);
    setPenanggungBiaya('customer');
    setSelisihHarga('');
    setOngkirDibayar('');
    setBuktiPembayaranUrls([]);
    setFotoKomplainUrls([]);
    setNoResiCustomer('');
    setStatusBarangRetur('belum_dikirim');
  };

  const handleEditOrder = (order: ReturBarangOrder) => {
    setEditingOrder(order);
    setNoRetur(order.no_retur);
    setNoPesananAsal(order.no_pesanan_asal);
    setOutletOrder(order.outlet_order);
    setKategoriAlasan(order.kategori_alasan || 'tukar_size_model');
    setAlasanRetur(order.alasan_retur);
    setOpsiPengiriman(order.opsi_pengiriman);
    setNamaCustomer(order.nama_customer);
    setNoHp(order.no_hp);
    setAlamatLengkap(order.alamat_lengkap);
    setProdukPesanan(
      order.produk_pesanan && order.produk_pesanan.length > 0
        ? order.produk_pesanan
        : [{ id: `orig-${Date.now()}`, sku: '', nama_produk: '', size: '', qty: 1 }]
    );
    setProdukPengganti(
      order.produk_pengganti && order.produk_pengganti.length > 0
        ? order.produk_pengganti
        : [{ id: `rep-${Date.now() + 1}`, sku: '', nama_produk: '', size: '', qty: 1, fulfillment: 'Marketplace' }]
    );
    setPenanggungBiaya(order.penanggung_biaya || 'customer');
    setSelisihHarga(order.selisih_harga !== null && order.selisih_harga !== undefined ? String(order.selisih_harga) : '');
    setOngkirDibayar(order.ongkir_dibayar !== null && order.ongkir_dibayar !== undefined ? String(order.ongkir_dibayar) : '');
    setBuktiPembayaranUrls(order.bukti_pembayaran_urls || []);
    setFotoKomplainUrls(order.foto_komplain_urls || []);
    setNoResiCustomer(order.no_resi_customer || '');
    setStatusBarangRetur(order.status_barang_retur || 'belum_dikirim');
    setSubTab('form');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!noPesananAsal.trim()) {
      onNotify('No. Pesanan wajib diisi!', 'error');
      return;
    }
    if (!outletOrder.trim()) {
      onNotify('Outlet Order wajib dipilih!', 'error');
      return;
    }
    if (!alasanRetur.trim()) {
      onNotify('Alasan / Deskripsi Retur wajib diisi!', 'error');
      return;
    }
    if (!opsiPengiriman.trim()) {
      onNotify('Opsi Pengiriman wajib dipilih!', 'error');
      return;
    }
    if (!namaCustomer.trim() || !noHp.trim() || !alamatLengkap.trim()) {
      onNotify('Nama Customer, No. HP, dan Alamat Lengkap wajib diisi!', 'error');
      return;
    }

    const validOrig = produkPesanan.filter(it => it.nama_produk.trim() || it.sku.trim());
    if (validOrig.length === 0) {
      onNotify('Minimal 1 Produk Pesanan (barang yang diretur) wajib diisi!', 'error');
      return;
    }

    const validRep = produkPengganti.filter(it => it.nama_produk.trim() || it.sku.trim());
    if (validRep.length === 0) {
      onNotify('Minimal 1 Produk Pengganti wajib diisi!', 'error');
      return;
    }

    const missingFulfillment = validRep.some(it => !it.fulfillment || !it.fulfillment.trim());
    if (missingFulfillment) {
      onNotify('Opsi Fulfillment pada setiap Produk Pengganti wajib dipilih!', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const newLog = {
      id: `log-${Date.now()}`,
      timestamp: nowIso,
      actor: actorName,
      action: editingOrder ? 'UPDATE_RETUR' : 'SUBMIT_RETUR',
      details: editingOrder
        ? `Data retur diperbarui oleh ${actorName}`
        : `Tiket retur baru dibuat oleh ${actorName} untuk pesanan #${noPesananAsal.trim()}`,
    };

    const payload: ReturBarangOrder = {
      id: editingOrder?.id,
      no_retur: editingOrder ? editingOrder.no_retur : generateReturOrderId(outletOrder),
      no_pesanan_asal: noPesananAsal.trim(),
      outlet_order: outletOrder.trim(),
      kategori_alasan: kategoriAlasan,
      alasan_retur: alasanRetur.trim(),
      opsi_pengiriman: opsiPengiriman.trim(),
      nama_customer: namaCustomer.trim(),
      no_hp: noHp.trim(),
      alamat_lengkap: alamatLengkap.trim(),
      produk_pesanan: validOrig.map(it => {
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        const master = cleanSku ? lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size) : null;
        const officialName = (master && master.found) ? master.nama_produk : it.nama_produk;
        const officialSize = (master && master.found)
          ? (master.size ? master.size : 'Default')
          : (!isCorruptedColorCodeSize(cleanSku, it.size) && it.size ? it.size : 'Default');
        return {
          ...it,
          nama_produk: officialName,
          size: officialSize,
          qty: Math.max(1, Number(it.qty) || 1),
        };
      }),
      produk_pengganti: validRep.map(it => {
        const cleanSku = String(it.sku || '').trim().toUpperCase();
        const master = cleanSku ? lookupProductBySku(cleanSku, productCatalog, it.nama_produk, it.size) : null;
        const officialName = (master && master.found) ? master.nama_produk : it.nama_produk;
        const officialSize = (master && master.found)
          ? (master.size ? master.size : 'Default')
          : (!isCorruptedColorCodeSize(cleanSku, it.size) && it.size ? it.size : 'Default');
        return {
          ...it,
          nama_produk: officialName,
          size: officialSize,
          qty: Math.max(1, Number(it.qty) || 1),
        };
      }),
      penanggung_biaya: penanggungBiaya,
      selisih_harga: selisihHarga.trim() !== '' ? Number(selisihHarga.replace(/[^0-9.-]/g, '')) : null,
      ongkir_dibayar: ongkirDibayar.trim() !== '' ? Number(ongkirDibayar.replace(/[^0-9.-]/g, '')) : null,
      bukti_pembayaran_urls: buktiPembayaranUrls,
      foto_komplain_urls: fotoKomplainUrls,
      no_resi_customer: noResiCustomer.trim(),
      status_barang_retur: statusBarangRetur,
      tgl_terima_gudang: editingOrder?.tgl_terima_gudang || '',
      qc_penerima_gudang: editingOrder?.qc_penerima_gudang || '',
      no_sj_gudang_retur: editingOrder?.no_sj_gudang_retur || '',
      sj_gudang_updated_by: editingOrder?.sj_gudang_updated_by || '',
      sj_gudang_updated_at: editingOrder?.sj_gudang_updated_at || '',
      no_invoice_return: editingOrder?.no_invoice_return || '',
      invoice_return_updated_by: editingOrder?.invoice_return_updated_by || '',
      invoice_return_updated_at: editingOrder?.invoice_return_updated_at || '',
      no_resi: editingOrder?.no_resi || '',
      tanggal_kirim_resi: editingOrder?.tanggal_kirim_resi || '',
      is_label_printed: editingOrder?.is_label_printed || false,
      tgl_cetak_label: editingOrder?.tgl_cetak_label || '',
      is_picking_printed: editingOrder?.is_picking_printed || false,
      tgl_cetak_picking: editingOrder?.tgl_cetak_picking || '',
      is_wa_picking_sent: editingOrder?.is_wa_picking_sent || false,
      tgl_wa_picking: editingOrder?.tgl_wa_picking || '',
      status: editingOrder ? computeReturEffectiveStatus(editingOrder) : 'diterima',
      submitted_by: editingOrder ? editingOrder.submitted_by : actorName,
      history_logs: [...(editingOrder?.history_logs || []), newLog],
      created_at: editingOrder ? editingOrder.created_at : nowIso,
      updated_at: nowIso,
    };

    setLoading(true);
    try {
      if (!editingOrder) {
        globalRealtimeStore.markOrderSubmittedLocally(payload.no_retur);
      }
      const res = editingOrder
        ? await updateReturOrder(payload)
        : await submitReturOrder(payload);

      if (res.success) {
        onNotify(
          editingOrder
            ? `Data Retur #${payload.no_pesanan_asal} berhasil diperbarui!`
            : `Retur Barang #${payload.no_pesanan_asal} berhasil disubmit ke Rekap Retur!`,
          'success'
        );

        if (!editingOrder) {
          showPushNotification(`✅ Tiket Retur #${payload.no_retur} Berhasil Disubmit`, {
            body: `Pesanan #${payload.no_pesanan_asal} (${payload.nama_customer}) telah masuk ke antrian Gudang & Rekap Retur.`,
            tag: `cs-retur-submit-${payload.no_retur}`,
            page: 'pusat_resolusi',
            orderId: payload.no_retur,
            requireInteraction: false,
          });
          sendReturNotificationEmail(payload, 'submit')
            .then(emailRes => {
              if (emailRes.sent) {
                onNotify(`✉️ Email notifikasi retur terkirim ke tim (${emailRes.message})`, 'success');
              } else {
                console.warn('Status kirim email retur:', emailRes.message);
                onNotify(`⚠️ Status email retur: ${emailRes.message}`, 'warning');
              }
            })
            .catch(err => {
              console.error('Error sendReturNotificationEmail:', err);
              onNotify(`⚠️ Gagal mengirim email notifikasi: ${err?.message || err}`, 'warning');
            });
        } else if (autoEmailUpdate) {
          sendReturNotificationEmail(payload, 'update')
            .then(emailRes => {
              if (emailRes.sent) {
                if (emailRes.gmailAuthRequired) {
                  onNotify(`⚠️ ${emailRes.message}`, 'warning');
                } else if (emailRes.repliedInThread) {
                  onNotify(`✉️ Email pembaruan retur terkirim sebagai balasan pada utas email yang sama (${emailRes.message})`, 'success');
                } else {
                  onNotify(`✉️ Email pembaruan retur terkirim ke tim (${emailRes.message})`, 'success');
                }
              }
            })
            .catch(err => {
              console.error('Error sendReturNotificationEmail update:', err);
            });
        }

        resetForm();
        await loadAllData();
        setSubTab('rekap');
        if (!editingOrder) setStageTab('baru');
      } else {
        onNotify(res.message || 'Gagal menyimpan data retur', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Klasifikasi Tahap Utama Rekap Retur (Seragam Pesanan Saya: Baru | Diproses | Selesai | Batal | Semua)
  const isReturPesananBaru = (o: ReturBarangOrder): boolean => {
    if (o.status === 'batal' || o.status === 'DELETED') return false;
    const eff = computeReturEffectiveStatus(o);
    return eff === 'diterima';
  };

  const isReturDiproses = (o: ReturBarangOrder): boolean => {
    if (o.status === 'batal' || o.status === 'DELETED') return false;
    const eff = computeReturEffectiveStatus(o);
    return eff === 'diproses' && !isReturMenungguPickup(o);
  };

  const isReturMenungguPickupTab = (o: ReturBarangOrder): boolean => {
    if (o.status === 'batal' || o.status === 'DELETED') return false;
    return isReturMenungguPickup(o);
  };

  const isReturSelesai = (o: ReturBarangOrder): boolean => {
    if (o.status === 'batal' || o.status === 'DELETED') return false;
    const eff = computeReturEffectiveStatus(o);
    return eff === 'dikirim';
  };

  const stageCounts = useMemo(() => {
    const active = orders.filter(o => o.status !== 'DELETED');
    return {
      baru: active.filter(isReturPesananBaru).length,
      diproses: active.filter(isReturDiproses).length,
      menunggu_pickup: active.filter(isReturMenungguPickupTab).length,
      selesai: active.filter(isReturSelesai).length,
      batal: active.filter(o => o.status === 'batal').length,
      semua: active.length,
    };
  }, [orders]);

  const stageScopedOrders = useMemo(() => {
    const active = orders.filter(o => o.status !== 'DELETED');
    if (stageTab === 'baru') return active.filter(isReturPesananBaru);
    if (stageTab === 'diproses') return active.filter(isReturDiproses);
    if (stageTab === 'menunggu_pickup') return active.filter(isReturMenungguPickupTab);
    if (stageTab === 'selesai') return active.filter(isReturSelesai);
    if (stageTab === 'batal') return active.filter(o => o.status === 'batal');
    return active;
  }, [orders, stageTab]);

  const filteredOrders = useMemo(() => {
    let list = [...stageScopedOrders];

    if (filterOutlet !== 'all') {
      list = list.filter(o => (o.outlet_order || '').toLowerCase() === filterOutlet.toLowerCase());
    }

    if (filterPrintStatus === 'unprinted_label') {
      list = list.filter(o => o.status !== 'batal' && !o.is_label_printed);
    } else if (filterPrintStatus === 'unprinted_picking') {
      list = list.filter(o => o.status !== 'batal' && !o.is_picking_printed);
    } else if (filterPrintStatus === 'printed_all') {
      list = list.filter(o => o.is_label_printed && o.is_picking_printed);
    }

    if (filterDealposDoc === 'need_sj_retur') {
      list = list.filter(o => !o.no_sj_gudang_retur || !o.no_sj_gudang_retur.trim());
    } else if (filterDealposDoc === 'need_invoice_return') {
      list = list.filter(o => !o.no_invoice_return || !o.no_invoice_return.trim());
    } else if (filterDealposDoc === 'complete_doc') {
      list = list.filter(o => Boolean(o.no_sj_gudang_retur?.trim() && o.no_invoice_return?.trim()));
    }

    if (filterInboundStatus !== 'all') {
      list = list.filter(o => (o.status_barang_retur || 'belum_dikirim') === filterInboundStatus);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.trim();
      list = list.filter(
        o =>
          partialSearchMatch(
            q,
            o.no_retur,
            o.no_pesanan_asal,
            o.outlet_order,
            o.nama_customer,
            o.no_hp,
            o.no_resi,
            o.no_sj_gudang_retur,
            o.no_invoice_return
          ) ||
          (o.produk_pesanan || []).some(it =>
            partialSearchMatch(q, it.sku, it.nama_produk, (it as any).size)
          ) ||
          (o.produk_pengganti || []).some(it =>
            partialSearchMatch(q, it.sku, it.nama_produk, (it as any).size)
          )
      );
    }

    const getReturTimestamp = (o: ReturBarangOrder): number => {
      const raw = o.created_at || o.updated_at || '';
      if (!raw) return 0;
      const t = new Date(raw).getTime();
      return isNaN(t) ? 0 : t;
    };

    const getReturRepQty = (o: ReturBarangOrder): number => {
      return (o.produk_pengganti || []).reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
    };

    list.sort((a, b) => {
      const timeA = getReturTimestamp(a);
      const timeB = getReturTimestamp(b);

      switch (sortBy) {
        case 'oldest':
          return timeA - timeB;
        case 'outlet_asc': {
          const outA = (a.outlet_order || '').trim().toLowerCase();
          const outB = (b.outlet_order || '').trim().toLowerCase();
          const cmp = outA.localeCompare(outB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'outlet_desc': {
          const outA = (a.outlet_order || '').trim().toLowerCase();
          const outB = (b.outlet_order || '').trim().toLowerCase();
          const cmp = outB.localeCompare(outA, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'customer_asc': {
          const custA = (a.nama_customer || '').trim().toLowerCase();
          const custB = (b.nama_customer || '').trim().toLowerCase();
          const cmp = custA.localeCompare(custB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'customer_desc': {
          const custA = (a.nama_customer || '').trim().toLowerCase();
          const custB = (b.nama_customer || '').trim().toLowerCase();
          const cmp = custB.localeCompare(custA, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'courier_asc': {
          const jkA = (a.opsi_pengiriman || 'ZZZ').trim().toLowerCase();
          const jkB = (b.opsi_pengiriman || 'ZZZ').trim().toLowerCase();
          const cmp = jkA.localeCompare(jkB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'qty_desc': {
          const diff = getReturRepQty(b) - getReturRepQty(a);
          return diff !== 0 ? diff : timeB - timeA;
        }
        case 'alasan_asc': {
          const alA = (a.alasan_retur || '').trim().toLowerCase();
          const alB = (b.alasan_retur || '').trim().toLowerCase();
          const cmp = alA.localeCompare(alB, 'id');
          return cmp !== 0 ? cmp : timeB - timeA;
        }
        case 'unprinted_first': {
          const scoreA = (a.status === 'batal' ? 3 : 0) + (a.is_label_printed ? 1 : 0) + (a.is_picking_printed ? 1 : 0);
          const scoreB = (b.status === 'batal' ? 3 : 0) + (b.is_label_printed ? 1 : 0) + (b.is_picking_printed ? 1 : 0);
          return scoreA !== scoreB ? scoreA - scoreB : timeA - timeB;
        }
        case 'newest':
        default:
          return timeB - timeA;
      }
    });

    return list;
  }, [stageScopedOrders, filterOutlet, filterPrintStatus, filterDealposDoc, filterInboundStatus, searchTerm, sortBy]);

  // Cache-only stock snapshot untuk tampilan Sumber & Rak (0 byte egress Supabase)
  const cachedStockRows = useMemo(() => getMemoryStokFisikCache(), [orders, productCatalog]);

  const validSpreadsheetUrl = useMemo(() => {
    const raw = (settings?.spreadsheet_url || '').trim();
    return /^https?:\/\//i.test(raw) ? raw : '';
  }, [settings?.spreadsheet_url]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (filterOutlet !== 'all') c++;
    if (filterPrintStatus !== 'all') c++;
    if (filterDealposDoc !== 'all') c++;
    if (filterInboundStatus !== 'all') c++;
    return c;
  }, [filterOutlet, filterPrintStatus, filterDealposDoc, filterInboundStatus]);

  const hasAnyFilterOrSort =
    activeFilterCount > 0 || searchTerm.trim().length > 0 || sortBy !== 'newest';

  const resetAllFilters = () => {
    setSearchTerm('');
    setFilterOutlet('all');
    setFilterPrintStatus('all');
    setFilterDealposDoc('all');
    setFilterInboundStatus('all');
    setSortBy('newest');
  };

  const isAllFilteredSelected = useMemo(
    () =>
      filteredOrders.length > 0 &&
      filteredOrders.every(o => selectedReturIds.has(o.no_retur)),
    [filteredOrders, selectedReturIds]
  );

  const isSomeFilteredSelected = useMemo(
    () =>
      filteredOrders.some(o => selectedReturIds.has(o.no_retur)) &&
      !isAllFilteredSelected,
    [filteredOrders, selectedReturIds, isAllFilteredSelected]
  );

  const handleCopyText = (val: string, label = 'Teks') => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedValue(val);
    onNotify(`${label} disalin: ${val}`, 'info');
    setTimeout(() => setCopiedValue(prev => (prev === val ? null : prev)), 1800);
  };

  const handleExportReturCsv = () => {
    const targetList = filteredOrders.length > 0 ? filteredOrders : orders.filter(o => o.status !== 'DELETED');
    if (targetList.length === 0) {
      onNotify('Tidak ada data tiket retur untuk diekspor.', 'warning');
      return;
    }
    const headers = [
      'No. Tiket Retur',
      'No. Pesanan Asal',
      'Outlet Order',
      'Tanggal Input',
      'CS Input',
      'Nama Customer',
      'No. HP',
      'Alamat Lengkap',
      'Ekspedisi Pengganti',
      'Status Tiket',
      'Status Fisik Retur',
      'Barang Diretur',
      'Produk Pengganti',
      'SJ DealPOS Gudang Retur',
      'Invoice Return DealPOS',
      'No. Resi Pengganti',
      'Selisih Harga',
      'Ongkir Dibayar',
      'Alasan Retur',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = targetList.map(o => {
      const eff = computeReturEffectiveStatus(o);
      const statusStr =
        o.status === 'batal'
          ? 'Dibatalkan'
          : eff === 'dikirim'
            ? 'Selesai'
            : isReturMenungguPickup(o)
              ? 'Menunggu Pickup/Drop'
              : eff === 'diproses'
                ? 'Diproses'
                : 'Baru';
      const origStr = (o.produk_pesanan || []).map(it => `${it.sku} (${it.nama_produk} ${it.size || ''} x${it.qty})`).join(' | ');
      const repStr = (o.produk_pengganti || []).map(it => `${it.sku} (${it.nama_produk} ${it.size || ''} x${it.qty} · ${it.fulfillment})`).join(' | ');
      return [
        o.no_retur,
        o.no_pesanan_asal,
        o.outlet_order,
        o.created_at ? new Date(o.created_at).toLocaleString('id-ID') : '',
        o.submitted_by,
        o.nama_customer,
        o.no_hp,
        o.alamat_lengkap,
        o.opsi_pengiriman,
        statusStr,
        o.status_barang_retur,
        origStr,
        repStr,
        o.no_sj_gudang_retur || '',
        o.no_invoice_return || '',
        o.no_resi || '',
        o.selisih_harga ?? '',
        o.ongkir_dibayar ?? '',
        o.alasan_retur || '',
      ].map(esc).join(',');
    });
    const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-retur-barang-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Berhasil mengekspor ${targetList.length} tiket retur ke CSV.`, 'success');
  };

  // Enrich lokasi rak gudang untuk Produk Pengganti saat Cetak Picking List / WA Grup
  const enrichReplacementItemsWithLocations = async (
    targetOrders: ReturBarangOrder[]
  ): Promise<ReturBarangOrder[]> => {
    const allSkus: string[] = [];
    targetOrders.forEach(o => {
      (o.produk_pengganti || []).forEach(it => {
        if (it.sku && it.sku.trim()) {
          allSkus.push(it.sku.trim().toUpperCase());
        }
      });
    });

    if (allSkus.length === 0) return targetOrders;

    try {
      const stockItems = await fetchStockForSkus(Array.from(new Set(allSkus)), { forceRefresh: true });
      const skuLocMap = new Map<string, string>();
      const grouped = new Map<string, StockRealtimeItem[]>();

      stockItems.forEach(stk => {
        const s = (stk.sku || '').trim().toUpperCase();
        if (!s) return;
        if (!grouped.has(s)) grouped.set(s, []);
        grouped.get(s)!.push(stk);
      });

      grouped.forEach((stocks, sku) => {
        const valid = stocks.filter(x => x.lokasi && x.lokasi !== '-' && x.lokasi !== 'KOSONG' && (x.sisa_stok ?? 0) > 0);
        if (valid.length > 0) {
          valid.sort((a, b) => (b.sisa_stok ?? 0) - (a.sisa_stok ?? 0));
          skuLocMap.set(sku, Array.from(new Set(valid.map(v => v.lokasi))).join(', '));
        }
      });

      allSkus.forEach(sku => {
        if (!skuLocMap.has(sku)) {
          const lookup = lookupProductBySku(sku, productCatalog || []);
          if (lookup.found && lookup.masterItem?.lokasi) {
            skuLocMap.set(sku, lookup.masterItem.lokasi);
          }
        }
      });

      return targetOrders.map(o => ({
        ...o,
        produk_pengganti: (o.produk_pengganti || []).map(it => {
          const ful = (it.fulfillment || '').trim();
          const isMkt = !ful || ful.toLowerCase().includes('marketplace') || ful.toLowerCase().includes('gudang');
          if (!isMkt) {
            return { ...it, lokasi: ful };
          }
          const cleanSku = (it.sku || '').trim().toUpperCase();
          return {
            ...it,
            lokasi: skuLocMap.get(cleanSku) || it.lokasi || '-',
          };
        }),
      }));
    } catch {
      return targetOrders;
    }
  };

  // Cetak Label A6 (Format Label A6 Manual Shipment, Produk Terlampir = Produk Pengganti)
  const handlePrintLabelA6 = async (target?: ReturBarangOrder | ReturBarangOrder[]) => {
    const list = Array.isArray(target)
      ? target
      : target
      ? [target]
      : filteredOrders.filter(o => selectedReturIds.has(o.no_retur));

    if (list.length === 0) {
      onNotify('Pilih setidaknya 1 pesanan retur untuk mencetak Label A6', 'warning');
      return;
    }

    setLoading(true);
    try {
      const qrMap: Record<string, string> = {};
      for (const ord of list) {
        try {
          qrMap[ord.no_retur] = await QRCode.toDataURL(ord.no_pesanan_asal || ord.no_retur, {
            width: 140,
            margin: 1,
          });
        } catch {}
      }

      const nowIso = new Date().toISOString();
      const updatedList: ReturBarangOrder[] = [];

      for (const ord of list) {
        const updated: ReturBarangOrder = {
          ...ord,
          is_label_printed: true,
          tgl_cetak_label: nowIso,
          status: ord.status === 'diterima' ? 'diproses' : ord.status,
          history_logs: [
            ...(ord.history_logs || []),
            {
              id: `log-${Date.now()}-${Math.random()}`,
              timestamp: nowIso,
              actor: actorName,
              action: 'PRINT_LABEL_A6',
              details: `Label A6 Retur dicetak oleh ${actorName}`,
            },
          ],
        };
        updated.status = computeReturEffectiveStatus(updated);
        updatedList.push(updated);
        updateReturOrder(updated).catch(() => {});
      }

      const updatedMap = new Map(updatedList.map(u => [u.no_retur, u]));
      setOrders(prev => prev.map(o => updatedMap.get(o.no_retur) || o));

      setPrintPayload({
        mode: 'LABEL',
        orders: updatedList,
        qrMap,
        timestamp: Date.now(),
      });
      onNotify(`Menyiapkan Cetak Label A6 untuk ${updatedList.length} paket retur (Status -> Diproses)`, 'success');
    } finally {
      setLoading(false);
    }
  };

  // Cetak Picking List (Format Picking List Manual Shipment, Produk = Produk Pengganti)
  const handlePrintPickingList = async (target?: ReturBarangOrder | ReturBarangOrder[]) => {
    const list = Array.isArray(target)
      ? target
      : target
      ? [target]
      : filteredOrders.filter(o => selectedReturIds.has(o.no_retur));

    if (list.length === 0) {
      onNotify('Pilih setidaknya 1 pesanan retur untuk mencetak Picking List', 'warning');
      return;
    }

    setLoading(true);
    try {
      const enriched = await enrichReplacementItemsWithLocations(list);
      const nowIso = new Date().toISOString();
      const updatedList: ReturBarangOrder[] = [];

      for (const ord of enriched) {
        const updated: ReturBarangOrder = {
          ...ord,
          is_picking_printed: true,
          tgl_cetak_picking: nowIso,
          status: ord.status === 'diterima' ? 'diproses' : ord.status,
          history_logs: [
            ...(ord.history_logs || []),
            {
              id: `log-${Date.now()}-${Math.random()}`,
              timestamp: nowIso,
              actor: actorName,
              action: 'PRINT_PICKING_LIST',
              details: `Picking List Produk Pengganti dicetak oleh ${actorName}`,
            },
          ],
        };
        updated.status = computeReturEffectiveStatus(updated);
        updatedList.push(updated);
        updateReturOrder(updated).catch(() => {});
      }

      const updatedMap = new Map(updatedList.map(u => [u.no_retur, u]));
      setOrders(prev => prev.map(o => updatedMap.get(o.no_retur) || o));

      // Resolusi Invoice Picking & QR #OUT standar Shopee (terhubung ke Tugas Picking & scan WA)
      let pickingInvoice = '';
      let pickingQrDataUrl = '';
      try {
        const aggMap = new Map<string, { sku: string; nama_produk: string; size?: string; lokasi?: string; qty_req: number }>();
        updatedList.forEach((ord) => {
          (ord.produk_pengganti || []).forEach((it) => {
            const sku = String(it.sku || '').trim().toUpperCase();
            const qty = Number(it.qty) || 0;
            if (!sku || qty <= 0) return;
            const prev = aggMap.get(sku);
            if (prev) {
              prev.qty_req += qty;
            } else {
              aggMap.set(sku, {
                sku,
                nama_produk: it.nama_produk || sku,
                size: it.size || '-',
                lokasi: it.lokasi || '-',
                qty_req: qty,
              });
            }
          });
        });

        const aggItems = Array.from(aggMap.values());
        if (aggItems.length > 0) {
          const dateCode = new Date().toISOString().slice(2, 10).replace(/-/g, '');
          const noSj =
            updatedList.length === 1
              ? String(updatedList[0].no_retur || '').trim().toUpperCase()
              : `RTR-BATCH-${dateCode}-${updatedList.length}`;
          const ensured = await ensurePickingInvoiceForSjSupabase(
            noSj,
            updatedList.length === 1
              ? `Retur Barang • ${updatedList[0].nama_customer || updatedList[0].no_retur}`
              : `Retur Barang (${updatedList.length} Tiket)`,
            aggItems
          );
          pickingInvoice = ensured.invoice_picking || '';
          if (pickingInvoice) {
            pickingQrDataUrl = await QRCode.toDataURL(`#OUT ${pickingInvoice}`, {
              width: 140,
              margin: 1,
              errorCorrectionLevel: 'M',
            });
          }
        }
      } catch (qrErr) {
        console.warn('Gagal menghasilkan QR #OUT Retur Barang:', qrErr);
      }

      setPrintPayload({
        mode: 'PICKING_LIST',
        orders: updatedList,
        qrMap: {},
        pickingInvoice: pickingInvoice || undefined,
        pickingQrDataUrl: pickingQrDataUrl || undefined,
        timestamp: Date.now(),
      });
      onNotify(`Menyiapkan Cetak Picking List untuk ${updatedList.length} pesanan retur (Status -> Diproses)`, 'success');
    } finally {
      setLoading(false);
    }
  };

  // Kirim Request Picking via WA Grup (Fonnte) khusus Produk Pengganti Fulfillment Marketplace
  const handleRequestPickingWaGroup = async (order: ReturBarangOrder) => {
    const fonnteCfg = getFonnteConfig();
    const targetGroup = (settings?.wa_group_picking || fonnteCfg.groupTarget || '').trim();

    if (!fonnteCfg.token || !targetGroup) {
      onNotify(
        'Token Fonnte atau ID Grup WA belum diatur di Pengaturan Pusat Resolusi / WhatsApp.',
        'warning'
      );
      return;
    }

    setLoading(true);
    try {
      const [enriched] = await enrichReplacementItemsWithLocations([order]);
      const mktItems = (enriched.produk_pengganti || []).filter(it => {
        const ful = (it.fulfillment || '').toLowerCase();
        return !ful || ful.includes('marketplace') || ful.includes('gudang');
      });

      if (mktItems.length === 0) {
        onNotify('Tidak ada Produk Pengganti dengan fulfillment Marketplace pada pesanan ini.', 'info');
        setLoading(false);
        return;
      }

      const itemsLines = mktItems
        .map(
          (it, idx) =>
            `${idx + 1}. *${it.sku || '-'}* — ${it.nama_produk}\n   • Size: *${it.size || '-'}* | Qty: *${it.qty} pcs*\n   • Lokasi Rak: *${it.lokasi || '-'}*`
        )
        .join('\n\n');

      const waMsg = `🔄 *REQUEST PICKING PRODUK PENGGANTI (RETUR BARANG)*
--------------------------------------------------
Halo Tim Gudang / Marketplace, mohon disiapkan produk pengganti untuk pesanan retur berikut:

📋 *Info Tiket Retur:*
• *No. Tiket Retur:* ${order.no_retur}
• *No. Pesanan Asal:* ${order.no_pesanan_asal}
• *Outlet Order:* ${order.outlet_order}
• *Opsi Pengiriman:* ${order.opsi_pengiriman}
• *Customer:* ${order.nama_customer}
• *Diminta Oleh:* ${actorName}

📦 *Daftar Produk Pengganti (Fulfillment Marketplace):*
${itemsLines}

📝 *Alasan Retur:* ${order.alasan_retur}

Terima kasih!
_Pusat Resolusi WMS Chocochips_`;

      const res = await sendFonnteMessage(targetGroup, waMsg, fonnteCfg.token);
      if (res.success) {
        const nowIso = new Date().toISOString();
        const updated: ReturBarangOrder = {
          ...enriched,
          is_wa_picking_sent: true,
          tgl_wa_picking: nowIso,
          status: enriched.status === 'diterima' ? 'diproses' : enriched.status,
          history_logs: [
            ...(enriched.history_logs || []),
            {
              id: `log-${Date.now()}`,
              timestamp: nowIso,
              actor: actorName,
              action: 'WA_PICKING_REQUEST',
              details: `Request Picking WA Grup dikirim oleh ${actorName}`,
            },
          ],
        };
        updated.status = computeReturEffectiveStatus(updated);
        await updateReturOrder(updated);
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        onNotify('✅ Request Picking Produk Pengganti berhasil dikirim ke Grup WA!', 'success');
      } else {
        onNotify(`Gagal mengirim WA Grup: ${res.message}`, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simpan SJ DealPOS to Gudang Retur (Admin)
  const handleSaveSjGudangRetur = async () => {
    if (!sjReturModal) return;
    const { order, value } = sjReturModal;
    const cleanVal = value.trim();
    const nowIso = new Date().toISOString();

    const updated: ReturBarangOrder = {
      ...order,
      no_sj_gudang_retur: cleanVal,
      sj_gudang_updated_by: actorName,
      sj_gudang_updated_at: nowIso,
      history_logs: [
        ...(order.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor: actorName,
          action: 'UPDATE_SJ_GUDANG_RETUR',
          details: `No. SJ DealPOS to Gudang Retur diisi: ${cleanVal || '(Dihapus)'}`,
        },
      ],
    };
    updated.status = computeReturEffectiveStatus(updated);

    setLoading(true);
    try {
      const res = await updateReturOrder(updated);
      if (res.success) {
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        setSjReturModal(null);
        onNotify('No. SJ DealPOS (to Gudang Retur) berhasil disimpan!', 'success');
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simpan Invoice Return DealPOS (Admin)
  const handleSaveInvoiceReturn = async () => {
    if (!invoiceReturnModal) return;
    const { order, value } = invoiceReturnModal;
    const cleanVal = value.trim();
    const nowIso = new Date().toISOString();

    const updated: ReturBarangOrder = {
      ...order,
      no_invoice_return: cleanVal,
      invoice_return_updated_by: actorName,
      invoice_return_updated_at: nowIso,
      history_logs: [
        ...(order.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor: actorName,
          action: 'UPDATE_INVOICE_RETURN',
          details: `No. Invoice Return DealPOS diisi: ${cleanVal || '(Dihapus)'}`,
        },
      ],
    };
    updated.status = computeReturEffectiveStatus(updated);

    setLoading(true);
    try {
      const res = await updateReturOrder(updated);
      if (res.success) {
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        setInvoiceReturnModal(null);
        onNotify('No. Invoice Return DealPOS berhasil disimpan!', 'success');
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simpan No. Resi Pengiriman -> Proses Retur Selesai ('dikirim')
  const handleSaveResiPengiriman = async () => {
    if (!resiPengirimanModal) return;
    const { order, resi, invoiceReturn } = resiPengirimanModal;
    const cleanResi = resi.trim();
    if (!cleanResi) {
      onNotify('Nomor Resi Pengiriman wajib diisi untuk menyelesaikan retur!', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanInv = invoiceReturn.trim() || order.no_invoice_return || '';

    const updated: ReturBarangOrder = {
      ...order,
      no_resi: cleanResi,
      tanggal_kirim_resi: nowIso,
      no_invoice_return: cleanInv,
      invoice_return_updated_by: cleanInv ? (order.invoice_return_updated_by || actorName) : order.invoice_return_updated_by,
      invoice_return_updated_at: cleanInv ? (order.invoice_return_updated_at || nowIso) : order.invoice_return_updated_at,
      status: 'dikirim',
      history_logs: [
        ...(order.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor: actorName,
          action: 'INPUT_RESI_SELESAI',
          details: `No. Resi Pengiriman diinput: ${cleanResi}${cleanInv ? ` (Invoice Return: ${cleanInv})` : ''} -> Retur Selesai`,
        },
      ],
    };

    setLoading(true);
    try {
      const res = await updateReturOrder(updated);
      if (res.success) {
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        setResiPengirimanModal(null);
        onNotify(`✅ No. Resi ${cleanResi} tersimpan! Pesanan Retur kini berstatus Selesai.`, 'success');

        sendReturNotificationEmail(updated, 'complete')
          .then(emailRes => {
            if (emailRes.sent) {
              if (emailRes.gmailAuthRequired) {
                onNotify(`⚠️ ${emailRes.message}`, 'warning');
              } else if (emailRes.repliedInThread) {
                onNotify('✉️ Email penyelesaian retur terkirim sebagai balasan pada utas email yang sama', 'info');
              } else {
                onNotify('✉️ Email penyelesaian retur terkirim ke tim', 'info');
              }
            } else {
              console.warn('Status email penyelesaian retur:', emailRes.message);
              onNotify(`⚠️ Status email penyelesaian: ${emailRes.message}`, 'warning');
            }
          })
          .catch(err => {
            console.error('Error sendReturNotificationEmail complete:', err);
          });
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simpan Update Pembayaran (Selisih Harga, Ongkir, Bukti Bayar)
  const handleSavePaymentModal = async () => {
    if (!paymentModal) return;
    const { order, penanggung, selisih, ongkir, urls } = paymentModal;
    const nowIso = new Date().toISOString();

    const updated: ReturBarangOrder = {
      ...order,
      penanggung_biaya: penanggung,
      selisih_harga: selisih.trim() !== '' ? Number(selisih.replace(/[^0-9.-]/g, '')) : null,
      ongkir_dibayar: ongkir.trim() !== '' ? Number(ongkir.replace(/[^0-9.-]/g, '')) : null,
      bukti_pembayaran_urls: urls,
      history_logs: [
        ...(order.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor: actorName,
          action: 'UPDATE_BIAYA_PEMBAYARAN',
          details: `Data selisih harga / ongkir / bukti bayar diperbarui oleh ${actorName}`,
        },
      ],
    };

    setLoading(true);
    try {
      const res = await updateReturOrder(updated);
      if (res.success) {
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        setPaymentModal(null);
        onNotify('Data selisih harga, ongkir & bukti pembayaran berhasil diperbarui!', 'success');
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Toggle Status Barang Retur Customer (QC Gudang)
  const handleCycleInboundStatus = async (order: ReturBarangOrder) => {
    const nextStatus: Record<ReturBarangOrder['status_barang_retur'], ReturBarangOrder['status_barang_retur']> = {
      belum_dikirim: 'dikirim_customer',
      dikirim_customer: 'diterima_gudang_qc',
      diterima_gudang_qc: 'belum_dikirim',
    };
    const next = nextStatus[order.status_barang_retur || 'belum_dikirim'];
    const nowIso = new Date().toISOString();
    const updated: ReturBarangOrder = {
      ...order,
      status_barang_retur: next,
      tgl_terima_gudang: next === 'diterima_gudang_qc' ? nowIso : order.tgl_terima_gudang,
      qc_penerima_gudang: next === 'diterima_gudang_qc' ? actorName : order.qc_penerima_gudang,
    };
    const res = await updateReturOrder(updated);
    if (res.success) {
      setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
      onNotify(
        next === 'diterima_gudang_qc'
          ? 'Barang retur customer ditandai: Sudah Diterima & Lolos QC Gudang'
          : next === 'dikirim_customer'
          ? 'Barang retur customer ditandai: Dalam Perjalanan ke Gudang'
          : 'Status barang retur direset ke: Belum Dikirim Customer',
        'info'
      );
    }
  };

  // Batalkan Pesanan Retur
  const handleConfirmCancel = async () => {
    if (!cancelModal) return;
    const { order, reason } = cancelModal;
    if (!reason.trim()) {
      onNotify('Alasan pembatalan wajib diisi!', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const updated: ReturBarangOrder = {
      ...order,
      status: 'batal',
      alasan_batal: reason.trim(),
      dibatalkan_oleh: actorName,
      tgl_batal: nowIso,
      history_logs: [
        ...(order.history_logs || []),
        {
          id: `log-${Date.now()}`,
          timestamp: nowIso,
          actor: actorName,
          action: 'CANCEL_RETUR',
          details: `Pesanan retur dibatalkan oleh ${actorName}: ${reason.trim()}`,
        },
      ],
    };
    setLoading(true);
    try {
      const res = await updateReturOrder(updated);
      if (res.success) {
        setOrders(prev => prev.map(o => (o.no_retur === updated.no_retur ? updated : o)));
        setCancelModal(null);
        onNotify('Pesanan retur telah dibatalkan.', 'info');
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Hapus Pesanan Retur
  const handleDeleteOrder = async (order: ReturBarangOrder) => {
    setLoading(true);
    try {
      const res = await deleteReturOrder(order);
      if (res.success) {
        setOrders(prev => prev.filter(o => o.no_retur !== order.no_retur));
        onNotify(`Tiket Retur ${order.no_retur} berhasil dihapus`, 'info');
      } else {
        onNotify(res.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simpan Pengaturan Pusat Resolusi
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const recipients = emailInputText
      .split(/[,;\n]+/)
      .map(s => s.trim())
      .filter(s => s.includes('@'));
    const ccs = ccEmailInputText
      .split(/[,;\n]+/)
      .map(s => s.trim())
      .filter(s => s.includes('@'));

    const newSettings: PusatResolusiSettings = {
      ...(settings || {
        outlet_options: DEFAULT_OUTLET_ORDER_OPTIONS,
        shipping_options: DEFAULT_SHIPPING_OPTIONS,
      }),
      recipient_emails: recipients,
      cc_emails: ccs,
      from_name: fromNameInput.trim() || 'Chocochips - Pusat Resolusi',
      auto_email_on_submit: autoEmailSubmit,
      auto_email_on_complete: autoEmailComplete,
      auto_email_on_update: autoEmailUpdate,
      gas_email_url: gasEmailUrlInput.trim() || DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL,
      wa_group_picking: waGroupPickingInput.trim(),
      spreadsheet_url: spreadsheetUrlInput.trim(),
    };

    setSavingSettings(true);
    try {
      const res = await savePusatResolusiSettings(newSettings, actorName);
      setSettings(newSettings);
      setIsSettingsModalOpen(false);
      onNotify(res.message, 'success');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <>
      {/* Seluruh Tampilan UI Interaktif (Otomatis Disembunyikan Penuh saat Print) */}
      <div className="space-y-3 sm:space-y-4 print:hidden">
      {/* Top Action & Sub-Navigation Bar (Seragam Pesanan Saya, bebas tombol duplikat) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3 py-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab('rekap')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'rekap'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Rekap Retur Barang</span>
            <span
              className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums ${
                subTab === 'rekap'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {stageCounts.semua}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (subTab !== 'form') {
                setSubTab('form');
              }
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'form'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editingOrder ? 'Edit Data Retur' : 'Input Retur Baru (CS)'}</span>
          </button>
        </div>

        {subTab === 'form' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Pengaturan Email &amp; Resolusi</span>
            </button>

            <button
              type="button"
              onClick={() => loadAllData(true)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
              title="Segarkan Data Retur"
            >
              <RefreshCcw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* =====================================================================
          SUB-TAB 1: FORM INPUT / EDIT RETUR BARANG (TIM CS / ADMIN)
         ===================================================================== */}
      {subTab === 'form' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-800/60">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    {editingOrder ? `Edit Tiket Retur — ${editingOrder.no_retur}` : 'Form Registrasi Retur Barang (Pusat Resolusi)'}
                  </h2>
                  <PageInfoButton title="Form Retur Barang">
                    <p>Tim CS menginput data retur customer beserta produk pengganti &amp; opsi fulfillment.</p>
                  </PageInfoButton>
                </div>
              </div>
              {editingOrder && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-6">
              {/* Baris 1: No Pesanan, Outlet Order, Opsi Pengiriman */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50/70 dark:bg-slate-800/30 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    No. Pesanan (Order ID Asal) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={noPesananAsal}
                    onChange={e => setNoPesananAsal(e.target.value)}
                    placeholder="Cth: 261022ABCDEF / Order ID Shopee/Tiktok"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                    required
                  />
                  <div className="mt-1 text-[10px] text-slate-400 font-mono">
                    ID Tiket Sistem: <strong className="text-rose-600 dark:text-rose-400">{noRetur}</strong>
                  </div>
                </div>

                <DropsearchSelect
                  label="Outlet Order (Channel / Marketplace)"
                  required
                  value={outletOrder}
                  onChange={val => {
                    setOutletOrder(val);
                    if (!editingOrder) setNoRetur(generateReturOrderId(val));
                  }}
                  options={outletOrderOptions}
                  placeholder="Pilih Shopee, Tiktok, Tokped, Website..."
                />

                <DropsearchSelect
                  label="Opsi Pengiriman (Ekspedisi Pengganti)"
                  required
                  value={opsiPengiriman}
                  onChange={setOpsiPengiriman}
                  options={shippingOptions}
                  placeholder="Pilih JNE, J&T, SiCepat, GoSend..."
                />
              </div>

              {/* Baris 2: Kategori & Alasan / Deskripsi Retur */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-rose-50/40 dark:bg-rose-950/20 p-4 rounded-xl border border-rose-200/70 dark:border-rose-900/50">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Alasan Retur <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={kategoriAlasan}
                    onChange={e => {
                      const val = e.target.value as any;
                      setKategoriAlasan(val);
                      if (val === 'defect_reject' || val === 'salah_kirim') {
                        setPenanggungBiaya('toko_free');
                      } else {
                        setPenanggungBiaya('customer');
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="tukar_size_model">Tukar Size / Model (Keinginan Customer)</option>
                    <option value="defect_reject">Barang Defect / Reject Produksi</option>
                    <option value="salah_kirim">Salah Kirim Barang / Size oleh Gudang/Store</option>
                    <option value="lainnya">Lainnya</option>
                  </select>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    Menentukan default penanggung ongkir & selisih biaya
                  </p>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Alasan / Deskripsi Retur Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={alasanRetur}
                    onChange={e => setAlasanRetur(e.target.value)}
                    placeholder="Jelaskan alasan retur secara detail (Cth: Customer minta tukar size dari S ke M karena kekecilan / Resleting macet)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                    required
                  />
                </div>
              </div>

              {/* Baris 3: Data Penerima / Customer */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-rose-600" />
                  <span>Data Customer (Tujuan Pengiriman Barang Pengganti)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Customer <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={namaCustomer}
                      onChange={e => setNamaCustomer(e.target.value)}
                      placeholder="Nama lengkap penerima..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      No. HP / WhatsApp Customer <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={noHp}
                      onChange={e => setNoHp(e.target.value)}
                      placeholder="Cth: 081234567890"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-semibold text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Alamat Lengkap Pengiriman <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={alamatLengkap}
                    onChange={e => setAlamatLengkap(e.target.value)}
                    placeholder="Jalan, Nomor Rumah, RT/RW, Kelurahan, Kecamatan, Kota/Kabupaten, Kode Pos..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              {/* Baris 4: 2 Blok Produk (1. Produk Pesanan yang Diretur, 2. Produk Pengganti + Fulfillment) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* BLOK KIRI: PRODUK PESANAN AWAL (YANG DIRETUR CUSTOMER) */}
                <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                        1. Produk Pesanan (Barang Diretur) <span className="text-rose-500">*</span>
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Produk awal dari customer yang dikembalikan ke gudang
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setProdukPesanan(prev => [
                          ...prev,
                          { id: `orig-${Date.now()}`, sku: '', nama_produk: '', size: '', qty: 1 },
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ Baris</span>
                    </button>
                  </div>

                  {/* Pencarian Katalog Produk Pesanan */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchOrigQuery}
                      onChange={e => setSearchOrigQuery(e.target.value)}
                      placeholder="Ketik SKU atau Nama Produk untuk mengisi cepat..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                    {searchOrigResults.length > 0 && (
                      <div className="absolute z-30 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {searchOrigResults.map((p, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectProductForOrig(p)}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-between cursor-pointer"
                          >
                            <div>
                              <span className="font-mono font-bold text-rose-600 dark:text-rose-400 mr-2">{p.k}</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">{p.p || p.n}</span>
                            </div>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              Size: {p.s || '-'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {produkPesanan.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-12 gap-2 items-end"
                      >
                        <div className="col-span-4">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase">SKU</label>
                          <input
                            type="text"
                            value={item.sku}
                            onChange={e =>
                              setProdukPesanan(prev =>
                                prev.map(i => (i.id === item.id ? { ...i, sku: e.target.value.toUpperCase() } : i))
                              )
                            }
                            placeholder="SKU..."
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-white"
                            required
                          />
                        </div>
                        <div className="col-span-4">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase">Nama Produk</label>
                          <input
                            type="text"
                            value={item.nama_produk}
                            onChange={e =>
                              setProdukPesanan(prev =>
                                prev.map(i => (i.id === item.id ? { ...i, nama_produk: e.target.value } : i))
                              )
                            }
                            placeholder="Nama produk..."
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                            required
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase">Size</label>
                          <input
                            type="text"
                            value={item.size}
                            onChange={e =>
                              setProdukPesanan(prev =>
                                prev.map(i => (i.id === item.id ? { ...i, size: e.target.value.toUpperCase() } : i))
                              )
                            }
                            placeholder="S/M/L"
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-bold text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="col-span-1">
                          <label className="block text-[10px] font-bold text-slate-400 uppercase">Qty</label>
                          <NumberInput
                            min={1}
                            value={item.qty}
                            selectOnFocus
                            onValueChange={(val) =>
                              setProdukPesanan(prev =>
                                prev.map(i => (i.id === item.id ? { ...i, qty: Math.max(1, val) } : i))
                              )
                            }
                            className="w-full px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-bold text-slate-900 dark:text-white"
                            required
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          {produkPesanan.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setProdukPesanan(prev => prev.filter(i => i.id !== item.id))}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* BLOK KANAN: PRODUK PENGGANTI (+ OPSI FULFILLMENT WAJIB) */}
                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-emerald-950/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        2. Produk Pengganti & Opsi Fulfillment <span className="text-rose-500">*</span>
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Produk yang akan dicetak di <strong>Label A6</strong> & <strong>Picking List</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyOrigToReplacement}
                        className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold border border-indigo-200 dark:border-indigo-800 cursor-pointer"
                        title="Salin dari Produk Pesanan jika hanya tukar size"
                      >
                        Salin dari Produk Pesanan
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setProdukPengganti(prev => [
                            ...prev,
                            { id: `rep-${Date.now()}`, sku: '', nama_produk: '', size: '', qty: 1, fulfillment: 'Marketplace' },
                          ])
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>+ Baris</span>
                      </button>
                    </div>
                  </div>

                  {/* Pencarian Katalog Produk Pengganti */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchRepQuery}
                      onChange={e => setSearchRepQuery(e.target.value)}
                      placeholder="Ketik SKU atau Nama Produk Pengganti..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                    {searchRepResults.length > 0 && (
                      <div className="absolute z-30 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {searchRepResults.map((p, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectProductForRep(p)}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center justify-between cursor-pointer"
                          >
                            <div>
                              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mr-2">{p.k}</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">{p.p || p.n}</span>
                            </div>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              Size: {p.s || '-'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {produkPengganti.map(item => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="grid grid-cols-12 gap-2 items-end">
                          <div className="col-span-4">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase">SKU Pengganti *</label>
                            <input
                              type="text"
                              value={item.sku}
                              onChange={e =>
                                setProdukPengganti(prev =>
                                  prev.map(i => (i.id === item.id ? { ...i, sku: e.target.value.toUpperCase() } : i))
                                )
                              }
                              placeholder="SKU..."
                              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-white"
                              required
                            />
                          </div>
                          <div className="col-span-4">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase">Nama Produk *</label>
                            <input
                              type="text"
                              value={item.nama_produk}
                              onChange={e =>
                                setProdukPengganti(prev =>
                                  prev.map(i => (i.id === item.id ? { ...i, nama_produk: e.target.value } : i))
                                )
                              }
                              placeholder="Nama produk..."
                              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                              required
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase">Size</label>
                            <input
                              type="text"
                              value={item.size}
                              onChange={e =>
                                setProdukPengganti(prev =>
                                  prev.map(i => (i.id === item.id ? { ...i, size: e.target.value.toUpperCase() } : i))
                                )
                              }
                              placeholder="S/M/L"
                              className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-bold text-slate-900 dark:text-white"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] font-bold text-slate-400 uppercase">Qty *</label>
                            <NumberInput
                              min={1}
                              value={item.qty}
                              selectOnFocus
                              onValueChange={(val) =>
                                setProdukPengganti(prev =>
                                  prev.map(i => (i.id === item.id ? { ...i, qty: Math.max(1, val) } : i))
                                )
                              }
                              className="w-full px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-bold text-slate-900 dark:text-white"
                              required
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex-1 flex items-center gap-2">
                            <span className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400 shrink-0">
                              Opsi Fulfillment *:
                            </span>
                            <select
                              value={item.fulfillment}
                              onChange={e =>
                                setProdukPengganti(prev =>
                                  prev.map(i => (i.id === item.id ? { ...i, fulfillment: e.target.value } : i))
                                )
                              }
                              className="w-full rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/40 text-xs font-bold py-1 px-2 text-slate-900 dark:text-white"
                              required
                            >
                              {fulfillmentOptions.map((f, fIdx) => (
                                <option key={fIdx} value={f}>
                                  {f}
                                </option>
                              ))}
                            </select>
                          </div>
                          {produkPengganti.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setProdukPengganti(prev => prev.filter(i => i.id !== item.id))}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Baris 5: Selisih Harga, Ongkir & Lampiran Bukti Pembayaran (Bisa Dikosongkan di Awal Input) */}
              <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/20 dark:bg-amber-950/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Banknote className="w-4 h-4 text-amber-600" />
                      <span>Biaya Retur, Selisih Harga & Bukti Pembayaran (Opsional di Awal Input)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Bisa dikosongkan saat registrasi awal dan dilengkapi kemudian setelah customer mentransfer biaya
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setPenanggungBiaya('customer')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        penanggungBiaya === 'customer'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Ditanggung Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => setPenanggungBiaya('toko_free')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        penanggungBiaya === 'toko_free'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Free Ongkir / Ditanggung Toko
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Selisih Harga yang Harus Dibayar (Rp) <span className="text-[10px] font-normal text-slate-400">(Opsional)</span>
                    </label>
                    <NumberInput
                      min={0}
                      allowEmpty
                      value={selisihHarga}
                      onStringValueChange={val => setSelisihHarga(val)}
                      placeholder="Bisa dikosongkan di awal (Cth: 50000)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Ongkir yang Perlu Dibayar (Rp) <span className="text-[10px] font-normal text-slate-400">(Opsional)</span>
                    </label>
                    <NumberInput
                      min={0}
                      allowEmpty
                      value={ongkirDibayar}
                      onStringValueChange={val => setOngkirDibayar(val)}
                      placeholder="Bisa dikosongkan di awal (Cth: 18000)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Resi Balik dari Customer <span className="text-[10px] font-normal text-slate-400">(Opsional)</span>
                    </label>
                    <input
                      type="text"
                      value={noResiCustomer}
                      onChange={e => setNoResiCustomer(e.target.value)}
                      placeholder="Resi paket retur dari customer (jika sudah ada)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Upload Lampiran Bukti Pembayaran & Foto Barang */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Lampiran Bukti Pembayaran <span className="text-[10px] font-normal text-slate-400">(Bisa menyusul)</span>
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{uploadingBukti ? 'Mengunggah...' : 'Upload Bukti Bayar'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={uploadingBukti}
                          onChange={e => handleUploadFiles(e.target.files, 'bukti_bayar')}
                        />
                      </label>
                    </div>
                    {buktiPembayaranUrls.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {buktiPembayaranUrls.map((url, idx) => (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <a href={url} target="_blank" rel="noreferrer" className="hover:underline flex items-center gap-1">
                              <ExternalLink className="w-3 h-3" />
                              <span>Bukti Bayar #{idx + 1}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => setBuktiPembayaranUrls(prev => prev.filter((_, i) => i !== idx))}
                              className="text-rose-500 hover:text-rose-700 ml-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">Belum ada lampiran bukti transfer (bisa dikosongkan di awal).</p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Foto Barang Retur / Komplain <span className="text-[10px] font-normal text-slate-400">(Opsional)</span>
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                        <ImageIcon className="w-3 h-3" />
                        <span>{uploadingKomplain ? 'Mengunggah...' : 'Upload Foto Barang'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={uploadingKomplain}
                          onChange={e => handleUploadFiles(e.target.files, 'foto_komplain')}
                        />
                      </label>
                    </div>
                    {fotoKomplainUrls.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {fotoKomplainUrls.map((url, idx) => (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
                          >
                            <a href={url} target="_blank" rel="noreferrer" className="hover:underline flex items-center gap-1">
                              <ExternalLink className="w-3 h-3" />
                              <span>Foto Komplain #{idx + 1}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => setFotoKomplainUrls(prev => prev.filter((_, i) => i !== idx))}
                              className="text-rose-500 hover:text-rose-700 ml-1 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">Opsional: lampirkan foto kondisi produk yang diretur.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                {editingOrder && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-extrabold flex items-center gap-2 shadow-md shadow-indigo-600/20 cursor-pointer transition-all"
                >
                  <Send className="w-4 h-4" />
                  <span>{loading ? 'Menyimpan...' : editingOrder ? 'Simpan Perubahan Retur' : 'Submit Pesanan Retur'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-TAB 2: REKAP RETUR BARANG (TEMA PESANAN SAYA + TABEL/KARTU)
         ===================================================================== */}
      {subTab === 'rekap' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-x-clip">
          {/* Toolbar Seragam Pesanan Saya (RekapToolbar Style) */}
          <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-3 transition-colors">
            {/* 1. Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-w-0">
              <div className="min-w-[240px] flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Rekap Tiket Retur Barang
                  </h2>
                  <PageInfoButton title="Alur Retur Barang">
                    <p>
                      <b>Baru (CS)</b> → <b>Diproses (Label A6 / Picking / SJ Retur)</b> →{' '}
                      <b>Menunggu Pickup/Drop (Sudah Packing)</b> → <b>Selesai (Resi / Serah Terima Kurir)</b>.
                    </p>
                  </PageInfoButton>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {filteredOrders.length.toLocaleString('id-ID')}
                    {filteredOrders.length !== stageCounts.semua ? ` / ${stageCounts.semua.toLocaleString('id-ID')}` : ''} tiket
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setSubTab('form');
                    }}
                    className="h-9 px-3 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Input Retur Baru (CS)</span>
                    <span className="sm:hidden">Input Retur</span>
                  </button>

                  {validSpreadsheetUrl && (
                    <a
                      href={validSpreadsheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 inline-flex items-center gap-1.5 whitespace-nowrap"
                      title="Buka Google Spreadsheet referensi yang ditautkan"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="hidden md:inline">Buka Sheet</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsSettingsModalOpen(true)}
                    className="h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    title="Pengaturan Email Notifikasi, Grup WA & Link Spreadsheet"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="hidden sm:inline">Pengaturan Email</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => loadAllData(true)}
                    disabled={loading}
                    title="Segarkan data cloud"
                    aria-label="Segarkan data retur"
                    className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
                  </button>

                  {/* Overflow Menu (⋯) — Native Bottom Sheet Mobile / Viewport-Clamped Desktop */}
                  <div className="relative">
                    <button
                      ref={utilsBtnRef}
                      type="button"
                      onClick={() => setIsUtilsMenuOpen(prev => !prev)}
                      className="p-2 h-9 w-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="Menu utilitas retur"
                      aria-expanded={isUtilsMenuOpen}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    <ResponsiveMenuPopover
                      isOpen={isUtilsMenuOpen}
                      onClose={() => setIsUtilsMenuOpen(false)}
                      triggerRef={utilsBtnRef}
                      title="Utilitas Retur Barang"
                      subtitle="Ekspor CSV, link spreadsheet & muat ulang"
                      desktopWidth={248}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilsMenuOpen(false);
                          setIsSettingsModalOpen(true);
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Pengaturan Email &amp; Link Sheet</span>
                      </button>
                      {validSpreadsheetUrl && (
                        <a
                          href={validSpreadsheetUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => setIsUtilsMenuOpen(false)}
                          className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Buka Google Spreadsheet</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilsMenuOpen(false);
                          handleExportReturCsv();
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Export Data CSV</span>
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        onClick={() => {
                          setIsUtilsMenuOpen(false);
                          invalidateReturOrdersCache(true);
                          loadAllData(true);
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Muat Ulang Penuh</span>
                      </button>
                    </ResponsiveMenuPopover>
                  </div>
                </div>

                {/* 2-Mode View Toggle: Tabel | Kartu */}
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 h-9 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSetViewMode('table')}
                    className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      viewMode === 'table'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                    title="Tampilan Tabel"
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetViewMode('card')}
                    className={`px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      viewMode === 'card'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                    title="Tampilan Kartu"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Kartu</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Stage Pill Tabs (Seragam Pesanan Saya) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { key: 'baru', label: 'Baru', count: stageCounts.baru },
                  { key: 'diproses', label: 'Diproses', count: stageCounts.diproses },
                  { key: 'menunggu_pickup', label: 'Menunggu Pickup/Drop', count: stageCounts.menunggu_pickup },
                  { key: 'selesai', label: 'Selesai', count: stageCounts.selesai },
                  { key: 'batal', label: 'Dibatalkan', count: stageCounts.batal },
                  { key: 'semua', label: 'Semua', count: stageCounts.semua },
                ] as const
              ).map(tab => {
                const active = stageTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStageTab(tab.key);
                      setFilterPrintStatus('all');
                    }}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors shrink-0 border cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 3. Search, Sort & Collapsible Filter Panel */}
            <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Cari No. Pesanan, Tiket Retur, Customer, SKU, SJ Retur, Resi..."
                    className="w-full pl-8 pr-7 py-1.5 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Hapus pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shrink-0">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as ReturSortBy)}
                    className={`text-xs bg-transparent focus:outline-none cursor-pointer ${
                      sortBy !== 'newest'
                        ? 'font-bold text-indigo-600 dark:text-indigo-400'
                        : 'font-semibold text-slate-700 dark:text-slate-200'
                    }`}
                    title="Urutkan daftar tiket retur"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="oldest">Terlama (FIFO)</option>
                    <option value="outlet_asc">Outlet (A-Z)</option>
                    <option value="outlet_desc">Outlet (Z-A)</option>
                    <option value="customer_asc">Customer (A-Z)</option>
                    <option value="customer_desc">Customer (Z-A)</option>
                    <option value="courier_asc">Ekspedisi (A-Z)</option>
                    <option value="qty_desc">Qty Terbanyak</option>
                    <option value="alasan_asc">Alasan (A-Z)</option>
                    <option value="unprinted_first">Prioritas Belum Cetak</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setIsFilterExpanded(prev => !prev)}
                  className={`h-9 px-3 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    isFilterExpanded || activeFilterCount > 0
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-indigo-600 text-white">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                {hasAnyFilterOrSort && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="h-9 px-2.5 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>

              {isFilterExpanded && (
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Outlet Order
                    </label>
                    <select
                      value={filterOutlet}
                      onChange={e => setFilterOutlet(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <option value="all">Semua Outlet Order</option>
                      {outletOrderOptions.map((o, i) => (
                        <option key={i} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Dokumen DealPOS
                    </label>
                    <select
                      value={filterDealposDoc}
                      onChange={e => setFilterDealposDoc(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <option value="all">Semua Status DealPOS</option>
                      <option value="need_sj_retur">Belum Isi SJ Gudang Retur</option>
                      <option value="need_invoice_return">Belum Isi Invoice Return</option>
                      <option value="complete_doc">Dokumen DealPOS Lengkap</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Status Cetak
                    </label>
                    <select
                      value={filterPrintStatus}
                      onChange={e => setFilterPrintStatus(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <option value="all">Semua Status Cetak</option>
                      <option value="unprinted_label">Belum Cetak Label A6</option>
                      <option value="unprinted_picking">Belum Cetak Picking List</option>
                      <option value="printed_all">Sudah Cetak Label &amp; Picking</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Fisik Retur Customer
                    </label>
                    <select
                      value={filterInboundStatus}
                      onChange={e => setFilterInboundStatus(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <option value="all">Semua Status Fisik</option>
                      <option value="belum_dikirim">Belum Diterima</option>
                      <option value="dikirim_customer">Dikirim Customer</option>
                      <option value="diterima_gudang_qc">Diterima QC Gudang</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Batch Action Bar (Anti-Rainbow: Max 1 Primary Solid CTA + Neutral Outline Secondary) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isAllFilteredSelected) {
                      setSelectedReturIds(new Set());
                    } else {
                      setSelectedReturIds(new Set(filteredOrders.map(o => o.no_retur)));
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  {isAllFilteredSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  <span>Pilih Semua ({selectedReturIds.size} terpilih)</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handlePrintPickingList(
                      selectedReturIds.size > 0
                        ? filteredOrders.filter(o => selectedReturIds.has(o.no_retur))
                        : filteredOrders
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Cetak Picking List ({selectedReturIds.size > 0 ? selectedReturIds.size : filteredOrders.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handlePrintLabelA6(
                      selectedReturIds.size > 0
                        ? filteredOrders.filter(o => selectedReturIds.has(o.no_retur))
                        : filteredOrders
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    Cetak Label A6 ({selectedReturIds.size > 0 ? selectedReturIds.size : filteredOrders.length})
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 5. Dual-Mode View Content (Tabel | Kartu) */}
          <ReturOrderViews
            viewMode={viewMode}
            filteredOrders={filteredOrders}
            totalOrdersCount={stageCounts.semua}
            selectedReturIds={selectedReturIds}
            isAllFilteredSelected={isAllFilteredSelected}
            isSomeFilteredSelected={isSomeFilteredSelected}
            onToggleSelectOrder={(noRet) => {
              const next = new Set(selectedReturIds);
              if (next.has(noRet)) next.delete(noRet);
              else next.add(noRet);
              setSelectedReturIds(next);
            }}
            onToggleSelectAllFiltered={() => {
              if (isAllFilteredSelected) {
                setSelectedReturIds(new Set());
              } else {
                setSelectedReturIds(new Set(filteredOrders.map(o => o.no_retur)));
              }
            }}
            sortBy={sortBy}
            onChangeSortBy={setSortBy}
            productCatalog={productCatalog}
            cachedStockRows={cachedStockRows}
            copiedValue={copiedValue}
            onCopyText={handleCopyText}
            onOpenDetail={(order) => setDetailModalOrder(order)}
            onOpenActionSheet={(order) => setActionSheetOrder(order)}
            onOpenSjModal={(order) => setSjReturModal({ order, value: order.no_sj_gudang_retur || '' })}
            onOpenInvoiceReturnModal={(order) =>
              setInvoiceReturnModal({ order, value: order.no_invoice_return || '' })
            }
            onOpenResiModal={(order) =>
              setResiPengirimanModal({
                order,
                resi: order.no_resi || '',
                invoiceReturn: order.no_invoice_return || '',
              })
            }
            onOpenPaymentModal={(order) =>
              setPaymentModal({
                order,
                penanggung: order.penanggung_biaya || 'customer',
                selisih:
                  order.selisih_harga !== null && order.selisih_harga !== undefined
                    ? String(order.selisih_harga)
                    : '',
                ongkir:
                  order.ongkir_dibayar !== null && order.ongkir_dibayar !== undefined
                    ? String(order.ongkir_dibayar)
                    : '',
                urls: order.bukti_pembayaran_urls || [],
              })
            }
            onCycleInboundStatus={handleCycleInboundStatus}
            onPrintLabelA6={(order) => handlePrintLabelA6(order)}
            onPrintPickingList={(order) => handlePrintPickingList(order)}
            onRequestPickingWaGroup={(order) => handleRequestPickingWaGroup(order)}
            onEditOrder={(order) => handleEditOrder(order)}
            onOpenCancelModal={(order) => setCancelModal({ order, reason: '' })}
            onDeleteOrder={(order) => handleDeleteOrder(order)}
            onCreateNewOrder={() => {
              resetForm();
              setSubTab('form');
            }}
            onResetFilters={resetAllFilters}
            hasActiveFilters={hasAnyFilterOrSort || stageTab !== 'baru'}
          />
        </div>
      )}

      {/* ROW ACTION SHEET MODAL */}
      <ReturActionSheetModal
        order={actionSheetOrder}
        onClose={() => setActionSheetOrder(null)}
        onPrintLabelA6={(ord) => handlePrintLabelA6(ord)}
        onPrintPickingList={(ord) => handlePrintPickingList(ord)}
        onRequestPickingWaGroup={(ord) => handleRequestPickingWaGroup(ord)}
        onOpenSjModal={(ord) => setSjReturModal({ order: ord, value: ord.no_sj_gudang_retur || '' })}
        onOpenInvoiceReturnModal={(ord) =>
          setInvoiceReturnModal({ order: ord, value: ord.no_invoice_return || '' })
        }
        onOpenResiModal={(ord) =>
          setResiPengirimanModal({
            order: ord,
            resi: ord.no_resi || '',
            invoiceReturn: ord.no_invoice_return || '',
          })
        }
        onOpenPaymentModal={(ord) =>
          setPaymentModal({
            order: ord,
            penanggung: ord.penanggung_biaya || 'customer',
            selisih:
              ord.selisih_harga !== null && ord.selisih_harga !== undefined
                ? String(ord.selisih_harga)
                : '',
            ongkir:
              ord.ongkir_dibayar !== null && ord.ongkir_dibayar !== undefined
                ? String(ord.ongkir_dibayar)
                : '',
            urls: ord.bukti_pembayaran_urls || [],
          })
        }
        onOpenDetail={(ord) => setDetailModalOrder(ord)}
        onEditOrder={(ord) => handleEditOrder(ord)}
        onOpenCancelModal={(ord) => setCancelModal({ order: ord, reason: '' })}
        onDeleteOrder={(ord) => handleDeleteOrder(ord)}
      />

      {/* =====================================================================
          MODAL 1: QUICK INPUT SJ DEALPOS TO GUDANG RETUR (ADMIN)
         ===================================================================== */}
      {sjReturModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Input No. SJ DealPOS (to Gudang Retur)
              </h3>
              <button
                type="button"
                onClick={() => setSjReturModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Pesanan: <strong className="text-slate-800 dark:text-slate-200">#{sjReturModal.order.no_pesanan_asal}</strong> ({sjReturModal.order.nama_customer})
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  No. SJ DealPOS ke Gudang Retur
                </label>
                <input
                  type="text"
                  value={sjReturModal.value}
                  onChange={e => setSjReturModal(prev => (prev ? { ...prev, value: e.target.value } : null))}
                  placeholder="Cth: Transfer Order #26.10.00210"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSjReturModal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveSjGudangRetur}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Simpan SJ Gudang Retur
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: QUICK INPUT INVOICE RETURN DEALPOS (ADMIN)
         ===================================================================== */}
      {invoiceReturnModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Input No. Invoice Return DealPOS
              </h3>
              <button
                type="button"
                onClick={() => setInvoiceReturnModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Diisi Admin saat proses retur di DealPOS sudah selesai (order retur siap/sudah dikirim).
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Invoice Return DealPOS
                </label>
                <input
                  type="text"
                  value={invoiceReturnModal.value}
                  onChange={e => setInvoiceReturnModal(prev => (prev ? { ...prev, value: e.target.value } : null))}
                  placeholder="Cth: RET-26.10.00045"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInvoiceReturnModal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveInvoiceReturn}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Simpan Invoice Return
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: INPUT NO. RESI PENGIRIMAN -> PROSES RETUR SELESAI
         ===================================================================== */}
      {resiPengirimanModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Input No. Resi Pengiriman (Selesaikan Retur)
              </h3>
              <button
                type="button"
                onClick={() => setResiPengirimanModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Menginput nomor resi pengiriman produk pengganti otomatis memindahkan tiket{' '}
                <strong className="text-slate-800 dark:text-slate-200">#{resiPengirimanModal.order.no_pesanan_asal}</strong> ke tahap{' '}
                <strong className="text-emerald-600">Selesai</strong>.
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Resi Pengiriman ({resiPengirimanModal.order.opsi_pengiriman}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={resiPengirimanModal.resi}
                  onChange={e => setResiPengirimanModal(prev => (prev ? { ...prev, resi: e.target.value } : null))}
                  placeholder="Masukkan nomor resi ekspedisi..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  No. Invoice Return DealPOS <span className="text-[10px] font-normal text-slate-400">(Opsional jika belum)</span>
                </label>
                <input
                  type="text"
                  value={resiPengirimanModal.invoiceReturn}
                  onChange={e => setResiPengirimanModal(prev => (prev ? { ...prev, invoiceReturn: e.target.value } : null))}
                  placeholder="Cth: RET-26.10.00045"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setResiPengirimanModal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveResiPengiriman}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                Simpan Resi &amp; Tandai Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: QUICK UPDATE BIAYA, SELISIH HARGA, ONGKIR & BUKTI PEMBAYARAN
         ===================================================================== */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Update Selisih Harga, Ongkir &amp; Bukti Bayar
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Penanggung Biaya</label>
                <select
                  value={paymentModal.penanggung}
                  onChange={e => setPaymentModal(prev => (prev ? { ...prev, penanggung: e.target.value as any } : null))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="customer">Ditanggung Customer</option>
                  <option value="toko_free">Free Ongkir / Ditanggung Toko</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Selisih Harga (Rp)
                  </label>
                  <NumberInput
                    min={0}
                    allowEmpty
                    value={paymentModal.selisih}
                    onStringValueChange={val => setPaymentModal(prev => (prev ? { ...prev, selisih: val } : null))}
                    placeholder="Cth: 50000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ongkir Dibayar (Rp)
                  </label>
                  <NumberInput
                    min={0}
                    allowEmpty
                    value={paymentModal.ongkir}
                    onStringValueChange={val => setPaymentModal(prev => (prev ? { ...prev, ongkir: val } : null))}
                    placeholder="Cth: 18000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Lampiran Bukti Pembayaran</span>
                  <label className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer border border-slate-200 dark:border-slate-700">
                    <Upload className="w-3 h-3" />
                    <span>{uploadingBukti ? 'Mengunggah...' : '+ Upload Bukti'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      disabled={uploadingBukti}
                      onChange={e => handleUploadFiles(e.target.files, 'bukti_bayar')}
                    />
                  </label>
                </div>
                {paymentModal.urls.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {paymentModal.urls.map((u, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                        <a href={u} target="_blank" rel="noreferrer" className="hover:underline">
                          Bukti #{idx + 1}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentModal(prev =>
                              prev ? { ...prev, urls: prev.urls.filter((_, i) => i !== idx) } : null
                            )
                          }
                          className="text-rose-500 ml-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSavePaymentModal}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Simpan Pembayaran
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: BATALKAN PESANAN RETUR
         ===================================================================== */}
      {cancelModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold text-rose-600">Batalkan Tiket Retur #{cancelModal.order.no_pesanan_asal}</h3>
              <button
                type="button"
                onClick={() => setCancelModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Alasan Pembatalan <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={cancelModal.reason}
                onChange={e => setCancelModal(prev => (prev ? { ...prev, reason: e.target.value } : null))}
                placeholder="Masukkan alasan pembatalan retur..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCancelModal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Konfirmasi Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 6: DETAIL & RIWAYAT LOG TIKET RETUR
         ===================================================================== */}
      {detailModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                  Detail Retur #{detailModalOrder.no_pesanan_asal} ({detailModalOrder.outlet_order})
                </h3>
                <p className="text-xs font-mono text-slate-400">Tiket: {detailModalOrder.no_retur}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                  <div className="font-bold text-slate-400 uppercase text-[10px]">Data Customer</div>
                  <div className="font-bold text-slate-900 dark:text-white">{detailModalOrder.nama_customer}</div>
                  <div className="font-mono">{detailModalOrder.no_hp}</div>
                  <div className="text-slate-600 dark:text-slate-300">{detailModalOrder.alamat_lengkap}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                  <div className="font-bold text-slate-400 uppercase text-[10px]">Info Pengiriman &amp; DealPOS</div>
                  <div>Ekspedisi: <strong>{detailModalOrder.opsi_pengiriman}</strong></div>
                  <div>SJ Gudang Retur: <strong className="font-mono">{detailModalOrder.no_sj_gudang_retur || '-'}</strong></div>
                  <div>Invoice Return: <strong className="font-mono">{detailModalOrder.no_invoice_return || '-'}</strong></div>
                  <div>Resi Pengganti: <strong className="font-mono text-emerald-600">{detailModalOrder.no_resi || '-'}</strong></div>
                </div>
              </div>

              {detailModalOrder.foto_komplain_urls && detailModalOrder.foto_komplain_urls.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Lampiran Foto Barang / Komplain:</div>
                  <div className="flex flex-wrap gap-2">
                    {detailModalOrder.foto_komplain_urls.map((u, i) => (
                      <a
                        key={i}
                        href={u}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 text-xs font-bold flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Foto Komplain #{i + 1}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase text-slate-500">Riwayat Aktivitas</div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {(detailModalOrder.history_logs || []).map((h, i) => (
                    <div key={h.id || i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-[11px] flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{h.actor}</span>:{' '}
                        <span className="text-slate-600 dark:text-slate-300">{h.details}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {new Date(h.timestamp).toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 shrink-0">
              <button
                type="button"
                disabled={isResendingEmail}
                onClick={async () => {
                  if (!detailModalOrder) return;
                  setIsResendingEmail(true);
                  try {
                    const res = await sendReturNotificationEmail(detailModalOrder, 'resend');
                    if (res.sent) {
                      if (res.gmailAuthRequired) {
                        onNotify(`⚠️ ${res.message}`, 'warning');
                      } else if (res.repliedInThread) {
                        onNotify(`✉️ Email notifikasi retur #${detailModalOrder.no_pesanan_asal} terkirim sebagai balasan pada utas yang sama!`, 'success');
                      } else {
                        onNotify(`✉️ Email notifikasi retur #${detailModalOrder.no_pesanan_asal} berhasil dikirim ulang!`, 'success');
                      }
                    } else {
                      onNotify(`⚠️ Status kirim email: ${res.message}`, 'warning');
                    }
                  } catch (err: any) {
                    onNotify(`⚠️ Gagal kirim email: ${err?.message || err}`, 'error');
                  } finally {
                    setIsResendingEmail(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                title="Kirim ulang email pemberitahuan resmi retur barang ke tim"
              >
                <Mail className={`w-3.5 h-3.5 ${isResendingEmail ? 'animate-bounce text-indigo-600' : ''}`} />
                <span>{isResendingEmail ? 'Mengirim...' : 'Kirim Ulang Email'}</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailModalOrder(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white cursor-pointer transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 7: PENGATURAN EMAIL, LINK SPREADSHEET & PUSAT RESOLUSI (AUDITED)
         ===================================================================== */}
      {isSettingsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setIsSettingsModalOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Fixed Modal Header */}
            <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Settings className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    Pengaturan Email, Spreadsheet &amp; Pusat Resolusi
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Konfigurasi notifikasi tim, grup WA picking, dan link Google Spreadsheet referensi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Tutup pengaturan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <form
              id="resolusi-settings-form"
              onSubmit={handleSaveSettings}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs"
            >
              {/* Section 1: Database & Link Google Spreadsheet */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong className="text-slate-800 dark:text-slate-100">Penyimpanan Database Cloud WMS:</strong>{' '}
                    Seluruh data tiket Retur Barang tersimpan langsung &amp; realtime di database WMS (tanpa sinkronisasi Google Sheet otomatis). Lampiran bukti disimpan di Google Drive, sedangkan Google Apps Script dipakai khusus untuk pengiriman email Gmail.
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Link Google Spreadsheet Rekap / Referensi <span className="font-normal text-slate-400">(Opsional)</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={spreadsheetUrlInput}
                      onChange={e => setSpreadsheetUrlInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {/^https?:\/\//i.test(spreadsheetUrlInput.trim()) && (
                      <a
                        href={spreadsheetUrlInput.trim()}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 inline-flex items-center gap-1 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Buka</span>
                      </a>
                    )}
                  </div>
                  <p className="mt-1 text-[10.5px] text-slate-400">
                    Jika diisi, tombol cepat <strong>Buka Sheet</strong> akan tampil otomatis di toolbar Rekap Retur.
                  </p>
                </div>
              </div>

              {/* Section 2: Penerima & Identitas Email */}
              <div className="space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Daftar Email Tim Penerima (Pisahkan dengan koma) <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={emailInputText}
                    onChange={e => setEmailInputText(e.target.value)}
                    placeholder="Cth: chocochips.warehouse2@gmail.com, finance@chocochips.id"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      CC Email <span className="font-normal text-slate-400">(Opsional, koma)</span>
                    </label>
                    <input
                      type="text"
                      value={ccEmailInputText}
                      onChange={e => setCcEmailInputText(e.target.value)}
                      placeholder="Cth: manager@chocochips.id"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Pengirim Email (Sender Name)
                    </label>
                    <input
                      type="text"
                      value={fromNameInput}
                      onChange={e => setFromNameInput(e.target.value)}
                      placeholder="Chocochips - Pusat Resolusi"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Integrasi WhatsApp & Webhook GAS Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ID Grup WhatsApp Picking (Fonnte)
                  </label>
                  <input
                    type="text"
                    value={waGroupPickingInput}
                    onChange={e => setWaGroupPickingInput(e.target.value)}
                    placeholder="Kosongkan untuk grup default..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    URL Webhook Email Google Apps Script
                  </label>
                  <input
                    type="text"
                    value={gasEmailUrlInput}
                    onChange={e => setGasEmailUrlInput(e.target.value)}
                    placeholder={DEFAULT_PUSAT_RESOLUSI_EMAIL_GAS_URL}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Section 4: Otomasi Notifikasi Email */}
              <div className="space-y-2 pt-1">
                <div className="font-bold text-slate-700 dark:text-slate-200">Otomasi Pengiriman Email</div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoEmailSubmit}
                    onChange={e => setAutoEmailSubmit(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Kirim email otomatis ke tim saat CS klik <strong>Submit Pesanan Retur</strong>
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoEmailComplete}
                    onChange={e => setAutoEmailComplete(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Kirim balasan otomatis (Reply Utas) saat Admin input <strong>No. Resi Pengiriman</strong>
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoEmailUpdate}
                    onChange={e => setAutoEmailUpdate(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Kirim balasan otomatis (Reply Utas) saat data tiket retur diperbarui
                  </span>
                </label>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 text-[11px] text-indigo-900 dark:text-indigo-200 leading-relaxed">
                  <strong>Balasan Utas (Thread Reply):</strong> Subjek email konsisten per tiket sehingga semua pembaruan otomatis membalas di percakapan Gmail yang sama.
                </div>
              </div>

              {/* Section 5: Live Test Email */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-2">
                <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs">
                  <Mail className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Uji Coba Pengiriman Email (Live Test)</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={testEmailTarget}
                    onChange={e => setTestEmailTarget(e.target.value)}
                    placeholder={emailInputText.split(/[,;\n]+/)[0]?.trim() || 'Masukkan email tujuan tes...'}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={testingEmail}
                    onClick={async () => {
                      const target = (testEmailTarget || emailInputText.split(/[,;\n]+/)[0] || '').trim();
                      if (!target || !target.includes('@')) {
                        onNotify('Masukkan alamat email tujuan tes yang valid', 'warning');
                        return;
                      }
                      setTestingEmail(true);
                      try {
                        const res = await sendTestNotificationEmail(target, fromNameInput);
                        if (res.success) {
                          onNotify(`✅ ${res.message}`, 'success');
                        } else {
                          onNotify(`⚠️ ${res.message}`, 'error');
                        }
                      } catch (err: any) {
                        onNotify(`⚠️ Gagal uji coba email: ${err?.message || err}`, 'error');
                      } finally {
                        setTestingEmail(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white cursor-pointer disabled:opacity-50 transition-colors shrink-0"
                  >
                    {testingEmail ? 'Mengirim...' : 'Tes Kirim Email'}
                  </button>
                </div>
              </div>
            </form>

            {/* Fixed Modal Footer */}
            <div className="px-5 py-3 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 shrink-0">
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                form="resolusi-settings-form"
                disabled={savingSettings}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-50"
              >
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* =====================================================================
          FLOATING PRINT BAR & PRINT AREA (FORMAT IDENTIK MANUAL SHIPMENT)
          Label A6 = Produk Pengganti | Picking List = Produk Pengganti
         ===================================================================== */}
      {printPayload && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 bg-slate-900 text-white p-3.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-slate-700 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold">
                {printPayload.mode === 'LABEL'
                  ? `Siap Cetak Label A6 Retur (${printPayload.orders.length} Paket)`
                  : `Siap Cetak Picking List Retur (${printPayload.orders.length} Pesanan)`}
              </div>
              <div className="text-[10px] text-slate-300">
                Produk terlampir: Produk Pengganti • Klik Cetak jika dialog belum muncul
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintPayload(null)}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {printPayload && (
        <>
          <style>{`
            @media print {
              html, body {
                background: #ffffff !important;
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                overflow: visible !important;
              }
              body * {
                visibility: hidden;
              }
              #retur-barang-print-area,
              #retur-barang-print-area * {
                visibility: visible !important;
              }
              #retur-barang-print-area {
                display: block !important;
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                z-index: 9999999 !important;
              }
              .fixed, [class*="fixed"], .overflow-y-auto, .overflow-hidden, [class*="overflow-"] {
                position: static !important;
                overflow: visible !important;
                max-height: none !important;
                height: auto !important;
                inset: auto !important;
                transform: none !important;
                box-shadow: none !important;
                border: none !important;
                background: transparent !important;
              }
              header, nav, aside, footer, [role="navigation"], .no-print, .print\\:hidden, [class*="print:hidden"], button {
                display: none !important;
                height: 0 !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: hidden !important;
              }
              @page {
                size: ${printPayload.mode === 'LABEL' ? '100mm 150mm' : 'A4 portrait'};
                margin: ${printPayload.mode === 'LABEL' ? '0mm' : '4mm 6mm'};
              }
            }
          `}</style>

          <div id="retur-barang-print-area" className="hidden print:block bg-white w-full text-black">
            {printPayload.mode === 'LABEL' ? (
              printPayload.orders.map((order, orderIdx) => {
                const qrDataUrl = printPayload.qrMap[order.no_retur] || '';
                const activeRepItems = (order.produk_pengganti || []).filter(
                  it => it.item_status !== 'sold_out' && it.item_status !== 'cancelled'
                );
                const totalQty = activeRepItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);

                return (
                  <div
                    key={order.no_retur || orderIdx}
                    className="page-break w-full h-[148mm] max-h-[148mm] box-border bg-white relative flex flex-col justify-between overflow-hidden"
                    style={{
                      pageBreakAfter: orderIdx < printPayload.orders.length - 1 ? 'always' : 'auto',
                      breakAfter: orderIdx < printPayload.orders.length - 1 ? 'page' : 'auto',
                      pageBreakInside: 'avoid',
                      breakInside: 'avoid',
                    }}
                  >
                    <div className="w-full h-full border-[2px] border-black flex flex-col bg-white box-border text-black overflow-hidden">
                      <div className="flex flex-col shrink-0">
                        {/* 1. Header Label A6 (Format Manual Shipment) */}
                        <div className="border-b-[2px] border-black px-3 py-2 bg-gray-50 flex justify-between items-center">
                          <div className="text-xl font-black tracking-widest uppercase leading-none text-black flex items-center gap-2">
                            <img
                              src="/logo.svg"
                              alt="CHOCOCHIPS"
                              referrerPolicy="no-referrer"
                              className="h-7 object-contain block"
                              onError={e => (e.currentTarget.style.display = 'none')}
                            />
                            <span className="text-[11px] font-black border border-black px-1.5 py-0.5">RETUR</span>
                          </div>
                          <div className="text-lg font-black tracking-wider uppercase leading-none text-black">
                            {order.opsi_pengiriman || 'PENGIRIMAN PAKET'}
                          </div>
                        </div>

                        {/* 2. Penerima / Pengirim + QR Code */}
                        <div className="flex border-b-[2px] border-black bg-white">
                          <div className="flex-1 flex flex-col border-r-[2px] border-black min-w-0">
                            <div className="p-3 border-b-[2px] border-black flex-1">
                              <div className="text-[11px] font-black uppercase text-gray-600 mb-1">Kepada / Penerima:</div>
                              <div className="text-[18px] font-black uppercase mb-1 leading-tight text-black">
                                {order.nama_customer || '-'}
                              </div>
                              {order.no_hp && (
                                <div className="text-[14px] font-black font-mono text-black mb-1.5 leading-none">
                                  {order.no_hp}
                                </div>
                              )}
                              <div className="text-[13px] font-bold leading-snug whitespace-pre-wrap text-black">
                                {order.alamat_lengkap || '-'}
                              </div>
                              {order.alasan_retur && (
                                <div className="mt-2 pt-1.5 border-t border-dashed border-gray-300">
                                  <span className="text-[10px] font-black uppercase text-gray-500 mr-1">KET RETUR:</span>
                                  <span className="text-[11px] font-bold text-black">{order.alasan_retur}</span>
                                </div>
                              )}
                            </div>

                            <div className="p-2.5 flex items-center justify-between gap-2 shrink-0 bg-white">
                              <div className="flex-1">
                                <div className="text-[9px] font-black uppercase text-gray-600 mb-0.5">Outlet Order / Pengirim:</div>
                                <div className="text-[12px] font-black uppercase text-black leading-tight">
                                  CHOCOCHIPS — {order.outlet_order || 'PUSAT RESOLUSI'}
                                </div>
                              </div>
                              <div className="px-2 border-l border-gray-300">
                                <div className="text-[9px] font-black uppercase text-gray-600 mb-0.5">PIC CS:</div>
                                <div className="text-[11px] font-bold text-gray-800 leading-tight">{order.submitted_by}</div>
                              </div>
                            </div>
                          </div>

                          {/* QR Code & Order ID */}
                          <div className="w-[110px] p-2 flex flex-col items-center justify-center shrink-0">
                            {qrDataUrl && (
                              <img
                                src={qrDataUrl}
                                alt="QR Code"
                                className="w-[75px] h-[75px] block object-contain mb-1.5"
                              />
                            )}
                            <div className="text-[10px] font-black text-center break-all mb-0.5 text-black leading-tight">
                              #{order.no_pesanan_asal}
                            </div>
                            <div className="text-[8.5px] font-bold text-center break-all text-neutral-600 leading-tight mt-0.5">
                              {order.no_retur}
                            </div>
                          </div>
                        </div>

                        {/* 3. Warning Box */}
                        <div className="border-b-[2px] border-black py-1.5 px-2 bg-gray-100 flex items-center justify-center text-center">
                          <div className="text-[8.5px] font-black text-black tracking-wide uppercase leading-tight">
                            ⚠️ PERHATIAN: JANGAN DITERIMA JIKA KONDISI PAKET RUSAK ATAU SEGEL TERBUKA &bull; MOHON DOKUMENTASIKAN PENERIMAAN DAN UNBOXING PAKET
                          </div>
                        </div>
                      </div>

                      {/* 4. Tabel Produk Pengganti (Identik Label A6 Manual Shipment) */}
                      <div className="p-3 bg-white flex-1 flex flex-col">
                        <div className="text-[12px] font-black uppercase text-gray-600 border-b border-black pb-1 mb-1.5">
                          ISI PRODUK PENGGANTI (RETUR)
                        </div>
                        <div className="flex-1">
                          <table className="w-full border-collapse text-[12px]">
                            <thead>
                              <tr className="border-b border-dashed border-black">
                                <th className="text-left py-1 w-[5%] font-bold">No.</th>
                                <th className="text-left py-1 w-[50%] font-bold">Nama Produk Pengganti</th>
                                <th className="text-left py-1 w-[15%] font-bold">Size</th>
                                <th className="text-left py-1 w-[20%] font-bold">SKU</th>
                                <th className="text-center py-1 w-[10%] font-bold">Qty</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(order.produk_pengganti || []).map((it, idx) => (
                                <tr key={idx} className="border-b border-dashed border-black">
                                  <td className="py-1 align-top">{idx + 1}.</td>
                                  <td className="py-1 align-top leading-snug pr-1">{it.nama_produk}</td>
                                  <td className="py-1 align-top">{it.size || '-'}</td>
                                  <td className="py-1 align-top font-mono">{it.sku || ''}</td>
                                  <td className="py-1 align-top text-center font-bold">{it.qty || 1}</td>
                                </tr>
                              ))}
                              <tr>
                                <td colSpan={4} className="text-right py-1 pr-2 font-bold uppercase">
                                  Total Item
                                </td>
                                <td className="text-center py-1 font-bold text-[14px]">{totalQty}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              /* PICKING LIST MODE (Format A4 Tabular Identik Manual Shipment) */
              (() => {
                const todayStr = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
                const totalOrders = printPayload.orders.length;
                const totalAllQty = printPayload.orders.reduce(
                  (acc, o) => acc + (o.produk_pengganti || []).reduce((q, it) => q + (Number(it.qty) || 0), 0),
                  0
                );

                return (
                  <div className="bg-white w-full text-black p-2 max-w-[850px] mx-auto text-[9.5px]">
                    <div className="border-b-2 border-black pb-2 mb-3">
                      <div className="flex justify-between items-start gap-4">
                        <div className="flex-1">
                          <h1 className="text-base font-black tracking-tight uppercase">
                            SURAT JALAN & PICKING LIST RETUR BARANG (PRODUK PENGGANTI)
                          </h1>
                          {printPayload.pickingInvoice && (
                            <div className="text-xs font-black font-mono mt-0.5">
                              INVOICE PICKING: {printPayload.pickingInvoice}
                            </div>
                          )}
                          <div className="text-[10px] text-gray-700 mt-0.5">
                            Pusat Resolusi WMS • Format A4 Portrait • Tgl Cetak: {todayStr}
                          </div>
                          {printPayload.pickingInvoice && (
                            <div className="text-[8.5px] text-gray-600 mt-0.5">
                              Scan QR di kanan atas saat input scan keluar via WA (<b>#OUT {printPayload.pickingInvoice}</b>) agar Tugas Picking otomatis selesai.
                            </div>
                          )}
                        </div>
                        {printPayload.pickingQrDataUrl && printPayload.pickingInvoice ? (
                          <div className="border-2 border-black p-1.5 flex flex-col items-center justify-center shrink-0 bg-white w-[125px]">
                            <img
                              src={printPayload.pickingQrDataUrl}
                              alt={`#OUT ${printPayload.pickingInvoice}`}
                              className="w-[84px] h-[84px] object-contain block"
                            />
                            <div className="text-[7.5px] font-bold uppercase text-gray-600 mt-0.5">Scan WA:</div>
                            <div className="text-[8.5px] font-mono font-black text-center leading-tight break-all">
                              #OUT {printPayload.pickingInvoice}
                            </div>
                          </div>
                        ) : (
                          <div className="text-right text-[10px] font-mono">
                            <div>
                              <b>Tgl Cetak:</b> {todayStr}
                            </div>
                            <div>
                              <b>Modul:</b> Retur Barang
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-between items-center text-[10px] mb-3 bg-gray-100 p-2 border border-gray-300 rounded">
                      <div>
                        <b>Total Pesanan Retur:</b> {totalOrders} Pesanan
                      </div>
                      <div>
                        <b>Total Produk Pengganti:</b> {totalAllQty} Pcs
                      </div>
                      <div>
                        <b>Dicetak Oleh:</b> {actorName}
                      </div>
                      <div>
                        <b>Petugas QC / Packing:</b> ____________________
                      </div>
                    </div>

                    <table className="w-full border-collapse text-[9.5px]">
                      <thead>
                        <tr className="bg-gray-200">
                          <th className="border border-black p-1 text-center font-black w-[4%]">No</th>
                          <th className="border border-black p-1 text-center font-black w-[16%]">No. Pesanan & Tiket</th>
                          <th className="border border-black p-1 text-center font-black w-[12%]">Outlet & Pengiriman</th>
                          <th className="border border-black p-1 text-center font-black w-[15%]">Nama Customer & HP</th>
                          <th className="border border-black p-1 text-center font-black w-[10%]">Lokasi Rak</th>
                          <th className="border border-black p-1 text-left font-black w-[24%]">SKU & Produk Pengganti</th>
                          <th className="border border-black p-1 text-center font-black w-[5%]">Qty</th>
                          <th className="border border-black p-1 text-center font-black w-[4%]">Pick</th>
                          <th className="border border-black p-1 text-left font-black w-[10%]">Alasan Retur</th>
                        </tr>
                      </thead>
                      <tbody>
                        {printPayload.orders.map((order, orderIdx) => {
                          const items = order.produk_pengganti || [];
                          const rowCount = items.length || 1;
                          return items.map((item, itemIdx) => (
                            <tr key={`${order.no_retur}-${itemIdx}`}>
                              {itemIdx === 0 && (
                                <>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-bold">
                                    {orderIdx + 1}
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-mono">
                                    <div className="font-black text-[10px]">#{order.no_pesanan_asal}</div>
                                    <div className="text-[8px] text-gray-600">{order.no_retur}</div>
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 text-center align-middle font-bold text-[9px]">
                                    <div>{order.outlet_order}</div>
                                    <div className="text-[8px] text-gray-700 mt-0.5">{order.opsi_pengiriman}</div>
                                  </td>
                                  <td rowSpan={rowCount} className="border border-black p-1 align-middle">
                                    <div className="font-bold">{order.nama_customer}</div>
                                    <div className="font-mono text-[8.5px] text-gray-700">{order.no_hp}</div>
                                  </td>
                                </>
                              )}
                              <td className="border border-black p-1 text-center align-middle font-black text-[10px] bg-gray-50">
                                {item.lokasi || item.fulfillment || '-'}
                              </td>
                              <td className="border border-black p-1 align-middle">
                                <div className="font-black text-[9.5px]">{item.sku}</div>
                                <div className="text-gray-800 text-[8.5px]">{item.nama_produk}</div>
                                {item.size && <div className="text-gray-600 italic text-[8px]">Size: {item.size}</div>}
                                <div className="text-blue-800 font-bold text-[8px]">Fulfill: {item.fulfillment}</div>
                              </td>
                              <td className="border border-black p-1 text-center align-middle font-black text-[11px]">
                                {item.qty}
                              </td>
                              <td className="border border-black p-1 align-middle text-center">
                                <div className="w-3.5 h-3.5 border border-black mx-auto"></div>
                              </td>
                              <td className="border border-black p-1 text-[8px] align-middle">
                                {itemIdx === 0 ? order.alasan_retur : ''}
                              </td>
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()
            )}
          </div>
        </>
      )}
    </>
  );
}
