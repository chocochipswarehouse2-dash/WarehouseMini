import { supabaseFetch } from './supabase';

export interface AddressData {
  id: string;
  nama_penerima: string;
  no_telp: string;
  alamat: string;
  keterangan?: string;
  jasa_kirim?: string;
  created_at?: string;
}

const ADDRESS_CACHE_TTL_MS = 60_000;
let addressCache: { items: AddressData[]; fetchedAt: number } | null = null;
let inflightAddressFetch: Promise<AddressData[]> | null = null;

export function invalidateDataAlamatCache(): void {
  addressCache = null;
}

export async function fetchDataAlamatList(forceRefresh = false): Promise<AddressData[]> {
  const now = Date.now();
  if (!forceRefresh && addressCache && now - addressCache.fetchedAt < ADDRESS_CACHE_TTL_MS) {
    return addressCache.items;
  }

  if (!forceRefresh && inflightAddressFetch) {
    return inflightAddressFetch;
  }

  const run = (async (): Promise<AddressData[]> => {
    try {
      const data = await supabaseFetch<any[]>(
        'address_book',
        'GET',
        null,
        'select=id,nama_penerima,no_telp,alamat,keterangan,jasa_kirim,created_at&order=created_at.desc&limit=500'
      );
      if (data && Array.isArray(data)) {
        const items = data.map((row) => ({
          id: String(row.id),
          nama_penerima: String(row.nama_penerima || '').trim(),
          no_telp: String(row.no_telp || '').trim(),
          alamat: String(row.alamat || '').trim(),
          keterangan: String(row.keterangan || '').trim(),
          jasa_kirim: row.jasa_kirim ? String(row.jasa_kirim).trim() : '',
          created_at: row.created_at || '',
        }));
        addressCache = { items, fetchedAt: Date.now() };
        return items;
      }
    } catch (err) {
      console.warn('Gagal memuat alamat dari Supabase:', err);
    }
    return addressCache?.items || [];
  })();

  inflightAddressFetch = run;
  try {
    return await run;
  } finally {
    if (inflightAddressFetch === run) {
      inflightAddressFetch = null;
    }
  }
}

export async function saveDataAlamatList(newItems: Omit<AddressData, 'id'>[]): Promise<{ success: boolean; message: string }> {
  try {
    const payload = newItems.map((item) => {
      const { id, ...rest } = item as any;
      return {
        ...rest,
        created_at: item.created_at || new Date().toISOString(),
      };
    });
    await supabaseFetch('address_book', 'POST', payload);
    invalidateDataAlamatCache();
    return { success: true, message: 'Berhasil menyimpan data ke address_book Supabase' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal menyimpan ke address_book' };
  }
}

export async function deleteDataAlamatItem(id: string | number): Promise<{ success: boolean; message: string }> {
  try {
    await supabaseFetch('address_book', 'DELETE', null, `id=eq.${encodeURIComponent(String(id))}`);
    invalidateDataAlamatCache();
    return { success: true, message: 'Berhasil menghapus dari address_book Supabase' };
  } catch (err: any) {
    return { success: false, message: err.message || 'Gagal menghapus item dari address_book' };
  }
}
