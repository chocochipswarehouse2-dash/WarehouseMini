/**
 * Zero-egress cross-pane CustomEvent bridge for Desktop Split View (Berdampingan).
 * Strictly human-verified: NEVER auto-saves or auto-matches records.
 */

export const WMS_SPLIT_SEARCH_PESANAN_EVENT = 'wms:split-search-pesanan';
export const WMS_SPLIT_FILL_JNE_DESC_EVENT = 'wms:split-fill-jne-desc';

export interface SplitSearchPesananPayload {
  query: string;
  sourceResi: string;
  sourceReceiver: string;
  sourceSheet: 'member' | 'corporate';
}

export interface SplitFillJneDescPayload {
  targetResi: string;
  deskripsi: string;
  sourceOrderNo?: string;
}

export function dispatchSplitSearchPesanan(payload: SplitSearchPesananPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<SplitSearchPesananPayload>(WMS_SPLIT_SEARCH_PESANAN_EVENT, {
      detail: payload,
    })
  );
}

export function dispatchSplitFillJneDesc(payload: SplitFillJneDescPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<SplitFillJneDescPayload>(WMS_SPLIT_FILL_JNE_DESC_EVENT, {
      detail: payload,
    })
  );
}
