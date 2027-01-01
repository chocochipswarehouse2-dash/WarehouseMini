import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, History, Store } from 'lucide-react';
import { UserSession } from '../../../types';
import {
  LabelPaketTab,
  AddressBookAdapter,
  LabelPaketPrefillDraft,
} from '../../CetakLabel/LabelPaketTab';
import {
  LabelItem,
  LabelPaketA6PrintArea,
  createQrDataUrl,
} from '../../CetakLabel/LabelPaketPrintArea';
import { ResponsiveSelect, ResponsiveSelectOption } from '../../common/ResponsiveSelect';
import { ExpandingTabItem, MobileExpandingTabs } from '../../common/MobileExpandingTabs';
import {
  DEFAULT_OUTLETS,
  getAllStoreContacts,
  getFullStoreName,
  getStoreContact,
} from '../../../services/gasManualShipment';
import {
  StoreLabelPaketRecord,
  deleteStoreLabelAddress,
  deleteStoreLabelPaketRecord,
  fetchStoreLabelAddresses,
  fetchStoreLabelPaketHistory,
  saveStoreLabelAddressesBatch,
  saveStoreLabelPaketBatch,
} from '../../../services/storeServicesHubService';
import { supabaseFetch } from '../../../services/supabase';
import { getStoreCode } from '../../../utils/transactionGenerator';
import {
  claimPrintSession,
  subscribePrintSessionClaim,
} from '../../../utils/printSessionGuard';
import { StoreLabelPaketHistoryPanel } from './StoreLabelPaketHistoryPanel';

type StoreLabelViewMode = 'input' | 'history';

const PRINT_SESSION_KEY = 'store_label_paket';
const PRINT_AREA_ID = 'print-area-paket-store';

interface StoreLabelPaketSectionProps {
  session: UserSession | null;
  isStoreUser: boolean;
  userAssignedStore: string;
  userIsAdmin: boolean;
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const StoreLabelPaketSection: React.FC<StoreLabelPaketSectionProps> = ({
  session,
  isStoreUser,
  userAssignedStore,
  userIsAdmin,
  onShowToast,
}) => {
  const [activeView, setActiveView] = useState<StoreLabelViewMode>('input');
  const [contactsVersion, setContactsVersion] = useState(0);
  const [storePhone, setStorePhone] = useState('');
  const [adminSelectedStore, setAdminSelectedStore] = useState<string>('');
  const [adminPhone, setAdminPhone] = useState<string>('');
  const fetchedUserPhoneRef = useRef(false);

  // Histori Label Paket State (terisolasi ketat per user login; admin default Data Saya)
  const [adminViewAllStores, setAdminViewAllStores] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<StoreLabelPaketRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [submittingQueue, setSubmittingQueue] = useState(false);
  const [printingBusy, setPrintingBusy] = useState(false);
  const [editingHistoryRecord, setEditingHistoryRecord] =
    useState<StoreLabelPaketRecord | null>(null);
  const [prefillDraft, setPrefillDraft] = useState<LabelPaketPrefillDraft | null>(null);

  // Single Print Area Owner (dipakai bersama oleh tab Buat Label & Cetak Ulang Histori)
  const [printLabels, setPrintLabels] = useState<LabelItem[]>([]);
  const [isPrintingActive, setIsPrintingActive] = useState(false);

  const ownerUsername = useMemo(
    () => String(session?.username || '').trim().toLowerCase(),
    [session?.username]
  );

  // Dengarkan perubahan direktori kontak store lokal (0 byte egress)
  useEffect(() => {
    const onContactsUpdated = () => setContactsVersion((v) => v + 1);
    window.addEventListener('wms_store_contacts_updated', onContactsUpdated);
    return () => window.removeEventListener('wms_store_contacts_updated', onContactsUpdated);
  }, []);

  // Isolasi sesi cetak A6 antar tab Keep-Alive
  useEffect(() => {
    const unsub = subscribePrintSessionClaim(PRINT_SESSION_KEY, () => {
      setIsPrintingActive(false);
    });
    const onAfterPrint = () => setIsPrintingActive(false);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      unsub();
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  // Resolusi nama Store sesuai akun login Store
  const resolvedStoreName = useMemo(() => {
    if (!isStoreUser) return '';
    return (
      userAssignedStore ||
      getFullStoreName(session?.store_name || session?.store_code || session?.username || '') ||
      session?.name ||
      ''
    );
  }, [isStoreUser, userAssignedStore, session]);

  const effectiveStoreName = useMemo(() => {
    if (isStoreUser) return resolvedStoreName;
    return adminSelectedStore || 'CHOCOCHIPS';
  }, [isStoreUser, resolvedStoreName, adminSelectedStore]);

  const effectiveStoreCode = useMemo(() => {
    if (!effectiveStoreName || effectiveStoreName === 'CHOCOCHIPS') return '';
    return String(getStoreCode(effectiveStoreName) || session?.store_code || '')
      .trim()
      .toUpperCase();
  }, [effectiveStoreName, session?.store_code]);

  // Resolusi nomor telepon Store login (direktori kontak -> session.no_hp -> 1x lookup wms_users)
  useEffect(() => {
    if (!isStoreUser) return;
    let isMounted = true;

    const resolvePhone = async () => {
      const contact = resolvedStoreName ? getStoreContact(resolvedStoreName) : null;
      const officialWa = contact?.no_wa?.trim() || '';
      if (officialWa) {
        if (isMounted) setStorePhone(officialWa);
        return;
      }

      const sessionPhone = session?.no_hp?.trim() || '';
      if (sessionPhone) {
        if (isMounted) setStorePhone(sessionPhone);
        return;
      }

      if (fetchedUserPhoneRef.current || !session?.username) return;
      fetchedUserPhoneRef.current = true;
      try {
        const users = await supabaseFetch<Array<{ no_hp?: string }>>(
          'wms_users',
          'GET',
          null,
          `select=no_hp&username=eq.${encodeURIComponent(session.username)}&limit=1`
        );
        const dbPhone = users?.[0]?.no_hp?.trim() || '';
        if (isMounted && dbPhone) {
          setStorePhone(dbPhone);
        }
      } catch {
        // Fallback aman: biarkan kosong agar Store dapat mengisi manual
      }
    };

    void resolvePhone();
    return () => {
      isMounted = false;
    };
  }, [isStoreUser, resolvedStoreName, session?.no_hp, session?.username, contactsVersion]);

  // Load histori terisolasi per user login (anti-leakage saat ganti login)
  const loadHistory = useCallback(
    async (forceRefresh = false) => {
      if (!ownerUsername && !(userIsAdmin && adminViewAllStores)) {
        setHistoryRecords([]);
        return;
      }
      setHistoryLoading(true);
      try {
        const { items } = await fetchStoreLabelPaketHistory({
          ownerUsername,
          includeAllStores: userIsAdmin && adminViewAllStores,
          forceRefresh,
        });
        setHistoryRecords(items);
      } catch {
        onShowToast('Gagal memuat histori label paket.', 'error');
      } finally {
        setHistoryLoading(false);
      }
    },
    [ownerUsername, userIsAdmin, adminViewAllStores, onShowToast]
  );

  useEffect(() => {
    setHistoryRecords([]);
    setEditingHistoryRecord(null);
    void loadHistory(false);
  }, [loadHistory]);

  // Auto-Fill terisolasi ketat per user login (semua login: Store, Warehouse, Admin)
  const addressBookAdapter = useMemo<AddressBookAdapter>(
    () => ({
      scopeLabel: ownerUsername ? `Khusus akun @${ownerUsername}` : 'Terisolasi per akun login',
      fetchList: async (forceRefresh = false) => {
        const rows = await fetchStoreLabelAddresses(ownerUsername, forceRefresh);
        return rows.map((r) => ({
          id: r.id,
          nama_penerima: r.nama_penerima,
          no_telp: r.no_telp,
          alamat: r.alamat,
          keterangan: r.keterangan,
          jasa_kirim: r.jasa_kirim,
          created_at: r.created_at,
        }));
      },
      saveItems: async (items) => {
        const res = await saveStoreLabelAddressesBatch({
          ownerUsername,
          storeName: effectiveStoreName,
          storeCode: effectiveStoreCode,
          items: items.map((it) => ({
            nama_penerima: it.nama_penerima,
            no_telp: it.no_telp,
            alamat: it.alamat,
            keterangan: it.keterangan,
            jasa_kirim: it.jasa_kirim,
          })),
        });
        return { success: res.success, message: res.message };
      },
      deleteItem: async (id) => {
        return deleteStoreLabelAddress(ownerUsername, id);
      },
    }),
    [ownerUsername, effectiveStoreName, effectiveStoreCode]
  );

  // Daftar opsi Store untuk mode Admin / Warehouse (di dalam useMemo agar bebas TDZ lintas chunk)
  const storeOptions = useMemo<ResponsiveSelectOption[]>(() => {
    if (isStoreUser) return [];
    const contacts = getAllStoreContacts();
    const seen = new Set<string>();
    const options: ResponsiveSelectOption[] = [
      {
        value: '',
        label: 'CHOCOCHIPS (Manual / Bebas)',
        description: 'Isi nama & nomor telepon pengirim secara bebas',
      },
    ];

    const addOption = (name: string, code?: string, phone?: string) => {
      const cleanName = String(name || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      options.push({
        value: cleanName,
        label: cleanName,
        code: code && code !== 'STORE' ? code : undefined,
        description: phone ? `Telp: ${phone}` : undefined,
      });
    };

    DEFAULT_OUTLETS.forEach((outlet) => {
      const c = contacts[outlet.nama];
      addOption(outlet.nama, c?.kode || outlet.kode, c?.no_wa);
    });
    Object.values(contacts).forEach((c) => {
      if (c?.nama) addOption(c.nama, c.kode, c.no_wa);
    });

    return options;
  }, [isStoreUser, contactsVersion]);

  const handleSelectAdminStore = (value: string) => {
    setAdminSelectedStore(value);
    if (!value) {
      setAdminPhone('');
      return;
    }
    const contact = getStoreContact(value);
    setAdminPhone(contact?.no_wa?.trim() || '');
  };

  // Helper tunggal untuk memicu cetak A6 (bebas duplikasi area cetak)
  const triggerStoreA6Print = useCallback(
    async (rawItems: LabelItem[]) => {
      if (rawItems.length === 0) return;
      const prepared: LabelItem[] = [];
      for (const item of rawItems) {
        const qrText = item.qr_content || (item.invoice_no ? `Manual paket + ID: ${item.invoice_no}` : '');
        const qrDataUrl =
          item.qr_data_url || (qrText ? await createQrDataUrl(qrText) : '');
        // Pastikan pic_store tidak diteruskan ke objek cetak
        prepared.push({
          id: item.id,
          pengirim_nama: item.pengirim_nama,
          pengirim_telp: item.pengirim_telp,
          penerima_nama: item.penerima_nama,
          penerima_telp: item.penerima_telp,
          penerima_alamat: item.penerima_alamat,
          deskripsi: item.deskripsi,
          ekspedisi: item.ekspedisi,
          resi: item.resi || '',
          invoice_no: item.invoice_no,
          qr_content: qrText,
          qr_data_url: qrDataUrl,
        });
      }

      setPrintLabels(prepared);
      claimPrintSession(PRINT_SESSION_KEY);
      setIsPrintingActive(true);
      setTimeout(() => {
        try {
          window.print();
        } catch (err) {
          setIsPrintingActive(false);
          console.error('Print error:', err);
          onShowToast(
            'Gagal membuka dialog cetak. Jika dibuka di dalam frame pratinjau, buka aplikasi di tab baru untuk mencetak.',
            'error'
          );
        }
      }, 300);
    },
    [onShowToast]
  );

  // Simpan antrean ke histori (+ opsi langsung cetak A6)
  const handlePersistQueue = useCallback(
    async (items: LabelItem[], andPrint: boolean): Promise<boolean> => {
      if (items.length === 0) return false;
      if (!ownerUsername) {
        onShowToast('Sesi login tidak ditemukan. Silakan login ulang.', 'error');
        return false;
      }

      setSubmittingQueue(true);
      try {
        const nowIso = new Date().toISOString();
        const recordsToSave: StoreLabelPaketRecord[] = items.map((lbl, idx) => {
          const sender = lbl.pengirim_nama || effectiveStoreName || 'CHOCOCHIPS';
          const code =
            sender && sender !== 'CHOCOCHIPS'
              ? String(getStoreCode(sender) || effectiveStoreCode || '')
                  .trim()
                  .toUpperCase()
              : effectiveStoreCode;
          return {
            id: `lblh_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
            id_paket: lbl.invoice_no.trim(),
            store_name: sender,
            store_code: code,
            created_by_username: ownerUsername,
            pic_store: String(lbl.pic_store || '').trim(),
            pengirim_nama: sender,
            pengirim_telp: lbl.pengirim_telp || '',
            penerima_nama: lbl.penerima_nama.trim(),
            penerima_telp: lbl.penerima_telp || '',
            penerima_alamat: lbl.penerima_alamat.trim(),
            deskripsi: lbl.deskripsi || '',
            ekspedisi: lbl.ekspedisi || '',
            qr_content: lbl.qr_content || `Manual paket + ID: ${lbl.invoice_no.trim()}`,
            print_count: andPrint ? 1 : 0,
            last_printed_at: andPrint ? nowIso : null,
            source_mode: lbl.source_mode === 'csv_import' ? 'csv_import' : 'manual',
            created_at: nowIso,
            updated_at: nowIso,
          };
        });

        const saved = await saveStoreLabelPaketBatch(
          recordsToSave,
          userIsAdmin && adminViewAllStores ? 'all' : `user:${ownerUsername}`
        );

        setHistoryRecords((prev) => {
          const ids = new Set(saved.map((s) => s.id));
          return [...saved, ...prev.filter((r) => !ids.has(r.id))];
        });

        if (andPrint) {
          onShowToast(
            `${saved.length} label tersimpan ke histori & membuka cetak A6.`,
            'success'
          );
          await triggerStoreA6Print(items);
        } else {
          onShowToast(
            `${saved.length} label tersimpan ke Histori Label (belum dicetak).`,
            'success'
          );
        }
        return true;
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal menyimpan histori label paket.', 'error');
        return false;
      } finally {
        setSubmittingQueue(false);
      }
    },
    [
      ownerUsername,
      effectiveStoreName,
      effectiveStoreCode,
      userIsAdmin,
      adminViewAllStores,
      onShowToast,
      triggerStoreA6Print,
    ]
  );

  // Simpan Perubahan Edit Histori
  const handleSaveEditHistory = useCallback(
    async (updated: LabelItem): Promise<boolean> => {
      if (!editingHistoryRecord) return false;
      setSubmittingQueue(true);
      try {
        const nowIso = new Date().toISOString();
        const patched: StoreLabelPaketRecord = {
          ...editingHistoryRecord,
          id_paket: updated.invoice_no.trim(),
          pengirim_nama: updated.pengirim_nama.trim(),
          pengirim_telp: updated.pengirim_telp.trim(),
          pic_store: String(updated.pic_store || editingHistoryRecord.pic_store || '').trim(),
          penerima_nama: updated.penerima_nama.trim(),
          penerima_telp: updated.penerima_telp.trim(),
          penerima_alamat: updated.penerima_alamat.trim(),
          deskripsi: updated.deskripsi.trim(),
          ekspedisi: updated.ekspedisi.trim(),
          qr_content: `Manual paket + ID: ${updated.invoice_no.trim()}`,
          updated_at: nowIso,
        };
        const [saved] = await saveStoreLabelPaketBatch(
          [patched],
          userIsAdmin && adminViewAllStores ? 'all' : `user:${ownerUsername}`
        );
        if (saved) {
          setHistoryRecords((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
        }
        setEditingHistoryRecord(null);
        setActiveView('history');
        onShowToast(`Perubahan histori ${patched.id_paket} tersimpan.`, 'success');
        return true;
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal memperbarui data histori.', 'error');
        return false;
      } finally {
        setSubmittingQueue(false);
      }
    },
    [editingHistoryRecord, ownerUsername, userIsAdmin, adminViewAllStores, onShowToast]
  );

  // Cetak Ulang dari Histori (menaikkan print_count + last_printed_at)
  const handleReprintLabels = useCallback(
    async (items: StoreLabelPaketRecord[]) => {
      if (items.length === 0) return;
      setPrintingBusy(true);
      try {
        const nowIso = new Date().toISOString();
        const updatedRecords: StoreLabelPaketRecord[] = items.map((r) => ({
          ...r,
          print_count: (Number(r.print_count) || 0) + 1,
          last_printed_at: nowIso,
          updated_at: nowIso,
        }));

        // Update histori print_count dalam 1 batch upsert (tetap cetak walau offline bila gagal?)
        try {
          const saved = await saveStoreLabelPaketBatch(
            updatedRecords,
            userIsAdmin && adminViewAllStores ? 'all' : `user:${ownerUsername}`
          );
          const map = new Map(saved.map((s) => [s.id, s]));
          setHistoryRecords((prev) => prev.map((r) => map.get(r.id) || r));
        } catch (err: any) {
          onShowToast(
            err?.message || 'Gagal memperbarui jumlah cetak, melanjutkan pratinjau cetak.',
            'warning'
          );
        }

        const labelItems: LabelItem[] = items.map((r) => ({
          id: r.id,
          pengirim_nama: r.pengirim_nama || r.store_name || 'CHOCOCHIPS',
          pengirim_telp: r.pengirim_telp || '',
          penerima_nama: r.penerima_nama,
          penerima_telp: r.penerima_telp || '',
          penerima_alamat: r.penerima_alamat,
          deskripsi: r.deskripsi || '',
          ekspedisi: r.ekspedisi || '',
          resi: '',
          invoice_no: r.id_paket,
          qr_content: r.qr_content || `Manual paket + ID: ${r.id_paket}`,
        }));

        await triggerStoreA6Print(labelItems);
      } finally {
        setPrintingBusy(false);
      }
    },
    [ownerUsername, userIsAdmin, adminViewAllStores, onShowToast, triggerStoreA6Print]
  );

  const handleDuplicateToForm = useCallback((record: StoreLabelPaketRecord) => {
    setEditingHistoryRecord(null);
    setPrefillDraft({
      token: Date.now(),
      penerima_nama: record.penerima_nama,
      penerima_telp: record.penerima_telp || '',
      penerima_alamat: record.penerima_alamat,
      deskripsi: record.deskripsi || '',
      ekspedisi: record.ekspedisi || '',
      pic_store: record.pic_store || '',
    });
    setActiveView('input');
    onShowToast('Data penerima dimuat ke form. Isi ID Paket baru lalu tambahkan.', 'info');
  }, [onShowToast]);

  const handleSaveRecipientToAutoFill = useCallback(
    async (record: StoreLabelPaketRecord) => {
      const res = await saveStoreLabelAddressesBatch({
        ownerUsername,
        storeName: record.store_name || effectiveStoreName,
        storeCode: record.store_code || effectiveStoreCode,
        items: [
          {
            nama_penerima: record.penerima_nama,
            no_telp: record.penerima_telp || '',
            alamat: record.penerima_alamat,
            keterangan: record.deskripsi || '',
            jasa_kirim: record.ekspedisi || '',
          },
        ],
      });
      onShowToast(res.message, res.success ? 'success' : 'error');
    },
    [ownerUsername, effectiveStoreName, effectiveStoreCode, onShowToast]
  );

  const handleDeleteHistoryRecord = useCallback(
    async (record: StoreLabelPaketRecord) => {
      try {
        await deleteStoreLabelPaketRecord({
          id: record.id,
          ownerUsername,
          allowAnyOwner: userIsAdmin && adminViewAllStores,
        });
        setHistoryRecords((prev) => prev.filter((r) => r.id !== record.id));
        onShowToast(`Histori label ${record.id_paket} berhasil dihapus.`, 'info');
      } catch (err: any) {
        onShowToast(err?.message || 'Gagal menghapus histori label.', 'error');
      }
    },
    [ownerUsername, userIsAdmin, adminViewAllStores, onShowToast]
  );

  const lockSenderName = isStoreUser && Boolean(resolvedStoreName);
  const lockSenderPhone = isStoreUser && Boolean(storePhone);
  const effectiveSenderPhone = isStoreUser ? storePhone : adminPhone;

  const senderExtraSlot = !isStoreUser ? (
    <div className="pb-1">
      <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
        {userIsAdmin
          ? 'Pilih Store Pengirim (Pratinjau / Bantu Cetak)'
          : 'Pilih Store Pengirim'}
      </label>
      <ResponsiveSelect
        options={storeOptions}
        value={adminSelectedStore}
        onChange={handleSelectAdminStore}
        ariaLabel="Pilih Store Pengirim"
        title="Pilih Store Pengirim"
        placeholder="Pilih store atau isi manual..."
        icon={<Store className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
        size="sm"
        className="w-full"
      />
    </div>
  ) : undefined;

  const viewTabs = useMemo<ExpandingTabItem<StoreLabelViewMode>[]>(
    () => [
      {
        id: 'input',
        label: editingHistoryRecord ? 'Edit Label' : 'Buat Label',
        shortLabel: editingHistoryRecord ? 'Edit' : 'Buat Label',
        icon: FileText,
        buttonId: 'tab-store-label-input',
      },
      {
        id: 'history',
        label: 'Histori Label',
        shortLabel: 'Histori',
        icon: History,
        badge: historyRecords.length > 0 ? historyRecords.length : null,
        buttonId: 'tab-store-label-history',
      },
    ],
    [editingHistoryRecord, historyRecords.length]
  );

  return (
    <div className="space-y-3">
      {/* Sub-Tab Switcher: Buat Label | Histori Label */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2">
        <MobileExpandingTabs<StoreLabelViewMode>
          items={viewTabs}
          activeId={activeView}
          onChange={(id) => setActiveView(id)}
          ariaLabel="Mode Label Paket Store"
          variant="pill"
          expandOnMobile={false}
        />
      </div>

      {/* Tab 1: Form Input & Antrean (Tetap mounted agar antrean tidak hilang saat cek histori) */}
      <div className={activeView === 'input' ? 'block print:hidden' : 'hidden print:hidden'}>
        <LabelPaketTab
          mode="store"
          ownerUsername={ownerUsername}
          addressBookAdapter={addressBookAdapter}
          requirePicStore={true}
          defaultSenderName={effectiveStoreName}
          defaultSenderPhone={effectiveSenderPhone}
          lockSenderName={lockSenderName}
          lockSenderPhone={lockSenderPhone}
          senderHelperText={
            isStoreUser
              ? lockSenderName
                ? 'Otomatis sesuai akun Store yang sedang login.'
                : 'Nama Store belum terhubung di akun ini. Silakan ketik manual.'
              : 'Dapat diubah bebas oleh Admin / Warehouse.'
          }
          phoneHelperText={
            isStoreUser
              ? lockSenderPhone
                ? 'Otomatis sesuai kontak Store yang sedang login.'
                : 'No. Telp Store belum terdaftar — silakan ketik manual.'
              : 'Terisi otomatis saat memilih Store (tetap bisa diedit).'
          }
          senderExtraSlot={senderExtraSlot}
          printSessionKey={PRINT_SESSION_KEY}
          printAreaId={PRINT_AREA_ID}
          editingHistoryRecord={editingHistoryRecord}
          onCancelEditHistory={() => setEditingHistoryRecord(null)}
          onSaveEditHistory={handleSaveEditHistory}
          prefillDraft={prefillDraft}
          onSaveQueueOnly={(items) => handlePersistQueue(items, false)}
          onSaveAndPrintQueue={(items) => handlePersistQueue(items, true)}
          isSubmittingQueue={submittingQueue}
          onShowToast={onShowToast}
        />
      </div>

      {/* Tab 2: Histori Input Label Paket */}
      {activeView === 'history' && (
        <StoreLabelPaketHistoryPanel
          records={historyRecords}
          loading={historyLoading}
          printingBusy={printingBusy}
          session={session}
          isStoreUser={isStoreUser}
          userIsAdmin={userIsAdmin}
          adminViewAllStores={adminViewAllStores}
          onToggleAdminScope={setAdminViewAllStores}
          onRefresh={(force) => void loadHistory(force)}
          onCreateNew={() => {
            setEditingHistoryRecord(null);
            setActiveView('input');
          }}
          onReprintLabels={handleReprintLabels}
          onEditRecord={(rec) => {
            setEditingHistoryRecord(rec);
            setActiveView('input');
          }}
          onDuplicateToForm={handleDuplicateToForm}
          onSaveRecipientToAutoFill={handleSaveRecipientToAutoFill}
          onDeleteRecord={handleDeleteHistoryRecord}
        />
      )}

      {/* Single Print Area Owner (#print-area-paket-store) — Nama PIC Store TIDAK PERNAH dicetak */}
      <LabelPaketA6PrintArea
        labels={printLabels}
        printAreaId={PRINT_AREA_ID}
        isPrintingActive={isPrintingActive}
      />
    </div>
  );
};
