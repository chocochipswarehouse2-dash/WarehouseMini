import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Store } from 'lucide-react';
import { UserSession } from '../../../types';
import { LabelPaketTab } from '../../CetakLabel/LabelPaketTab';
import { ResponsiveSelect, ResponsiveSelectOption } from '../../common/ResponsiveSelect';
import {
  DEFAULT_OUTLETS,
  getAllStoreContacts,
  getFullStoreName,
  getStoreContact,
} from '../../../services/gasManualShipment';
import { supabaseFetch } from '../../../services/supabase';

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
  const [contactsVersion, setContactsVersion] = useState(0);
  const [storePhone, setStorePhone] = useState('');
  const [adminSelectedStore, setAdminSelectedStore] = useState<string>('');
  const [adminPhone, setAdminPhone] = useState<string>('');
  const fetchedUserPhoneRef = useRef(false);

  // Dengarkan perubahan direktori kontak store lokal (0 byte egress)
  useEffect(() => {
    const onContactsUpdated = () => setContactsVersion((v) => v + 1);
    window.addEventListener('wms_store_contacts_updated', onContactsUpdated);
    return () => window.removeEventListener('wms_store_contacts_updated', onContactsUpdated);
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

  // Daftar opsi Store untuk mode Admin / Warehouse (di dalam useMemo agar bebas TDZ lintas chunk)
  const storeOptions = useMemo<ResponsiveSelectOption[]>(() => {
    if (isStoreUser) return [];
    const contacts = getAllStoreContacts();
    const seen = new Set<string>();
    const options: ResponsiveSelectOption[] = [
      { value: '', label: 'CHOCOCHIPS (Manual / Bebas)', description: 'Isi nama & nomor telepon pengirim secara bebas' },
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

  const lockSenderName = isStoreUser && Boolean(resolvedStoreName);
  const lockSenderPhone = isStoreUser && Boolean(storePhone);

  const effectiveSenderName = isStoreUser
    ? resolvedStoreName
    : (adminSelectedStore || 'CHOCOCHIPS');
  const effectiveSenderPhone = isStoreUser ? storePhone : adminPhone;

  const senderExtraSlot = !isStoreUser ? (
    <div className="pb-1">
      <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
        {userIsAdmin ? 'Pilih Store Pengirim (Pratinjau / Bantu Cetak)' : 'Pilih Store Pengirim'}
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

  return (
    <div className="space-y-2.5">
      <LabelPaketTab
        mode="store"
        defaultSenderName={effectiveSenderName}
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
        printSessionKey="store_label_paket"
        printAreaId="print-area-paket-store"
        onShowToast={onShowToast}
      />
    </div>
  );
};
