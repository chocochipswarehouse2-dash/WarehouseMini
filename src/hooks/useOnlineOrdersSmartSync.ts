import { useEffect, useRef } from 'react';
import {
  OnlineArchiveCounts,
  OnlineMarketplace,
  OnlineOrder,
  fetchOnlineOrders,
} from '../services/onlineFulfilmentService';

interface UseOnlineOrdersSmartSyncParams {
  marketplace: OnlineMarketplace;
  isTabActive?: boolean;
  onDeltaSynced: (res: {
    orders: OnlineOrder[];
    storageMode: 'table' | 'system_docs';
    archiveCounts?: OnlineArchiveCounts;
  }) => void;
  focusCooldownMs?: number;
  tabReturnCooldownMs?: number;
}

/**
 * Watermark-gated (~150 byte) silent delta sync antar-user untuk tab Shopee, TikTok, Website, & WooCommerce.
 * - Tidak pernah berjalan saat tab tersembunyi (document.hidden) atau tab marketplace sedang tidak aktif.
 * - Menggunakan cooldown & in-flight guard agar egress tetap mendekati 0 byte ketika tidak ada perubahan.
 * - Hanya memanggil onDeltaSynced jika watermark / delta benar-benar berubah (strict diff check).
 */
export function useOnlineOrdersSmartSync({
  marketplace,
  isTabActive = true,
  onDeltaSynced,
  focusCooldownMs = 60_000,
  tabReturnCooldownMs = 30_000,
}: UseOnlineOrdersSmartSyncParams): void {
  const lastSyncTsRef = useRef<number>(Date.now());
  const inFlightRef = useRef<boolean>(false);
  const prevTabActiveRef = useRef<boolean>(Boolean(isTabActive));
  const onDeltaSyncedRef = useRef(onDeltaSynced);
  onDeltaSyncedRef.current = onDeltaSynced;

  const triggerSilentCheckRef = useRef<(cooldownMs: number) => void>(() => {});
  triggerSilentCheckRef.current = (cooldownMs: number) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!isTabActive) return;
    if (inFlightRef.current) return;
    const now = Date.now();
    if (now - lastSyncTsRef.current < cooldownMs) return;

    inFlightRef.current = true;
    lastSyncTsRef.current = now;
    fetchOnlineOrders(false, marketplace, { bypassMemorySwr: true })
      .then((res) => {
        if (!res.changed) return;
        const filtered = res.orders.filter((o) => (o.marketplace || 'shopee') === marketplace);
        onDeltaSyncedRef.current({
          orders: filtered,
          storageMode: res.storageMode,
          archiveCounts: res.archiveCounts,
        });
      })
      .catch(() => {
        // Silent background check: jangan ganggu operasional jika offline sesaat
      })
      .finally(() => {
        inFlightRef.current = false;
      });
  };

  // 1. Cek watermark saat kembali ke tab marketplace (Desktop keep-alive switch)
  useEffect(() => {
    const wasActive = prevTabActiveRef.current;
    prevTabActiveRef.current = Boolean(isTabActive);
    if (!wasActive && isTabActive) {
      triggerSilentCheckRef.current(tabReturnCooldownMs);
    }
  }, [isTabActive, tabReturnCooldownMs]);

  // 2. Cek watermark saat kembali ke jendela browser (cooldown 60 detik)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentCheckRef.current(focusCooldownMs);
      }
    };
    const onFocus = () => {
      triggerSilentCheckRef.current(focusCooldownMs);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [focusCooldownMs]);
}
