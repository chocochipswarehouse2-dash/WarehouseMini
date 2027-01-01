import React, { useState, useEffect, useRef, useMemo } from 'react';
import { NumberInput } from '../common/NumberInput';
import { ResponsiveSelect } from '../common/ResponsiveSelect';
import {
  Printer,
  Plus,
  Trash2,
  MapPin,
  Package,
  User,
  Phone,
  FileText,
  Bookmark,
  ChevronDown,
  Loader2,
  Save,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  X,
  QrCode,
  RefreshCw,
  Truck,
  FileSpreadsheet,
  Search,
  Edit2,
  Lock,
  UserCheck,
  History,
} from 'lucide-react';
import Papa from 'papaparse';
import {
  fetchJasaKirimList,
  DEFAULT_JASA_KIRIM,
  isStoreOrOutletName,
} from '../../services/gasManualShipment';
import {
  fetchDataAlamatList,
  saveDataAlamatList,
  deleteDataAlamatItem,
  AddressData,
} from '../../services/gasDataAlamat';
import {
  clearStoreLabelDraft,
  getStoreLabelDraftSync,
  loadStoreLabelDraftAsync,
  saveStoreLabelDraft,
  type StoreLabelDraftItem,
  type StoreLabelPaketRecord,
} from '../../services/storeServicesHubService';
import {
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../utils/printSessionGuard';
import {
  LabelItem,
  generatePackageId,
  createQrDataUrl,
  QrCodeImage,
  LabelPaketA6PrintArea,
} from './LabelPaketPrintArea';

// Re-export agar impor existing (CetakLabelView, dll.) tetap 100% kompatibel
export type { LabelItem };
export { generatePackageId, createQrDataUrl, QrCodeImage };

export interface AddressBookAdapter {
  scopeLabel?: string;
  fetchList: (forceRefresh?: boolean) => Promise<AddressData[]>;
  saveItems: (
    items: Omit<AddressData, 'id'>[]
  ) => Promise<{ success: boolean; message: string }>;
  deleteItem: (id: string) => Promise<{ success: boolean; message: string }>;
}

export interface LabelPaketPrefillDraft {
  token: number;
  penerima_nama: string;
  penerima_telp: string;
  penerima_alamat: string;
  deskripsi: string;
  ekspedisi: string;
  pic_store?: string;
}

export interface LabelPaketTabProps {
  mode?: 'warehouse' | 'store';
  ownerUsername?: string;
  addressBookAdapter?: AddressBookAdapter;
  requirePicStore?: boolean;
  defaultSenderName?: string;
  defaultSenderPhone?: string;
  lockSenderName?: boolean;
  lockSenderPhone?: boolean;
  senderHelperText?: string;
  phoneHelperText?: string;
  senderExtraSlot?: React.ReactNode;
  printSessionKey?: string;
  printAreaId?: string;
  editingHistoryRecord?: StoreLabelPaketRecord | null;
  onCancelEditHistory?: () => void;
  onSaveEditHistory?: (updated: LabelItem) => Promise<boolean>;
  prefillDraft?: LabelPaketPrefillDraft | null;
  onSaveQueueOnly?: (items: LabelItem[]) => Promise<boolean>;
  onSaveAndPrintQueue?: (items: LabelItem[]) => Promise<boolean>;
  isSubmittingQueue?: boolean;
  enableLocalDraft?: boolean;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const LabelPaketTab: React.FC<LabelPaketTabProps> = ({
  mode = 'warehouse',
  ownerUsername,
  addressBookAdapter,
  requirePicStore = false,
  defaultSenderName,
  defaultSenderPhone,
  lockSenderName = false,
  lockSenderPhone = false,
  senderHelperText,
  phoneHelperText,
  senderExtraSlot,
  printSessionKey,
  printAreaId,
  editingHistoryRecord = null,
  onCancelEditHistory,
  onSaveEditHistory,
  prefillDraft = null,
  onSaveQueueOnly,
  onSaveAndPrintQueue,
  isSubmittingQueue = false,
  enableLocalDraft = false,
  onShowToast,
}) => {
  const isStoreMode = mode === 'store';
  const showPicStoreField = isStoreMode || requirePicStore;
  const hasExternalPrintHandler = Boolean(onSaveAndPrintQueue);
  const effectivePrintSessionKey = printSessionKey || 'cetak_label_paket';
  const effectivePrintAreaId = printAreaId || 'print-area-paket';
  const addressBookAdapterRef = useRef(addressBookAdapter);
  addressBookAdapterRef.current = addressBookAdapter;

  const notifyUser = (
    message: string,
    type: 'success' | 'error' | 'info' | 'warning' = 'info'
  ) => {
    if (onShowToast) {
      onShowToast(message, type);
    }
    setImportNotice({
      type: type === 'error' ? 'error' : type === 'warning' ? 'warning' : 'success',
      message,
    });
    setTimeout(() => {
      setImportNotice((prev) => (prev?.message === message ? null : prev));
    }, 6000);
  };

  const [labels, setLabels] = useState<LabelItem[]>([]);

  // Data Alamat (Auto-Fill — terisolasi per user login bila addressBookAdapter diberikan)
  const [addressBook, setAddressBook] = useState<AddressData[]>([]);
  const [isAddressDropdownOpen, setIsAddressDropdownOpen] = useState(false);
  const [searchAddress, setSearchAddress] = useState('');
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [isSavingQueue, setIsSavingQueue] = useState(false);
  const [confirmDeleteAddrId, setConfirmDeleteAddrId] = useState<string | null>(null);

  // Jasa Kirim (di dalam lazy initializer agar bebas TDZ lintas chunk)
  const [jasaKirimList, setJasaKirimList] = useState<string[]>(() => [...DEFAULT_JASA_KIRIM]);
  const [selectedJasaKirim, setSelectedJasaKirim] = useState<string>('JNE Regular');
  const [isCustomJasaKirim, setIsCustomJasaKirim] = useState<boolean>(false);
  const [customJasaKirim, setCustomJasaKirim] = useState<string>('');
  const [isSyncingJasaKirim, setIsSyncingJasaKirim] = useState<boolean>(false);

  // CSV Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importNotice, setImportNotice] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  // Form State
  const [idPaket, setIdPaket] = useState<string>(() => (isStoreMode ? '' : generatePackageId()));
  const [pengirimNama, setPengirimNama] = useState<string>(
    () => defaultSenderName || (isStoreMode ? '' : 'CHOCOCHIPS')
  );
  const [pengirimTelp, setPengirimTelp] = useState<string>(() => defaultSenderPhone || '');
  // Nama PIC Store WAJIB kosong di awal agar staf mengisi nama pribadinya sendiri
  const [picStore, setPicStore] = useState<string>('');
  const [bulkPicInput, setBulkPicInput] = useState<string>('');

  const [penerimaNama, setPenerimaNama] = useState('');
  const [penerimaTelp, setPenerimaTelp] = useState('');
  const [penerimaAlamat, setPenerimaAlamat] = useState('');

  const [deskripsi, setDeskripsi] = useState('');
  const [qty, setQty] = useState<number | ''>(1);

  const isPicInvalidStoreName = useMemo(() => {
    if (!showPicStoreField || !picStore.trim()) return false;
    return isStoreOrOutletName(picStore.trim(), pengirimNama || defaultSenderName || '');
  }, [showPicStoreField, picStore, pengirimNama, defaultSenderName]);

  const isBulkPicInvalidStoreName = useMemo(() => {
    if (!showPicStoreField || !bulkPicInput.trim()) return false;
    return isStoreOrOutletName(bulkPicInput.trim(), pengirimNama || defaultSenderName || '');
  }, [showPicStoreField, bulkPicInput, pengirimNama, defaultSenderName]);

  const missingIdCountInQueue = useMemo(
    () => (isStoreMode ? labels.filter((l) => !String(l.invoice_no || '').trim()).length : 0),
    [isStoreMode, labels]
  );

  const missingPicCountInQueue = useMemo(
    () =>
      showPicStoreField
        ? labels.filter(
            (l) =>
              !String(l.pic_store || '').trim() ||
              isStoreOrOutletName(String(l.pic_store || '').trim(), l.pengirim_nama || '')
          ).length
        : 0,
    [showPicStoreField, labels]
  );

  // Sync default sender name & phone when provided by parent
  useEffect(() => {
    if (editingHistoryRecord) return;
    if (defaultSenderName === undefined) return;
    if (lockSenderName || isStoreMode) {
      setPengirimNama(defaultSenderName);
    }
  }, [defaultSenderName, lockSenderName, isStoreMode, editingHistoryRecord]);

  useEffect(() => {
    if (editingHistoryRecord) return;
    if (defaultSenderPhone === undefined) return;
    if (lockSenderPhone || (isStoreMode && defaultSenderPhone !== '')) {
      setPengirimTelp(defaultSenderPhone);
    }
  }, [defaultSenderPhone, lockSenderPhone, isStoreMode, editingHistoryRecord]);

  // Populate form when editing a history record
  useEffect(() => {
    if (!editingHistoryRecord) return;
    setIdPaket(editingHistoryRecord.id_paket || '');
    setPengirimNama(editingHistoryRecord.pengirim_nama || defaultSenderName || '');
    setPengirimTelp(editingHistoryRecord.pengirim_telp || defaultSenderPhone || '');
    setPicStore(editingHistoryRecord.pic_store || '');
    setPenerimaNama(editingHistoryRecord.penerima_nama || '');
    setPenerimaTelp(editingHistoryRecord.penerima_telp || '');
    setPenerimaAlamat(editingHistoryRecord.penerima_alamat || '');
    setDeskripsi(editingHistoryRecord.deskripsi || '');
    setQty(1);
    const exp = editingHistoryRecord.ekspedisi || '';
    if (exp) {
      if (jasaKirimList.includes(exp)) {
        setSelectedJasaKirim(exp);
        setIsCustomJasaKirim(false);
        setCustomJasaKirim('');
      } else {
        setIsCustomJasaKirim(true);
        setCustomJasaKirim(exp);
      }
    }
  }, [editingHistoryRecord, defaultSenderName, defaultSenderPhone, jasaKirimList]);

  // Populate recipient from History ("Duplikat / Muat ke Form")
  const lastPrefillTokenRef = useRef<number>(0);
  useEffect(() => {
    if (!prefillDraft || prefillDraft.token === lastPrefillTokenRef.current) return;
    lastPrefillTokenRef.current = prefillDraft.token;
    setIdPaket(isStoreMode ? '' : generatePackageId());
    setPenerimaNama(prefillDraft.penerima_nama || '');
    setPenerimaTelp(prefillDraft.penerima_telp || '');
    setPenerimaAlamat(prefillDraft.penerima_alamat || '');
    setDeskripsi(prefillDraft.deskripsi || '');
    if (prefillDraft.pic_store && !picStore.trim()) {
      setPicStore(prefillDraft.pic_store);
    }
    if (prefillDraft.ekspedisi) {
      if (jasaKirimList.includes(prefillDraft.ekspedisi)) {
        setSelectedJasaKirim(prefillDraft.ekspedisi);
        setIsCustomJasaKirim(false);
      } else {
        setIsCustomJasaKirim(true);
        setCustomJasaKirim(prefillDraft.ekspedisi);
      }
    }
  }, [prefillDraft, isStoreMode, jasaKirimList, picStore]);

  // Clear & reload Auto-Fill every time ownerUsername changes (anti-leakage across logins)
  const loadAddressBook = async (forceRefresh = false) => {
    setIsLoadingAddresses(true);
    try {
      const adapter = addressBookAdapterRef.current;
      const data = adapter
        ? await adapter.fetchList(forceRefresh)
        : await fetchDataAlamatList(forceRefresh);
      if (data && Array.isArray(data)) {
        setAddressBook(data);
      }
    } catch (e) {
      console.warn('Gagal memuat daftar alamat:', e);
    } finally {
      setIsLoadingAddresses(false);
    }
  };

  useEffect(() => {
    setAddressBook([]);
    setSearchAddress('');
    setIsAddressDropdownOpen(false);
    setConfirmDeleteAddrId(null);
    void loadAddressBook(false);
  }, [ownerUsername]);

  // Durable local draft restore & auto-save per ownerUsername (aman saat reload & pindah tab HP)
  const draftHydratedForRef = useRef<string>('');
  const skipNextDraftSaveRef = useRef<boolean>(false);
  const editingHistoryRecordRef = useRef(editingHistoryRecord);
  editingHistoryRecordRef.current = editingHistoryRecord;

  useEffect(() => {
    if (!enableLocalDraft || !ownerUsername) return;
    const ownerKey = ownerUsername.trim().toLowerCase();
    if (!ownerKey) return;
    draftHydratedForRef.current = '';
    let cancelled = false;

    const applyDraftEnvelope = (draft: {
      labels: StoreLabelDraftItem[];
      form: {
        idPaket: string;
        picStore: string;
        penerimaNama: string;
        penerimaTelp: string;
        penerimaAlamat: string;
        deskripsi: string;
        selectedJasaKirim: string;
        isCustomJasaKirim: boolean;
        customJasaKirim: string;
        qty: number | '';
      };
    }) => {
      skipNextDraftSaveRef.current = true;
      setLabels(
        draft.labels.map((item) => ({
          ...item,
          qr_data_url: undefined,
        }))
      );
      if (!editingHistoryRecordRef.current) {
        setIdPaket(draft.form.idPaket || '');
        setPicStore(draft.form.picStore || '');
        setPenerimaNama(draft.form.penerimaNama || '');
        setPenerimaTelp(draft.form.penerimaTelp || '');
        setPenerimaAlamat(draft.form.penerimaAlamat || '');
        setDeskripsi(draft.form.deskripsi || '');
        if (draft.form.selectedJasaKirim) setSelectedJasaKirim(draft.form.selectedJasaKirim);
        setIsCustomJasaKirim(Boolean(draft.form.isCustomJasaKirim));
        setCustomJasaKirim(draft.form.customJasaKirim || '');
        setQty(draft.form.qty === '' ? '' : Math.max(1, Number(draft.form.qty) || 1));
      }
    };

    const syncDraft = getStoreLabelDraftSync(ownerKey);
    if (syncDraft) {
      applyDraftEnvelope(syncDraft);
    } else {
      skipNextDraftSaveRef.current = true;
      setLabels([]);
      if (!editingHistoryRecordRef.current) {
        setIdPaket(isStoreMode ? '' : generatePackageId());
        setPicStore('');
        setPenerimaNama('');
        setPenerimaTelp('');
        setPenerimaAlamat('');
        setDeskripsi('');
        setQty(1);
      }
    }
    draftHydratedForRef.current = ownerKey;

    void loadStoreLabelDraftAsync(ownerKey).then((idbDraft) => {
      if (cancelled || !idbDraft) return;
      const syncTs = syncDraft?.savedAt ? new Date(syncDraft.savedAt).getTime() : 0;
      const idbTs = idbDraft.savedAt ? new Date(idbDraft.savedAt).getTime() : 0;
      if (!syncDraft || idbTs > syncTs) {
        applyDraftEnvelope(idbDraft);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enableLocalDraft, ownerUsername, isStoreMode]);

  useEffect(() => {
    if (!enableLocalDraft || !ownerUsername || editingHistoryRecord) return;
    const ownerKey = ownerUsername.trim().toLowerCase();
    if (!ownerKey || draftHydratedForRef.current !== ownerKey) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      const hasAnyData =
        labels.length > 0 ||
        Boolean(
          idPaket.trim() ||
            picStore.trim() ||
            penerimaNama.trim() ||
            penerimaTelp.trim() ||
            penerimaAlamat.trim() ||
            deskripsi.trim()
        );
      if (!hasAnyData) {
        void clearStoreLabelDraft(ownerKey);
        return;
      }
      const slimLabels: StoreLabelDraftItem[] = labels.map((l) => ({
        id: l.id,
        pengirim_nama: l.pengirim_nama,
        pengirim_telp: l.pengirim_telp,
        penerima_nama: l.penerima_nama,
        penerima_telp: l.penerima_telp,
        penerima_alamat: l.penerima_alamat,
        deskripsi: l.deskripsi,
        ekspedisi: l.ekspedisi,
        resi: l.resi,
        invoice_no: l.invoice_no,
        qr_content: l.qr_content,
        pic_store: l.pic_store,
        source_mode: l.source_mode,
      }));
      void saveStoreLabelDraft({
        ownerUsername: ownerKey,
        labels: slimLabels,
        form: {
          idPaket,
          picStore,
          penerimaNama,
          penerimaTelp,
          penerimaAlamat,
          deskripsi,
          selectedJasaKirim,
          isCustomJasaKirim,
          customJasaKirim,
          qty,
        },
        savedAt: new Date().toISOString(),
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    enableLocalDraft,
    ownerUsername,
    editingHistoryRecord,
    labels,
    idPaket,
    picStore,
    penerimaNama,
    penerimaTelp,
    penerimaAlamat,
    deskripsi,
    selectedJasaKirim,
    isCustomJasaKirim,
    customJasaKirim,
    qty,
  ]);

  // Guard beforeunload saat ada antrean atau input penerima yang belum disimpan
  useEffect(() => {
    if (!enableLocalDraft) return;
    const hasPending =
      !editingHistoryRecord &&
      (labels.length > 0 || Boolean(penerimaNama.trim() || penerimaAlamat.trim()));
    if (!hasPending) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        'Masih ada label/data yang belum disimpan ke histori. Yakin ingin menutup halaman?';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [enableLocalDraft, editingHistoryRecord, labels.length, penerimaNama, penerimaAlamat]);

  useEffect(() => {
    void loadJasaKirim();
  }, []);

  const loadJasaKirim = async () => {
    setIsSyncingJasaKirim(true);
    try {
      const list = await fetchJasaKirimList();
      if (list && list.length > 0) {
        setJasaKirimList(list);
        if (!selectedJasaKirim || !list.includes(selectedJasaKirim)) {
          setSelectedJasaKirim(list[0]);
        }
      }
    } catch (e) {
      console.warn('Gagal memuat Jasa Kirim:', e);
    } finally {
      setIsSyncingJasaKirim(false);
    }
  };

  const jasaKirimOptions = useMemo(() => {
    const opts = jasaKirimList.map((jk) => ({ value: jk, label: jk }));
    opts.push({ value: '__CUSTOM__', label: '+ Ketik Jasa Kirim Lainnya (Manual)' });
    return opts;
  }, [jasaKirimList]);

  const getEffectiveJasaKirim = (): string => {
    if (isCustomJasaKirim) {
      return customJasaKirim.trim() || 'Internal / Toko';
    }
    return selectedJasaKirim || 'JNE Regular';
  };

  // Simpan Alamat Form ke Auto-Fill (terisolasi bila adapter aktif)
  const handleSaveToAddressBook = async () => {
    if (!penerimaNama.trim() || !penerimaAlamat.trim()) {
      notifyUser('Nama dan Alamat Penerima harus diisi untuk disimpan ke Auto-Fill.', 'warning');
      return;
    }
    setIsSavingAddress(true);
    try {
      const payload = {
        nama_penerima: penerimaNama.trim(),
        no_telp: penerimaTelp.trim(),
        alamat: penerimaAlamat.trim(),
        keterangan: deskripsi.trim(),
        jasa_kirim: getEffectiveJasaKirim(),
        created_at: new Date().toISOString(),
      };
      const adapter = addressBookAdapterRef.current;
      const res = adapter
        ? await adapter.saveItems([payload])
        : await saveDataAlamatList([payload]);
      if (!res.success) throw new Error(res.message);
      await loadAddressBook(true);
      notifyUser(
        adapter
          ? 'Alamat berhasil disimpan ke Auto-Fill akun Anda.'
          : 'Alamat berhasil disimpan dan siap dipakai di Auto-Fill.',
        'success'
      );
    } catch (e: any) {
      console.error(e);
      notifyUser(e?.message || 'Gagal menyimpan alamat ke daftar Auto-Fill.', 'error');
    } finally {
      setIsSavingAddress(false);
    }
  };

  // Simpan Semua Antrean Cetak ke Auto-Fill
  const handleSaveQueueToDatabase = async () => {
    if (labels.length === 0) {
      notifyUser('Antrean cetak masih kosong.', 'warning');
      return;
    }
    setIsSavingQueue(true);
    try {
      const uniqueItems: Omit<AddressData, 'id'>[] = [];
      const seen = new Set<string>();

      for (const lbl of labels) {
        const key = `${lbl.penerima_nama.toLowerCase()}_${lbl.penerima_alamat.toLowerCase()}`;
        if (!seen.has(key) && lbl.penerima_nama && lbl.penerima_alamat) {
          seen.add(key);
          uniqueItems.push({
            nama_penerima: lbl.penerima_nama,
            no_telp: lbl.penerima_telp || '',
            alamat: lbl.penerima_alamat,
            keterangan: lbl.deskripsi || '',
            jasa_kirim: lbl.ekspedisi || '',
            created_at: new Date().toISOString(),
          });
        }
      }

      const adapter = addressBookAdapterRef.current;
      const res = adapter
        ? await adapter.saveItems(uniqueItems)
        : await saveDataAlamatList(uniqueItems);
      if (!res.success) throw new Error(res.message);
      await loadAddressBook(true);
      notifyUser(
        adapter
          ? `Berhasil menyimpan ${uniqueItems.length} alamat ke Auto-Fill akun Anda.`
          : `Berhasil menyimpan ${uniqueItems.length} alamat penerima ke daftar Auto-Fill.`,
        'success'
      );
    } catch (err: any) {
      console.error(err);
      notifyUser(err?.message || 'Gagal menyimpan alamat antrean ke Auto-Fill.', 'error');
    } finally {
      setIsSavingQueue(false);
    }
  };

  const handleConfirmDeleteAddress = async (id: string) => {
    try {
      const adapter = addressBookAdapterRef.current;
      const res = adapter
        ? await adapter.deleteItem(id)
        : await deleteDataAlamatItem(id);
      if (!res.success) throw new Error(res.message);
      setAddressBook((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteAddrId(null);
      if (onShowToast) onShowToast('Alamat dihapus dari daftar Auto-Fill.', 'info');
    } catch (e: any) {
      console.error(e);
      notifyUser(e?.message || 'Gagal menghapus alamat.', 'error');
    }
  };

  const handleSelectAddress = (item: AddressData) => {
    setPenerimaNama(item.nama_penerima);
    setPenerimaTelp(item.no_telp || '');
    setPenerimaAlamat(item.alamat);
    if (item.keterangan) {
      setDeskripsi(item.keterangan);
    }
    if (item.jasa_kirim) {
      if (jasaKirimList.includes(item.jasa_kirim)) {
        setSelectedJasaKirim(item.jasa_kirim);
        setIsCustomJasaKirim(false);
      } else {
        setIsCustomJasaKirim(true);
        setCustomJasaKirim(item.jasa_kirim);
      }
    }
    setIsAddressDropdownOpen(false);
    setSearchAddress('');
  };

  const filteredAddressBook = addressBook.filter((item) => {
    if (!searchAddress.trim()) return true;
    const q = searchAddress.toLowerCase().trim();
    return (
      item.nama_penerima.toLowerCase().includes(q) ||
      item.alamat.toLowerCase().includes(q) ||
      (item.no_telp && item.no_telp.includes(q)) ||
      (item.keterangan && item.keterangan.toLowerCase().includes(q))
    );
  });

  // Terapkan 1 Nama PIC Store ke seluruh baris antrean yang masih kosong / tidak valid
  const handleApplyBulkPicToQueue = (picValue: string) => {
    const clean = picValue.trim();
    if (!clean) {
      notifyUser('Ketik Nama PIC Store terlebih dahulu.', 'warning');
      return;
    }
    if (isStoreOrOutletName(clean, pengirimNama || defaultSenderName || '')) {
      notifyUser(
        'Nama PIC Store wajib diisi nama staf yang menginput, bukan nama toko/cabang.',
        'error'
      );
      return;
    }
    let updatedCount = 0;
    setLabels((prev) =>
      prev.map((l) => {
        const invalid =
          !String(l.pic_store || '').trim() ||
          isStoreOrOutletName(String(l.pic_store || '').trim(), l.pengirim_nama || '');
        if (!invalid) return l;
        updatedCount++;
        return { ...l, pic_store: clean };
      })
    );
    if (!picStore.trim()) setPicStore(clean);
    setBulkPicInput('');
    if (updatedCount > 0) {
      notifyUser(`Nama PIC Store "${clean}" diterapkan ke ${updatedCount} label.`, 'success');
    }
  };

  // Tambah Label ke Antrean ATAU Simpan Edit Histori
  const handleAddLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = idPaket.trim();
    if (isStoreMode && !trimmedId) {
      notifyUser('ID Paket wajib diisi manual.', 'warning');
      return;
    }

    const effectiveSenderName = lockSenderName
      ? defaultSenderName || pengirimNama || 'CHOCOCHIPS'
      : pengirimNama.trim() || defaultSenderName || 'CHOCOCHIPS';
    const effectiveSenderPhone = lockSenderPhone
      ? defaultSenderPhone ?? pengirimTelp
      : pengirimTelp.trim();

    const trimmedPic = picStore.trim();
    if (showPicStoreField) {
      if (!trimmedPic) {
        notifyUser(
          'Nama PIC Store wajib diisi (nama staf penginput; tidak ikut tercetak di label).',
          'warning'
        );
        return;
      }
      if (isStoreOrOutletName(trimmedPic, effectiveSenderName)) {
        notifyUser(
          'Kolom Nama PIC Store wajib diisi nama staf, bukan nama toko/cabang.',
          'error'
        );
        return;
      }
    }

    if (!penerimaNama.trim() || !penerimaAlamat.trim()) {
      notifyUser('Nama dan Alamat Penerima wajib diisi.', 'warning');
      return;
    }

    const effectiveJasaKirim = getEffectiveJasaKirim();

    // Mode Edit Data Histori
    if (editingHistoryRecord && onSaveEditHistory) {
      const qrText = `Manual paket + ID: ${trimmedId}`;
      const qrDataUrl = await createQrDataUrl(qrText);
      const ok = await onSaveEditHistory({
        id: editingHistoryRecord.id,
        pengirim_nama: effectiveSenderName,
        pengirim_telp: effectiveSenderPhone,
        penerima_nama: penerimaNama.trim(),
        penerima_telp: penerimaTelp.trim(),
        penerima_alamat: penerimaAlamat.trim(),
        deskripsi: deskripsi.trim(),
        ekspedisi: effectiveJasaKirim,
        resi: '',
        invoice_no: trimmedId,
        qr_content: qrText,
        qr_data_url: qrDataUrl,
        pic_store: trimmedPic || undefined,
        source_mode: editingHistoryRecord.source_mode || 'manual',
      });
      if (ok) {
        setPenerimaNama('');
        setPenerimaTelp('');
        setPenerimaAlamat('');
        setDeskripsi('');
        setQty(1);
        setIdPaket(isStoreMode ? '' : generatePackageId());
      }
      return;
    }

    const newLabels: LabelItem[] = [];
    const baseId = trimmedId || generatePackageId();
    const totalQty = Math.max(1, Number(qty) || 1);

    for (let i = 0; i < totalQty; i++) {
      const currentId = totalQty > 1 ? `${baseId}-${i + 1}` : baseId;
      const qrText = `Manual paket + ID: ${currentId}`;
      const qrDataUrl = await createQrDataUrl(qrText);

      newLabels.push({
        id: `lbl_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        pengirim_nama: effectiveSenderName,
        pengirim_telp: effectiveSenderPhone,
        penerima_nama: penerimaNama.trim(),
        penerima_telp: penerimaTelp.trim(),
        penerima_alamat: penerimaAlamat.trim(),
        deskripsi: deskripsi.trim(),
        ekspedisi: effectiveJasaKirim,
        resi: '',
        invoice_no: currentId,
        qr_content: qrText,
        qr_data_url: qrDataUrl,
        pic_store: showPicStoreField ? trimmedPic : undefined,
        source_mode: 'manual',
      });
    }

    setLabels((prev) => [...prev, ...newLabels]);

    // Reset penerima/isi/ID, PERTAHANKAN picStore agar staf tak mengetik ulang untuk paket berikutnya
    setPenerimaNama('');
    setPenerimaTelp('');
    setPenerimaAlamat('');
    setDeskripsi('');
    setQty(1);
    setIdPaket(isStoreMode ? '' : generatePackageId());
  };

  const handleRemoveLabel = (id: string) => {
    setLabels((prev) => prev.filter((l) => l.id !== id));
  };

  const handleEditLabel = (id: string) => {
    const lbl = labels.find((l) => l.id === id);
    if (!lbl) return;

    setIdPaket(lbl.invoice_no || (isStoreMode ? '' : generatePackageId()));
    setPenerimaNama(lbl.penerima_nama);
    setPenerimaTelp(lbl.penerima_telp || '');
    setPenerimaAlamat(lbl.penerima_alamat);
    if (!lockSenderName) {
      setPengirimNama(lbl.pengirim_nama || '');
    }
    if (!lockSenderPhone) {
      setPengirimTelp(lbl.pengirim_telp || '');
    }
    if (showPicStoreField && lbl.pic_store !== undefined) {
      setPicStore(lbl.pic_store);
    }
    setDeskripsi(lbl.deskripsi || '');

    if (lbl.ekspedisi) {
      if (jasaKirimList.includes(lbl.ekspedisi)) {
        setSelectedJasaKirim(lbl.ekspedisi);
        setIsCustomJasaKirim(false);
      } else {
        setIsCustomJasaKirim(true);
        setCustomJasaKirim(lbl.ekspedisi);
      }
    }

    setLabels((prev) => prev.filter((l) => l.id !== id));
  };

  // Internal print state (only used when parent does NOT supply onSaveAndPrintQueue)
  const [isPrintingActive, setIsPrintingActive] = useState(false);

  useEffect(() => {
    if (hasExternalPrintHandler) return;
    const unsub = subscribePrintSessionClaim(effectivePrintSessionKey, () => {
      setIsPrintingActive(false);
    });
    const onAfterPrint = () => setIsPrintingActive(false);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      unsub();
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [effectivePrintSessionKey, hasExternalPrintHandler]);

  const validateQueueBeforeSubmit = (): boolean => {
    if (labels.length === 0) {
      notifyUser('Antrean label kosong.', 'warning');
      return false;
    }
    if (isStoreMode && missingIdCountInQueue > 0) {
      notifyUser(
        `Masih ada ${missingIdCountInQueue} label tanpa ID Paket. Klik Edit pada antrean untuk melengkapi ID Paket.`,
        'warning'
      );
      return false;
    }
    if (showPicStoreField && missingPicCountInQueue > 0) {
      notifyUser(
        `Masih ada ${missingPicCountInQueue} label tanpa Nama PIC Store yang valid. Lengkapi dulu sebelum simpan/cetak.`,
        'warning'
      );
      return false;
    }
    return true;
  };

  const handleSaveQueueAction = async () => {
    if (!onSaveQueueOnly) return;
    if (!validateQueueBeforeSubmit()) return;
    const ok = await onSaveQueueOnly(labels);
    if (ok) {
      setLabels([]);
    }
  };

  const handlePrint = async () => {
    if (!validateQueueBeforeSubmit()) return;

    if (onSaveAndPrintQueue) {
      const ok = await onSaveAndPrintQueue(labels);
      if (ok) {
        setLabels([]);
      }
      return;
    }

    claimPrintSession(effectivePrintSessionKey);
    setIsPrintingActive(true);
    setTimeout(() => {
      try {
        window.print();
      } catch (err) {
        setIsPrintingActive(false);
        console.error('Print error:', err);
        notifyUser(
          'Gagal membuka dialog cetak. Jika dibuka di dalam frame pratinjau, buka aplikasi di tab baru untuk mencetak.',
          'error'
        );
      }
    }, 300);
  };

  // Download Template CSV
  const handleDownloadTemplate = () => {
    const headers = isStoreMode
      ? [
          'id_paket',
          'pilihan_jasa_kirim',
          'nama_penerima',
          'no_telp_penerima',
          'alamat_penerima',
          'nama_pengirim',
          'no_telp_pengirim',
          'nama_pic_store',
          'isi_paket',
          'jumlah_copy',
        ]
      : [
          'id_paket',
          'pilihan_jasa_kirim',
          'nama_penerima',
          'no_telp_penerima',
          'alamat_penerima',
          'nama_pengirim',
          'no_telp_pengirim',
          'isi_paket',
          'jumlah_copy',
        ];

    const sampleSenderName = pengirimNama || defaultSenderName || (isStoreMode ? '' : 'CHOCOCHIPS');
    const sampleSenderPhone = pengirimTelp || defaultSenderPhone || '';
    const samplePic = picStore.trim() && !isPicInvalidStoreName ? picStore.trim() : 'Nama Staf PIC';

    const sampleRows = isStoreMode
      ? [
          [
            'SJ-STORE-001',
            'JNE Regular',
            'Siti Rahma',
            '081234567890',
            'Jl. Merdeka No. 45 RT 02/05 Gambir Jakarta Pusat',
            sampleSenderName,
            sampleSenderPhone,
            samplePic,
            '2x Dress Floral M, 1x Scarf',
            '1',
          ],
          [
            'SJ-STORE-002',
            'SiCepat REG',
            'Budi Santoso',
            '087811223344',
            'Komplek Permai Blok B2 No. 10 Sukajadi Bandung',
            sampleSenderName,
            sampleSenderPhone,
            samplePic,
            '1x Kemeja Rayon L',
            '1',
          ],
        ]
      : [
          [
            'PKG-20260910-1001',
            'JNE Regular',
            'Siti Rahma',
            '081234567890',
            'Jl. Merdeka No. 45 RT 02/05 Gambir Jakarta Pusat',
            sampleSenderName,
            sampleSenderPhone,
            '2x Dress Floral M, 1x Scarf',
            '1',
          ],
          [
            'PKG-20260910-1002',
            'SiCepat REG',
            'Budi Santoso',
            '087811223344',
            'Komplek Permai Blok B2 No. 10 Sukajadi Bandung',
            sampleSenderName,
            sampleSenderPhone,
            '1x Kemeja Rayon L',
            '1',
          ],
        ];

    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        ...sampleRows.map((row) =>
          row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')
        ),
      ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      isStoreMode ? 'template_label_paket_store_a6.csv' : 'template_input_paket_a6.csv'
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Export Antrean CSV
  const handleExportQueue = () => {
    if (labels.length === 0) {
      notifyUser('Antrean cetak masih kosong. Tambahkan data terlebih dahulu.', 'warning');
      return;
    }

    const headers = isStoreMode
      ? [
          'id_paket',
          'pilihan_jasa_kirim',
          'nama_penerima',
          'no_telp_penerima',
          'alamat_penerima',
          'nama_pengirim',
          'no_telp_pengirim',
          'nama_pic_store',
          'isi_paket',
          'jumlah_copy',
        ]
      : [
          'id_paket',
          'pilihan_jasa_kirim',
          'nama_penerima',
          'no_telp_penerima',
          'alamat_penerima',
          'nama_pengirim',
          'no_telp_pengirim',
          'isi_paket',
          'jumlah_copy',
        ];

    const rows = labels.map((lbl) =>
      isStoreMode
        ? [
            lbl.invoice_no,
            lbl.ekspedisi || 'JNE Regular',
            lbl.penerima_nama,
            lbl.penerima_telp || '',
            lbl.penerima_alamat,
            lbl.pengirim_nama || 'CHOCOCHIPS',
            lbl.pengirim_telp || '',
            lbl.pic_store || '',
            lbl.deskripsi || '',
            '1',
          ]
        : [
            lbl.invoice_no,
            lbl.ekspedisi || 'JNE Regular',
            lbl.penerima_nama,
            lbl.penerima_telp || '',
            lbl.penerima_alamat,
            lbl.pengirim_nama || 'CHOCOCHIPS',
            lbl.pengirim_telp || '',
            lbl.deskripsi || '',
            '1',
          ]
    );

    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        ...rows.map((row) =>
          row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')
        ),
      ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = new Date().toISOString().slice(0, 10);
    link.setAttribute(
      'download',
      isStoreMode ? `antrean_label_store_a6_${dateStr}.csv` : `antrean_label_a6_${dateStr}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    notifyUser(`Berhasil mengekspor ${labels.length} label ke file CSV.`, 'success');
  };

  // Import CSV Massal
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const rows = results.data as Record<string, any>[];
          if (!rows || rows.length === 0) {
            setImportNotice({
              type: 'error',
              message: 'File CSV kosong atau tidak memiliki baris data.',
            });
            return;
          }

          const newImportedLabels: LabelItem[] = [];
          let skippedCount = 0;
          let missingIdCount = 0;
          let missingPicCount = 0;

          const getField = (row: Record<string, any>, candidates: string[]) => {
            const keys = Object.keys(row);
            for (const c of candidates) {
              const target = c.toLowerCase().replace(/[\s_-]/g, '');
              const matchedKey = keys.find(
                (k) => k.trim().toLowerCase().replace(/[\s_-]/g, '') === target
              );
              if (matchedKey && row[matchedKey] !== undefined && row[matchedKey] !== null) {
                const val = String(row[matchedKey]).trim();
                if (val) return val;
              }
            }
            return '';
          };

          const validFormPic =
            picStore.trim() &&
            !isStoreOrOutletName(picStore.trim(), pengirimNama || defaultSenderName || '')
              ? picStore.trim()
              : '';

          for (let index = 0; index < rows.length; index++) {
            const row = rows[index];
            const rNama = getField(row, [
              'nama_penerima',
              'penerima_nama',
              'penerima',
              'nama',
              'recipient',
              'receiver',
              'customer',
            ]);
            const rAlamat = getField(row, [
              'alamat_penerima',
              'penerima_alamat',
              'alamat',
              'address',
              'lokasi',
              'alamat_lengkap',
            ]);
            const rTelp = getField(row, [
              'no_telp_penerima',
              'telp_penerima',
              'penerima_telp',
              'telepon',
              'no_telp',
              'telp',
              'no_hp',
              'phone',
              'hp',
            ]);
            const csvSenderName = getField(row, [
              'nama_pengirim',
              'pengirim_nama',
              'pengirim',
              'sender',
            ]);
            const csvSenderPhone = getField(row, [
              'no_telp_pengirim',
              'telp_pengirim',
              'pengirim_telp',
              'sender_phone',
            ]);
            const sNama = lockSenderName
              ? pengirimNama || defaultSenderName || 'CHOCOCHIPS'
              : csvSenderName || pengirimNama || defaultSenderName || 'CHOCOCHIPS';
            const sTelp = lockSenderPhone
              ? pengirimTelp ?? defaultSenderPhone ?? ''
              : csvSenderPhone || pengirimTelp || defaultSenderPhone || '';
            const csvPic = getField(row, [
              'nama_pic_store',
              'pic_store',
              'pic',
              'nama_pic',
              'staff',
              'input_by',
            ]);
            const resolvedPic = showPicStoreField
              ? csvPic && !isStoreOrOutletName(csvPic, sNama)
                ? csvPic
                : validFormPic
              : '';
            const rDeskripsi = getField(row, [
              'isi_paket',
              'deskripsi',
              'barang',
              'keterangan',
              'items',
              'paket',
            ]);
            const rJasaKirim =
              getField(row, [
                'pilihan_jasa_kirim',
                'jasa_kirim',
                'ekspedisi',
                'kurir',
                'courier',
                'logistic',
              ]) || getEffectiveJasaKirim();
            const customId = getField(row, [
              'id_paket',
              'no_sj',
              'no_nota',
              'kode_paket',
              'no_invoice',
              'invoice_no',
              'invoice',
              'nomor_invoice',
              'inv',
            ]);

            const rawQty = getField(row, ['jumlah_copy', 'qty', 'copy', 'jumlah', 'copies']);
            const itemQty = Math.max(1, parseInt(rawQty, 10) || 1);

            if (!rNama && !rAlamat) {
              skippedCount++;
              continue;
            }

            const baseId = isStoreMode ? customId : customId || generatePackageId();
            if (isStoreMode && !baseId) {
              missingIdCount += itemQty;
            }
            if (showPicStoreField && !resolvedPic) {
              missingPicCount += itemQty;
            }

            for (let c = 0; c < itemQty; c++) {
              const currentId = !baseId ? '' : itemQty > 1 ? `${baseId}-${c + 1}` : baseId;
              const qrText = currentId ? `Manual paket + ID: ${currentId}` : '';
              const qrDataUrl = qrText ? await createQrDataUrl(qrText) : '';

              newImportedLabels.push({
                id: `lbl_import_${Date.now()}_${index}_${c}_${Math.random().toString(36).substring(2, 7)}`,
                pengirim_nama: sNama,
                pengirim_telp: sTelp,
                penerima_nama: rNama || 'Tanpa Nama',
                penerima_telp: rTelp,
                penerima_alamat: rAlamat || '-',
                deskripsi: rDeskripsi,
                ekspedisi: rJasaKirim,
                resi: '',
                invoice_no: currentId,
                qr_content: qrText,
                qr_data_url: qrDataUrl,
                pic_store: showPicStoreField ? resolvedPic : undefined,
                source_mode: 'csv_import',
              });
            }
          }

          if (newImportedLabels.length === 0) {
            setImportNotice({
              type: 'error',
              message:
                'Tidak ada data valid yang dapat diimpor. Pastikan file CSV berisi kolom nama_penerima dan alamat_penerima.',
            });
            return;
          }

          setLabels((prev) => [...prev, ...newImportedLabels]);
          const parts = [`Berhasil mengimpor ${newImportedLabels.length} label dari CSV.`];
          if (skippedCount > 0) parts.push(`${skippedCount} baris kosong dilewati.`);
          if (missingIdCount > 0) {
            parts.push(`${missingIdCount} label belum ada ID Paket.`);
          }
          if (missingPicCount > 0) {
            parts.push(`${missingPicCount} label belum ada Nama PIC Store.`);
          }
          const hasWarn = missingIdCount > 0 || missingPicCount > 0;
          setImportNotice({
            type: hasWarn ? 'warning' : 'success',
            message: parts.join(' '),
          });
          if (onShowToast) {
            onShowToast(parts.join(' '), hasWarn ? 'warning' : 'success');
          }
          setTimeout(() => setImportNotice(null), 8000);
        } catch (err: any) {
          console.error(err);
          setImportNotice({
            type: 'error',
            message: `Gagal membaca isi file CSV: ${err?.message || 'Format tidak valid'}`,
          });
        } finally {
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      },
      error: (err) => {
        setImportNotice({ type: 'error', message: `Gagal membaca file CSV: ${err.message}` });
        if (fileInputRef.current) fileInputRef.current.value = '';
      },
    });
  };

  const validFormPicForBulk =
    showPicStoreField && picStore.trim() && !isPicInvalidStoreName ? picStore.trim() : '';

  return (
    <>
      <div className="space-y-3 print:hidden">
        {/* Notifikasi / Alert Banner */}
        {importNotice && (
          <div
            className={`p-3 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold border transition-all ${
              importNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : importNotice.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {importNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle
                  className={`w-4 h-4 shrink-0 ${
                    importNotice.type === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                />
              )}
              <span>{importNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              className="p-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              aria-label="Tutup pemberitahuan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Banner Mode Edit Histori */}
        {editingHistoryRecord && (
          <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-indigo-800 dark:text-indigo-200 min-w-0">
              <Edit2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Sedang mengedit data histori:{' '}
                <strong className="font-mono">{editingHistoryRecord.id_paket}</strong>
              </span>
            </div>
            {onCancelEditHistory && (
              <button
                type="button"
                onClick={() => {
                  setIdPaket(isStoreMode ? '' : generatePackageId());
                  setPenerimaNama('');
                  setPenerimaTelp('');
                  setPenerimaAlamat('');
                  setDeskripsi('');
                  onCancelEditHistory();
                }}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/60 cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>
        )}

        {/* Input CSV File Tersembunyi */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={handleFileUpload}
        />

        {/* Grid 2 Kolom: Form Input Label & Antrean Siap Simpan/Cetak */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* KOLOM KIRI: FORM INPUT */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl shadow-2xs border border-slate-200 dark:border-slate-800">
            {/* Header Form (Anti-Collision Flexbox) */}
            <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 rounded-t-2xl flex flex-wrap justify-between items-center gap-x-3 gap-y-2 min-w-0">
              <div className="flex items-center gap-2 min-w-[180px] flex-1">
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                  {isStoreMode ? 'Form Label Paket Store' : 'Form Input Label Paket'}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="h-8 px-2.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Unduh contoh Template CSV untuk input massal"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Template CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-2.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Impor data penerima massal dari file CSV"
                >
                  <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Import CSV</span>
                </button>

                {/* Dropdown Auto-Fill */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isAddressDropdownOpen;
                      setIsAddressDropdownOpen(next);
                      setConfirmDeleteAddrId(null);
                      if (next && addressBook.length === 0) {
                        void loadAddressBook(false);
                      }
                    }}
                    className="h-8 px-2.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Auto-Fill</span>
                    {addressBook.length > 0 && (
                      <span className="px-1.5 py-0 text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold rounded-full tabular-nums">
                        {addressBook.length}
                      </span>
                    )}
                    <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>

                  {isAddressDropdownOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40 bg-black/25 sm:bg-transparent"
                        onClick={() => setIsAddressDropdownOpen(false)}
                      />

                      <div className="fixed inset-x-0 bottom-0 z-50 p-3 pb-[calc(16px+env(safe-area-inset-bottom))] flex justify-center pointer-events-none sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:p-0 sm:block sm:w-96 sm:pointer-events-auto">
                        <div className="pointer-events-auto w-full max-w-md sm:max-w-none bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                          <div className="p-3 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Bookmark className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                  Alamat Tersimpan ({addressBook.length})
                                </h3>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void loadAddressBook(true)}
                                  disabled={isLoadingAddresses}
                                  className="text-[10.5px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                                  title="Muat ulang daftar alamat tersimpan"
                                >
                                  <RefreshCw
                                    className={`w-2.5 h-2.5 ${isLoadingAddresses ? 'animate-spin' : ''}`}
                                  />
                                  Muat Ulang
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsAddressDropdownOpen(false)}
                                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md cursor-pointer"
                                  aria-label="Tutup daftar alamat"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {addressBookAdapter?.scopeLabel && (
                              <div className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                <Lock className="w-2.5 h-2.5 shrink-0" />
                                <span>{addressBookAdapter.scopeLabel}</span>
                              </div>
                            )}
                          </div>

                          {/* Search Bar */}
                          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                              <input
                                type="text"
                                value={searchAddress}
                                onChange={(e) => setSearchAddress(e.target.value)}
                                placeholder="Cari penerima, telepon, alamat..."
                                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                              {searchAddress && (
                                <button
                                  type="button"
                                  onClick={() => setSearchAddress('')}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* List Alamat */}
                          <div className="max-h-72 overflow-y-auto p-2 divide-y divide-slate-100 dark:divide-slate-800">
                            {isLoadingAddresses ? (
                              <div className="p-6 flex flex-col items-center justify-center gap-2 text-slate-400">
                                <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
                                <span className="text-xs font-medium">Memuat daftar alamat...</span>
                              </div>
                            ) : filteredAddressBook.length === 0 ? (
                              <div className="p-4 text-center text-xs text-slate-500 space-y-1">
                                {searchAddress ? (
                                  <p>Tidak ada alamat yang cocok dengan &ldquo;{searchAddress}&rdquo;.</p>
                                ) : (
                                  <>
                                    <p className="font-bold text-slate-700 dark:text-slate-300">
                                      Belum ada alamat tersimpan.
                                    </p>
                                    <p className="text-[11px] text-slate-400 leading-snug">
                                      Simpan alamat dari form atau antrean agar bisa dipakai kembali lewat Auto-Fill.
                                    </p>
                                  </>
                                )}
                              </div>
                            ) : (
                              filteredAddressBook.map((item) => (
                                <div
                                  key={item.id}
                                  onClick={() => handleSelectAddress(item)}
                                  className="p-2.5 hover:bg-indigo-50/60 dark:hover:bg-slate-800/70 rounded-xl cursor-pointer group transition-colors relative"
                                >
                                  <div className="min-w-0 pr-8">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <h4 className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                        {item.nama_penerima}
                                      </h4>
                                      {item.no_telp && (
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                          ({item.no_telp})
                                        </span>
                                      )}
                                      {item.jasa_kirim && (
                                        <span className="px-1.5 py-0 text-[9.5px] bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded font-semibold">
                                          {item.jasa_kirim}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5 leading-snug">
                                      {item.alamat}
                                    </p>
                                    {item.keterangan && (
                                      <p className="text-[10px] text-indigo-600 dark:text-indigo-400 truncate mt-0.5 font-medium">
                                        Isi: {item.keterangan}
                                      </p>
                                    )}
                                  </div>

                                  {confirmDeleteAddrId === item.id ? (
                                    <div
                                      className="absolute top-2 right-2 flex items-center gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => void handleConfirmDeleteAddress(item.id)}
                                        className="px-1.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                      >
                                        Hapus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteAddrId(null)}
                                        className="px-1.5 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeleteAddrId(item.id);
                                      }}
                                      className="absolute top-2.5 right-2 p-1.5 bg-white dark:bg-slate-800 rounded-lg text-slate-400 hover:text-rose-500 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 opacity-75 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                                      title="Hapus alamat dari Auto-Fill"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleAddLabel} className="p-3 sm:p-4 space-y-3">
              {/* ID PAKET & JASA KIRIM */}
              <div className="bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 rounded-xl p-3 space-y-3">
                {/* 1. ID Paket */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      {isStoreMode ? (
                        <span>
                          ID Paket <span className="text-rose-500">*</span>
                        </span>
                      ) : (
                        <span>ID Paket (Otomatis)</span>
                      )}
                    </label>
                    {!isStoreMode && (
                      <button
                        type="button"
                        onClick={() => setIdPaket(generatePackageId())}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Acak Ulang
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={idPaket}
                    onChange={(e) => setIdPaket(e.target.value)}
                    required={isStoreMode}
                    placeholder={
                      isStoreMode
                        ? 'Ketik ID Paket manual (mis. No. SJ / No. Nota / Kode Paket)'
                        : 'Contoh: PKG-20260910-1234'
                    }
                    className="w-full h-9 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  />
                  <div className="flex items-center gap-1.5 mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                    <span className="shrink-0">Isi QR Code:</span>
                    <code className="px-1.5 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-[9.5px] font-mono text-indigo-600 dark:text-indigo-400 truncate">
                      Manual paket + ID: {idPaket.trim() || (isStoreMode ? '(isi ID Paket)' : 'PKG-...')}
                    </code>
                  </div>
                </div>

                {/* 2. Pilihan Jasa Kirim */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Pilihan Jasa Kirim
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadJasaKirim()}
                      disabled={isSyncingJasaKirim}
                      className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-2.5 h-2.5 ${isSyncingJasaKirim ? 'animate-spin' : ''}`}
                      />
                      {isSyncingJasaKirim ? 'Memuat...' : 'Muat Ulang'}
                    </button>
                  </div>

                  <div className="space-y-2">
                    <ResponsiveSelect
                      options={jasaKirimOptions}
                      value={isCustomJasaKirim ? '__CUSTOM__' : selectedJasaKirim}
                      onChange={(val) => {
                        if (val === '__CUSTOM__') {
                          setIsCustomJasaKirim(true);
                        } else {
                          setIsCustomJasaKirim(false);
                          setSelectedJasaKirim(val);
                        }
                      }}
                      ariaLabel="Pilih Jasa Kirim"
                      title="Pilih Jasa Kirim"
                      placeholder="Pilih jasa kirim..."
                      size="sm"
                      className="w-full"
                    />

                    {isCustomJasaKirim && (
                      <input
                        type="text"
                        value={customJasaKirim}
                        onChange={(e) => setCustomJasaKirim(e.target.value)}
                        placeholder="Ketik nama ekspedisi / kurir manual..."
                        className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded-lg focus:ring-2 focus:ring-emerald-500 text-slate-800 dark:text-slate-100"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Pengirim (+ Nama PIC Store non-cetak di mode Store) */}
              <div className="bg-slate-50/90 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Pengirim
                  </label>
                  {(lockSenderName || lockSenderPhone) && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-200/80 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300">
                      <Lock className="w-2.5 h-2.5 shrink-0" />
                      Sesuai Login Store
                    </span>
                  )}
                </div>
                {senderExtraSlot}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div className="flex flex-col">
                    <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1 h-4 leading-4">
                      Nama Pengirim
                    </label>
                    <input
                      type="text"
                      value={pengirimNama}
                      readOnly={lockSenderName}
                      onChange={(e) => {
                        if (!lockSenderName) setPengirimNama(e.target.value);
                      }}
                      placeholder="Nama Pengirim"
                      className={`w-full h-9 px-3 border rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500 ${
                        lockSenderName
                          ? 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-not-allowed'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                      }`}
                    />
                    {senderHelperText && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {senderHelperText}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col">
                    <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1 h-4 leading-4">
                      No. Telp Pengirim
                    </label>
                    <input
                      type="text"
                      value={pengirimTelp}
                      readOnly={lockSenderPhone}
                      onChange={(e) => {
                        if (!lockSenderPhone) setPengirimTelp(e.target.value);
                      }}
                      placeholder={lockSenderPhone ? '-' : 'Telp Pengirim (Opsional)'}
                      className={`w-full h-9 px-3 border rounded-lg text-xs font-medium font-mono focus:ring-2 focus:ring-indigo-500 ${
                        lockSenderPhone
                          ? 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-not-allowed'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                      }`}
                    />
                    {phoneHelperText && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {phoneHelperText}
                      </p>
                    )}
                  </div>
                </div>

                {/* Field Nama PIC Store (Khusus Mode Store — Tidak Ikut Tercetak di Label) */}
                {showPicStoreField && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>
                          Nama PIC Store <span className="text-rose-500">*</span>
                        </span>
                      </label>
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Tidak tercetak di label · Masuk rekap histori
                      </span>
                    </div>
                    <input
                      type="text"
                      value={picStore}
                      onChange={(e) => setPicStore(e.target.value)}
                      required
                      placeholder="Ketik nama staf yang menginput label..."
                      className={`w-full h-9 px-3 border rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 ${
                        isPicInvalidStoreName
                          ? 'border-rose-500 focus:ring-rose-500'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500'
                      }`}
                    />
                    {isPicInvalidStoreName ? (
                      <p className="text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                        Jangan diisi nama toko — ketik nama staf yang menginput label.
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        Hanya tercatat di histori sebagai penanda siapa yang menginput data.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Penerima */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Penerima <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="col-span-2 sm:col-span-1 relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={penerimaNama}
                      onChange={(e) => setPenerimaNama(e.target.value)}
                      placeholder="Nama Penerima"
                      required
                      className="w-full h-9 pl-9 pr-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={penerimaTelp}
                      onChange={(e) => setPenerimaTelp(e.target.value)}
                      placeholder="No. Telp / HP"
                      className="w-full h-9 pl-9 pr-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-2 relative">
                    <MapPin className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <textarea
                      value={penerimaAlamat}
                      onChange={(e) => setPenerimaAlamat(e.target.value)}
                      placeholder="Alamat Lengkap"
                      required
                      rows={3}
                      className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleSaveToAddressBook()}
                      disabled={isSavingAddress || !penerimaNama || !penerimaAlamat}
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingAddress ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      {addressBookAdapter ? 'Simpan ke Auto-Fill Saya' : 'Simpan ke Auto-Fill'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Detail Kiriman */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Detail Kiriman
                </label>
                <div className="relative">
                  <Package className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  <textarea
                    value={deskripsi}
                    onChange={(e) => setDeskripsi(e.target.value)}
                    placeholder="Isi Paket (Misal: 3x Kemeja Putih L, 1x Topi)"
                    rows={2}
                    className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Tombol Submit Form */}
              <div className="pt-1 flex gap-2.5 items-end">
                {!editingHistoryRecord && (
                  <div className="w-24 shrink-0">
                    <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Jumlah Copy
                    </label>
                    <NumberInput
                      min={1}
                      value={qty}
                      selectOnFocus
                      onValueChange={(val) => setQty(Math.max(1, val))}
                      className="w-full h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-center font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isSubmittingQueue}
                  className="flex-1 h-10 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {editingHistoryRecord ? (
                    <>
                      <Save className="w-4 h-4 shrink-0" />
                      <span>Simpan Perubahan Histori</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Tambah ke Antrean Cetak</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* KOLOM KANAN: ANTREAN SIAP SIMPAN & CETAK */}
          <div className="lg:col-span-5 lg:sticky lg:top-4 space-y-3">
            {/* Header Box Action */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl shadow-2xs border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Antrean Siap Cetak
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Total:{' '}
                    <strong className="text-indigo-600 dark:text-indigo-400 font-bold tabular-nums">
                      {labels.length}
                    </strong>{' '}
                    Lembar A6
                  </p>
                </div>
                {labels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLabels([])}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Kosongkan
                  </button>
                )}
              </div>

              {/* Aksi Sekunder (Neutral Outline — Anti-Pelangi) */}
              {labels.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {onSaveQueueOnly && (
                    <button
                      type="button"
                      onClick={() => void handleSaveQueueAction()}
                      disabled={isSubmittingQueue}
                      className="flex-1 min-w-[130px] h-9 px-3 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      title="Simpan antrean ke histori tanpa langsung mencetak"
                    >
                      {isSubmittingQueue ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <History className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <span>Simpan ke Histori</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleExportQueue}
                    className="flex-1 min-w-[100px] h-9 px-3 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    title="Unduh seluruh antrean ke file CSV"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveQueueToDatabase()}
                    disabled={isSavingQueue}
                    className="flex-1 min-w-[130px] h-9 px-3 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    title="Simpan semua alamat penerima dari antrean ke daftar Auto-Fill"
                  >
                    {isSavingQueue ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Save className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span>{addressBookAdapter ? 'Simpan Auto-Fill' : 'Simpan ke Auto-Fill'}</span>
                  </button>
                </div>
              )}

              {/* 1 Primary Solid CTA */}
              <button
                type="button"
                onClick={() => void handlePrint()}
                disabled={labels.length === 0 || isSubmittingQueue}
                className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition-colors shadow-xs disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmittingQueue ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Printer className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {onSaveAndPrintQueue
                    ? `Simpan & Cetak ${labels.length} Label A6`
                    : `Cetak ${labels.length} Label A6`}
                </span>
              </button>

              {enableLocalDraft && labels.length > 0 && (
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 text-center">
                  Draft antrean tersimpan otomatis di perangkat · aman saat reload atau pindah tab.
                </p>
              )}
            </div>

            {/* Quick Bulk Apply PIC Store Bar (bila ada hasil CSV tanpa PIC) */}
            {showPicStoreField && missingPicCountInQueue > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {missingPicCountInQueue} label belum memiliki Nama PIC Store
                  </span>
                </div>
                {validFormPicForBulk ? (
                  <button
                    type="button"
                    onClick={() => handleApplyBulkPicToQueue(validFormPicForBulk)}
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100/60 cursor-pointer truncate"
                  >
                    Terapkan PIC &ldquo;{validFormPicForBulk}&rdquo; ke {missingPicCountInQueue} label
                  </button>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={bulkPicInput}
                        onChange={(e) => setBulkPicInput(e.target.value)}
                        placeholder="Ketik Nama PIC staf..."
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyBulkPicToQueue(bulkPicInput)}
                        className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Terapkan
                      </button>
                    </div>
                    {isBulkPicInvalidStoreName && (
                      <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">
                        Jangan diisi nama toko — ketik nama staf.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* List Item Antrean */}
            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-0.5">
              {labels.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-slate-400 dark:text-slate-500 space-y-2">
                  <Package className="w-9 h-9 mx-auto stroke-1 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                    Antrean Masih Kosong
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Isi formulir di samping atau klik <strong>Import CSV</strong> untuk menambahkan banyak label sekaligus.
                  </p>
                </div>
              ) : (
                labels.map((lbl, idx) => {
                  const hasInvalidPic =
                    showPicStoreField &&
                    (!String(lbl.pic_store || '').trim() ||
                      isStoreOrOutletName(String(lbl.pic_store || '').trim(), lbl.pengirim_nama || ''));
                  return (
                    <div
                      key={lbl.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="w-5 h-5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {lbl.penerima_nama}
                          </h4>
                          {lbl.ekspedisi && (
                            <span className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded text-[9.5px] font-semibold">
                              {lbl.ekspedisi}
                            </span>
                          )}
                          {lbl.invoice_no ? (
                            <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                              {lbl.invoice_no}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9.5px] font-bold">
                              ID kosong
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1">
                          {lbl.penerima_alamat}
                        </p>
                        {showPicStoreField && (
                          <div className="flex items-center gap-1.5 pt-0.5">
                            {hasInvalidPic ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[9.5px] font-bold">
                                PIC kosong
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                                <UserCheck className="w-3 h-3 text-indigo-500 shrink-0" />
                                <span>PIC: {lbl.pic_store}</span>
                                <span className="text-slate-400">· tidak tercetak</span>
                              </span>
                            )}
                          </div>
                        )}
                        {lbl.deskripsi && (
                          <p className="text-[10.5px] text-indigo-600 dark:text-indigo-400 truncate">
                            Isi: {lbl.deskripsi}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditLabel(lbl.id)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Edit / Tarik Kembali ke Form"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveLabel(lbl.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Hapus dari antrean"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Render area cetak internal HANYA bila parent tidak mengambil alih cetak tunggal */}
      {!hasExternalPrintHandler && (
        <LabelPaketA6PrintArea
          labels={labels}
          printAreaId={effectivePrintAreaId}
          isPrintingActive={isPrintingActive}
        />
      )}
    </>
  );
};
