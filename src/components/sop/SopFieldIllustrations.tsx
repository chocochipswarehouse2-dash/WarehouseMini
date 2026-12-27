import React, { useState, useEffect } from 'react';
import { isValidSopImageUrl } from '../../data/defaultSopWorkflows';

export type SopAnimationCategory = 'qc_fashion' | 'fabric' | 'ops';

export interface SopAnimationOption {
  key: string;
  label: string;
  category: SopAnimationCategory;
}

export interface SopFashionAssetItem {
  id: string;
  url: string;
  label: string;
  subtitle: string;
}

export const SOP_FASHION_ASSET_GALLERY: SopFashionAssetItem[] = [
  {
    id: 'qc-women-categories',
    url: '/sop/fashion/qc-women-categories.jpg',
    label: '10 Kategori Busana Wanita',
    subtitle: 'Dress, Innerwear, Top, Cardigan, Knit, Pants, Skirt, Skort, Set & Jumpsuit',
  },
  {
    id: 'qc-defect-examples',
    url: '/sop/fashion/qc-defect-examples.jpg',
    label: 'Contoh 4 Cacat Umum QC',
    subtitle: 'Noda make-up/minyak, jahitan & resleting, snag/bolong rajut, & belang warna',
  },
  {
    id: 'qc-fabric-care',
    url: '/sop/fashion/qc-fabric-care.jpg',
    label: 'Panduan Perawatan Bahan',
    subtitle: 'Uji luntur jeans, lipat datar knit, steam cheongsam/Imlek, & linen',
  },
  {
    id: 'qc-pass-sorting',
    url: '/sop/fashion/qc-pass-sorting.jpg',
    label: 'Meja QC, Stiker & 4 Keranjang',
    subtitle: 'Tempel QC PASS di hangtag & pemilahan Hijau / Biru / Ungu / Merah',
  },
];

export const SOP_ANIMATION_OPTIONS: SopAnimationOption[] = [
  // QC Fashion Wanita & Contoh Kerusakan
  { key: 'qc-garment-check', label: 'Inspeksi 7 Titik Busana', category: 'qc_fashion' },
  { key: 'qc-categories-women', label: '10 Kategori Busana Wanita', category: 'qc_fashion' },
  { key: 'qc-sticker-pass', label: 'Stiker QC PASS (Hangtag)', category: 'qc_fashion' },
  { key: 'qc-sorting-bins', label: '4 Keranjang Sortir QC', category: 'qc_fashion' },
  { key: 'qc-defect-stain', label: 'Cacat: Noda / Luntur (CC)', category: 'qc_fashion' },
  { key: 'qc-defect-seam', label: 'Cacat: Jahitan / Zip (PMK)', category: 'qc_fashion' },
  { key: 'qc-defect-fabric', label: 'Cacat: Bolong / Belang (DF)', category: 'qc_fashion' },
  // Penanganan Bahan Fashion Wanita
  { key: 'qc-fabric-knit', label: 'Bahan Knit & Cardigan', category: 'fabric' },
  { key: 'qc-fabric-denim', label: 'Bahan Jeans / Uji Luntur', category: 'fabric' },
  { key: 'qc-fabric-delicate', label: 'Bahan Imlek / Brokat / Linen', category: 'fabric' },
  // Operasional Gudang
  { key: 'inbound-cargo', label: 'Inbound & Koli', category: 'ops' },
  { key: 'qc-inspect', label: 'QC & Scan Barcode', category: 'ops' },
  { key: 'quarantine-zone', label: 'Zona Karantina', category: 'ops' },
  { key: 'picking-rack', label: 'Rak Alfabetis & Picking', category: 'ops' },
  { key: 'order-sync', label: 'Multi-Channel Sortir', category: 'ops' },
  { key: 'packing-box', label: 'Packing & Tagging', category: 'ops' },
  { key: 'loading-out', label: 'Zona Loading OUT', category: 'ops' },
  { key: 'shipping-courier', label: 'Pickup Kurir & Cut-Off', category: 'ops' },
  { key: 'return-cctv', label: 'CCTV Unboxing Retur', category: 'ops' },
  { key: 'dealpos-sync', label: 'Admin & DealPOS', category: 'ops' },
  { key: 'email-notify', label: 'Laporan & Email Tim', category: 'ops' },
  { key: 'live-studio', label: 'Studio LIVE & Photo', category: 'ops' },
  { key: 'repair-wash', label: 'Cuci, Permak & Alter', category: 'ops' },
  { key: 'defect-acc', label: 'ACC Diskon / Damage', category: 'ops' },
  { key: 'cycle-count', label: 'Cycle Count & 5R', category: 'ops' },
  { key: 'decision-gate', label: 'Gerbang Keputusan', category: 'ops' },
];

export const SopAnimatedSvg: React.FC<{ animKey?: string }> = ({ animKey = 'order-sync' }) => {
  switch (animKey) {
    // ------------------------------------------------------------------
    // NEW: 10 PRESET KHUSUS QC FASHION WANITA, KERUSAKAN & BAHAN
    // ------------------------------------------------------------------
    case 'qc-garment-check':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontWeight="800" letterSpacing="0.5">
            INSPEKSI 7 TITIK BUSANA WANITA
          </text>
          {/* Hanger */}
          <path d="M84 22 a4 4 0 0 1 8 0 c0 3 -4 3 -4 6" fill="none" stroke="#cbd5e1" strokeWidth="1.6" />
          <path d="M74 34 L88 28 L102 34" fill="none" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
          {/* A-Line Dress silhouette */}
          <path
            d="M78 33 L82 47 L66 84 H110 L94 47 L98 33 Q88 38 78 33 Z"
            fill="#fbcfe8"
            stroke="#f472b6"
            strokeWidth="1.8"
          />
          <line x1="80" y1="50" x2="96" y2="50" stroke="#db2777" strokeWidth="1.3" />
          {/* Focus checkpoints */}
          <circle cx="88" cy="36" r="2.6" fill="#38bdf8" className="sop-anim-pulse" />
          <circle cx="88" cy="50" r="2.6" fill="#fbbf24" className="sop-anim-pulse" />
          <circle cx="96" cy="68" r="2.6" fill="#34d399" className="sop-anim-pulse" />
          {/* Laser scan beam */}
          <line x1="56" y1="30" x2="118" y2="30" stroke="#34d399" strokeWidth="2" className="sop-anim-scan" />
          {/* Checklist badge */}
          <rect x="128" y="26" width="76" height="58" rx="8" fill="#0f172a" stroke="#334155" strokeWidth="1.8" />
          <text x="137" y="40" fill="#6ee7b7" fontSize="7" fontWeight="800">✓ Kerah &amp; Bahu</text>
          <text x="137" y="52" fill="#6ee7b7" fontSize="7" fontWeight="800">✓ Resleting / Kancing</text>
          <text x="137" y="64" fill="#fde68a" fontSize="7" fontWeight="800">✓ Jahitan &amp; Furing</text>
          <text x="137" y="76" fill="#7dd3fc" fontSize="7" fontWeight="800">✓ Keliman &amp; Size</text>
        </svg>
      );

    case 'qc-categories-women':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#fbcfe8" fontSize="8" fontWeight="800" letterSpacing="0.5">
            10 KATEGORI FASHION WANITA
          </text>
          {/* Dress */}
          <g className="sop-anim-float">
            <path d="M24 28 L27 38 L16 62 H40 L29 38 L32 28 Q28 31 24 28 Z" fill="#a7f3d0" stroke="#10b981" strokeWidth="1.4" />
            <text x="28" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">DRESS</text>
          </g>
          {/* Top / Blouse */}
          <g className="sop-anim-float">
            <path d="M52 29 L62 29 L68 35 L63 40 L60 37 V54 H50 V37 L47 40 L42 35 Z" fill="#fbcfe8" stroke="#ec4899" strokeWidth="1.4" />
            <text x="55" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">TOP/IN</text>
          </g>
          {/* Cardigan / Knit */}
          <g className="sop-anim-float">
            <path d="M77 28 H93 L100 39 L95 43 L92 38 V57 H78 V38 L75 43 L70 39 Z" fill="#fde68a" stroke="#d97706" strokeWidth="1.4" />
            <line x1="85" y1="31" x2="85" y2="57" stroke="#b45309" strokeWidth="1.2" />
            <text x="85" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">KNIT</text>
          </g>
          {/* Pleated Skirt / Skort */}
          <g className="sop-anim-float">
            <path d="M111 32 H125 L131 59 H105 Z" fill="#ddd6fe" stroke="#8b5cf6" strokeWidth="1.4" />
            <line x1="115" y1="32" x2="112" y2="59" stroke="#7c3aed" strokeWidth="0.9" />
            <line x1="118" y1="32" x2="118" y2="59" stroke="#7c3aed" strokeWidth="0.9" />
            <line x1="121" y1="32" x2="124" y2="59" stroke="#7c3aed" strokeWidth="0.9" />
            <text x="118" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">SKIRT</text>
          </g>
          {/* Pants / Skort */}
          <g className="sop-anim-float">
            <path d="M140 29 H158 L161 61 H152 L149 42 L146 61 H137 Z" fill="#fecaca" stroke="#ef4444" strokeWidth="1.4" />
            <text x="149" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">PANTS</text>
          </g>
          {/* Jumpsuit / Set */}
          <g className="sop-anim-float">
            <path d="M174 26 H190 L195 34 L190 38 L188 35 V42 L192 62 H184 L182 48 L180 62 H172 L176 42 V35 L174 38 L169 34 Z" fill="#bae6fd" stroke="#0284c7" strokeWidth="1.4" />
            <line x1="176" y1="42" x2="188" y2="42" stroke="#0369a1" strokeWidth="1.5" />
            <text x="182" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="6">SET/JMP</text>
          </g>
          <rect x="26" y="79" width="168" height="13" rx="6" fill="#1e293b" stroke="#475569" strokeWidth="1" />
          <text x="110" y="88" textAnchor="middle" fill="#fde68a" fontSize="6.5" fontWeight="800">
            CEK KOMPONEN SET &amp; SIZE SAMA!
          </text>
        </svg>
      );

    case 'qc-sticker-pass':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#86efac" fontSize="8" fontWeight="800" letterSpacing="0.5">
            TEMPEL STIKER QC PASS DI HANGTAG
          </text>
          {/* Good: Hangtag with green sticker */}
          <rect x="22" y="24" width="84" height="64" rx="8" fill="#064e3b" stroke="#34d399" strokeWidth="1.8" />
          <path d="M40 38 L66 38 L78 52 L66 66 L40 66 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.4" />
          <circle cx="71" cy="52" r="2.2" fill="#064e3b" />
          <line x1="73" y1="52" x2="86" y2="45" stroke="#fde68a" strokeWidth="1.3" />
          <g className="sop-anim-stamp">
            <circle cx="53" cy="52" r="10.5" fill="#10b981" stroke="#d1fae5" strokeWidth="1.5" />
            <path d="M48 52 l3.5 3.5 l6.5 -7" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <text x="64" y="81" textAnchor="middle" fill="#a7f3d0" fontSize="6.8" fontWeight="800">
            ✓ HANGTAG / POLYBAG
          </text>

          {/* Bad: Direct on silk fabric */}
          <rect x="118" y="24" width="80" height="64" rx="8" fill="#450a0a" stroke="#f87171" strokeWidth="1.8" />
          <path d="M140 38 L146 34 H170 L176 38 L173 66 H143 Z" fill="#fda4af" stroke="#fb7185" strokeWidth="1.2" />
          <circle cx="158" cy="51" r="8" fill="#10b981" opacity="0.65" />
          <line x1="145" y1="39" x2="171" y2="63" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
          <line x1="171" y1="39" x2="145" y2="63" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
          <text x="158" y="81" textAnchor="middle" fill="#fca5a5" fontSize="6.8" fontWeight="800">
            ✕ LANGSUNG DI KAIN
          </text>
        </svg>
      );

    case 'qc-sorting-bins':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#fde68a" fontSize="8" fontWeight="800" letterSpacing="0.5">
            PEMILAHAN 4 KERANJANG SORTIR QC
          </text>
          {/* Floating garments entering */}
          <g className="sop-anim-float">
            <rect x="24" y="26" width="26" height="14" rx="3" fill="#6ee7b7" />
            <rect x="70" y="26" width="26" height="14" rx="3" fill="#7dd3fc" />
            <rect x="116" y="26" width="26" height="14" rx="3" fill="#d8b4fe" />
            <rect x="162" y="26" width="26" height="14" rx="3" fill="#fda4af" />
          </g>
          {/* 4 Color-coded baskets */}
          <rect x="16" y="48" width="42" height="36" rx="5" fill="#065f46" stroke="#34d399" strokeWidth="2" />
          <text x="37" y="64" textAnchor="middle" fill="#d1fae5" fontSize="8" fontWeight="900">PASS</text>
          <text x="37" y="76" textAnchor="middle" fill="#6ee7b7" fontSize="6.2" fontWeight="700">HIJAU</text>

          <rect x="64" y="48" width="42" height="36" rx="5" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
          <text x="85" y="64" textAnchor="middle" fill="#e0f2fe" fontSize="8" fontWeight="900">CC</text>
          <text x="85" y="76" textAnchor="middle" fill="#7dd3fc" fontSize="6.2" fontWeight="700">CUCI</text>

          <rect x="112" y="48" width="42" height="36" rx="5" fill="#4c1d95" stroke="#c084fc" strokeWidth="2" />
          <text x="133" y="64" textAnchor="middle" fill="#f3e8ff" fontSize="8" fontWeight="900">PMK</text>
          <text x="133" y="76" textAnchor="middle" fill="#d8b4fe" fontSize="6.2" fontWeight="700">PERMAK</text>

          <rect x="160" y="48" width="42" height="36" rx="5" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" />
          <text x="181" y="64" textAnchor="middle" fill="#fee2e2" fontSize="8" fontWeight="900">DF</text>
          <text x="181" y="76" textAnchor="middle" fill="#fca5a5" fontSize="6.2" fontWeight="700">DEFECT</text>
        </svg>
      );

    case 'qc-defect-stain':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#7dd3fc" fontSize="8" fontWeight="800" letterSpacing="0.5">
            CACAT NODA / MAKE-UP / LUNTUR → CC
          </text>
          {/* Cream dress */}
          <path d="M40 26 L44 41 L28 82 H78 L62 41 L66 26 Q53 33 40 26 Z" fill="#fef3c7" stroke="#d97706" strokeWidth="1.6" />
          {/* Makeup stain */}
          <ellipse cx="59" cy="56" rx="6" ry="4" fill="#ea580c" opacity="0.55" />
          <circle cx="51" cy="64" r="3.5" fill="#92400e" opacity="0.45" />
          {/* Magnifier ring */}
          <g className="sop-anim-pulse">
            <circle cx="57" cy="58" r="14" fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeDasharray="4 2" />
          </g>
          {/* Arrow to CC bin */}
          <path d="M84 56 H122" stroke="#38bdf8" strokeWidth="2.5" className="sop-edge-animated" />
          <rect x="128" y="30" width="74" height="52" rx="9" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
          <text x="165" y="49" textAnchor="middle" fill="#e0f2fe" fontSize="9" fontWeight="900">JALUR CC</text>
          <text x="165" y="61" textAnchor="middle" fill="#7dd3fc" fontSize="6.8" fontWeight="700">Panah Biru</text>
          <text x="165" y="72" textAnchor="middle" fill="#bae6fd" fontSize="6.2">Cuci / Steam</text>
        </svg>
      );

    case 'qc-defect-seam':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#d8b4fe" fontSize="8" fontWeight="800" letterSpacing="0.5">
            CACAT JAHITAN / RESLETING → PMK
          </text>
          {/* Garment seam panel */}
          <rect x="24" y="25" width="66" height="60" rx="8" fill="#d1fae5" stroke="#10b981" strokeWidth="1.6" />
          {/* Zipper teeth / open seam */}
          <line x1="57" y1="27" x2="57" y2="48" stroke="#334155" strokeWidth="2" strokeDasharray="2 2" />
          <path d="M57 48 Q49 58 54 68" fill="none" stroke="#334155" strokeWidth="2" />
          <path d="M57 48 Q65 58 60 68" fill="none" stroke="#334155" strokeWidth="2" />
          <circle cx="57" cy="48" r="3.5" fill="#7c3aed" className="sop-anim-pulse" />
          {/* Loose snag thread */}
          <path d="M40 60 q-8 8 4 12" fill="none" stroke="#9333ea" strokeWidth="1.6" />
          <circle cx="57" cy="58" r="16" fill="none" stroke="#a855f7" strokeWidth="2.2" className="sop-anim-pulse" />
          {/* Arrow to PMK bin */}
          <path d="M96 56 H124" stroke="#c084fc" strokeWidth="2.5" className="sop-edge-animated" />
          <rect x="130" y="30" width="72" height="52" rx="9" fill="#4c1d95" stroke="#c084fc" strokeWidth="2" />
          <text x="166" y="49" textAnchor="middle" fill="#f3e8ff" fontSize="9" fontWeight="900">JALUR PMK</text>
          <text x="166" y="61" textAnchor="middle" fill="#d8b4fe" fontSize="6.8" fontWeight="700">Panah Ungu</text>
          <text x="166" y="72" textAnchor="middle" fill="#ede9fe" fontSize="6.2">Jahit / Zip</text>
        </svg>
      );

    case 'qc-defect-fabric':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#fca5a5" fontSize="8" fontWeight="800" letterSpacing="0.5">
            CACAT BOLONG / BELANG WARNA → DF
          </text>
          {/* Left & right shading mismatch panels */}
          <rect x="24" y="26" width="32" height="56" rx="4" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.4" />
          <rect x="58" y="26" width="32" height="56" rx="4" fill="#fde68a" stroke="#d97706" strokeWidth="1.4" />
          <text x="40" y="40" textAnchor="middle" fill="#92400e" fontSize="5.8" fontWeight="800">LOT A</text>
          <text x="74" y="40" textAnchor="middle" fill="#92400e" fontSize="5.8" fontWeight="800">LOT B</text>
          {/* Fabric hole callout */}
          <g className="sop-anim-pulse">
            <ellipse cx="44" cy="60" rx="5.5" ry="4" fill="#0f172a" stroke="#ef4444" strokeWidth="2" />
            <circle cx="57" cy="56" r="18" fill="none" stroke="#f87171" strokeWidth="2" strokeDasharray="4 2" />
          </g>
          <path d="M96 56 H124" stroke="#f87171" strokeWidth="2.5" className="sop-edge-animated" />
          <rect x="130" y="30" width="72" height="52" rx="9" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" />
          <text x="166" y="49" textAnchor="middle" fill="#fee2e2" fontSize="9" fontWeight="900">JALUR DF</text>
          <text x="166" y="61" textAnchor="middle" fill="#fca5a5" fontSize="6.8" fontWeight="700">Foto Bukti</text>
          <text x="166" y="72" textAnchor="middle" fill="#fecaca" fontSize="6.2">Karantina</text>
        </svg>
      );

    case 'qc-fabric-knit':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#fbcfe8" fontSize="8" fontWeight="800" letterSpacing="0.5">
            BAHAN KNIT &amp; CARDIGAN: LIPAT DATAR
          </text>
          {/* Wrong: thin wire hanger */}
          <rect x="20" y="25" width="80" height="62" rx="8" fill="#450a0a" stroke="#f87171" strokeWidth="1.6" />
          <path d="M60 32 a3 3 0 0 1 6 0 c0 2 -3 2 -3 4" fill="none" stroke="#cbd5e1" strokeWidth="1.4" />
          <path d="M40 44 L63 36 L86 44" fill="none" stroke="#cbd5e1" strokeWidth="1.6" />
          <path d="M42 45 L46 68 H80 L84 45" fill="#fbcfe8" stroke="#f472b6" strokeWidth="1.2" />
          <line x1="36" y1="32" x2="88" y2="70" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" />
          <text x="60" y="80" textAnchor="middle" fill="#fca5a5" fontSize="6.5" fontWeight="800">✕ HANGER TIPIS</text>

          {/* Right: flat folded stack */}
          <rect x="114" y="25" width="86" height="62" rx="8" fill="#064e3b" stroke="#34d399" strokeWidth="1.6" />
          <g className="sop-anim-float">
            <rect x="128" y="36" width="58" height="10" rx="4" fill="#fbcfe8" stroke="#f472b6" strokeWidth="1.2" />
            <rect x="128" y="48" width="58" height="10" rx="4" fill="#bbf7d0" stroke="#22c55e" strokeWidth="1.2" />
            <rect x="128" y="60" width="58" height="10" rx="4" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.2" />
          </g>
          <text x="157" y="80" textAnchor="middle" fill="#a7f3d0" fontSize="6.5" fontWeight="800">✓ LIPAT DATAR</text>
        </svg>
      );

    case 'qc-fabric-denim':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#93c5fd" fontSize="8" fontWeight="800" letterSpacing="0.5">
            JEANS / DENIM: UJI LUNTUR GESEK
          </text>
          {/* Indigo denim */}
          <path d="M32 28 H94 L100 80 H72 L63 48 L54 80 H26 Z" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="1.8" />
          <circle cx="63" cy="34" r="2.6" fill="#fbbf24" />
          <line x1="63" y1="38" x2="63" y2="48" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="2 1" />
          {/* White rub cloth sliding */}
          <g className="sop-anim-drive">
            <rect x="44" y="50" width="32" height="18" rx="4" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
            <ellipse cx="60" cy="59" rx="7" ry="4" fill="#60a5fa" opacity="0.5" />
          </g>
          {/* Side warning card */}
          <rect x="116" y="28" width="84" height="54" rx="8" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />
          <text x="158" y="45" textAnchor="middle" fill="#7dd3fc" fontSize="7" fontWeight="800">CROCKING TEST</text>
          <text x="158" y="57" textAnchor="middle" fill="#cbd5e1" fontSize="6.5">Cek Rivet &amp; Bar-Tack</text>
          <text x="158" y="69" textAnchor="middle" fill="#fde68a" fontSize="6.5" fontWeight="800">Pisah dr Baju Putih!</text>
        </svg>
      );

    case 'qc-fabric-delicate':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="14" textAnchor="middle" fill="#fda4af" fontSize="8" fontWeight="800" letterSpacing="0.5">
            IMLEK / BROKAT / SUTRA / LINEN
          </text>
          {/* Padded hanger & red cheongsam dress */}
          <path d="M48 25 L66 19 L84 25" fill="none" stroke="#fde68a" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M58 25 H74 L84 36 L77 41 L74 37 V50 L88 84 H44 L58 50 V37 L55 41 L48 36 Z" fill="#be123c" stroke="#fda4af" strokeWidth="1.6" />
          {/* Frog buttons */}
          <line x1="66" y1="27" x2="66" y2="40" stroke="#fde68a" strokeWidth="1.4" />
          <circle cx="66" cy="31" r="1.4" fill="#fde68a" />
          <circle cx="66" cy="36" r="1.4" fill="#fde68a" />
          {/* Rising gentle steam */}
          <g className="sop-anim-steam">
            <circle cx="102" cy="52" r="5" fill="#e2e8f0" opacity="0.7" />
            <circle cx="108" cy="44" r="6" fill="#f8fafc" opacity="0.55" />
            <circle cx="96" cy="46" r="4" fill="#e2e8f0" opacity="0.5" />
          </g>
          {/* Hand steamer */}
          <rect x="114" y="48" width="22" height="12" rx="4" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.4" />
          <rect x="122" y="60" width="9" height="22" rx="3" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.4" />
          {/* Care badge */}
          <rect x="144" y="28" width="60" height="54" rx="8" fill="#4c0519" stroke="#fb7185" strokeWidth="1.6" />
          <text x="174" y="45" textAnchor="middle" fill="#fecdd3" fontSize="6.6" fontWeight="800">STEAMER</text>
          <text x="174" y="56" textAnchor="middle" fill="#fda4af" fontSize="6">10–15 cm</text>
          <text x="174" y="69" textAnchor="middle" fill="#fde68a" fontSize="6.2" fontWeight="800">NO SETRIKA!</text>
        </svg>
      );

    // ------------------------------------------------------------------
    // EXISTING PRESETS (DIPERKAYA SILUET BUSANA WANITA)
    // ------------------------------------------------------------------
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
          {/* Women's A-line dress silhouette */}
          <path d="M62 34 L66 47 L52 75 H92 L78 47 L82 34 Q72 39 62 34 Z" fill="#fbcfe8" stroke="#f472b6" strokeWidth="1.5" />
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
          {/* Folded boutique stacks */}
          <rect x="35" y="29" width="22" height="12" rx="3" fill="#fbcfe8" />
          <rect x="62" y="29" width="22" height="12" rx="3" fill="#64748b" />
          <rect x="89" y="29" width="22" height="12" rx="3" fill="#bae6fd" />
          <rect x="35" y="50" width="22" height="12" rx="3" fill="#64748b" />
          <rect x="62" y="50" width="26" height="12" rx="3" fill="#f59e0b" className="sop-anim-pulse" />
          <rect x="93" y="50" width="22" height="12" rx="3" fill="#a7f3d0" />
          <rect x="35" y="70" width="26" height="12" rx="3" fill="#ddd6fe" />
          <rect x="68" y="70" width="26" height="12" rx="3" fill="#fecaca" />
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
          <rect x="24" y="14" width="44" height="18" rx="5" fill="#e11d48" className="sop-anim-rec" />
          <text x="46" y="26" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="900">● LIVE</text>
          <text x="138" y="26" textAnchor="middle" fill="#fda4af" fontSize="8" fontWeight="800">SHOPEE • TIKTOK • IG</text>
          <line x1="30" y1="42" x2="190" y2="42" stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
          {/* Hanging women's dresses & blouses */}
          <g className="sop-anim-float">
            <path d="M54 42 L60 48 L52 80 H76 L68 48 L74 42" fill="#f9a8d4" stroke="#ec4899" strokeWidth="1.2" />
            <path d="M98 42 L103 48 L96 70 H122 L115 48 L120 42" fill="#fde68a" stroke="#d97706" strokeWidth="1.2" />
            <path d="M144 42 L149 48 L142 82 H168 L161 48 L166 42" fill="#a7f3d0" stroke="#10b981" strokeWidth="1.2" />
            <rect x="86" y="76" width="48" height="13" rx="4" fill="#1e293b" stroke="#f472b6" strokeWidth="1" />
            <text x="110" y="85" textAnchor="middle" fill="#fbcfe8" fontSize="6.5" fontWeight="900">DISPLAY LIVE</text>
          </g>
        </svg>
      );
    case 'repair-wash':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#67e8f9" fontSize="8.5" fontWeight="800" letterSpacing="0.6">ZONA PERBAIKAN (CUCI / PERMAK)</text>
          <g className="sop-anim-float">
            <rect x="28" y="28" width="76" height="54" rx="10" fill="#164e63" stroke="#22d3ee" strokeWidth="2" />
            <path d="M58 36 L61 44 L51 64 H81 L71 44 L74 36 Z" fill="#bae6fd" stroke="#38bdf8" strokeWidth="1.2" />
            <text x="66" y="76" textAnchor="middle" fill="#a5f3fc" fontSize="6.8" fontWeight="800">CC • CUCI / STEAM</text>
          </g>
          <g className="sop-anim-pulse">
            <rect x="118" y="28" width="76" height="54" rx="10" fill="#4c1d95" stroke="#c084fc" strokeWidth="2" />
            <path d="M148 36 H164 L169 44 L164 48 V64 H148 V48 L143 44 Z" fill="#e9d5ff" stroke="#a855f7" strokeWidth="1.2" />
            <text x="156" y="76" textAnchor="middle" fill="#d8b4fe" fontSize="6.8" fontWeight="800">PMK • PERMAK</text>
          </g>
        </svg>
      );
    case 'defect-acc':
      return (
        <svg viewBox="0 0 220 100" className="w-full h-full">
          <text x="110" y="15" textAnchor="middle" fill="#fde68a" fontSize="8.5" fontWeight="800" letterSpacing="0.6">DISPOSISI ACC DEFECT</text>
          <rect x="24" y="30" width="74" height="52" rx="8" fill="#78350f" stroke="#fbbf24" strokeWidth="2" />
          <path d="M40 38 L46 38 L52 44 L46 50 L40 50 Z" fill="#fef3c7" />
          <text x="68" y="51" textAnchor="middle" fill="#fef3c7" fontSize="8" fontWeight="800">GRADE B</text>
          <text x="61" y="67" textAnchor="middle" fill="#fcd34d" fontSize="7" fontWeight="700">DISKON / SALE</text>
          <rect x="122" y="30" width="74" height="52" rx="8" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" />
          <text x="159" y="52" textAnchor="middle" fill="#fee2e2" fontSize="8.5" fontWeight="800">DAMAGE</text>
          <text x="159" y="67" textAnchor="middle" fill="#fca5a5" fontSize="7" fontWeight="700">WRITE-OFF</text>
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
