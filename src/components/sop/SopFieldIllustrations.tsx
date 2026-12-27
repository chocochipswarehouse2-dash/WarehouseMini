import React, { useState, useEffect } from 'react';
import { isValidSopImageUrl } from '../../data/defaultSopWorkflows';

export interface SopAnimationOption {
  key: string;
  label: string;
}

export const SOP_ANIMATION_OPTIONS: SopAnimationOption[] = [
  { key: 'inbound-cargo', label: 'Inbound & Koli' },
  { key: 'qc-inspect', label: 'QC & Scan Barcode' },
  { key: 'quarantine-zone', label: 'Zona Karantina' },
  { key: 'picking-rack', label: 'Rak Alfabetis & Picking' },
  { key: 'order-sync', label: 'Multi-Channel Sortir' },
  { key: 'packing-box', label: 'Packing & Tagging' },
  { key: 'loading-out', label: 'Zona Loading OUT' },
  { key: 'shipping-courier', label: 'Pickup Kurir & Cut-Off' },
  { key: 'return-cctv', label: 'CCTV Unboxing Retur' },
  { key: 'dealpos-sync', label: 'Admin & DealPOS' },
  { key: 'email-notify', label: 'Laporan & Email Tim' },
  { key: 'live-studio', label: 'Studio LIVE & Photo' },
  { key: 'repair-wash', label: 'Cuci, Permak & Alter' },
  { key: 'defect-acc', label: 'ACC Diskon / Damage' },
  { key: 'cycle-count', label: 'Cycle Count & 5R' },
  { key: 'decision-gate', label: 'Gerbang Keputusan' },
];

export const SopAnimatedSvg: React.FC<{ animKey?: string }> = ({ animKey = 'order-sync' }) => {
  switch (animKey) {
    case 'inbound-cargo':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="16" textAnchor="middle" fill="#fcd34d" fontSize="8.5" fontWeight="800" letterSpacing="0.6">RECEIVING &amp; BONGKAR KOLI</text>
          <line x1="20" y1="82" x2="200" y2="82" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
          <g className="sop-anim-drive">
            <rect x="30" y="34" width="66" height="38" rx="6" fill="#b45309" stroke="#fde68a" strokeWidth="2" />
            <text x="63" y="56" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="800">KOLI IN</text>
            <path d="M96 44 h22 l10 12 v16 h-32 z" fill="#d97706" stroke="#fde68a" strokeWidth="2" />
            <rect x="103" y="49" width="13" height="9" rx="2" fill="#bae6fd" />
            <circle cx="50" cy="76" r="8" fill="#0f172a" stroke="#94a3b8" strokeWidth="2.5" />
            <circle cx="110" cy="76" r="8" fill="#0f172a" stroke="#94a3b8" strokeWidth="2.5" />
          </g>
          <g className="sop-anim-float">
            <rect x="148" y="34" width="46" height="40" rx="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
            <line x1="156" y1="45" x2="184" y2="45" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="156" y1="53" x2="178" y2="53" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" />
            <text x="171" y="67" textAnchor="middle" fill="#38bdf8" fontSize="6.8" fontWeight="800">SURAT JALAN</text>
          </g>
        </svg>
      );
    case 'qc-inspect':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#6ee7b7" fontSize="8.5" fontWeight="800" letterSpacing="0.6">QC SAMPLING / QC PASS</text>
          <rect x="34" y="26" width="76" height="58" rx="8" fill="#0f172a" stroke="#475569" strokeWidth="2" />
          <path d="M56 38 l8 -5 h16 l8 5 l8 8 l-7 6 l-5 -4 v24 h-28 v-24 l-5 4 l-7 -6 z" fill="#f8fafc" />
          <line x1="40" y1="36" x2="104" y2="36" stroke="#34d399" strokeWidth="2.5" className="sop-anim-scan" />
          <g className="sop-anim-pulse">
            <rect x="130" y="28" width="58" height="54" rx="10" fill="#064e3b" stroke="#34d399" strokeWidth="2" />
            <circle cx="159" cy="49" r="12" fill="#10b981" />
            <path d="M153 49 l4 4 l8 -9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <text x="159" y="73" textAnchor="middle" fill="#a7f3d0" fontSize="7.5" fontWeight="800">QC PASS</text>
          </g>
        </svg>
      );
    case 'quarantine-zone':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fca5a5" fontSize="8.5" fontWeight="800" letterSpacing="0.6">HOLD — ZONA KARANTINA</text>
          <rect x="30" y="76" width="160" height="9" rx="3" fill="#f59e0b" />
          <path d="M40 76 l8 9 M62 76 l8 9 M84 76 l8 9 M106 76 l8 9 M128 76 l8 9 M150 76 l8 9 M172 76 l8 9" stroke="#1e293b" strokeWidth="4" />
          <rect x="44" y="30" width="78" height="42" rx="7" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" />
          <text x="83" y="54" textAnchor="middle" fill="#fecaca" fontSize="9" fontWeight="800">HOLD / KONFLIK</text>
          <g className="sop-anim-pulse">
            <polygon points="158,28 182,68 134,68" fill="#f59e0b" stroke="#fef3c7" strokeWidth="2" />
            <text x="158" y="61" textAnchor="middle" fill="#1e293b" fontSize="18" fontWeight="900">!</text>
          </g>
        </svg>
      );
    case 'picking-rack':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#93c5fd" fontSize="8.5" fontWeight="800" letterSpacing="0.6">RAK STORAGE ALFABETIS A-Z</text>
          <rect x="28" y="24" width="110" height="62" rx="6" fill="#0f172a" stroke="#475569" strokeWidth="2" />
          <line x1="28" y1="45" x2="138" y2="45" stroke="#475569" strokeWidth="2" />
          <line x1="28" y1="66" x2="138" y2="66" stroke="#475569" strokeWidth="2" />
          <rect x="35" y="29" width="22" height="12" rx="2" fill="#38bdf8" />
          <rect x="62" y="29" width="22" height="12" rx="2" fill="#64748b" />
          <rect x="89" y="29" width="22" height="12" rx="2" fill="#38bdf8" />
          <rect x="35" y="50" width="22" height="12" rx="2" fill="#64748b" />
          <rect x="62" y="50" width="26" height="12" rx="2" fill="#f59e0b" className="sop-anim-pulse" />
          <rect x="93" y="50" width="22" height="12" rx="2" fill="#64748b" />
          <rect x="35" y="70" width="26" height="12" rx="2" fill="#818cf8" />
          <rect x="68" y="70" width="26" height="12" rx="2" fill="#38bdf8" />
          <g className="sop-anim-float">
            <rect x="152" y="34" width="44" height="46" rx="7" fill="#1e293b" stroke="#fbbf24" strokeWidth="2" />
            <text x="174" y="53" textAnchor="middle" fill="#fde68a" fontSize="8" fontWeight="800">PICK</text>
            <text x="174" y="67" textAnchor="middle" fill="#cbd5e1" fontSize="7" fontWeight="700">A → Z</text>
          </g>
        </svg>
      );
    case 'packing-box':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fbcfe8" fontSize="8.5" fontWeight="800" letterSpacing="0.6">PACKING, SEAL &amp; MARKING</text>
          <g className="sop-anim-float">
            <rect x="44" y="32" width="66" height="50" rx="6" fill="#d97706" stroke="#fde68a" strokeWidth="2" />
            <line x1="44" y1="48" x2="110" y2="48" stroke="#fef3c7" strokeWidth="2" />
            <rect x="66" y="32" width="22" height="16" fill="#fef08a" />
            <text x="77" y="69" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="800">KOLI 1/3</text>
          </g>
          <rect x="128" y="32" width="56" height="50" rx="8" fill="#be185d" stroke="#fbcfe8" strokeWidth="2" />
          <text x="156" y="54" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="800">BOX PINK</text>
          <text x="156" y="67" textAnchor="middle" fill="#fce7f3" fontSize="6.8" fontWeight="700">TAG / RESI</text>
        </svg>
      );
    case 'loading-out':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#a7f3d0" fontSize="8.5" fontWeight="800" letterSpacing="0.6">LOADING OUT — STAGING KIRIM</text>
          <rect x="24" y="28" width="52" height="54" rx="6" fill="#065f46" stroke="#34d399" strokeWidth="2" />
          <text x="50" y="51" textAnchor="middle" fill="#d1fae5" fontSize="7.5" fontWeight="800">BAY MKG</text>
          <text x="50" y="64" textAnchor="middle" fill="#6ee7b7" fontSize="7">SJ READY</text>
          <rect x="84" y="28" width="52" height="54" rx="6" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="2" />
          <text x="110" y="51" textAnchor="middle" fill="#dbeafe" fontSize="7.5" fontWeight="800">BAY SPX</text>
          <text x="110" y="64" textAnchor="middle" fill="#93c5fd" fontSize="7">PICKUP</text>
          <g className="sop-anim-drive">
            <rect x="148" y="38" width="46" height="34" rx="6" fill="#f59e0b" />
            <text x="171" y="58" textAnchor="middle" fill="#1e293b" fontSize="8" fontWeight="900">KIRIM →</text>
          </g>
        </svg>
      );
    case 'shipping-courier':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="800" letterSpacing="0.6">SERAH TERIMA KURIR &amp; CUT-OFF</text>
          <line x1="20" y1="82" x2="200" y2="82" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
          <g className="sop-anim-drive">
            <rect x="44" y="32" width="76" height="40" rx="7" fill="#0284c7" stroke="#bae6fd" strokeWidth="2" />
            <text x="82" y="56" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="800">SPX / JNE</text>
            <path d="M120 42 h24 l12 12 v18 h-36 z" fill="#0369a1" stroke="#bae6fd" strokeWidth="2" />
            <circle cx="64" cy="76" r="8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2.5" />
            <circle cx="138" cy="76" r="8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2.5" />
          </g>
          <circle cx="182" cy="40" r="14" fill="#10b981" className="sop-anim-pulse" />
          <text x="182" y="43.5" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="800">17:00</text>
        </svg>
      );
    case 'return-cctv':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <rect x="18" y="14" width="184" height="74" rx="8" fill="#0f172a" stroke="#334155" strokeWidth="2" />
          <circle cx="34" cy="28" r="5" fill="#ef4444" className="sop-anim-rec" />
          <text x="45" y="31" fill="#fca5a5" fontSize="8" fontWeight="800">REC • CCTV UNBOXING</text>
          <g className="sop-anim-float">
            <rect x="64" y="44" width="92" height="34" rx="5" fill="#b45309" stroke="#fde68a" strokeWidth="1.8" />
            <text x="110" y="64" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="800">PAKET RETUR / RTS</text>
          </g>
          <line x1="156" y1="26" x2="188" y2="26" stroke="#38bdf8" strokeWidth="2" />
          <text x="172" y="36" textAnchor="middle" fill="#7dd3fc" fontSize="6.8" fontWeight="700">CATAT JAM</text>
        </svg>
      );
    case 'dealpos-sync':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#c4b5fd" fontSize="8.5" fontWeight="800" letterSpacing="0.6">MUTASI &amp; SURAT JALAN DEALPOS</text>
          <rect x="24" y="30" width="60" height="48" rx="8" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
          <text x="54" y="52" textAnchor="middle" fill="#e0f2fe" fontSize="8" fontWeight="800">FISIK</text>
          <text x="54" y="65" textAnchor="middle" fill="#7dd3fc" fontSize="7">SCAN SKU</text>
          <line x1="86" y1="54" x2="132" y2="54" stroke="#a78bfa" strokeWidth="2.5" className="sop-edge-animated" />
          <circle cx="109" cy="54" r="5" fill="#fbbf24" className="sop-anim-packet" />
          <rect x="136" y="30" width="60" height="48" rx="8" fill="#312e81" stroke="#a78bfa" strokeWidth="2" />
          <text x="166" y="52" textAnchor="middle" fill="#ede9fe" fontSize="8" fontWeight="800">DEALPOS</text>
          <text x="166" y="65" textAnchor="middle" fill="#c4b5fd" fontSize="7">SJ / #TO</text>
        </svg>
      );
    case 'email-notify':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#93c5fd" fontSize="8.5" fontWeight="800" letterSpacing="0.6">LAPORAN &amp; KONFIRMASI TIM</text>
          <g className="sop-anim-float">
            <rect x="50" y="28" width="120" height="54" rx="8" fill="#1e293b" stroke="#60a5fa" strokeWidth="2" />
            <path d="M52 31 l58 30 l58 -30" fill="none" stroke="#60a5fa" strokeWidth="2" />
            <rect x="86" y="56" width="48" height="16" rx="4" fill="#2563eb" />
            <text x="110" y="67" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="800">TERKIRIM</text>
          </g>
        </svg>
      );
    case 'live-studio':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <rect x="24" y="18" width="44" height="18" rx="5" fill="#e11d48" className="sop-anim-rec" />
          <text x="46" y="30" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="900">● LIVE</text>
          <text x="136" y="30" textAnchor="middle" fill="#fda4af" fontSize="8" fontWeight="800">SHOPEE • TIKTOK • IG</text>
          <line x1="36" y1="48" x2="184" y2="48" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
          <g className="sop-anim-float">
            <rect x="48" y="52" width="30" height="32" rx="4" fill="#f472b6" />
            <rect x="95" y="52" width="30" height="32" rx="4" fill="#fbbf24" />
            <rect x="142" y="52" width="30" height="32" rx="4" fill="#38bdf8" />
            <text x="110" y="71" textAnchor="middle" fill="#1e293b" fontSize="7" fontWeight="900">STIKER</text>
          </g>
        </svg>
      );
    case 'repair-wash':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#67e8f9" fontSize="8.5" fontWeight="800" letterSpacing="0.6">ZONA PERBAIKAN (CUCI / PERMAK)</text>
          <g className="sop-anim-float">
            <rect x="30" y="28" width="70" height="54" rx="10" fill="#164e63" stroke="#22d3ee" strokeWidth="2" />
            <circle cx="65" cy="52" r="14" fill="#083344" stroke="#67e8f9" strokeWidth="2" />
            <text x="65" y="55" textAnchor="middle" fill="#cffafe" fontSize="7.5" fontWeight="800">CUCI</text>
            <text x="65" y="76" textAnchor="middle" fill="#a5f3fc" fontSize="6.8" fontWeight="700">SPOT CLEAN</text>
          </g>
          <g className="sop-anim-pulse">
            <rect x="120" y="28" width="70" height="54" rx="10" fill="#4c1d95" stroke="#c084fc" strokeWidth="2" />
            <text x="155" y="53" textAnchor="middle" fill="#f3e8ff" fontSize="8.5" fontWeight="800">PERMAK</text>
            <text x="155" y="67" textAnchor="middle" fill="#d8b4fe" fontSize="6.8" fontWeight="700">JAHIT / ALTER</text>
          </g>
        </svg>
      );
    case 'defect-acc':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="800" letterSpacing="0.6">DISPOSISI ACC DEFECT</text>
          <rect x="24" y="30" width="74" height="52" rx="8" fill="#78350f" stroke="#fbbf24" strokeWidth="2" />
          <text x="61" y="52" textAnchor="middle" fill="#fef3c7" fontSize="8.5" fontWeight="800">GRADE B</text>
          <text x="61" y="66" textAnchor="middle" fill="#fcd34d" fontSize="7" fontWeight="700">DISKON / SALE</text>
          <rect x="122" y="30" width="74" height="52" rx="8" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" />
          <text x="159" y="52" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="800">DAMAGE</text>
          <text x="159" y="66" textAnchor="middle" fill="#fca5a5" fontSize="7" fontWeight="700">WRITE-OFF</text>
          <circle cx="110" cy="56" r="12" fill="#10b981" className="sop-anim-pulse" />
          <text x="110" y="59.5" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="900">ACC</text>
        </svg>
      );
    case 'cycle-count':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#86efac" fontSize="8.5" fontWeight="800" letterSpacing="0.6">BLIND CYCLE COUNT &amp; 5R</text>
          <rect x="34" y="26" width="84" height="58" rx="8" fill="#0f172a" stroke="#34d399" strokeWidth="2" />
          <text x="48" y="45" fill="#6ee7b7" fontSize="8" fontWeight="800">✓ RAK A-Z</text>
          <text x="48" y="60" fill="#6ee7b7" fontSize="8" fontWeight="800">✓ 5 ZONA</text>
          <text x="48" y="75" fill="#fde68a" fontSize="8" fontWeight="800">✓ 0 SELISIH</text>
          <g className="sop-anim-pulse">
            <circle cx="160" cy="55" r="24" fill="#065f46" stroke="#34d399" strokeWidth="2.5" />
            <text x="160" y="58" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="900">100%</text>
          </g>
        </svg>
      );
    case 'decision-gate':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fcd34d" fontSize="8.5" fontWeight="800" letterSpacing="0.6">KEPUTUSAN GERBANG LAPANGAN</text>
          <g className="sop-anim-pulse">
            <polygon points="110,24 146,54 110,84 74,54" fill="#92400e" stroke="#fbbf24" strokeWidth="2.2" />
            <text x="110" y="57" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="900">CEK?</text>
          </g>
          <path d="M72 54 H34" stroke="#f87171" strokeWidth="2.5" className="sop-edge-animated" />
          <path d="M148 54 H186" stroke="#34d399" strokeWidth="2.5" className="sop-edge-animated" />
          <text x="38" y="46" fill="#fca5a5" fontSize="7.5" fontWeight="800">TIDAK</text>
          <text x="166" y="46" fill="#6ee7b7" fontSize="7.5" fontWeight="800">YA</text>
        </svg>
      );
    case 'order-sync':
    default:
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <rect x="20" y="18" width="54" height="17" rx="5" fill="#ea580c" />
          <text x="47" y="29.5" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="800">SHOPEE</text>
          <rect x="20" y="42" width="54" height="17" rx="5" fill="#0284c7" />
          <text x="47" y="53.5" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="800">TIKTOK</text>
          <rect x="20" y="66" width="54" height="17" rx="5" fill="#7c3aed" />
          <text x="47" y="77.5" textAnchor="middle" fill="#fff" fontSize="7.2" fontWeight="800">STORE/WEB</text>
          <path d="M76 26 H102 V50 H126 M76 50 H126 M76 74 H102 V50" fill="none" stroke="#fbbf24" strokeWidth="2" className="sop-edge-animated" />
          <rect x="128" y="24" width="72" height="52" rx="10" fill="#1e293b" stroke="#fbbf24" strokeWidth="2" />
          <text x="164" y="47" textAnchor="middle" fill="#fde68a" fontSize="9.5" fontWeight="800">SORTIR</text>
          <text x="164" y="61" textAnchor="middle" fill="#94a3b8" fontSize="7.2" fontWeight="700">BATCH &amp; PICK</text>
        </svg>
      );
  }
};

export interface SopNodeVisualProps {
  customImg?: string;
  animKey?: string;
  alt: string;
  className?: string;
}

export const SopNodeVisual: React.FC<SopNodeVisualProps> = ({
  customImg,
  animKey,
  alt,
  className = 'w-full h-full object-contain rounded-lg',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customImg]);

  if (customImg && isValidSopImageUrl(customImg) && !imgFailed) {
    return (
      <img
        src={customImg}
        alt={alt}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={className}
      />
    );
  }

  return <SopAnimatedSvg animKey={animKey} />;
};
