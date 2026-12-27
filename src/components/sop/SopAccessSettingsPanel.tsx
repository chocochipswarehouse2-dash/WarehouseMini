import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { KaryawanRecord, LocalUserRecord, UserSession } from '../../types';
import {
  fetchKaryawanDirectory,
  fetchWmsUsersFromSupabase,
} from '../../services/supabase';
import {
  canEditSopWorkflow,
  isWarehouseAccountOnly,
  resolveAccountType,
} from '../../services/permissions';
import {
  fetchSopAccessConfig,
  saveSopAccessConfig,
} from '../../services/sopWorkflowService';
import type { SopAccessConfig } from '../../data/defaultSopWorkflows';

export interface SopAccessSettingsPanelProps {
  session: UserSession | null;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  onSaved?: (cfg: SopAccessConfig) => void;
  compact?: boolean;
}

export const SopAccessSettingsPanel: React.FC<SopAccessSettingsPanelProps> = ({
  session,
  onNotify,
  onSaved,
  compact = false,
}) => {
  const canEdit = canEditSopWorkflow(session);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [allowAllEmployees, setAllowAllEmployees] = useState(true);
  const [allowedUsernames, setAllowedUsernames] = useState<string[]>([]);
  const [excludedUsernames, setExcludedUsernames] = useState<string[]>([]);
  const [users, setUsers] = useState<LocalUserRecord[]>([]);
  const [karyawanMap, setKaryawanMap] = useState<Map<string, KaryawanRecord>>(new Map());
  const [searchNonEmp, setSearchNonEmp] = useState('');
  const [searchEmp, setSearchEmp] = useState('');
  const [showEmpExceptions, setShowEmpExceptions] = useState(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [cfg, dbUsers, kList] = await Promise.all([
          fetchSopAccessConfig(true),
          fetchWmsUsersFromSupabase().catch(() => []),
          fetchKaryawanDirectory().catch(() => []),
        ]);
        if (!active) return;
        setAllowAllEmployees(cfg.allow_all_employees !== false);
        setAllowedUsernames(cfg.allowed_usernames || []);
        setExcludedUsernames(cfg.excluded_usernames || []);
        if (cfg.updated_at) {
          try {
            const dt = new Date(cfg.updated_at);
            setLastUpdatedLabel(
              `Diperbarui ${dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} ${dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}${cfg.updated_by ? ` oleh ${cfg.updated_by}` : ''}`
            );
          } catch {}
        }
        setUsers(Array.isArray(dbUsers) ? dbUsers : []);
        const map = new Map<string, KaryawanRecord>();
        for (const k of kList || []) {
          if (k.nik) map.set(String(k.nik).trim().toUpperCase(), k);
          if (k.username) map.set(String(k.username).trim().toLowerCase(), k);
        }
        setKaryawanMap(map);
      } catch (err: any) {
        if (active) onNotify(err?.message || 'Gagal memuat pengaturan akses SOP', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [onNotify]);

  const { employeeUsers, nonEmployeeUsers } = useMemo(() => {
    const emp: LocalUserRecord[] = [];
    const nonEmp: LocalUserRecord[] = [];
    const seen = new Set<string>();

    for (const u of users) {
      const uname = String(u.username || '').trim().toLowerCase();
      if (!uname || seen.has(uname)) continue;
      seen.add(uname);

      // Akun utama warehouse selalu editor penuh
      if (isWarehouseAccountOnly(u as unknown as UserSession)) continue;

      const linkedK =
        (u.nik ? karyawanMap.get(String(u.nik).trim().toUpperCase()) : undefined) ||
        karyawanMap.get(uname);

      const accType = resolveAccountType({
        username: u.username,
        role: u.role,
        nik: u.nik || linkedK?.nik,
        divisi: linkedK?.divisi,
        email: u.email,
        store_code: u.store_code,
        store_name: u.store_name,
        account_type: u.account_type,
        permissions: u.permissions,
      });

      if (accType === 'employee') {
        emp.push(u);
      } else {
        nonEmp.push(u);
      }
    }

    const byName = (a: LocalUserRecord, b: LocalUserRecord) =>
      String(a.name || a.username).localeCompare(String(b.name || b.username));
    return {
      employeeUsers: emp.sort(byName),
      nonEmployeeUsers: nonEmp.sort(byName),
    };
  }, [users, karyawanMap]);

  const allowedSet = useMemo(() => new Set(allowedUsernames), [allowedUsernames]);
  const excludedSet = useMemo(() => new Set(excludedUsernames), [excludedUsernames]);

  const filteredNonEmp = useMemo(() => {
    const q = searchNonEmp.trim().toLowerCase();
    if (!q) return nonEmployeeUsers;
    return nonEmployeeUsers.filter((u) =>
      [u.username, u.name, u.role, u.store_name, u.store_code]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [nonEmployeeUsers, searchNonEmp]);

  const filteredEmp = useMemo(() => {
    const q = searchEmp.trim().toLowerCase();
    if (!q) return employeeUsers;
    return employeeUsers.filter((u) =>
      [u.username, u.name, u.nik, u.role].filter(Boolean).join(' ').toLowerCase().includes(q)
    );
  }, [employeeUsers, searchEmp]);

  const toggleAllowed = (username: string) => {
    const key = username.trim().toLowerCase();
    setAllowedUsernames((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key].sort()
    );
    setExcludedUsernames((prev) => prev.filter((x) => x !== key));
  };

  const toggleExcluded = (username: string) => {
    const key = username.trim().toLowerCase();
    setExcludedUsernames((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key].sort()
    );
    setAllowedUsernames((prev) => prev.filter((x) => x !== key));
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const saved = await saveSopAccessConfig(
        {
          allow_all_employees: allowAllEmployees,
          allowed_usernames: allowedUsernames,
          excluded_usernames: excludedUsernames,
        },
        session
      );
      setLastUpdatedLabel('Baru saja disimpan');
      onNotify('Pengaturan akses SOP berhasil disimpan', 'success');
      onSaved?.(saved);
    } catch (err: any) {
      onNotify(err?.message || 'Gagal menyimpan pengaturan akses SOP', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!canEdit) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex items-start gap-3">
        <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <p className="font-bold">Pengaturan Terkunci untuk Akun Warehouse</p>
          <p>Hanya akun utama <span className="font-mono font-bold">warehouse</span> yang dapat mengubah SOP dan memilih user dengan akses lihat.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Summary Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-[220px] flex-1">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Akses SOP &amp; Alur Kerja
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Edit terkunci khusus akun <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">warehouse</span>. User lain hanya mendapat akses lihat.
            </p>
            {lastUpdatedLabel && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">{lastUpdatedLabel}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || loading}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? 'Menyimpan...' : 'Simpan Akses'}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Memuat daftar pengguna...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. Toggle Semua Karyawan */}
          <label className="flex items-start justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-700 transition">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Izinkan Semua Karyawan (Hanya Lihat)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {employeeUsers.length} akun karyawan terhubung NIK otomatis dapat membaca SOP dan mengonfirmasi pemahaman.
                  {excludedUsernames.length > 0 && ` (${excludedUsernames.length} dikecualikan)`}
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={allowAllEmployees}
              onChange={(e) => setAllowAllEmployees(e.target.checked)}
              className="w-5 h-5 mt-1 accent-indigo-600 rounded cursor-pointer shrink-0"
            />
          </label>

          {/* 2. Pilih User Non-Karyawan (Store, CS, Admin lain, dll.) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-[200px] flex-1">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>User Tambahan yang Boleh Lihat</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    {allowedUsernames.length} dipilih
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih akun non-karyawan (Admin lain, CS, Live, Styling, Marketing, atau Store) yang diberi akses baca.
                </p>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchNonEmp}
                  onChange={(e) => setSearchNonEmp(e.target.value)}
                  placeholder="Cari nama atau username..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                {searchNonEmp && (
                  <button
                    type="button"
                    onClick={() => setSearchNonEmp('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredNonEmp.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Tidak ada user non-karyawan yang cocok.
                </div>
              ) : (
                filteredNonEmp.map((u) => {
                  const key = String(u.username || '').trim().toLowerCase();
                  const checked = allowedSet.has(key);
                  return (
                    <label
                      key={key}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer transition ${
                        checked
                          ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {u.name || u.username}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            @{u.username}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {u.role || 'User'}
                          </span>
                        </div>
                        {(u.store_name || u.store_code) && (
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            Outlet: {u.store_name || u.store_code}
                          </div>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                          checked
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAllowed(key)}
                        className="sr-only"
                      />
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. Pengecualian Karyawan (Collapsible) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowEmpExceptions((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <span>Daftar Karyawan &amp; Pengecualian</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {employeeUsers.length} akun
                  </span>
                  {excludedUsernames.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                      {excludedUsernames.length} dicabut
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Opsional: atur per individu jika ada karyawan tertentu yang perlu dikecualikan atau diberi akses saat opsi semua karyawan mati.
                </p>
              </div>
              {showEmpExceptions ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            {showEmpExceptions && (
              <div className="border-t border-slate-100 dark:border-slate-800">
                <div className="p-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchEmp}
                      onChange={(e) => setSearchEmp(e.target.value)}
                      placeholder="Cari karyawan..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEmp.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Tidak ada karyawan ditemukan.
                    </div>
                  ) : (
                    filteredEmp.map((u) => {
                      const key = String(u.username || '').trim().toLowerCase();
                      const isAllowed = allowAllEmployees
                        ? !excludedSet.has(key)
                        : allowedSet.has(key);
                      return (
                        <label
                          key={key}
                          className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {u.name || u.username}
                              </span>
                              {u.nik && (
                                <span className="font-mono text-[10px] text-slate-400">{u.nik}</span>
                              )}
                              <span className="font-mono text-[10px] text-slate-400">@{u.username}</span>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              isAllowed
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            {isAllowed ? 'Boleh Lihat' : 'Ditutup'}
                          </span>
                          <input
                            type="checkbox"
                            checked={isAllowed}
                            onChange={() => {
                              if (allowAllEmployees) toggleExcluded(key);
                              else toggleAllowed(key);
                            }}
                            className="sr-only"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
