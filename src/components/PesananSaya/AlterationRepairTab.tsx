import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NumberInput } from '../common/NumberInput';
import { PageInfoButton } from '../common/PageInfoButton';
import {
  Scissors,
  Wrench,
  Calendar,
  User,
  Store,
  Tag,
  CheckCircle2,
  Printer,
  Save,
  RotateCcw,
  Sparkles,
  Camera,
  Upload,
  X,
  FileText,
  AlertCircle,
  HelpCircle,
  History,
  Check,
  Search,
  Plus,
  RefreshCw,
  Building2,
  Warehouse,
  Clock,
  ArrowRight,
  Filter,
  Eye,
  Layers,
  MapPin,
  ExternalLink,
  MessageSquare,
  AlertTriangle,
  Truck,
  Send,
  Share2,
  Copy,
  Phone,
  Mail,
  Trash2,
  Loader2
} from 'lucide-react';
import {
  ProductItem,
  UserSession,
  ManualShipmentOrder,
  AlterationRepairData,
  AlterationLayananType,
  AlterationSourceType,
  AlterationFlowStage,
  AlterationFlowLog,
  KatalogBatch,
  ManualShipmentItem
} from '../../types';
import {
  loadKatalogBatches,
  parseStoredKatalogBatches,
  KATALOG_STORAGE_KEY
} from '../katalog/katalogStorage';
import initial325bData from '../../data/initialKatalog325b.json';
import {
  submitManualShipment,
  fetchManualShipments,
  fetchOutlets,
  DEFAULT_OUTLETS,
  getFullStoreName,
  isStoreOrOutletName,
  resolveAssignedStoreForSession,
  getStoreContact,
  OutletItem,
} from '../../services/gasManualShipment';
import { formatProductNameWithSize } from '../../utils/sortUtils';
import { notifyOrderSubmittedToChat } from '../../services/orderChatNotificationService';
import { AlterationRepairReceiptModal } from './AlterationRepairReceiptModal';
import { SuratJalanAlterReceiptModal } from './SuratJalanAlterReceiptModal';
import { AlterationActionModal, AlterationActionType } from './AlterationActionModal';
import { AlterationCameraModal } from './AlterationCameraModal';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { StoreHelpModal } from './StoreHelpModal';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import { partialSearchMatch, rankProductPartialMatches } from '../../utils/sortUtils';
import { lookupProductBySku } from '../../utils/productLookup';
import { isStandaloneArOrder } from '../../utils/alterationUtils';
import { searchActiveProductsLive } from '../../services/supabase';

interface AlterationRepairTabProps {
  session: UserSession | null;
  productCatalog: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onRefreshCatalog?: () => Promise<void> | void;
  orders?: ManualShipmentOrder[];
  onOrdersUpdated?: () => void;
  onOrderSaved?: (savedOrder: ManualShipmentOrder) => void;
  onGoToRekap?: () => void;
}

// Store Courier Options (Kembali ke Store Asal)
const STORE_COURIER_OPTIONS = [
  'JNE Regular',
  'JNE YES',
  'GOSEND',
  'Kurir Internal',
  'Drop ke Store',
  '+ Ketik Jasa Kirim Lainnya (Manual)',
];

// Customer Courier Options (Langsung ke Customer)
const CUSTOMER_COURIER_OPTIONS = [
  'JNE Regular',
  'JNE YES',
  'GOSEND',
  'Kurir Internal',
  'Drop ke Store',
  '+ Ketik Jasa Kirim Lainnya (Manual)',
];

// Multi-Item Structure Interface
interface FormAlterationItemState {
  id: string;
  sku: string;
  nama_produk: string;
  size: string;
  qty: number;
  layanan_type: AlterationLayananType;
  kondisi: string;
  alteration_detail: string;
  repair_detail: string;
  catalogSearch: string;
  showDropdown: boolean;
  foto_urls?: string[];
  isUploadingFoto?: boolean;
  isManualProduct?: boolean;
}

const createDefaultItem = (): FormAlterationItemState => ({
  id: `alt_item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
  sku: '',
  nama_produk: '',
  size: '-',
  qty: 1,
  layanan_type: 'alteration',
  kondisi: 'Kondisi baik & bersih',
  alteration_detail: '',
  repair_detail: '',
  catalogSearch: '',
  showDropdown: false,
  foto_urls: [],
  isUploadingFoto: false,
  isManualProduct: false,
});

export const AlterationRepairTab: React.FC<AlterationRepairTabProps> = ({
  session,
  productCatalog,
  onShowToast,
  onRefreshCatalog,
  orders: propOrders,
  onOrdersUpdated,
  onOrderSaved,
  onGoToRekap,
}) => {
  const [internalOrders, setInternalOrders] = useState<ManualShipmentOrder[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [outlets, setOutlets] = useState<OutletItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [duplicateConfirmData, setDuplicateConfirmData] = useState<{
    orderPayload: ManualShipmentOrder;
    matches: ManualShipmentOrder[];
    isWarehouseStock: boolean;
    regNo: string;
    finalIdFormAlter: string;
    asalDisplayName: string;
    itemCount: number;
  } | null>(null);
  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);
  const [liveAlterResults, setLiveAlterResults] = useState<{ [itemIdx: number]: ProductItem[] }>({});
  const [isSearchingAlterLive, setIsSearchingAlterLive] = useState<{ [itemIdx: number]: boolean }>({});
  const liveSearchTimers = useRef<{ [itemIdx: number]: any }>({});

  // Modals state
  const [sjStrukModalOrder, setSjStrukModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [spkModalOrder, setSpkModalOrder] = useState<ManualShipmentOrder | null>(null);
  const [actionModalData, setActionModalData] = useState<{
    order: ManualShipmentOrder;
    actionType: AlterationActionType;
  } | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [cameraModalItemIndex, setCameraModalItemIndex] = useState<number | null>(null);
  const [submittedSummaryOrder, setSubmittedSummaryOrder] = useState<ManualShipmentOrder | null>(null);
  const [isStoreHelpOpen, setIsStoreHelpOpen] = useState(false);

  // Form Creation State
  const [formSource, setFormSource] = useState<AlterationSourceType>('store');
  const [formIdFormAlter, setFormIdFormAlter] = useState<string>('');
  const [formOutlet, setFormOutlet] = useState<string>('');
  const [formPicPemohon, setFormPicPemohon] = useState<string>('');
  const [formPicStorePhone, setFormPicStorePhone] = useState<string>('');
  const [formPicStoreEmail, setFormPicStoreEmail] = useState<string>('');
  const [formRefNo, setFormRefNo] = useState<string>('');
  const [formCustomerNama, setFormCustomerNama] = useState<string>('');
  const [formCustomerHp, setFormCustomerHp] = useState<string>('');
  const [formCustomerAlamat, setFormCustomerAlamat] = useState<string>('');
  const [formTujuanPengembalian, setFormTujuanPengembalian] = useState<'customer' | 'store'>('store');
  const [formJasaKirimStore, setFormJasaKirimStore] = useState<string>('Kurir Internal');
  const [formCustomJasaKirimStore, setFormCustomJasaKirimStore] = useState<string>('');
  const [formJasaKirimCustomer, setFormJasaKirimCustomer] = useState<string>('JNE Regular');
  const [formCustomJasaKirim, setFormCustomJasaKirim] = useState<string>('');
  const [formNotesPaket, setFormNotesPaket] = useState<string>('');

  // Helper target date (+14 hari dari hari submit)
  const getDefaultTargetDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const [formPerkiraanSelesai, setFormPerkiraanSelesai] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  const [formFotoUrls, setFormFotoUrls] = useState<string[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  // Multi-Item State
  const [formItems, setFormItems] = useState<FormAlterationItemState[]>([createDefaultItem()]);

  // Autocomplete catalog search & Dropsearch
  const [extraCatalogProducts, setExtraCatalogProducts] = useState<ProductItem[]>([]);

  // Item array managers
  const handleAddItem = () => {
    setFormItems((prev) => [...prev, createDefaultItem()]);
  };

  const handleRemoveItem = (index: number) => {
    if (formItems.length <= 1) return;
    setFormItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleUpdateItem = (index: number, updates: Partial<FormAlterationItemState>) => {
    setFormItems((prev) =>
      prev.map((it, idx) => (idx === index ? { ...it, ...updates } : it))
    );
  };

  const handleSelectItemCatalog = (index: number, p: ProductItem) => {
    const rawName = String(p.n || p.p || (p as any).deskripsi || (p as any).nomor || '');
    const rawSku = String(p.k || (p as any).sku || '');
    const rawSize = p.size && p.size !== '-' ? String(p.size) : '-';
    // Master Produk = satu-satunya kebenaran nama & size (VLOOKUP SKU, tanpa tebakan regex).
    const master = lookupProductBySku(rawSku, undefined, rawName, rawSize);
    const finalName = master.found ? master.nama_produk : rawName;
    const finalSize = master.found ? master.size : rawSize;
    handleUpdateItem(index, {
      nama_produk: finalName,
      sku: rawSku,
      size: finalSize,
      catalogSearch: finalName,
      showDropdown: false,
    });
  };

  // Helper generate Auto ID Form Alter for Warehouse
  const generateAutoWarehouseId = () => {
    const today = new Date();
    const y = String(today.getFullYear()).slice(-2);
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `ALT-WH-${y}${m}${d}-${randomHex}`;
  };

  // Helper flatten batches to ProductItem list
  const extractProductsFromBatches = (batches: KatalogBatch[]): ProductItem[] => {
    const list: ProductItem[] = [];
    const seen = new Set<string>();
    batches.forEach((b) => {
      (b.items || []).forEach((it) => {
        const baseName = it.deskripsi || it.nomor || 'Produk';
        if (Array.isArray(it.variants) && it.variants.length > 0) {
          it.variants.forEach((v) => {
            const sku = v.sku || it.nomor || '';
            const key = `${sku}_${v.size || ''}`.toUpperCase();
            if (!seen.has(key)) {
              seen.add(key);
              list.push({
                k: sku,
                n: baseName,
                p: baseName,
                size: v.size || '-',
                s: v.size || '-',
                category: (it as any).category || b.name || 'Pakaian',
                price: it.price ? parseFloat(String(it.price).replace(/[^\d.]/g, '')) : undefined,
              });
            }
          });
        } else {
          const sku = it.nomor || '';
          const key = sku.toUpperCase();
          if (!seen.has(key)) {
            seen.add(key);
            list.push({
              k: sku,
              n: baseName,
              p: baseName,
              size: '-',
              s: '-',
              category: (it as any).category || b.name || 'Pakaian',
              price: it.price ? parseFloat(String(it.price).replace(/[^\d.]/g, '')) : undefined,
            });
          }
        }
      });
    });
    return list;
  };

  // Load Katalog data
  useEffect(() => {
    try {
      const stored = localStorage.getItem(KATALOG_STORAGE_KEY);
      let loadedBatches: KatalogBatch[] = [];
      if (stored) {
        loadedBatches = parseStoredKatalogBatches(stored);
      }
      if (loadedBatches.length === 0 && Array.isArray(initial325bData) && initial325bData.length > 0) {
        loadedBatches = initial325bData as unknown as KatalogBatch[];
      }
      const flattened = extractProductsFromBatches(loadedBatches);
      setExtraCatalogProducts(flattened);
    } catch (e) {
      console.warn('Gagal memuat batch katalog:', e);
    }
  }, []);

  // Combined product catalog
  const allCatalogProducts = useMemo(() => {
    const combined: ProductItem[] = [];
    const seen = new Set<string>();

    (productCatalog || []).forEach((p) => {
      const key = `${p.k}_${p.size || p.s || ''}`.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(p);
      }
    });

    extraCatalogProducts.forEach((p) => {
      const key = `${p.k}_${p.size || p.s || ''}`.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(p);
      }
    });

    return combined;
  }, [productCatalog, extraCatalogProducts]);

  const getCatalogMatchesForItem = (catalogSearch: string | undefined) => {
    if (!catalogSearch) return [];
    const cleanQ = catalogSearch.trim();
    if (!cleanQ) return [];
    return rankProductPartialMatches(
      cleanQ,
      allCatalogProducts,
      (p) => ({
        sku: String(p.k || (p as any).sku || ''),
        name: String(p.n || p.p || (p as any).nama_produk || (p as any).deskripsi || ''),
        size: String(p.size || p.s || ''),
        color: String((p as any).warna || (p as any).color || ''),
        category: String(p.category || (p as any).kategori || ''),
        location: String(p.lokasi || ''),
      }),
      25
    );
  };

  const handleSearchLiveForItem = (itemIdx: number, q: string) => {
    if (liveSearchTimers.current[itemIdx]) {
      clearTimeout(liveSearchTimers.current[itemIdx]);
    }
    setIsSearchingAlterLive((prev) => ({ ...prev, [itemIdx]: true }));
    liveSearchTimers.current[itemIdx] = setTimeout(async () => {
      try {
        const liveItems = await searchActiveProductsLive(q);
        setLiveAlterResults((prev) => ({ ...prev, [itemIdx]: liveItems }));
      } catch {
        setLiveAlterResults((prev) => ({ ...prev, [itemIdx]: [] }));
      } finally {
        setIsSearchingAlterLive((prev) => ({ ...prev, [itemIdx]: false }));
      }
    }, 300);
  };

  // Load Outlets
  useEffect(() => {
    fetchOutlets().then((res) => {
      if (res && res.length > 0) {
        setOutlets(res);
      }
    }).catch(() => {});
  }, []);

  // Fetch orders if not provided from prop
  const fetchOrdersDirectly = async () => {
    setIsLoadingOrders(true);
    try {
      const data = await fetchManualShipments();
      setInternalOrders(data);
    } catch (err) {
      console.warn('Error fetching orders for Alteration tab:', err);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (!propOrders) {
      fetchOrdersDirectly();
    }
  }, [propOrders]);

  const allOrders = propOrders || internalOrders;

  // Auto-detect logged-in user store (dengan isolasi ketat Store reguler vs Bazaar)
  const userAssignedStore = useMemo(() => {
    if (!session) return '';
    const resolved = resolveAssignedStoreForSession(session, outlets);
    if (resolved) return resolved;
    const allOutlets = outlets.length > 0 ? outlets : DEFAULT_OUTLETS;
    return allOutlets[0]?.nama || 'Central Park Jakarta';
  }, [session, outlets]);

  // Init form fields
  useEffect(() => {
    const effectiveOutlet = formOutlet || userAssignedStore || (outlets.length > 0 ? outlets[0].nama : DEFAULT_OUTLETS[0].nama);
    if (!formOutlet && userAssignedStore) {
      setFormOutlet(userAssignedStore);
    }
    // Default no. WA PIC Store beracuan pada data resmi kontak store
    if (!formPicStorePhone && effectiveOutlet) {
      const contact = getStoreContact(effectiveOutlet);
      if (contact && contact.no_wa) {
        setFormPicStorePhone(contact.no_wa);
      }
    }
    // PIC Store sengaja dibiarkan KOSONG agar PIC / SA toko wajib mengetikkan nama asli mereka sendiri
    if (!formPerkiraanSelesai) {
      setFormPerkiraanSelesai(getDefaultTargetDate());
    }
  }, [userAssignedStore, formOutlet, formPicStorePhone, formPerkiraanSelesai, outlets]);

  // Filter only Alteration & Repair orders count for Rekap indicator
  const alterationOrdersCount = useMemo(() => {
    return allOrders.filter((o) => isStandaloneArOrder(o)).length;
  }, [allOrders]);

  // Helper generate Registration No
  const generateRegistrationNo = (source: AlterationSourceType, storeName: string) => {
    const today = new Date();
    const y = String(today.getFullYear()).slice(-2);
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const dateStr = `${y}${m}${d}`;

    const code = source === 'warehouse' ? 'WH' : (storeName.slice(0, 3).toUpperCase() || 'STR');
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `AR-${code}-${dateStr}-${randomHex}`;
  };

  // Quick preset days for completion
  const handleSetPresetDate = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setFormPerkiraanSelesai(`${y}-${m}-${day}`);
  };

  // Preset conditions
  const conditionPresets = [
    'Baru dengan tag',
    'Defect minor pabrik',
    'Sample photoshoot / display',
    'Keliman lepas',
    'Resleting rusak / macet',
    'Kancing hilang',
    'Jahitan sambungan robek',
  ];

  // Preset instructions
  const alterationPresets = [
    'Potong panjang celana/dress ... cm, kelim rapi',
    'Kecilkan pinggang ... cm',
    'Kecilkan lingkar dada ... cm',
    'Pendekkan tali bahu ... cm',
    'Potong panjang lengan ... cm',
  ];

  const repairPresets = [
    'Ganti resleting baru (YKK matching color)',
    'Jahit ulang keliman bawah yang terlepas',
    'Pasang kancing pengganti cadangan',
    'Obras ulang tepi jahitan kain',
    'Jahit rapi sobekan sambungan samping',
  ];

  // Photo upload umum
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingPhoto(true);
    try {
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const compressed = await compressImage(file, 1920, 0.85);
        const cleanName = `Alter_Doc_${(formOutlet || 'Store').replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${i + 1}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, cleanName);

        if (res.success && res.url) {
          urls.push(res.url);
        } else {
          urls.push(compressed.dataUrl);
        }
      }
      setFormFotoUrls((prev) => [...prev, ...urls]);
      onShowToast(`${files.length} foto berhasil diunggah ke Google Drive`, 'success');
    } catch (err) {
      onShowToast('Gagal memuat foto', 'error');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Upload foto per-item dari galeri / file ke Google Drive
  const handleItemGalleryUpload = async (index: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    handleUpdateItem(index, { isUploadingFoto: true });
    try {
      const uploadedUrls: string[] = [];
      const itemSku = formItems[index]?.sku || `item_${index + 1}`;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        // 1. Kompresi gambar HD via HTML5 Canvas (disimpan ke Google Drive, 0 egress Supabase)
        const compressed = await compressImage(file, 1920, 0.85);

        // 2. Upload langsung ke Google Drive
        const cleanName = `Alter_${(formOutlet || 'Store').replace(/[^a-zA-Z0-9]/g, '_')}_${itemSku.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${i + 1}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, cleanName);

        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          console.warn('Gagal upload 1 foto ke GDrive, fallback lokal:', res.error);
          uploadedUrls.push(compressed.dataUrl);
        }
      }

      const currentPhotos = formItems[index]?.foto_urls || [];
      handleUpdateItem(index, {
        foto_urls: [...currentPhotos, ...uploadedUrls],
        isUploadingFoto: false,
      });
      onShowToast(`${uploadedUrls.length} foto pakaian berhasil diunggah ke Google Drive!`, 'success');
    } catch (err) {
      console.error('Error uploading item photos:', err);
      handleUpdateItem(index, { isUploadingFoto: false });
      onShowToast('Gagal memproses foto pakaian', 'error');
    }
  };

  // Callback saat foto selesai dijepret & diupload via modal kamera
  const handleAddItemCameraPhoto = (url: string) => {
    if (cameraModalItemIndex === null) return;
    const currentPhotos = formItems[cameraModalItemIndex]?.foto_urls || [];
    handleUpdateItem(cameraModalItemIndex, {
      foto_urls: [...currentPhotos, url],
    });
    setCameraModalItemIndex(null);
    onShowToast('Foto kamera berhasil diunggah ke Google Drive!', 'success');
  };

  // Hapus foto spesifik pada item
  const handleRemoveItemPhoto = (itemIndex: number, photoIndex: number) => {
    const currentPhotos = formItems[itemIndex]?.foto_urls || [];
    const updatedPhotos = currentPhotos.filter((_, i) => i !== photoIndex);
    handleUpdateItem(itemIndex, { foto_urls: updatedPhotos });
  };

  // Reset form
  const handleResetForm = () => {
    setFormItems([createDefaultItem()]);
    setFormIdFormAlter('');
    setFormRefNo('');
    setFormCustomerNama('');
    setFormCustomerHp('');
    setFormCustomerAlamat('');
    setFormNotesPaket('');
    setFormCustomJasaKirim('');
    setFormFotoUrls([]);
    setFormPicPemohon('');
    setFormPerkiraanSelesai(getDefaultTargetDate());
    onShowToast('Formulir berhasil direset', 'info');
  };

  const executeAlterSubmit = async (
    newOrderPayload: ManualShipmentOrder,
    meta: {
      isWarehouseStock: boolean;
      regNo: string;
      finalIdFormAlter: string;
      asalDisplayName: string;
      itemCount: number;
    }
  ) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await submitManualShipment(newOrderPayload);
      if (!res.success) {
        onShowToast(res.message || 'Gagal menyimpan request', 'error');
        return;
      }

      onShowToast(
        meta.isWarehouseStock
          ? `Tiket ${meta.regNo} (${meta.finalIdFormAlter}) berhasil dibuat! (${meta.itemCount} produk). Masuk antrian Warehouse.`
          : `Tiket ${meta.regNo} (${meta.finalIdFormAlter}) berhasil didaftarkan! (${meta.itemCount} produk). Silakan cetak Surat Jalan Struk.`,
        'success'
      );

      // Reset form & buka ringkasan SEGERA tanpa menunggu Live Chat 6 detik (mencegah submit ulang)
      const actorName = newOrderPayload.pic_store || session?.name || session?.username || 'PIC Store';
      setDuplicateConfirmData(null);
      setFormItems([createDefaultItem()]);
      setFormIdFormAlter('');
      setFormRefNo('');
      setFormCustomerNama('');
      setFormCustomerHp('');
      setFormCustomerAlamat('');
      setFormNotesPaket('');
      setFormJasaKirimStore('Kurir Internal');
      setFormCustomJasaKirimStore('');
      setFormJasaKirimCustomer('JNE Reguler');
      setFormCustomJasaKirim('');
      setFormFotoUrls([]);
      setFormPicPemohon('');
      setFormPerkiraanSelesai(getDefaultTargetDate());

      // Open Submission Summary Notification Modal
      setSubmittedSummaryOrder(newOrderPayload);

      // Refresh orders
      if (onOrdersUpdated) {
        onOrdersUpdated();
      } else {
        fetchOrdersDirectly();
      }

      if (onOrderSaved) {
        onOrderSaved(newOrderPayload);
      }

      // OTOMATIS LIVE CHAT WMS di background (non-blocking)
      notifyOrderSubmittedToChat(newOrderPayload, {
        actorName,
      }).then((chatRes) => {
        if (chatRes.requesterSent || chatRes.interStoreSentCount > 0) {
          onShowToast(`Notifikasi tiket ${meta.regNo} dikirim ke Grup Live Chat WMS (${meta.asalDisplayName})`, 'info');
        }
      }).catch((chatErr) => console.warn('Alter chat notify error:', chatErr));
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Submit request
  const handleSubmitNewRequest = async (e: React.FormEvent) => {
    e.preventDefault();

    // Kunci sinkron anti double-click / double-tap sebelum validasi & React re-render
    if (isSubmittingRef.current || isSubmitting) return;

    if (!formItems || formItems.length === 0) {
      onShowToast('Minimal 1 item produk pakaian wajib didaftarkan', 'error');
      return;
    }

    // Validate each item
    for (let i = 0; i < formItems.length; i++) {
      const it = formItems[i];
      if (!it.nama_produk.trim()) {
        onShowToast(`Item #${i + 1}: Nama produk wajib diisi / dipilih dari katalog`, 'error');
        return;
      }
      if ((it.layanan_type === 'alteration' || it.layanan_type === 'both') && !it.alteration_detail.trim()) {
        onShowToast(`Item #${i + 1} (${it.nama_produk}): Instruksi alteration wajib diisi`, 'error');
        return;
      }
      if ((it.layanan_type === 'repair' || it.layanan_type === 'both') && !it.repair_detail.trim()) {
        onShowToast(`Item #${i + 1} (${it.nama_produk}): Instruksi repair wajib diisi`, 'error');
        return;
      }
    }

    if (!formIdFormAlter.trim()) {
      onShowToast('Store wajib mengisi No. ID Form Alter secara manual', 'error');
      return;
    }

    if (!formPicPemohon.trim()) {
      onShowToast('Nama PIC Store / SA (Nama Orang yang menginput) wajib diisi secara manual!', 'error');
      return;
    }

    if (isStoreOrOutletName(formPicPemohon, formOutlet, outlets)) {
      onShowToast('Kolom PIC Store / SA wajib diisi dengan NAMA ORANG (staf yang menginput), BUKAN nama toko/cabang!', 'error');
      return;
    }

    if (!formPicStorePhone.trim()) {
      onShowToast('No. HP / WhatsApp PIC Store wajib diisi', 'error');
      return;
    }

    if (formTujuanPengembalian === 'store') {
      if ((formJasaKirimStore === 'Custom / Ekspedisi Lainnya' || formJasaKirimStore === '+ Ketik Jasa Kirim Lainnya (Manual)') && !formCustomJasaKirimStore.trim()) {
        onShowToast('Nama ekspedisi custom untuk store wajib diisi jika memilih opsi Custom', 'error');
        return;
      }
    } else if (formTujuanPengembalian === 'customer') {
      if (!formCustomerNama.trim() || !formCustomerHp.trim() || !formCustomerAlamat.trim()) {
        onShowToast('Nama, No. WhatsApp, dan Alamat Customer wajib diisi lengkap jika memilih kirim ke Customer', 'error');
        return;
      }
      if ((formJasaKirimCustomer === 'Custom / Ekspedisi Lainnya' || formJasaKirimCustomer === '+ Ketik Jasa Kirim Lainnya (Manual)') && !formCustomJasaKirim.trim()) {
        onShowToast('Nama ekspedisi custom wajib diisi jika memilih opsi Custom', 'error');
        return;
      }
    }

    try {
      const isWarehouseStock = formSource === 'warehouse';
      const initialStage: AlterationFlowStage = isWarehouseStock ? 'diterima_warehouse' : 'diajukan';
      const regNo = generateRegistrationNo(formSource, formOutlet);
      const finalIdFormAlter = formIdFormAlter.trim();
      const asalDisplayName = formOutlet || (session?.divisi || 'Store');

      const effectiveCourier = formTujuanPengembalian === 'customer'
        ? ((formJasaKirimCustomer === 'Custom / Ekspedisi Lainnya' || formJasaKirimCustomer === '+ Ketik Jasa Kirim Lainnya (Manual)')
            ? (formCustomJasaKirim.trim() || 'Custom Ekspedisi')
            : formJasaKirimCustomer)
        : ((formJasaKirimStore === 'Custom / Ekspedisi Lainnya' || formJasaKirimStore === '+ Ketik Jasa Kirim Lainnya (Manual)')
            ? (formCustomJasaKirimStore.trim() || 'Kurir Internal (untuk opsi pilihan kirim kembali ke store asal)')
            : formJasaKirimStore);

      const initialLog: AlterationFlowLog = {
        id: `flow-${Date.now()}`,
        stage: initialStage,
        timestamp: new Date().toISOString(),
        actor_name: formPicPemohon.trim() || 'PIC Store',
        actor_role: 'Store PIC',
        notes: isWarehouseStock
          ? `Request Pembelian Customer dari Stok Gudang (${formItems.length} items). Store: ${asalDisplayName} (PIC: ${formPicPemohon.trim()}, WA: ${formPicStorePhone.trim()}) - ID: ${finalIdFormAlter}`
          : `Request dibuat oleh Store ${asalDisplayName} (${formItems.length} items, PIC: ${formPicPemohon.trim()}, WA: ${formPicStorePhone.trim()}) - ID Form Alter: ${finalIdFormAlter} - Menunggu pengiriman fisik ke Gudang`,
      };

      // Final guard: selaraskan nama & size tiap item dengan Master Produk sebelum disimpan
      // (termasuk jika PIC Store mengetik kode SKU langsung di kolom Nama Produk)
      const alignedItems = formItems.map((it) => {
        const rawSku = it.sku.trim();
        const isPlaceholderSku = !rawSku || rawSku === '-' || rawSku.toUpperCase() === 'ALTER-REPAIR';
        const directLookup = !isPlaceholderSku
          ? lookupProductBySku(rawSku, undefined, it.nama_produk, it.size)
          : null;
        if (directLookup && directLookup.found) {
          return {
            ...it,
            sku: directLookup.sku,
            nama_produk: directLookup.nama_produk,
            size: directLookup.size || it.size || '-',
          };
        }
        const rawName = it.nama_produk.trim();
        if (isPlaceholderSku && /^[A-Z0-9_-]{5,24}$/i.test(rawName)) {
          const nameAsSkuLookup = lookupProductBySku(rawName);
          if (nameAsSkuLookup && nameAsSkuLookup.found) {
            return {
              ...it,
              sku: nameAsSkuLookup.sku,
              nama_produk: nameAsSkuLookup.nama_produk,
              size: nameAsSkuLookup.size || it.size || '-',
            };
          }
        }
        return it;
      });

      // Construct Multi-item payload
      const orderItems: ManualShipmentItem[] = alignedItems.map((it, idx) => ({
        id: `item-${idx + 1}-${Date.now()}`,
        sku: it.sku.trim() || 'ALTER-REPAIR',
        nama_produk: it.nama_produk.trim(),
        size: it.size || '-',
        qty: Number(it.qty) || 1,
        fulfillment: isWarehouseStock ? 'Warehouse (Stok Gudang)' : asalDisplayName,
        needs_alteration: true,
        id_form_alter: finalIdFormAlter || undefined,
        layanan_type: it.layanan_type,
        kondisi: it.kondisi.trim(),
        alteration_detail: it.alteration_detail.trim(),
        repair_detail: it.repair_detail.trim(),
        foto_urls: it.foto_urls || [],
      }));

      // Dominant / Overall Layanan Type
      const hasAlter = formItems.some((it) => it.layanan_type === 'alteration' || it.layanan_type === 'both');
      const hasRepair = formItems.some((it) => it.layanan_type === 'repair' || it.layanan_type === 'both');
      const overallLayanan: AlterationLayananType = (hasAlter && hasRepair) ? 'both' : hasRepair ? 'repair' : 'alteration';

      const primaryProductName = alignedItems.length === 1
        ? alignedItems[0].nama_produk.trim()
        : `${alignedItems[0].nama_produk.trim()} (+ ${alignedItems.length - 1} pakaian lainnya)`;

      const combinedSku = alignedItems.map((it) => it.sku.trim()).filter(Boolean).join(', ') || '-';
      const totalQty = formItems.reduce((sum, it) => sum + (Number(it.qty) || 1), 0);

      const combinedAlterDetails = formItems
        .filter((it) => it.alteration_detail?.trim())
        .map((it, idx) => `${formItems.length > 1 ? `[#${idx + 1} ${it.nama_produk}]: ` : ''}${it.alteration_detail.trim()}`)
        .join('\n');

      const combinedRepairDetails = formItems
        .filter((it) => it.repair_detail?.trim())
        .map((it, idx) => `${formItems.length > 1 ? `[#${idx + 1} ${it.nama_produk}]: ` : ''}${it.repair_detail.trim()}`)
        .join('\n');

      const combinedKondisi = formItems.map((it, idx) => `${formItems.length > 1 ? `#${idx + 1}: ` : ''}${it.kondisi}`).join(', ');

      const allFotoUrls = [
        ...formFotoUrls,
        ...formItems.flatMap((it) => it.foto_urls || []),
      ];

      const arData: AlterationRepairData = {
        layanan_type: overallLayanan,
        id_form_alter: finalIdFormAlter,
        sumber_barang: formSource,
        nama_asal: asalDisplayName,
        pic_pemohon: formPicPemohon.trim() || 'PIC Pemohon',
        pic_store_phone: formPicStorePhone.trim(),
        pic_store_email: formPicStoreEmail.trim() || undefined,
        lokasi_rak: '',
        nama_customer: formCustomerNama.trim(),
        nama_sa: formPicPemohon.trim(),
        no_hp: formCustomerHp.trim() || formPicStorePhone.trim(),
        toko: asalDisplayName,
        nama_produk: primaryProductName,
        sku: combinedSku,
        size: alignedItems.length === 1 ? alignedItems[0].size : 'MULTI',
        qty: totalQty,
        kondisi: combinedKondisi,
        perkiraan_selesai: formPerkiraanSelesai.trim(),
        alteration_detail: combinedAlterDetails,
        repair_detail: combinedRepairDetails,
        pic_warehouse: '',
        status_flow: initialStage,
        flow_logs: [initialLog],
        foto_urls: allFotoUrls,
        tujuan_pengembalian: formTujuanPengembalian,
        nama_penerima_kembali: formTujuanPengembalian === 'customer' ? (formCustomerNama.trim() || 'Customer') : asalDisplayName,
        no_telp_penerima_kembali: formTujuanPengembalian === 'customer' ? formCustomerHp.trim() : formPicStorePhone.trim(),
        alamat_penerima_kembali: formTujuanPengembalian === 'customer' ? formCustomerAlamat.trim() : `Outlet Store (${asalDisplayName})`,
        jasa_kirim_customer: formTujuanPengembalian === 'customer' ? effectiveCourier : undefined,
        notes_pengiriman_customer: formNotesPaket.trim() || undefined,
      };

      const newOrderPayload: ManualShipmentOrder = {
        no_pesanan: regNo,
        order_type: 'alteration_repair',
        nama_pengirim: asalDisplayName,
        pic_store: formPicPemohon.trim(),
        no_telp_store: formPicStorePhone.trim(),
        no_transaksi_pengirim: formRefNo ? [formRefNo.trim()] : (finalIdFormAlter ? [finalIdFormAlter] : []),
        nama_tujuan: formTujuanPengembalian === 'customer' ? (formCustomerNama.trim() || 'Customer') : `Store (${asalDisplayName})`,
        no_telp_tujuan: formTujuanPengembalian === 'customer' ? formCustomerHp.trim() : formPicStorePhone.trim(),
        alamat_tujuan: formCustomerAlamat.trim() || (formTujuanPengembalian === 'customer' ? 'Alamat Pengiriman Customer' : `Outlet Store (${asalDisplayName})`),
        notes_paket: `[ALTER & REPAIR - ${finalIdFormAlter}] ${primaryProductName} ${isWarehouseStock ? '(Stok Warehouse)' : '(Fisik Store)'}${formNotesPaket ? ` [Notes: ${formNotesPaket.trim()}]` : ''}`,
        no_transaksi_customer: formRefNo.trim() || finalIdFormAlter || regNo,
        jasa_kirim: effectiveCourier,
        items: orderItems,
        alteration_repair_data: arData,
        layanan_type: overallLayanan,
        kondisi: combinedKondisi,
        perkiraan_selesai: formPerkiraanSelesai.trim(),
        alteration_detail: combinedAlterDetails,
        repair_detail: combinedRepairDetails,
        foto_urls: allFotoUrls,
        status: 'diterima',
        created_at: new Date().toISOString(),
        submitted_by: formPicPemohon.trim() || session?.name || session?.username || 'Staff',
      };

      // Cek duplikat No. ID Form Alter aktif di memori lokal (0 byte egress)
      const normalizedAlterId = finalIdFormAlter.toUpperCase();
      const normalizedStore = asalDisplayName.trim().toLowerCase();
      const duplicateMatches = allOrders.filter((ord) => {
        const st = String(ord.status || '').trim().toLowerCase();
        if (st === 'batal' || st === 'deleted') return false;
        const ordStore = String(ord.nama_pengirim || '').trim().toLowerCase();
        if (normalizedStore && ordStore && normalizedStore !== ordStore) return false;
        const arFormId = String(ord.alteration_repair_data?.id_form_alter || '').trim().toUpperCase();
        const itemMatch = Array.isArray(ord.items) && ord.items.some((it) => String(it.id_form_alter || '').trim().toUpperCase() === normalizedAlterId);
        return (!!arFormId && arFormId === normalizedAlterId) || itemMatch;
      }).slice(0, 5);

      const meta = {
        isWarehouseStock,
        regNo,
        finalIdFormAlter,
        asalDisplayName,
        itemCount: formItems.length,
      };

      if (duplicateMatches.length > 0) {
        setDuplicateConfirmData({ orderPayload: newOrderPayload, matches: duplicateMatches, ...meta });
        return;
      }

      await executeAlterSubmit(newOrderPayload, meta);
    } catch (err: any) {
      onShowToast(err.message || 'Terjadi kesalahan sistem', 'error');
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* ==================================================== */}
      {/* HEADER SECTION: Clean Title, Store Info & Rekap Jump */}
      {/* ==================================================== */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-rose-500 text-white shadow-md shadow-rose-500/20 shrink-0">
            <Scissors className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Alteration & Repair
              </h2>
              <PageInfoButton title="Form Alterasi & Repair">
                <p>Form pendaftaran tiket perbaikan &amp; alterasi pakaian (Store &amp; Internal Warehouse).</p>
              </PageInfoButton>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold">
                Form Input
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end flex-wrap">
          {formOutlet && (
            <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <Store className="w-3.5 h-3.5 text-rose-500" />
              <span>{formOutlet}</span>
            </div>
          )}

          {onGoToRekap && (
            <button
              type="button"
              onClick={onGoToRekap}
              className="px-3.5 py-1.5 text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Buka Rekap Pesanan untuk memantau status pesanan dan cetak SPK"
            >
              <History className="w-4 h-4 text-blue-500" />
              <span>Buka Rekap Pesanan</span>
              {alterationOrdersCount > 0 && (
                <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">
                  {alterationOrdersCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            id="btn-alter-help-flow"
            onClick={() => setIsStoreHelpOpen(true)}
            className="px-3.5 py-1.5 text-xs font-bold bg-linear-to-r from-rose-500/10 via-purple-500/10 to-rose-500/10 hover:from-rose-500/20 hover:to-purple-500/20 text-rose-700 dark:text-rose-300 rounded-xl border border-rose-200 dark:border-rose-800 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
            title="Pusat Bantuan Flow Alterasi & Tanya Jawab"
          >
            <Sparkles className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
            <span>💡 Bantuan Flow</span>
          </button>
        </div>
      </div>

      {/* ==================================================== */}
      {/* FORM INPUT UTAMA (LANGSUNG TAMPIL - TANPA MODAL) */}
      {/* ==================================================== */}
      <form onSubmit={handleSubmitNewRequest} className="space-y-4">
        {/* ==================================================== */}
        {/* BAGIAN 1: SUMBER FISIK BARANG & IDENTITAS STORE */}
        {/* ==================================================== */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Sumber Fisik Barang & Pengirim
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Pilih asal fisik barang yang dikerjakan
            </span>
          </div>

          {/* Toggle Skenario Sumber Barang */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFormSource('store');
                if (formIdFormAlter.startsWith('ALT-WH-')) setFormIdFormAlter('');
              }}
              className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-start gap-1 transition-all cursor-pointer text-left ${
                formSource === 'store'
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-950 dark:text-rose-100 ring-2 ring-rose-500/20 shadow-xs'
                  : 'bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                <Store className="w-4 h-4 text-rose-600 shrink-0" />
                <span>1. Fisik dari Store / Toko</span>
              </div>
              <span className={`text-[11px] ${formSource === 'store' ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500'}`}>
                Barang fisik dari outlet toko dikirim ke Warehouse untuk di-alter/repair
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFormSource('warehouse');
              }}
              className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-start gap-1 transition-all cursor-pointer text-left ${
                formSource === 'warehouse'
                  ? 'bg-purple-50 dark:bg-purple-950/50 border-purple-500 text-purple-950 dark:text-purple-100 ring-2 ring-purple-500/20 shadow-xs'
                  : 'bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                <Warehouse className="w-4 h-4 text-purple-600 shrink-0" />
                <span>2. Ambil Stok Gudang (Customer Order)</span>
              </div>
              <span className={`text-[11px] ${formSource === 'warehouse' ? 'text-purple-700 dark:text-purple-300' : 'text-slate-500'}`}>
                Pembelian customer dari stok warehouse yang sekalian minta di-alter sebelum dikirim
              </span>
            </button>
          </div>

          {formSource === 'warehouse' && (
            <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 flex items-start gap-2 text-xs text-indigo-800 dark:text-indigo-200">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                <strong className="font-bold">Siap Picking Gudang:</strong> Tiket ini menggunakan Stok Gudang/Marketplace dan akan otomatis masuk ke <strong className="font-semibold">Tugas Picking App</strong> (kategori <strong className="font-semibold">Manual shipment/alter</strong>) saat Admin mencetak Picking A4 di Rekap Pesanan.
              </span>
            </div>
          )}

          {/* Form ID & Referensi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                <span>No. ID Form Alter (Diisi Manual oleh Store) *</span>
                <span className="text-[10px] font-semibold text-rose-500">Wajib Diisi Manual</span>
              </label>
              <input
                type="text"
                required
                value={formIdFormAlter || ''}
                onChange={(e) => setFormIdFormAlter(e.target.value)}
                placeholder="Contoh: ALT/CP/2026/001 atau No. Form Fisik Store..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700/80 rounded-xl text-slate-900 dark:text-white font-mono font-bold focus:ring-2 focus:ring-rose-500 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {formSource === 'store' ? 'No. Referensi / Kasir Store (Opsional):' : 'No. Referensi Order / Invoice (Opsional):'}
              </label>
              <input
                type="text"
                value={formRefNo || ''}
                onChange={(e) => setFormRefNo(e.target.value)}
                placeholder={formSource === 'store' ? "No. Transaksi Kasir POS / DealPOS..." : "No. PO / Invoice..."}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>
          </div>

          {/* Store & PIC Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Store / Outlet Pengirim:
              </label>
              <select
                value={formOutlet || (outlets.length > 0 ? outlets[0].nama : DEFAULT_OUTLETS[0].nama)}
                onChange={(e) => {
                  const newOut = e.target.value;
                  setFormOutlet(newOut);
                  const storeContact = getStoreContact(newOut);
                  if (storeContact && storeContact.no_wa) {
                    setFormPicStorePhone(storeContact.no_wa);
                  }
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-rose-500 text-xs"
              >
                {(outlets.length > 0 ? outlets : DEFAULT_OUTLETS).map((o) => (
                  <option key={o.nama} value={o.nama}>
                    {o.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                <span>Nama PIC Store / SA *</span>
                <span className="text-[10px] font-bold text-rose-500">Wajib Isi Manual</span>
              </label>
              <input
                type="text"
                required
                value={formPicPemohon || ''}
                onChange={(e) => setFormPicPemohon(e.target.value)}
                placeholder="Nama PIC Store / SA yang menginput..."
                className={`w-full px-3 py-2 bg-white dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white font-semibold focus:ring-2 text-xs ${
                  formPicPemohon.trim() && isStoreOrOutletName(formPicPemohon, formOutlet, outlets)
                    ? 'border-red-500 focus:ring-red-500'
                    : 'border-slate-200 dark:border-slate-700 focus:ring-rose-500'
                }`}
              />
              {formPicPemohon.trim() && isStoreOrOutletName(formPicPemohon, formOutlet, outlets) && (
                <p className="text-[10px] text-red-600 dark:text-red-400 font-bold mt-1">
                  ⚠️ Jangan diisi nama toko! Ketik nama PIC / SA yang menginput.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span>No. WhatsApp PIC Store *</span>
              </label>
              <input
                type="tel"
                required
                value={formPicStorePhone || ''}
                onChange={(e) => setFormPicStorePhone(e.target.value)}
                placeholder="0812xxxx (Untuk notif WA)..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-rose-500 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-blue-600" />
                <span>Email PIC Store (Opsional):</span>
              </label>
              <input
                type="email"
                value={formPicStoreEmail || ''}
                onChange={(e) => setFormPicStoreEmail(e.target.value)}
                placeholder="pic.store@chocochips.co.id..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-rose-500 text-xs"
              />
            </div>
          </div>

          {/* Pilihan Kirim Produk: Store Terkait vs Alamat Customer */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Pilihan Kirim Produk Setelah Selesai Dikerjakan:
            </label>
            <div className="grid grid-cols-2 gap-2 max-w-md">
              <button
                type="button"
                onClick={() => setFormTujuanPengembalian('store')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  formTujuanPengembalian === 'store'
                    ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Kembali ke Store Asal</span>
              </button>

              <button
                type="button"
                onClick={() => setFormTujuanPengembalian('customer')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  formTujuanPengembalian === 'customer'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Langsung ke Customer</span>
              </button>
            </div>

            {/* Pilihan Ekspedisi Pengembalian ke Store Asal */}
            {formTujuanPengembalian === 'store' && (
              <div className="p-3.5 sm:p-4 bg-rose-50/70 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-rose-950 dark:text-rose-200 text-xs flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-rose-600" />
                    <span>Ekspedisi Pengiriman Balik ke Store Asal</span>
                  </span>
                  <span className="text-[10px] bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-200 px-2 py-0.5 rounded-full font-bold">
                    Store Dalam / Luar Kota
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-rose-900 dark:text-rose-300 mb-1">
                      Pilihan Ekspedisi / Jasa Kirim ke Store:
                    </label>
                    <select
                      value={formJasaKirimStore}
                      onChange={(e) => setFormJasaKirimStore(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 rounded-lg text-slate-900 dark:text-white font-semibold text-xs shadow-2xs"
                    >
                      {STORE_COURIER_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Default <b>Kurir Internal</b> untuk store Jabodetabek. Store luar kota (Surabaya, Medan, Bandung, Pontianak) dapat memilih <b>JNE Reguler / Cargo / Lion Parcel</b>.
                    </p>
                  </div>

                  {formJasaKirimStore === 'Custom / Ekspedisi Lainnya' || formJasaKirimStore === '+ Ketik Jasa Kirim Lainnya (Manual)' ? (
                    <div>
                      <label className="block text-[11px] font-bold text-rose-900 dark:text-rose-300 mb-1">
                        Nama Ekspedisi Custom *
                      </label>
                      <input
                        type="text"
                        required
                        value={formCustomJasaKirimStore || ''}
                        onChange={(e) => setFormCustomJasaKirimStore(e.target.value)}
                        placeholder="Ketik nama ekspedisi / kurir..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 rounded-lg text-slate-900 dark:text-white text-xs font-bold shadow-2xs"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-rose-900 dark:text-rose-300 mb-1">
                        Catatan Pengiriman ke Store (Opsional):
                      </label>
                      <input
                        type="text"
                        value={formNotesPaket || ''}
                        onChange={(e) => setFormNotesPaket(e.target.value)}
                        placeholder="Instruksi pengiriman balik ke toko..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 rounded-lg text-slate-900 dark:text-white text-xs shadow-2xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Form Data Customer (Wajib jika kirim ke Customer) */}
            {formTujuanPengembalian === 'customer' && (
              <div className="p-3.5 sm:p-4 bg-purple-50/70 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-800 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-purple-950 dark:text-purple-200 text-xs flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-purple-600" />
                    <span>Data Pengiriman Langsung ke Customer</span>
                  </span>
                  <span className="text-[10px] bg-purple-200 dark:bg-purple-900 text-purple-800 dark:text-purple-200 px-2 py-0.5 rounded-full font-bold">
                    Wajib Lengkap
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                      Nama Penerima Customer *
                    </label>
                    <input
                      type="text"
                      required
                      value={formCustomerNama || ''}
                      onChange={(e) => setFormCustomerNama(e.target.value)}
                      placeholder="Nama lengkap customer..."
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white font-medium text-xs shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                      No. WhatsApp / Telp Customer *
                    </label>
                    <input
                      type="tel"
                      required
                      value={formCustomerHp || ''}
                      onChange={(e) => setFormCustomerHp(e.target.value)}
                      placeholder="0812xxxxxxx"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white font-mono text-xs font-bold shadow-2xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                    Alamat Lengkap Pengiriman Customer *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={formCustomerAlamat || ''}
                    onChange={(e) => setFormCustomerAlamat(e.target.value)}
                    placeholder="Alamat lengkap (Jalan, No Rumah, Kelurahan, Kecamatan, Kota/Kab, Kode Pos)..."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white text-xs resize-none shadow-2xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                      Pilihan Jasa Kirim / Ekspedisi ke Customer:
                    </label>
                    <select
                      value={formJasaKirimCustomer}
                      onChange={(e) => setFormJasaKirimCustomer(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white font-semibold text-xs shadow-2xs"
                    >
                      {CUSTOMER_COURIER_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {formJasaKirimCustomer === 'Custom / Ekspedisi Lainnya' || formJasaKirimCustomer === '+ Ketik Jasa Kirim Lainnya (Manual)' ? (
                    <div>
                      <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                        Nama Ekspedisi Custom *
                      </label>
                      <input
                        type="text"
                        required
                        value={formCustomJasaKirim || ''}
                        onChange={(e) => setFormCustomJasaKirim(e.target.value)}
                        placeholder="Ketik nama ekspedisi / kurir..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white text-xs font-bold shadow-2xs"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-purple-900 dark:text-purple-300 mb-1">
                        Catatan Khusus Pengiriman (Opsional):
                      </label>
                      <input
                        type="text"
                        value={formNotesPaket || ''}
                        onChange={(e) => setFormNotesPaket(e.target.value)}
                        placeholder="Patokan lokasi / instruksi kurir..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-slate-900 dark:text-white text-xs shadow-2xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ==================================================== */}
        {/* BAGIAN 2: DAFTAR PRODUK & RINCIAN PERBAIKAN (MULTI-ITEM) */}
        {/* ==================================================== */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Daftar Pakaian / Produk ({formItems.length})
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Daftarkan pakaian yang akan di-alter atau repair. Anda dapat menambahkan beberapa item sekaligus.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              className="px-3 py-1.5 bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Tambah Produk</span>
            </button>
          </div>

          {/* List of Items */}
          <div className="space-y-4">
            {formItems.map((item, idx) => (
              <div
                key={item.id || idx}
                className="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3 relative transition-all"
              >
                {/* Item Header */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 bg-rose-500 text-white rounded-lg text-xs font-bold">
                      #{idx + 1}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                      {item.nama_produk ? item.nama_produk : `Pakaian #${idx + 1}`}
                    </span>
                    {item.sku && (
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                        {item.sku}
                      </span>
                    )}
                  </div>

                  {formItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(idx)}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 px-2 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      title="Hapus item ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>

                {/* Selection Mode: Katalog Search vs Produk Seri Lama / Manual */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5 text-rose-500" />
                      <span>Metode Identifikasi Produk:</span>
                    </label>
                    <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateItem(idx, {
                              isManualProduct: false,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                            !item.isManualProduct
                              ? 'bg-rose-500 text-white shadow-2xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                          }`}
                        >
                          <Search className="w-3 h-3" />
                          <span>Cari Katalog ({allCatalogProducts.length})</span>
                        </button>
                        {onRefreshCatalog && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (isSyncingCatalog) return;
                              setIsSyncingCatalog(true);
                              try {
                                await onRefreshCatalog();
                                onShowToast('Katalog produk berhasil disinkronkan!', 'success');
                              } catch {
                                onShowToast('Gagal menyinkronkan katalog.', 'error');
                              } finally {
                                setIsSyncingCatalog(false);
                              }
                            }}
                            disabled={isSyncingCatalog}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                            title="Sinkronkan katalog produk terbaru dari database"
                          >
                            <RefreshCw className={`w-3 h-3 ${isSyncingCatalog ? 'animate-spin' : ''}`} />
                            <span>{isSyncingCatalog ? '...' : 'Sinkron'}</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateItem(idx, {
                            isManualProduct: true,
                            sku: item.sku || 'PRODUK-LAMA',
                            nama_produk: item.nama_produk || 'Produk Seri Lama (Deskripsi Manual)',
                            showDropdown: false,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          item.isManualProduct
                            ? 'bg-amber-500 text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                        title="Pilih jika produk merupakan stok/koleksi lama yang tidak diketahui nama resminya"
                      >
                        <HelpCircle className="w-3 h-3" />
                        <span>Produk Seri Lama / Non-Katalog</span>
                      </button>
                    </div>
                  </div>

                  {/* Callout Info untuk Produk Seri Lama */}
                  {item.isManualProduct ? (
                    <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-200 space-y-1 animate-in fade-in">
                      <div className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Opsi Produk Seri Lama / Tidak Terdaftar di Katalog</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300/90">
                        Digunakan jika pakaian merupakan koleksi lama di mana nama resmi / artikel spesifik tidak diketahui PIC store. Silakan tulis deskripsi bebas ciri fisik pakaian (misal: <em>&quot;Atasan Merah Motif Bunga - Seri Lama 2021&quot;</em>), tentukan ukuran, dan wajib lampirkan foto pakaian agar tim penjahit &amp; gudang mudah mengenalinya.
                      </p>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={item.catalogSearch || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleUpdateItem(idx, {
                              catalogSearch: val,
                              showDropdown: true,
                            });
                            const cleanQ = val.trim();
                            if (cleanQ.length >= 2) {
                              const matches = getCatalogMatchesForItem(val);
                              if (matches.length === 0) {
                                handleSearchLiveForItem(idx, cleanQ);
                              }
                            }
                          }}
                          onFocus={() => {
                            handleUpdateItem(idx, { showDropdown: true });
                            const cleanQ = (item.catalogSearch || '').trim();
                            if (cleanQ.length >= 2) {
                              const matches = getCatalogMatchesForItem(item.catalogSearch);
                              if (matches.length === 0) {
                                handleSearchLiveForItem(idx, cleanQ);
                              }
                            }
                          }}
                          placeholder={`Ketik SKU / Nama produk #${idx + 1} untuk dropsearch...`}
                          className="w-full pl-8 pr-8 py-2 bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium text-xs focus:border-rose-500 focus:outline-none shadow-2xs"
                        />
                        {item.catalogSearch && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateItem(idx, {
                                catalogSearch: '',
                                showDropdown: false,
                              })
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Floating Dropdown */}
                      {item.showDropdown && (() => {
                        const localMatches = getCatalogMatchesForItem(item.catalogSearch);
                        const liveMatches = liveAlterResults[idx] || [];
                        const isSearching = isSearchingAlterLive[idx] || false;
                        const displayMatches = localMatches.length > 0 ? localMatches.slice(0, 25) : liveMatches.slice(0, 25);
                        const isLive = localMatches.length === 0 && liveMatches.length > 0;

                        return (
                          <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl rounded-2xl z-40 max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 animate-in fade-in">
                            <div className="sticky top-0 bg-slate-100 dark:bg-slate-950 px-3 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider flex justify-between items-center select-none border-b border-slate-200 dark:border-slate-800 z-10">
                              <div className="flex items-center gap-1.5">
                                <span>Daftar Produk ({displayMatches.length})</span>
                                {isSearching && <Loader2 className="w-3 h-3 animate-spin text-rose-500 ml-1" />}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUpdateItem(idx, { showDropdown: false })}
                                className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer"
                              >
                                Tutup [×]
                              </button>
                            </div>

                            {displayMatches.map((p, pIdx) => (
                              <div
                                key={`${p.k || (p as any).sku}_${p.size || p.s || ''}_${pIdx}`}
                                onClick={() => handleSelectItemCatalog(idx, p)}
                                className="p-2.5 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between transition-colors"
                              >
                                <div className="space-y-0.5 pr-2">
                                  <div className="font-bold text-slate-800 dark:text-white text-xs">
                                    {p.n || p.p || (p as any).nama_produk || (p as any).deskripsi || 'Produk Pakaian'}
                                  </div>
                                  <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                                    <span className="font-mono text-rose-600 dark:text-rose-400 font-bold">{p.k || (p as any).sku}</span>
                                    {(p.size || p.s) && (p.size !== '-' && p.s !== '-') && (
                                      <span>• Size: <strong>{String(p.size || p.s)}</strong></span>
                                    )}
                                    {(p.category || (p as any).kategori) && (
                                      <span>• {String(p.category || (p as any).kategori)}</span>
                                    )}
                                  </div>
                                </div>
                                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 px-2 py-1 rounded-lg shrink-0">
                                  Pilih
                                </span>
                              </div>
                            ))}

                            {isSearching && displayMatches.length === 0 && (
                              <div className="p-4 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                                <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                                <span>Mencari di stok gudang live...</span>
                              </div>
                            )}

                            {!isSearching && displayMatches.length === 0 && (
                              <div className="p-3 text-center text-slate-400 text-xs">
                                Tidak ditemukan produk untuk &ldquo;{item.catalogSearch}&rdquo;. Silakan klik tombol <strong>Produk Seri Lama / Non-Katalog</strong> di atas untuk mengisi deskripsi produk secara manual.
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Detail Nama Produk, SKU, Size, Qty */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Nama Produk *
                    </label>
                    <input
                      type="text"
                      required
                      value={item.nama_produk || ''}
                      onChange={(e) => handleUpdateItem(idx, { nama_produk: e.target.value })}
                      placeholder="Misal: Sarah Linen Dress..."
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium text-xs shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      SKU / Kode
                    </label>
                    <input
                      type="text"
                      value={item.sku || ''}
                      onChange={(e) => handleUpdateItem(idx, { sku: e.target.value })}
                      placeholder="SKU-XXX..."
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono text-xs font-bold shadow-2xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Size
                      </label>
                      <input
                        type="text"
                        value={item.size || '-'}
                        onChange={(e) => handleUpdateItem(idx, { size: e.target.value })}
                        placeholder="S/M/L"
                        className="w-full px-2 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs font-semibold shadow-2xs text-center"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Qty *
                      </label>
                      <NumberInput
                        min={1}
                        required
                        value={item.qty ?? 1}
                        selectOnFocus
                        onValueChange={(val) => handleUpdateItem(idx, { qty: Math.max(1, val) })}
                        className="w-full px-2 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-bold text-xs shadow-2xs text-center"
                      />
                    </div>
                  </div>
                </div>

                {/* Jenis Layanan per Item */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Layanan untuk Pakaian #{idx + 1}:
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateItem(idx, { layanan_type: 'alteration' })}
                      className={`py-2 px-2 rounded-xl border text-center transition-all cursor-pointer text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        item.layanan_type === 'alteration'
                          ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-900 dark:text-rose-200 font-bold shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600'
                      }`}
                    >
                      <Scissors className="w-3.5 h-3.5 text-rose-600" />
                      <span>Alter Only</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUpdateItem(idx, { layanan_type: 'repair' })}
                      className={`py-2 px-2 rounded-xl border text-center transition-all cursor-pointer text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        item.layanan_type === 'repair'
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-500 text-amber-900 dark:text-amber-200 font-bold shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600'
                      }`}
                    >
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      <span>Repair Only</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUpdateItem(idx, { layanan_type: 'both' })}
                      className={`py-2 px-2 rounded-xl border text-center transition-all cursor-pointer text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        item.layanan_type === 'both'
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-900 dark:text-indigo-200 font-bold shadow-xs'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-0.5">
                        <Scissors className="w-3 h-3 text-indigo-600" />
                        <Wrench className="w-3 h-3 text-indigo-600" />
                      </div>
                      <span>Alter & Repair</span>
                    </button>
                  </div>
                </div>

                {/* Kondisi Fisik Barang */}
                <div>
                  <div className="flex items-center justify-between mb-1 flex-wrap gap-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Kondisi Fisik Barang:
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {conditionPresets.slice(0, 4).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleUpdateItem(idx, { kondisi: c })}
                          className="text-[9px] bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={item.kondisi || ''}
                    onChange={(e) => handleUpdateItem(idx, { kondisi: e.target.value })}
                    className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs shadow-2xs"
                  />
                </div>

                {/* Instruksi Alteration */}
                {(item.layanan_type === 'alteration' || item.layanan_type === 'both') && (
                  <div className="p-3 bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <label className="font-bold text-rose-950 dark:text-rose-200 text-xs flex items-center gap-1">
                        <Scissors className="w-3.5 h-3.5 text-rose-600" />
                        <span>Instruksi Alteration #{idx + 1} *</span>
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {alterationPresets.slice(0, 3).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handleUpdateItem(idx, { alteration_detail: p })}
                            className="text-[9px] bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded border border-rose-200 hover:bg-rose-100 cursor-pointer"
                          >
                            + {p.split(' ')[0]} {p.split(' ')[1]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={item.alteration_detail || ''}
                      onChange={(e) => handleUpdateItem(idx, { alteration_detail: e.target.value })}
                      placeholder="Misal: Potong keliman 4cm, kecilkan lingkar pinggang 2cm..."
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 rounded-lg text-slate-900 dark:text-white text-xs resize-none shadow-2xs"
                    />
                  </div>
                )}

                {/* Instruksi Repair */}
                {(item.layanan_type === 'repair' || item.layanan_type === 'both') && (
                  <div className="p-3 bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <label className="font-bold text-amber-950 dark:text-amber-200 text-xs flex items-center gap-1">
                        <Wrench className="w-3.5 h-3.5 text-amber-600" />
                        <span>Instruksi Repair #{idx + 1} *</span>
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {repairPresets.slice(0, 3).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handleUpdateItem(idx, { repair_detail: p })}
                            className="text-[9px] bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded border border-amber-200 hover:bg-amber-100 cursor-pointer"
                          >
                            + {p.split(' ')[0]} {p.split(' ')[1]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={item.repair_detail || ''}
                      onChange={(e) => handleUpdateItem(idx, { repair_detail: e.target.value })}
                      placeholder="Misal: Ganti resleting belakang YKK warna senada, jahit sobekan lengan..."
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 rounded-lg text-slate-900 dark:text-white text-xs resize-none shadow-2xs"
                    />
                  </div>
                )}

                {/* Foto Dokumentasi Produk (Kamera / Galeri HP) */}
                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-rose-500" />
                      <span>
                        Dokumentasi Foto Pakaian #{idx + 1} {formSource === 'store' ? '(Opsional / Rekomendasi Store):' : '(Opsional):'}
                      </span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-medium">Tersimpan ke Google Drive</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Tombol Kamera */}
                    <button
                      type="button"
                      onClick={() => setCameraModalItemIndex(idx)}
                      className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 rounded-xl border border-rose-200 dark:border-rose-800 flex items-center gap-1.5 cursor-pointer font-bold text-xs transition-colors shadow-2xs"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Ambil Foto (Kamera)</span>
                    </button>

                    {/* Tombol Galeri / File */}
                    <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer font-bold text-xs transition-colors shadow-2xs">
                      <Upload className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Pilih dari Galeri / File</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => handleItemGalleryUpload(idx, e.target.files)}
                        className="hidden"
                      />
                    </label>

                    {item.isUploadingFoto && (
                      <span className="text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1 animate-pulse">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengunggah ke GDrive...</span>
                      </span>
                    )}
                  </div>

                  {/* Thumbnail List */}
                  {item.foto_urls && item.foto_urls.length > 0 && (
                    <div className="flex items-center gap-2 mt-2 overflow-x-auto pb-1">
                      {item.foto_urls.map((fUrl, fIdx) => (
                        <div key={fIdx} className="relative group shrink-0">
                          <img
                            src={fUrl}
                            alt={`Foto Pakaian ${idx + 1}`}
                            onClick={() => setPreviewPhotoUrl(fUrl)}
                            className="w-14 h-14 object-cover rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-90 transition-opacity shadow-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveItemPhoto(idx, fIdx)}
                            className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 cursor-pointer shadow-xs hover:bg-red-600 transition-colors"
                            title="Hapus foto"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Add Item Button */}
          <button
            type="button"
            onClick={handleAddItem}
            className="w-full py-2.5 border-2 border-dashed border-rose-300 dark:border-rose-800 hover:border-rose-500 rounded-2xl text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center justify-center gap-2 hover:bg-rose-50/40 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Tambah Pakaian Lainnya ke Tiket Ini</span>
          </button>
        </div>

        {/* ==================================================== */}
        {/* BAGIAN 3: TARGET WAKTU, CATATAN & FOTO DOKUMENTASI */}
        {/* ==================================================== */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                3. Target Waktu & Dokumentasi Foto
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Estimasi penyelesaian & foto panduan
            </span>
          </div>

          {/* Target Selesai (FIX 14 HARI) */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 text-xs flex items-center gap-1.5">
              <span>Target Tanggal Selesai Warehouse:</span>
              <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-100 dark:bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800">
                🔒 Fix 14 Hari
              </span>
            </label>
            <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
              <input
                type="date"
                readOnly
                disabled
                value={formPerkiraanSelesai || getDefaultTargetDate()}
                className="w-full sm:w-auto px-3.5 py-2 bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 font-mono text-xs font-bold cursor-not-allowed select-none shadow-xs"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Target waktu pengerjaan sudah <b>fix 14 hari kerja</b> dihitung otomatis sejak tanggal submit formulir.
              </span>
            </div>
          </div>

          {/* Foto Lampiran */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 text-xs">
              Dokumentasi Foto Fisik / Bagian yang Perlu Dikerjakan:
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-300 text-xs">
                <Camera className="w-4 h-4 text-rose-500" />
                <span>Upload / Ambil Foto</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              {isUploadingPhoto && <span className="text-slate-400 text-xs animate-pulse">Memproses foto...</span>}
            </div>

            {formFotoUrls.length > 0 && (
              <div className="flex items-center gap-2 mt-2.5 overflow-x-auto pb-1">
                {formFotoUrls.map((fUrl, fIdx) => (
                  <div key={fIdx} className="relative group shrink-0">
                    <img
                      src={fUrl}
                      alt=""
                      onClick={() => setPreviewPhotoUrl(fUrl)}
                      className="w-14 h-14 object-cover rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-90"
                    />
                    <button
                      type="button"
                      onClick={() => setFormFotoUrls((prev) => prev.filter((_, i) => i !== fIdx))}
                      className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 cursor-pointer shadow-xs"
                      title="Hapus foto"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ==================================================== */}
        {/* ACTION BAR: RESET & SUBMIT BUTTON */}
        {/* ==================================================== */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleResetForm}
              className="px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer w-full sm:w-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Form</span>
            </button>

            {onGoToRekap && (
              <button
                type="button"
                onClick={onGoToRekap}
                className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer w-full sm:w-auto border border-slate-200 dark:border-slate-700"
              >
                <History className="w-3.5 h-3.5" />
                <span>Lihat Rekap Pesanan</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto px-6 py-2.5 text-xs sm:text-sm font-bold bg-rose-500 hover:bg-rose-600 text-white rounded-xl shadow-md shadow-rose-500/20 hover:shadow-rose-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-98"
          >
            <Save className={`w-4 h-4 ${isSubmitting ? 'animate-spin' : ''}`} />
            <span>{isSubmitting ? 'Mendaftarkan Tiket...' : 'Simpan & Daftarkan Request Alteration & Repair'}</span>
          </button>
        </div>
      </form>

      {/* ==================================================== */}
      {/* MODAL: CETAK WORK ORDER SPK GUDANG */}
      {/* ==================================================== */}
      {spkModalOrder && (
        <AlterationRepairReceiptModal
          order={spkModalOrder}
          onClose={() => setSpkModalOrder(null)}
          onShowToast={onShowToast}
        />
      )}

      {/* ==================================================== */}
      {/* MODAL: CETAK SURAT JALAN STRUK (RANGKAP 2) */}
      {/* ==================================================== */}
      {sjStrukModalOrder && (
        <SuratJalanAlterReceiptModal
          order={sjStrukModalOrder}
          onClose={() => setSjStrukModalOrder(null)}
          onShowToast={onShowToast}
        />
      )}

      {/* ==================================================== */}
      {/* MODAL: AKSI 2-ARAH (KIRIM STORE / TERIMA GUDANG) */}
      {/* ==================================================== */}
      {actionModalData && (
        <AlterationActionModal
          order={actionModalData.order}
          actionType={actionModalData.actionType}
          session={session}
          onClose={() => setActionModalData(null)}
          onSuccess={() => {
            if (onOrdersUpdated) onOrdersUpdated();
            else fetchOrdersDirectly();
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* ==================================================== */}
      {/* MODAL: STATUS SUBMIT & RINCIAN PENDAFTARAN */}
      {/* ==================================================== */}
      {submittedSummaryOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-emerald-300 dark:border-emerald-800 shadow-2xl max-w-lg w-full overflow-hidden my-auto">
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/20 rounded-xl">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">Tiket Berhasil Didaftarkan!</h3>
                  <p className="text-[11px] text-emerald-100">Tiket Alteration & Repair siap diproses</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedSummaryOrder(null)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Rincian Submit Content */}
            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-500">No. Registrasi Tiket:</span>
                  <span className="font-mono font-black text-rose-600 dark:text-rose-400">{submittedSummaryOrder.no_pesanan}</span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-500">No. ID Form Alter:</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded">
                    {submittedSummaryOrder.alteration_repair_data?.id_form_alter || submittedSummaryOrder.no_pesanan}
                  </span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-500">Sumber Fisik:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {submittedSummaryOrder.alteration_repair_data?.sumber_barang === 'warehouse' ? '🏢 Stok Warehouse (Customer Alter)' : `🏬 Fisik dari Store (${submittedSummaryOrder.nama_pengirim})`}
                  </span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-500">Layanan:</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400 uppercase">
                    {submittedSummaryOrder.alteration_repair_data?.layanan_type || 'Alteration'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-500">PIC SA / Store:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {submittedSummaryOrder.pic_store || submittedSummaryOrder.alteration_repair_data?.pic_pemohon} ({submittedSummaryOrder.no_telp_store || '-'})
                  </span>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Daftar Pakaian ({submittedSummaryOrder.items?.length || 1} Item):
                </div>
                {(submittedSummaryOrder.items || []).map((it, i) => (
                  <div key={i} className="p-2 bg-slate-100/70 dark:bg-slate-800/50 rounded-lg text-xs space-y-1 border border-slate-200 dark:border-slate-700/60">
                    <div className="font-bold text-slate-800 dark:text-slate-200 flex justify-between">
                      <span>#{i + 1} {it.nama_produk}</span>
                      <span className="text-rose-600 dark:text-rose-400 font-mono font-bold">{it.qty || 1} pcs</span>
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] text-slate-600 dark:text-slate-400 font-mono">
                      <span>SKU: <strong>{it.sku || '-'}</strong></span>
                      <span>• Size: <strong>{it.size || '-'}</strong></span>
                      {it.layanan_type && <span>• <span className="uppercase text-rose-600 dark:text-rose-400 font-bold">{it.layanan_type}</span></span>}
                    </div>
                    {(it.alteration_detail || it.repair_detail) && (
                      <div className="text-[10px] text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
                        {it.alteration_detail && <div>✂️ <strong>Alter:</strong> {it.alteration_detail}</div>}
                        {it.repair_detail && <div>🔧 <strong>Repair:</strong> {it.repair_detail}</div>}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                {/* Salin / Kirim Template WhatsApp */}
                <button
                  type="button"
                  onClick={() => {
                    const ord = submittedSummaryOrder;
                    const ar = ord.alteration_repair_data || ({} as any);
                    const phone = (ar.pic_store_phone || ord.no_telp_store || '').replace(/\D/g, '');
                    const cleanPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone.startsWith('62') ? phone : '62' + phone;

                    const itemsText = (ord.items || []).map((it, i) =>
                      `  ${i + 1}. *${it.nama_produk}* (SKU: ${it.sku || '-'}, Size: ${it.size || '-'}, Qty: ${it.qty || 1} pcs)
     - Layanan: ${it.layanan_type?.toUpperCase() || '-'}
     ${it.alteration_detail ? `- Alter: ${it.alteration_detail}\n     ` : ''}${it.repair_detail ? `- Repair: ${it.repair_detail}` : ''}`
                    ).join('\n');

                    const text = `*RINCIAN PENDAFTARAN ALTERATION & REPAIR* ✨
───────────────────────────
🔖 *No. ID Form Alter:* *${ar.id_form_alter || ord.no_pesanan}*
📋 *No. Tiket Sistem:* ${ord.no_pesanan}
🏬 *Sumber Fisik:* ${ar.sumber_barang === 'warehouse' ? 'Stok Warehouse (Customer Order)' : `Store (${ar.nama_asal || ord.nama_pengirim})`}
👤 *PIC Store / SA:* ${ord.pic_store || ar.pic_pemohon || '-'} (${ar.pic_store_phone || '-'})
${ar.pic_store_email ? `📧 *Email PIC:* ${ar.pic_store_email}\n` : ''}📦 *Daftar Produk (${ord.items?.length || 1} item):*
${itemsText || `  - ${ord.items?.[0]?.nama_produk || (ord as any).nama_produk || '-'} (Qty: ${ord.items?.[0]?.qty || (ord as any).qty || 1} pcs)`}
📍 *Tujuan Kirim:* ${ar.tujuan_pengembalian === 'customer' ? `Customer (${ar.nama_penerima_kembali}) - ${ar.alamat_penerima_kembali}` : `Store (${ar.nama_asal || ord.nama_pengirim})`}
───────────────────────────
Status submit telah berhasil dicatat di sistem WMS Chocochips. Terima kasih! 🙏✨`;

                    navigator.clipboard.writeText(text).then(() => {
                      onShowToast('Template WhatsApp disalin ke clipboard!', 'success');
                    }).catch(() => {
                      onShowToast('Gagal menyalin ke clipboard', 'error');
                    });
                  }}
                  className="w-full py-2 px-3 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>📱 Salin Rincian Tiket untuk WhatsApp</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  {submittedSummaryOrder.alteration_repair_data?.sumber_barang === 'store' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSjStrukModalOrder(submittedSummaryOrder);
                        setSubmittedSummaryOrder(null);
                      }}
                      className="py-2 px-3 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak SJ Rangkap 2</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSpkModalOrder(submittedSummaryOrder);
                        setSubmittedSummaryOrder(null);
                      }}
                      className="py-2 px-3 text-xs font-bold text-purple-900 bg-purple-100 hover:bg-purple-200 border border-purple-300 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Cetak SPK Gudang</span>
                    </button>
                  )}

                  {onGoToRekap ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedSummaryOrder(null);
                        onGoToRekap();
                      }}
                      className="py-2 px-3 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Ke Rekap Pesanan</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSubmittedSummaryOrder(null)}
                      className="py-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Input Tiket Baru</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kamera Alterasi Store */}
      <AlterationCameraModal
        isOpen={cameraModalItemIndex !== null}
        onClose={() => setCameraModalItemIndex(null)}
        itemTitle={
          cameraModalItemIndex !== null
            ? `Pakaian #${cameraModalItemIndex + 1}: ${formItems[cameraModalItemIndex]?.nama_produk || 'Store Item'}`
            : 'Pakaian Alterasi'
        }
        idFormAlter={formIdFormAlter}
        onPhotoUploaded={handleAddItemCameraPhoto}
      />

      {/* Modal Lightbox Foto Full Resolution */}
      <PhotoLightboxModal
        photoUrl={previewPhotoUrl}
        onClose={() => setPreviewPhotoUrl(null)}
        title="Dokumentasi Foto Fisik Alterasi & Repair"
      />

      {/* Modal Pusat Bantuan Store (FAQ & Tanya Jawab Alur) */}
      <StoreHelpModal
        isOpen={isStoreHelpOpen}
        onClose={() => setIsStoreHelpOpen(false)}
        session={session}
        onShowToast={onShowToast}
      />

      {/* Modal Konfirmasi Duplikat No. ID Form Alter */}
      {duplicateConfirmData && (
        <div
          className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-alter-modal-title"
        >
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="duplicate-alter-modal-title" className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    No. ID Form Alter Sudah Ada
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Ditemukan {duplicateConfirmData.matches.length} tiket aktif dengan No. ID Form Alter <span className="font-mono font-semibold">{duplicateConfirmData.finalIdFormAlter}</span> di {duplicateConfirmData.asalDisplayName}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setDuplicateConfirmData(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto px-4 sm:px-5 py-3 space-y-2">
              {duplicateConfirmData.matches.map((match) => (
                <div
                  key={match.no_pesanan || (match as any).id}
                  className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      #{match.no_pesanan || '-'}
                    </span>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {match.status || 'diterima'}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 mt-1">
                    {match.nama_tujuan || '-'} · PIC: {match.pic_store || match.submitted_by || '-'}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setDuplicateConfirmData(null);
                  if (onGoToRekap) onGoToRekap();
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Batal &amp; Cek Rekap
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  const data = duplicateConfirmData;
                  setDuplicateConfirmData(null);
                  void executeAlterSubmit(data.orderPayload, {
                    isWarehouseStock: data.isWarehouseStock,
                    regNo: data.regNo,
                    finalIdFormAlter: data.finalIdFormAlter,
                    asalDisplayName: data.asalDisplayName,
                    itemCount: data.itemCount,
                  });
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Mendaftarkan...' : 'Tetap Daftarkan Tiket'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
