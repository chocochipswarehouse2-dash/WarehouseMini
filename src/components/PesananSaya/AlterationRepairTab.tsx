import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NumberInput } from '../common/NumberInput';
import { PageInfoButton } from '../common/PageInfoButton';
import { FormSegmentedControl } from '../common/FormSegmentedControl';
import { ResponsiveSelect, type ResponsiveSelectOption } from '../common/ResponsiveSelect';
import {
  Scissors,
  Wrench,
  Calendar,
  Store,
  Tag,
  CheckCircle2,
  Printer,
  Save,
  RotateCcw,
  Camera,
  Upload,
  X,
  FileText,
  HelpCircle,
  History,
  Search,
  Plus,
  RefreshCw,
  Warehouse,
  AlertTriangle,
  Send,
  Share2,
  Trash2,
  Loader2,
  Layers,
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
  ManualShipmentItem,
} from '../../types';
import {
  parseStoredKatalogBatches,
  KATALOG_STORAGE_KEY,
} from '../katalog/katalogStorage';
import initial325bData from '../../data/initialKatalog325b.json';
import {
  submitManualShipment,
  fetchManualShipments,
  fetchOutlets,
  DEFAULT_OUTLETS,
  isStoreOrOutletName,
  resolveAssignedStoreForSession,
  getStoreContact,
  OutletItem,
} from '../../services/gasManualShipment';
import { isNonStoreChocoAccount, isSuperadmin } from '../../services/permissions';
import { notifyOrderSubmittedToChat } from '../../services/orderChatNotificationService';
import { AlterationRepairReceiptModal } from './AlterationRepairReceiptModal';
import { SuratJalanAlterReceiptModal } from './SuratJalanAlterReceiptModal';
import { AlterationActionModal, AlterationActionType } from './AlterationActionModal';
import { AlterationCameraModal } from './AlterationCameraModal';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { compressImage } from '../../utils/imageCompressor';
import { uploadImageToGdrive } from '../../services/gdriveUpload';
import { rankProductPartialMatches } from '../../utils/sortUtils';
import { lookupProductBySku } from '../../utils/productLookup';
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

const COURIER_PRESET_VALUES = [
  'JNE Regular',
  'JNE YES',
  'GOSEND',
  'Kurir Internal',
  'Drop ke Store',
];

const CUSTOM_COURIER_VALUE = '__custom__';

const isCustomCourierSelected = (val: string): boolean =>
  val === CUSTOM_COURIER_VALUE ||
  val === 'Custom / Ekspedisi Lainnya' ||
  val === '+ Ketik Jasa Kirim Lainnya (Manual)';

const CONDITION_PRESETS = [
  'Baru dengan tag',
  'Defect minor pabrik',
  'Sample photoshoot / display',
  'Keliman lepas',
  'Resleting rusak / macet',
  'Kancing hilang',
  'Jahitan sambungan robek',
];

const ALTERATION_PRESETS = [
  'Potong panjang celana/dress ... cm, kelim rapi',
  'Kecilkan pinggang ... cm',
  'Kecilkan lingkar dada ... cm',
  'Pendekkan tali bahu ... cm',
  'Potong panjang lengan ... cm',
];

const REPAIR_PRESETS = [
  'Ganti resleting baru (YKK matching color)',
  'Jahit ulang keliman bawah yang terlepas',
  'Pasang kancing pengganti cadangan',
  'Obras ulang tepi jahitan kain',
  'Jahit rapi sobekan sambungan samping',
];

const MONTH_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const formatTargetDateDisplay = (isoDate: string): string => {
  const parts = (isoDate || '').split('-');
  if (parts.length !== 3) return isoDate || '-';
  const monthIdx = parseInt(parts[1], 10) - 1;
  const dayNum = parseInt(parts[2], 10);
  if (!MONTH_SHORT_ID[monthIdx] || Number.isNaN(dayNum)) return isoDate;
  return `${String(dayNum).padStart(2, '0')} ${MONTH_SHORT_ID[monthIdx]} ${parts[0]}`;
};

const getDefaultTargetDate = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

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

const inputBaseClass =
  'w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 shadow-2xs focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors';

const textareaBaseClass =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 shadow-2xs focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-none transition-colors';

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
  const liveSearchTimers = useRef<{ [itemIdx: number]: ReturnType<typeof setTimeout> }>({});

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
  const [formPerkiraanSelesai, setFormPerkiraanSelesai] = useState<string>(() => getDefaultTargetDate());
  const [formFotoUrls, setFormFotoUrls] = useState<string[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  // Multi-Item State
  const [formItems, setFormItems] = useState<FormAlterationItemState[]>([createDefaultItem()]);

  // Autocomplete catalog search
  const [extraCatalogProducts, setExtraCatalogProducts] = useState<ProductItem[]>([]);

  // Deteksi Store & penguncian otomatis (paritas dengan ManualShipmentTab.tsx — anti-TDZ inside component)
  const userIsAdmin = isSuperadmin(session);
  const userAssignedStore = useMemo(() => {
    if (!session || userIsAdmin) return '';
    if (isNonStoreChocoAccount(session)) {
      const lowerU = String(session.username || '').toLowerCase().trim();
      const lowerR = String(session.role || '').toLowerCase().trim();
      if (lowerU.startsWith('chococs') || lowerR.includes('customer service') || lowerR === 'cs') {
        return '';
      }
    }
    return resolveAssignedStoreForSession(session, outlets);
  }, [session, outlets, userIsAdmin]);

  const isStoreLocked = !userIsAdmin && Boolean(userAssignedStore);
  const effectiveOutlet = isStoreLocked ? userAssignedStore : formOutlet;

  const outletsSelectOptions = useMemo<ResponsiveSelectOption[]>(
    () => (outlets.length > 0 ? outlets : DEFAULT_OUTLETS).map((o) => ({ value: o.nama, label: o.nama })),
    [outlets]
  );

  const courierSelectOptions = useMemo<ResponsiveSelectOption[]>(
    () => [
      ...COURIER_PRESET_VALUES.map((c) => ({ value: c, label: c })),
      {
        value: CUSTOM_COURIER_VALUE,
        label: 'Jasa Kirim Lainnya (Manual)',
        description: 'Ketik manual jika ekspedisi belum ada di daftar',
      },
    ],
    []
  );

  // Cleanup live search timers on unmount
  useEffect(() => {
    const timersRef = liveSearchTimers;
    return () => {
      Object.values(timersRef.current).forEach((t) => clearTimeout(t));
    };
  }, []);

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
      setExtraCatalogProducts(extractProductsFromBatches(loadedBatches));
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
    fetchOutlets()
      .then((res) => {
        if (res && res.length > 0) {
          setOutlets(res);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch orders if not provided from prop
  const fetchOrdersDirectly = async () => {
    try {
      const data = await fetchManualShipments();
      setInternalOrders(data);
    } catch (err) {
      console.warn('Error fetching orders for Alteration tab:', err);
    }
  };

  useEffect(() => {
    if (!propOrders) {
      fetchOrdersDirectly();
    }
  }, [propOrders]);

  const allOrders = propOrders || internalOrders;

  // Init & lock store for Store accounts; keep blank for Admin/Warehouse/CS until chosen
  const lastLockedStoreRef = useRef<string>('');
  useEffect(() => {
    if (isStoreLocked) {
      const switchedStore = lastLockedStoreRef.current !== userAssignedStore;
      if (switchedStore || formOutlet !== userAssignedStore) {
        setFormOutlet(userAssignedStore);
      }
      if (switchedStore || !formPicStorePhone) {
        const contact = getStoreContact(userAssignedStore);
        if (contact && contact.no_wa) {
          setFormPicStorePhone(contact.no_wa);
        }
      }
      lastLockedStoreRef.current = userAssignedStore;
    } else if (lastLockedStoreRef.current) {
      lastLockedStoreRef.current = '';
    }
    if (!formPerkiraanSelesai) {
      setFormPerkiraanSelesai(getDefaultTargetDate());
    }
  }, [isStoreLocked, userAssignedStore, formOutlet, formPicStorePhone, formPerkiraanSelesai]);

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
        const cleanName = `Alter_Doc_${(effectiveOutlet || 'Store').replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${i + 1}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, cleanName);

        if (res.success && res.url) {
          urls.push(res.url);
        } else {
          urls.push(compressed.dataUrl);
        }
      }
      setFormFotoUrls((prev) => [...prev, ...urls]);
      onShowToast(`${files.length} foto berhasil diunggah ke Google Drive`, 'success');
    } catch {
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
        const compressed = await compressImage(file, 1920, 0.85);
        const cleanName = `Alter_${(effectiveOutlet || 'Store').replace(/[^a-zA-Z0-9]/g, '_')}_${itemSku.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${i + 1}.jpg`;
        const res = await uploadImageToGdrive(compressed.dataUrl, cleanName);

        if (res.success && res.url) {
          uploadedUrls.push(res.url);
        } else {
          console.warn('Gagal upload 1 foto ke Google Drive, menggunakan salinan lokal:', res.error);
          uploadedUrls.push(compressed.dataUrl);
        }
      }

      const currentPhotos = formItems[index]?.foto_urls || [];
      handleUpdateItem(index, {
        foto_urls: [...currentPhotos, ...uploadedUrls],
        isUploadingFoto: false,
      });
      onShowToast(`${uploadedUrls.length} foto pakaian berhasil diunggah ke Google Drive`, 'success');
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
    onShowToast('Foto kamera berhasil diunggah ke Google Drive', 'success');
  };

  // Hapus foto spesifik pada item
  const handleRemoveItemPhoto = (itemIndex: number, photoIndex: number) => {
    const currentPhotos = formItems[itemIndex]?.foto_urls || [];
    handleUpdateItem(itemIndex, { foto_urls: currentPhotos.filter((_, i) => i !== photoIndex) });
  };

  const resetFormFields = () => {
    setFormItems([createDefaultItem()]);
    setFormIdFormAlter('');
    setFormRefNo('');
    setFormCustomerNama('');
    setFormCustomerHp('');
    setFormCustomerAlamat('');
    setFormNotesPaket('');
    setFormJasaKirimStore('Kurir Internal');
    setFormCustomJasaKirimStore('');
    setFormJasaKirimCustomer('JNE Regular');
    setFormCustomJasaKirim('');
    setFormFotoUrls([]);
    setFormPicPemohon('');
    setFormPerkiraanSelesai(getDefaultTargetDate());
    if (isStoreLocked) {
      setFormOutlet(userAssignedStore);
      const contact = getStoreContact(userAssignedStore);
      setFormPicStorePhone(contact?.no_wa || '');
    }
  };

  // Reset form
  const handleResetForm = () => {
    resetFormFields();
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
          ? `Tiket ${meta.regNo} (${meta.finalIdFormAlter}) berhasil dibuat (${meta.itemCount} produk). Masuk antrean Warehouse.`
          : `Tiket ${meta.regNo} (${meta.finalIdFormAlter}) berhasil didaftarkan (${meta.itemCount} produk). Silakan cetak Surat Jalan Struk.`,
        'success'
      );

      const actorName = newOrderPayload.pic_store || session?.name || session?.username || 'PIC Store';
      setDuplicateConfirmData(null);
      resetFormFields();

      setSubmittedSummaryOrder(newOrderPayload);

      if (onOrdersUpdated) {
        onOrdersUpdated();
      } else {
        fetchOrdersDirectly();
      }

      if (onOrderSaved) {
        onOrderSaved(newOrderPayload);
      }

      notifyOrderSubmittedToChat(newOrderPayload, {
        actorName,
      })
        .then((chatRes) => {
          if (chatRes.requesterSent || chatRes.interStoreSentCount > 0) {
            onShowToast(`Notifikasi tiket ${meta.regNo} dikirim ke Grup Live Chat WMS (${meta.asalDisplayName})`, 'info');
          }
        })
        .catch((chatErr) => console.warn('Alter chat notify error:', chatErr));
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

    if (isSubmittingRef.current || isSubmitting) return;

    const resolvedOutlet = (isStoreLocked ? userAssignedStore : formOutlet).trim();
    if (!resolvedOutlet) {
      onShowToast('Store / Cabang Pengirim wajib dipilih', 'warning');
      return;
    }

    if (!formIdFormAlter.trim()) {
      onShowToast('No. ID Form Alter wajib diisi manual oleh Store', 'warning');
      return;
    }

    if (!formPicPemohon.trim()) {
      onShowToast('Nama PIC Store / SA wajib diisi manual', 'warning');
      return;
    }

    if (isStoreOrOutletName(formPicPemohon, resolvedOutlet, outlets)) {
      onShowToast('Nama PIC Store / SA wajib diisi nama staf yang menginput, bukan nama toko', 'error');
      return;
    }

    if (!formPicStorePhone.trim()) {
      onShowToast('No. WhatsApp PIC Store wajib diisi', 'warning');
      return;
    }

    if (formTujuanPengembalian === 'store') {
      if (isCustomCourierSelected(formJasaKirimStore) && !formCustomJasaKirimStore.trim()) {
        onShowToast('Nama ekspedisi manual untuk kirim ke store wajib diisi', 'warning');
        return;
      }
      if (!formJasaKirimStore.trim()) {
        onShowToast('Jasa kirim / ekspedisi ke store wajib dipilih', 'warning');
        return;
      }
    } else {
      if (!formCustomerNama.trim() || !formCustomerHp.trim() || !formCustomerAlamat.trim()) {
        onShowToast('Nama, No. WhatsApp, dan Alamat Customer wajib dilengkapi', 'warning');
        return;
      }
      if (isCustomCourierSelected(formJasaKirimCustomer) && !formCustomJasaKirim.trim()) {
        onShowToast('Nama ekspedisi manual untuk kirim ke customer wajib diisi', 'warning');
        return;
      }
      if (!formJasaKirimCustomer.trim()) {
        onShowToast('Jasa kirim / ekspedisi ke customer wajib dipilih', 'warning');
        return;
      }
    }

    if (!formItems || formItems.length === 0) {
      onShowToast('Minimal 1 produk pakaian wajib didaftarkan', 'warning');
      return;
    }

    for (let i = 0; i < formItems.length; i++) {
      const it = formItems[i];
      if (!it.nama_produk.trim()) {
        onShowToast(`Produk #${i + 1}: Nama produk wajib diisi atau dipilih dari katalog`, 'warning');
        return;
      }
      if ((it.layanan_type === 'alteration' || it.layanan_type === 'both') && !it.alteration_detail.trim()) {
        onShowToast(`Produk #${i + 1} (${it.nama_produk}): Instruksi alteration wajib diisi`, 'warning');
        return;
      }
      if ((it.layanan_type === 'repair' || it.layanan_type === 'both') && !it.repair_detail.trim()) {
        onShowToast(`Produk #${i + 1} (${it.nama_produk}): Instruksi repair wajib diisi`, 'warning');
        return;
      }
    }

    try {
      const isWarehouseStock = formSource === 'warehouse';
      const initialStage: AlterationFlowStage = isWarehouseStock ? 'diterima_warehouse' : 'diajukan';
      const regNo = generateRegistrationNo(formSource, resolvedOutlet);
      const finalIdFormAlter = formIdFormAlter.trim();
      const asalDisplayName = resolvedOutlet;

      const effectiveCourier =
        formTujuanPengembalian === 'customer'
          ? isCustomCourierSelected(formJasaKirimCustomer)
            ? formCustomJasaKirim.trim() || 'Custom Ekspedisi'
            : formJasaKirimCustomer
          : isCustomCourierSelected(formJasaKirimStore)
          ? formCustomJasaKirimStore.trim() || 'Kurir Internal'
          : formJasaKirimStore;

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

      const hasAlter = formItems.some((it) => it.layanan_type === 'alteration' || it.layanan_type === 'both');
      const hasRepair = formItems.some((it) => it.layanan_type === 'repair' || it.layanan_type === 'both');
      const overallLayanan: AlterationLayananType = hasAlter && hasRepair ? 'both' : hasRepair ? 'repair' : 'alteration';

      const primaryProductName =
        alignedItems.length === 1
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

      const combinedKondisi = formItems
        .map((it, idx) => `${formItems.length > 1 ? `#${idx + 1}: ` : ''}${it.kondisi}`)
        .join(', ');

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
        nama_penerima_kembali: formTujuanPengembalian === 'customer' ? formCustomerNama.trim() || 'Customer' : asalDisplayName,
        no_telp_penerima_kembali: formTujuanPengembalian === 'customer' ? formCustomerHp.trim() : formPicStorePhone.trim(),
        alamat_penerima_kembali:
          formTujuanPengembalian === 'customer'
            ? formCustomerAlamat.trim()
            : `Outlet Store (${asalDisplayName})`,
        jasa_kirim_customer: formTujuanPengembalian === 'customer' ? effectiveCourier : undefined,
        notes_pengiriman_customer: formNotesPaket.trim() || undefined,
      };

      const newOrderPayload: ManualShipmentOrder = {
        no_pesanan: regNo,
        order_type: 'alteration_repair',
        nama_pengirim: asalDisplayName,
        pic_store: formPicPemohon.trim(),
        no_telp_store: formPicStorePhone.trim(),
        no_transaksi_pengirim: formRefNo ? [formRefNo.trim()] : finalIdFormAlter ? [finalIdFormAlter] : [],
        nama_tujuan: formTujuanPengembalian === 'customer' ? formCustomerNama.trim() || 'Customer' : `Store (${asalDisplayName})`,
        no_telp_tujuan: formTujuanPengembalian === 'customer' ? formCustomerHp.trim() : formPicStorePhone.trim(),
        alamat_tujuan:
          formCustomerAlamat.trim() ||
          (formTujuanPengembalian === 'customer' ? 'Alamat Pengiriman Customer' : `Outlet Store (${asalDisplayName})`),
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
      const duplicateMatches = allOrders
        .filter((ord) => {
          const st = String(ord.status || '').trim().toLowerCase();
          if (st === 'batal' || st === 'deleted') return false;
          const ordStore = String(ord.nama_pengirim || '').trim().toLowerCase();
          if (normalizedStore && ordStore && normalizedStore !== ordStore) return false;
          const arFormId = String(ord.alteration_repair_data?.id_form_alter || '').trim().toUpperCase();
          const itemMatch =
            Array.isArray(ord.items) &&
            ord.items.some((it) => String(it.id_form_alter || '').trim().toUpperCase() === normalizedAlterId);
          return (!!arFormId && arFormId === normalizedAlterId) || itemMatch;
        })
        .slice(0, 5);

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

  const activeCourierValue = formTujuanPengembalian === 'customer' ? formJasaKirimCustomer : formJasaKirimStore;
  const isCustomCourierActive = isCustomCourierSelected(activeCourierValue);
  const customCourierInputValue = formTujuanPengembalian === 'customer' ? formCustomJasaKirim : formCustomJasaKirimStore;
  const isPicInvalidStoreName = Boolean(
    formPicPemohon.trim() && isStoreOrOutletName(formPicPemohon, effectiveOutlet, outlets)
  );

  const handleCourierSelectChange = (val: string) => {
    if (formTujuanPengembalian === 'customer') {
      setFormJasaKirimCustomer(val);
    } else {
      setFormJasaKirimStore(val);
    }
  };

  const handleCustomCourierInputChange = (val: string) => {
    if (formTujuanPengembalian === 'customer') {
      setFormCustomJasaKirim(val);
    } else {
      setFormCustomJasaKirimStore(val);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xs border border-slate-200/90 dark:border-slate-800 overflow-hidden transition-colors">
      <div className="p-4 sm:p-6">
        {/* Header Form (1 Baris Bersih, Tanpa Duplikasi Chrome Tab Bar Atas) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-3.5 mb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Scissors className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                Form Alteration &amp; Repair
              </h2>
              <PageInfoButton title="Form Alteration & Repair">
                <p>Pendaftaran tiket alterasi atau perbaikan pakaian dari fisik Store maupun stok Gudang.</p>
              </PageInfoButton>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {effectiveOutlet && (
              <span className="inline-flex sm:hidden items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                <Store className="w-3 h-3 shrink-0" />
                <span>{effectiveOutlet}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
              <Calendar className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Target +14 Hari</span>
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmitNewRequest} className="space-y-6">
          {/* Top Row: Sumber Fisik Barang, No. ID Form Alter, Target Selesai */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-start p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
            {/* Kolom 1: Sumber Fisik Barang */}
            <div className="md:col-span-2 lg:col-span-5 min-w-0">
              <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  Sumber Fisik Barang <span className="text-red-500">*</span>
                </span>
              </div>
              <FormSegmentedControl<AlterationSourceType>
                ariaLabel="Sumber Fisik Barang"
                size="md"
                fullWidth
                value={formSource}
                onChange={(nextSource) => {
                  setFormSource(nextSource);
                  if (nextSource === 'store' && formIdFormAlter.startsWith('ALT-WH-')) {
                    setFormIdFormAlter('');
                  }
                }}
                options={[
                  { id: 'store', label: 'Fisik dari Store', shortLabel: 'Fisik Store', icon: Store },
                  { id: 'warehouse', label: 'Stok Gudang', shortLabel: 'Stok Gudang', icon: Warehouse },
                ]}
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
                {formSource === 'store'
                  ? 'Barang fisik dikirim dari cabang toko ke Gudang untuk dikerjakan.'
                  : 'Stok Gudang otomatis masuk Tugas Picking saat Admin mencetak Picking A4.'}
              </p>
            </div>

            {/* Kolom 2: No. ID Form Alter */}
            <div className="lg:col-span-4 min-w-0">
              <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  No. ID Form Alter <span className="text-red-500">*</span>
                </label>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Wajib manual
                </span>
              </div>
              <input
                type="text"
                value={formIdFormAlter}
                onChange={(e) => setFormIdFormAlter(e.target.value)}
                placeholder="Contoh: ALT/CP/2026/001"
                className={`${inputBaseClass} font-mono font-semibold`}
              />
            </div>

            {/* Kolom 3: Target Selesai (Read-Only Otomatis) */}
            <div className="lg:col-span-3 min-w-0">
              <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  Target Selesai
                </span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                  Otomatis +14 hr
                </span>
              </div>
              <div
                className="h-10 px-3 rounded-lg border border-dashed border-slate-300/90 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/60 flex items-center justify-between gap-2"
                title={`Estimasi selesai otomatis 14 hari kerja (${formPerkiraanSelesai})`}
              >
                <span className="font-mono font-semibold text-xs sm:text-sm text-slate-700 dark:text-slate-200 truncate">
                  {formatTargetDateDisplay(formPerkiraanSelesai || getDefaultTargetDate())}
                </span>
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>
            </div>
          </div>

          {/* Section 1: Data Pengirim & Pengiriman Balik */}
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-700/80 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Data Pengirim &amp; Pengiriman Balik</span>
              </h3>
            </div>

            {/* Baris 1: Store, PIC, No. WA */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-start">
              <div className="min-w-0">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Store / Cabang Pengirim <span className="text-red-500">*</span>
                  </span>
                  {isStoreLocked && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                      Terkunci
                    </span>
                  )}
                </div>
                <ResponsiveSelect
                  options={outletsSelectOptions}
                  value={effectiveOutlet}
                  disabled={isStoreLocked}
                  onChange={(newStore) => {
                    setFormOutlet(newStore);
                    const storeContact = getStoreContact(newStore);
                    if (storeContact && storeContact.no_wa) {
                      setFormPicStorePhone(storeContact.no_wa);
                    }
                  }}
                  ariaLabel="Store / Cabang Pengirim"
                  title="Pilih Store / Cabang Pengirim"
                  placeholder="Pilih store pengirim"
                  size="md"
                  className={`w-full !rounded-lg text-xs sm:text-sm ${
                    isStoreLocked ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400' : ''
                  }`}
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  {isStoreLocked
                    ? 'Terkunci otomatis sesuai akun Store'
                    : 'Pilih cabang toko pengirim'}
                </p>
              </div>

              <div className="min-w-0">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Nama PIC Store / SA <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0 whitespace-nowrap">
                    Wajib manual
                  </span>
                </div>
                <input
                  type="text"
                  value={formPicPemohon}
                  onChange={(e) => setFormPicPemohon(e.target.value)}
                  placeholder="Nama staf yang menginput"
                  className={`${inputBaseClass} font-medium ${
                    isPicInvalidStoreName ? 'border-red-500 dark:border-red-500 focus:border-red-500 focus:ring-red-500' : ''
                  }`}
                />
                {isPicInvalidStoreName ? (
                  <p className="text-[10px] text-red-600 dark:text-red-400 font-semibold mt-1">
                    Jangan diisi nama toko — ketik nama staf yang menginput.
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                    Nama staf penanggung jawab tiket
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    No. WhatsApp PIC Store <span className="text-red-500">*</span>
                  </label>
                </div>
                <input
                  type="tel"
                  value={formPicStorePhone}
                  onChange={(e) => setFormPicStorePhone(e.target.value)}
                  placeholder="08..."
                  className={`${inputBaseClass} font-mono font-semibold`}
                />
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  Kontak aktif untuk koordinasi pengerjaan
                </p>
              </div>
            </div>

            {/* Baris 2: No. Referensi & Email */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start mt-3.5">
              <div className="min-w-0">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    No. Referensi / Kasir DealPOS (Opsional)
                  </label>
                </div>
                <input
                  type="text"
                  value={formRefNo}
                  onChange={(e) => setFormRefNo(e.target.value)}
                  placeholder={formSource === 'store' ? 'No. struk DealPOS atau invoice (opsional)' : 'No. PO atau invoice (opsional)'}
                  className={`${inputBaseClass} font-mono`}
                />
              </div>

              <div className="min-w-0">
                <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Email PIC Store (Opsional)
                  </label>
                </div>
                <input
                  type="email"
                  value={formPicStoreEmail}
                  onChange={(e) => setFormPicStoreEmail(e.target.value)}
                  placeholder="store@chocochips.co.id (opsional)"
                  className={inputBaseClass}
                />
              </div>
            </div>

            {/* Sub-bagian: Pengiriman Setelah Selesai */}
            <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-start">
                <div className="md:col-span-2 lg:col-span-5 min-w-0">
                  <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                      Tujuan Pengiriman Setelah Selesai <span className="text-red-500">*</span>
                    </span>
                  </div>
                  <FormSegmentedControl<'store' | 'customer'>
                    ariaLabel="Tujuan Pengiriman Setelah Selesai"
                    size="md"
                    fullWidth
                    value={formTujuanPengembalian}
                    onChange={(nextTarget) => setFormTujuanPengembalian(nextTarget)}
                    options={[
                      { id: 'store', label: 'Kembali ke Store Asal', shortLabel: 'Ke Store', icon: Store },
                      { id: 'customer', label: 'Langsung ke Customer', shortLabel: 'Ke Customer', icon: Send },
                    ]}
                  />
                </div>

                <div className="lg:col-span-4 min-w-0">
                  <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                      Jasa Kirim / Ekspedisi <span className="text-red-500">*</span>
                    </span>
                  </div>
                  <div className="space-y-2">
                    <ResponsiveSelect
                      options={courierSelectOptions}
                      value={isCustomCourierActive ? CUSTOM_COURIER_VALUE : activeCourierValue}
                      onChange={handleCourierSelectChange}
                      ariaLabel="Pilih Jasa Kirim / Ekspedisi"
                      title="Pilih Jasa Kirim / Ekspedisi"
                      placeholder="Pilih jasa kirim / ekspedisi"
                      size="md"
                      className="w-full !rounded-lg text-xs sm:text-sm"
                    />
                    {isCustomCourierActive && (
                      <input
                        type="text"
                        value={customCourierInputValue}
                        onChange={(e) => handleCustomCourierInputChange(e.target.value)}
                        placeholder="Ketik nama ekspedisi manual..."
                        className="w-full h-9 rounded-lg border border-indigo-300 dark:border-indigo-700 shadow-2xs focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-xs px-3 bg-indigo-50/40 dark:bg-indigo-950/40 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
                        autoFocus
                      />
                    )}
                  </div>
                </div>

                <div className="lg:col-span-3 min-w-0">
                  <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                      Catatan Pengiriman (Opsional)
                    </label>
                  </div>
                  <input
                    type="text"
                    value={formNotesPaket}
                    onChange={(e) => setFormNotesPaket(e.target.value)}
                    placeholder={
                      formTujuanPengembalian === 'store'
                        ? 'Instruksi kirim balik ke toko'
                        : 'Patokan lokasi / instruksi kurir'
                    }
                    className={inputBaseClass}
                  />
                </div>
              </div>

              {formTujuanPengembalian === 'store' ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Default <span className="font-semibold text-slate-700 dark:text-slate-300">Kurir Internal</span> untuk Jabodetabek; cabang luar kota dapat memilih <span className="font-semibold text-slate-700 dark:text-slate-300">JNE Regular</span> atau ekspedisi lain.
                </p>
              ) : (
                <div className="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>Alamat Pengiriman Langsung ke Customer</span>
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 shrink-0">
                      Wajib lengkap
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
                    <div className="min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Nama Penerima Customer <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        value={formCustomerNama}
                        onChange={(e) => setFormCustomerNama(e.target.value)}
                        placeholder="Nama lengkap customer"
                        className={inputBaseClass}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          No. WhatsApp Customer <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <input
                        type="tel"
                        value={formCustomerHp}
                        onChange={(e) => setFormCustomerHp(e.target.value)}
                        placeholder="08..."
                        className={`${inputBaseClass} font-mono font-semibold`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Alamat Lengkap Customer <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      rows={2}
                      value={formCustomerAlamat}
                      onChange={(e) => setFormCustomerAlamat(e.target.value)}
                      placeholder="Jalan, No. Rumah, Kelurahan, Kecamatan, Kota/Kabupaten, Kode Pos"
                      className={textareaBaseClass}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Daftar Pakaian / Produk */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/80 pb-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Daftar Pakaian / Produk</span>
              </h3>

              <div className="flex items-center gap-2 flex-wrap">
                {onRefreshCatalog && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (isSyncingCatalog) return;
                      setIsSyncingCatalog(true);
                      try {
                        await onRefreshCatalog();
                        onShowToast('Katalog produk berhasil disinkronkan', 'success');
                      } catch {
                        onShowToast('Gagal menyinkronkan katalog', 'error');
                      } finally {
                        setIsSyncingCatalog(false);
                      }
                    }}
                    disabled={isSyncingCatalog}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer disabled:opacity-50"
                    title="Muat ulang katalog produk terbaru dari database"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncingCatalog ? 'animate-spin' : ''}`} />
                    <span>{isSyncingCatalog ? 'Menyinkronkan...' : `${allCatalogProducts.length} Produk`}</span>
                  </button>
                )}
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {formItems.length} item
                </span>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 text-slate-700 dark:text-slate-200 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Produk</span>
                </button>
              </div>
            </div>

            <div className="space-y-3.5">
              {formItems.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-3.5"
                >
                  {/* Item Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-700/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-bold font-mono shrink-0">
                        #{idx + 1}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.nama_produk || `Pakaian #${idx + 1}`}
                      </span>
                      {item.sku && (
                        <span className="hidden sm:inline-block text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-700/70 px-1.5 py-0.5 rounded shrink-0">
                          {item.sku}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <FormSegmentedControl<'catalog' | 'manual'>
                        ariaLabel={`Sumber Identifikasi Produk #${idx + 1}`}
                        size="sm"
                        fullWidth={false}
                        value={item.isManualProduct ? 'manual' : 'catalog'}
                        onChange={(mode) => {
                          if (mode === 'catalog') {
                            handleUpdateItem(idx, { isManualProduct: false });
                          } else {
                            handleUpdateItem(idx, {
                              isManualProduct: true,
                              sku: item.sku || 'PRODUK-LAMA',
                              nama_produk: item.nama_produk || '',
                              showDropdown: false,
                            });
                          }
                        }}
                        options={[
                          { id: 'catalog', label: 'Cari Katalog', shortLabel: 'Katalog', icon: Search },
                          { id: 'manual', label: 'Seri Lama', shortLabel: 'Seri Lama', icon: HelpCircle },
                        ]}
                      />

                      {formItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="h-9 px-2.5 rounded-lg border border-transparent hover:border-rose-200 dark:hover:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="Hapus item ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Hapus</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Pencarian Katalog atau Keterangan Produk Seri Lama */}
                  {item.isManualProduct ? (
                    <div className="rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 leading-snug">
                      Untuk koleksi lama di luar katalog: isi deskripsi ciri fisik pakaian (warna, motif, perkiraan tahun), ukuran, dan lampirkan foto agar tim penjahit mudah mengenalinya.
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={item.catalogSearch}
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
                          placeholder="Cari SKU atau nama produk..."
                          className={`${inputBaseClass} pl-8 pr-8`}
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
                            aria-label="Hapus pencarian"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-md cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {item.showDropdown &&
                        (() => {
                          const localMatches = getCatalogMatchesForItem(item.catalogSearch);
                          const liveMatches = liveAlterResults[idx] || [];
                          const isSearching = isSearchingAlterLive[idx] || false;
                          const displayMatches =
                            localMatches.length > 0 ? localMatches.slice(0, 25) : liveMatches.slice(0, 25);

                          return (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg rounded-xl z-40 max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                              <div className="sticky top-0 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex justify-between items-center border-b border-slate-200 dark:border-slate-700 z-10">
                                <div className="flex items-center gap-1.5">
                                  <span>Hasil Produk ({displayMatches.length})</span>
                                  {isSearching && (
                                    <Loader2 className="w-3 h-3 animate-spin text-indigo-500" />
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItem(idx, { showDropdown: false })}
                                  className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-semibold cursor-pointer"
                                >
                                  Tutup
                                </button>
                              </div>

                              {displayMatches.map((p, pIdx) => (
                                <button
                                  type="button"
                                  key={`${p.k || (p as any).sku}_${p.size || p.s || ''}_${pIdx}`}
                                  onClick={() => handleSelectItemCatalog(idx, p)}
                                  className="w-full text-left p-2.5 hover:bg-indigo-50/70 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="font-semibold text-slate-800 dark:text-white text-xs truncate">
                                      {p.n || p.p || (p as any).nama_produk || (p as any).deskripsi || 'Produk Pakaian'}
                                    </div>
                                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                                      <span className="font-mono text-indigo-600 dark:text-indigo-400 font-semibold">
                                        {p.k || (p as any).sku}
                                      </span>
                                      {(p.size || p.s) && p.size !== '-' && p.s !== '-' && (
                                        <span>Size {String(p.size || p.s)}</span>
                                      )}
                                      {(p.category || (p as any).kategori) && (
                                        <span>{String(p.category || (p as any).kategori)}</span>
                                      )}
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 px-2 py-0.5 rounded-md shrink-0">
                                    Pilih
                                  </span>
                                </button>
                              ))}

                              {isSearching && displayMatches.length === 0 && (
                                <div className="p-4 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                                  <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                                  <span>Mencari di database produk...</span>
                                </div>
                              )}

                              {!isSearching && displayMatches.length === 0 && (
                                <div className="p-3 text-center text-slate-500 dark:text-slate-400 text-xs">
                                  Produk &ldquo;{item.catalogSearch}&rdquo; tidak ditemukan. Pilih tab{' '}
                                  <strong className="font-semibold text-slate-700 dark:text-slate-200">
                                    Seri Lama
                                  </strong>{' '}
                                  di atas untuk mengisi deskripsi manual.
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </div>
                  )}

                  {/* Grid Produk: Nama, SKU, Size, Qty */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    <div className="sm:col-span-5 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Nama Produk <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        value={item.nama_produk}
                        onChange={(e) => handleUpdateItem(idx, { nama_produk: e.target.value })}
                        placeholder="Misal: Sarah Linen Dress"
                        className={inputBaseClass}
                      />
                    </div>
                    <div className="sm:col-span-3 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          SKU / Kode
                        </label>
                      </div>
                      <input
                        type="text"
                        value={item.sku}
                        onChange={(e) => handleUpdateItem(idx, { sku: e.target.value })}
                        placeholder="SKU produk"
                        className={`${inputBaseClass} font-mono font-semibold`}
                      />
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Size
                        </label>
                      </div>
                      <input
                        type="text"
                        value={item.size}
                        onChange={(e) => handleUpdateItem(idx, { size: e.target.value })}
                        placeholder="S/M/L"
                        className={`${inputBaseClass} text-center font-semibold`}
                      />
                    </div>
                    <div className="sm:col-span-2 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Qty <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <NumberInput
                        min={1}
                        value={item.qty ?? 1}
                        selectOnFocus
                        onValueChange={(val) => handleUpdateItem(idx, { qty: Math.max(1, val) })}
                        className={`${inputBaseClass} text-center font-bold`}
                      />
                    </div>
                  </div>

                  {/* Grid Jenis Layanan & Kondisi Fisik */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    <div className="md:col-span-6 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Jenis Layanan <span className="text-red-500">*</span>
                        </span>
                      </div>
                      <FormSegmentedControl<AlterationLayananType>
                        ariaLabel={`Jenis Layanan Pakaian #${idx + 1}`}
                        size="md"
                        fullWidth
                        value={item.layanan_type}
                        onChange={(nextType) => handleUpdateItem(idx, { layanan_type: nextType })}
                        options={[
                          { id: 'alteration', label: 'Alteration', shortLabel: 'Alter', icon: Scissors },
                          { id: 'repair', label: 'Repair', shortLabel: 'Repair', icon: Wrench },
                          { id: 'both', label: 'Keduanya', shortLabel: 'Keduanya', icon: Layers },
                        ]}
                      />
                    </div>

                    <div className="md:col-span-6 min-w-0">
                      <div className="h-5 mb-1.5 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          Kondisi Fisik Barang
                        </label>
                      </div>
                      <input
                        type="text"
                        value={item.kondisi}
                        onChange={(e) => handleUpdateItem(idx, { kondisi: e.target.value })}
                        placeholder="Misal: Kondisi baik & bersih"
                        className={inputBaseClass}
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {CONDITION_PRESETS.slice(0, 4).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => handleUpdateItem(idx, { kondisi: c })}
                            className="text-[10px] font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Instruksi Pengerjaan (Alteration / Repair) */}
                  <div
                    className={
                      item.layanan_type === 'both'
                        ? 'grid grid-cols-1 md:grid-cols-2 gap-3 items-start'
                        : 'space-y-3'
                    }
                  >
                    {(item.layanan_type === 'alteration' || item.layanan_type === 'both') && (
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <Scissors className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>
                              Instruksi Alteration <span className="text-red-500">*</span>
                            </span>
                          </label>
                          <div className="flex flex-wrap gap-1">
                            {ALTERATION_PRESETS.slice(0, 3).map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => handleUpdateItem(idx, { alteration_detail: p })}
                                className="text-[10px] font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                              >
                                {p.split(' ')[0]} {p.split(' ')[1]}
                              </button>
                            ))}
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={item.alteration_detail}
                          onChange={(e) => handleUpdateItem(idx, { alteration_detail: e.target.value })}
                          placeholder="Misal: Potong keliman 4 cm, kecilkan lingkar pinggang 2 cm"
                          className={textareaBaseClass}
                        />
                      </div>
                    )}

                    {(item.layanan_type === 'repair' || item.layanan_type === 'both') && (
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>
                              Instruksi Repair <span className="text-red-500">*</span>
                            </span>
                          </label>
                          <div className="flex flex-wrap gap-1">
                            {REPAIR_PRESETS.slice(0, 3).map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => handleUpdateItem(idx, { repair_detail: p })}
                                className="text-[10px] font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                              >
                                {p.split(' ')[0]} {p.split(' ')[1]}
                              </button>
                            ))}
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={item.repair_detail}
                          onChange={(e) => handleUpdateItem(idx, { repair_detail: e.target.value })}
                          placeholder="Misal: Ganti resleting belakang warna senada, jahit sobekan lengan"
                          className={textareaBaseClass}
                        />
                      </div>
                    )}
                  </div>

                  {/* Dokumentasi Foto Pakaian */}
                  <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setCameraModalItemIndex(idx)}
                          className="h-9 px-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer font-semibold text-xs shadow-2xs transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>Ambil Foto</span>
                        </button>

                        <label className="h-9 px-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer font-semibold text-xs shadow-2xs transition-colors">
                          <Upload className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          <span>Pilih Galeri</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={(e) => handleItemGalleryUpload(idx, e.target.files)}
                            className="hidden"
                          />
                        </label>

                        {item.isUploadingFoto && (
                          <span className="text-indigo-600 dark:text-indigo-400 text-xs font-medium inline-flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Mengunggah ke Google Drive...</span>
                          </span>
                        )}
                      </div>

                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        Opsional · Tersimpan ke Google Drive
                      </span>
                    </div>

                    {item.foto_urls && item.foto_urls.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {item.foto_urls.map((fUrl, fIdx) => (
                          <div key={fIdx} className="relative group shrink-0">
                            <img
                              src={fUrl}
                              alt={`Foto pakaian ${idx + 1}`}
                              onClick={() => setPreviewPhotoUrl(fUrl)}
                              className="w-14 h-14 object-cover rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-90 transition-opacity"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveItemPhoto(idx, fIdx)}
                              aria-label="Hapus foto"
                              className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-0.5 cursor-pointer shadow-xs hover:bg-rose-700 transition-colors"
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

            <button
              type="button"
              onClick={handleAddItem}
              className="mt-3 w-full py-2.5 border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-600 rounded-xl text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Pakaian Lainnya</span>
            </button>
          </div>

          {/* Section 3: Lampiran Foto Umum / Form Fisik */}
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-700/80 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Lampiran Foto Umum / Form Fisik (Opsional)</span>
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="h-9 px-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200 text-xs shadow-2xs transition-colors">
                <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Unggah Foto</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Foto formulir fisik atau catatan tambahan pengerjaan
              </span>
              {isUploadingPhoto && (
                <span className="text-indigo-600 dark:text-indigo-400 text-xs font-medium inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Mengunggah...</span>
                </span>
              )}
            </div>

            {formFotoUrls.length > 0 && (
              <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
                {formFotoUrls.map((fUrl, fIdx) => (
                  <div key={fIdx} className="relative group shrink-0">
                    <img
                      src={fUrl}
                      alt={`Lampiran ${fIdx + 1}`}
                      onClick={() => setPreviewPhotoUrl(fUrl)}
                      className="w-14 h-14 object-cover rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-90"
                    />
                    <button
                      type="button"
                      onClick={() => setFormFotoUrls((prev) => prev.filter((_, i) => i !== fIdx))}
                      aria-label="Hapus foto"
                      className="absolute -top-1 -right-1 bg-rose-600 text-white rounded-full p-0.5 cursor-pointer shadow-xs hover:bg-rose-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleResetForm}
              className="h-10 sm:h-9 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Form</span>
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="h-10 sm:h-9 px-5 text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-lg shadow-xs transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? 'Menyimpan...' : 'Simpan & Daftarkan Tiket'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Modal: Cetak Work Order SPK Gudang */}
      {spkModalOrder && (
        <AlterationRepairReceiptModal
          order={spkModalOrder}
          onClose={() => setSpkModalOrder(null)}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal: Cetak Surat Jalan Struk (Rangkap 2) */}
      {sjStrukModalOrder && (
        <SuratJalanAlterReceiptModal
          order={sjStrukModalOrder}
          onClose={() => setSjStrukModalOrder(null)}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal: Aksi 2-Arah (Kirim Store / Terima Gudang) */}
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

      {/* Modal: Status Submit & Rincian Pendaftaran */}
      {submittedSummaryOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden my-auto">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Tiket Berhasil Didaftarkan
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tiket Alteration &amp; Repair siap diproses
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedSummaryOrder(null)}
                aria-label="Tutup"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Rincian Submit */}
            <div className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">No. Registrasi Tiket</span>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {submittedSummaryOrder.no_pesanan}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">No. ID Form Alter</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 rounded">
                    {submittedSummaryOrder.alteration_repair_data?.id_form_alter || submittedSummaryOrder.no_pesanan}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Sumber Fisik</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                    {submittedSummaryOrder.alteration_repair_data?.sumber_barang === 'warehouse'
                      ? 'Stok Warehouse (Customer Alter)'
                      : `Fisik dari Store (${submittedSummaryOrder.nama_pengirim})`}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Layanan</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400 uppercase">
                    {submittedSummaryOrder.alteration_repair_data?.layanan_type || 'Alteration'}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400">PIC Store / SA</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                    {submittedSummaryOrder.pic_store || submittedSummaryOrder.alteration_repair_data?.pic_pemohon} ({submittedSummaryOrder.no_telp_store || '-'})
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Daftar Pakaian ({submittedSummaryOrder.items?.length || 1} item)
                </div>
                {(submittedSummaryOrder.items || []).map((it, i) => (
                  <div
                    key={i}
                    className="p-2.5 bg-slate-50/80 dark:bg-slate-800/50 rounded-lg text-xs space-y-1 border border-slate-200 dark:border-slate-700/70"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-100 flex justify-between gap-2">
                      <span className="truncate">
                        #{i + 1} {it.nama_produk}
                      </span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-mono font-bold shrink-0">
                        {it.qty || 1} pcs
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono flex-wrap">
                      <span>SKU: {it.sku || '-'}</span>
                      <span>Size: {it.size || '-'}</span>
                      {it.layanan_type && (
                        <span className="uppercase font-sans font-semibold text-slate-700 dark:text-slate-300">
                          {it.layanan_type}
                        </span>
                      )}
                    </div>
                    {(it.alteration_detail || it.repair_detail) && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-800 space-y-0.5">
                        {it.alteration_detail && (
                          <div>
                            <strong className="font-semibold">Alter:</strong> {it.alteration_detail}
                          </div>
                        )}
                        {it.repair_detail && (
                          <div>
                            <strong className="font-semibold">Repair:</strong> {it.repair_detail}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const ord = submittedSummaryOrder;
                  const ar = ord.alteration_repair_data || ({} as any);
                  const itemsText = (ord.items || [])
                    .map(
                      (it, i) =>
                        `  ${i + 1}. *${it.nama_produk}* (SKU: ${it.sku || '-'}, Size: ${it.size || '-'}, Qty: ${it.qty || 1} pcs)
     - Layanan: ${it.layanan_type?.toUpperCase() || '-'}
     ${it.alteration_detail ? `- Alter: ${it.alteration_detail}\n     ` : ''}${it.repair_detail ? `- Repair: ${it.repair_detail}` : ''}`
                    )
                    .join('\n');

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

                  navigator.clipboard
                    .writeText(text)
                    .then(() => onShowToast('Template WhatsApp disalin ke clipboard', 'success'))
                    .catch(() => onShowToast('Gagal menyalin ke clipboard', 'error'));
                }}
                className="w-full h-9 px-3 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-2xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Salin Rincian untuk WhatsApp</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                {submittedSummaryOrder.alteration_repair_data?.sumber_barang === 'store' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSjStrukModalOrder(submittedSummaryOrder);
                      setSubmittedSummaryOrder(null);
                    }}
                    className="h-9 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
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
                    className="h-9 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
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
                    className="h-9 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Ke Rekap Pesanan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSubmittedSummaryOrder(null)}
                    className="h-9 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Input Tiket Baru</span>
                  </button>
                )}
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
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="duplicate-alter-modal-title"
                    className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
                  >
                    No. ID Form Alter Sudah Ada
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Ditemukan {duplicateConfirmData.matches.length} tiket aktif dengan No. ID Form Alter{' '}
                    <span className="font-mono font-semibold">{duplicateConfirmData.finalIdFormAlter}</span> di{' '}
                    {duplicateConfirmData.asalDisplayName}.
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
                className="w-full sm:w-auto h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                className="w-full sm:w-auto h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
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
