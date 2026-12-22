import React, { useState, useEffect, useMemo } from 'react';
import { CacheManagerPanel } from './common/CacheManagerPanel';
import {
  X,
  Settings,
  Database,
  Cloud,
  Users,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Activity,
  RotateCcw,
  Save, Send,
  Radio,
  Plus,
  Trash2,
  Edit2,
  Key,
  Eye,
  EyeOff,
  Shield,
  RefreshCw,
  Volume2,
  Vibrate,
  Smartphone,
  Bell,
  BellRing,
  Sun,
  Moon,
  Copy,
  Check,
  Lock,
  ShieldCheck,
  UserCheck,
  CheckSquare,
  Square,
  HelpCircle,
  Layers,
  ScanBarcode,
  Package,
  FileText,
  SlidersHorizontal,
  Rocket,
  Github,
  Globe,
  Terminal,
  Download,
  ExternalLink,
  Laptop,
  Workflow,
  ArrowRight,
  Sparkles,
  Code2,
  FileCode,
  CheckCheck, Share2, Loader2, UploadCloud,
  ShieldAlert,
  Pencil,
  Store,
  Palette,
  MessageCircle,
  Phone,
  Search,
  User,
  Info,
  MapPin,
  Mail,
  ClipboardList
} from 'lucide-react';
import { CURRENT_APP_VERSION } from '../config/appVersion';
import { canAccessSettings, canAccessUpdateDatabase } from '../services/permissions';
import { fetchOutlets, saveOutlet, deleteOutlet, OutletItem, getStoreContact } from '../services/gasManualShipment';
import { UserSession, UserRole, UserPermissions, UserPermissionKey, LocalUserRecord, KaryawanRecord, ProductItem, AccountType, HrScope } from '../types';
import { StockOpnameView } from './StockOpnameView';
import { getLocalUsers, saveLocalUsersList } from '../utils/localStore';
import {
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  getStoredSupabaseConfig,
  saveSupabaseConfig,
  getSupabaseClient,
  fetchWmsUsersFromSupabase,
  saveWmsUserToSupabase,
  deleteWmsUserFromSupabase,
  fetchKaryawanDirectory,
  supabaseFetch,
  DEFAULT_WMS_USERS,
} from '../services/supabase';
import {
  DEFAULT_GDRIVE_FOLDER_URL,

  testGdriveConnection,
  saveGdriveConfig,
} from '../services/gdriveUpload';

import {
  fetchWmsSettings,
  saveWmsSettings,
  getStoredGdriveFolderUrl,
} from '../services/settings';
import {
  hasPermission,
  isSuperadmin,
  resolveAccountType,
  ROLE_DETAILS,
  ROLE_DEFAULT_PERMISSIONS,
  PERMISSION_GROUPS,
  countGrantedPermissions,
  TOTAL_PERMISSIONS_COUNT,
  ALL_PERMISSIONS,
} from '../services/permissions';
import {
  WORK_BUILDING_OPTIONS,
  ALL_WAREHOUSES_TOKEN,
} from '../utils/hrLocationUtils';
import {
  playSuccessBeep,
  playErrorBeep,
  playCategoryBeep,
  playNewTaskChime,
  vibrateDevice,
} from '../services/audio';
import { SupabaseMigrationView } from './SupabaseMigrationView';
import {
  OrientationPreference,
  getOrientationPreference,
  setOrientationPreference,
  lockOrientationToPortrait,
  isStandalonePwa,
} from '../services/orientationLock';

export interface SettingsModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  session: UserSession | null;
  onUpdateSession: (newSession: UserSession) => void;
  onRefreshCatalog: (endpoint?: string, token?: string) => Promise<void>;
  notificationPermission: NotificationPermission;
  onRequestNotification: () => void;
  deviceNotificationEnabled?: boolean;
  onToggleDeviceNotification?: (enabled?: boolean) => void;
  isRealtimeConnected: boolean;
  onOpenUpdateDatabase?: () => void;
  onOpenLocationPurge?: () => void;
  onOpenUpdateModal?: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  productCatalog?: ProductItem[];
  // Theme Preferences (Akses Bebas Semua Pengguna)
  themeColor?: string;
  setThemeColor?: (color: string) => void;
  darkMode?: boolean;
  setDarkMode?: (dark: boolean) => void;
  onToggleDarkMode?: () => void;
  darkVariant?: string;
  setDarkVariant?: (variant: string) => void;
  themeFont?: string;
  setThemeFont?: (font: string) => void;
  themeFontSize?: string;
  setThemeFontSize?: (size: string) => void;
  themeIconStyle?: string;
  setThemeIconStyle?: (style: string) => void;
  mode?: 'modal' | 'page';
  initialTab?: SettingsTab;
}

export type SettingsTab = 'theme' | 'device' | 'database' | 'supabase' | 'supabase_migration' | 'users' | 'roles' | 'deploy_apk' | 'whatsapp' | 'outlets' | 'opname';

interface LocalRole {
  name: string;
  icon: string;
  badge: string;
  permissions: Partial<UserPermissions>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen = true,
  onClose = () => {},
  session,
  onUpdateSession,
  onRefreshCatalog,
  notificationPermission,
  onRequestNotification,
  deviceNotificationEnabled = true,
  onToggleDeviceNotification,
  isRealtimeConnected,
  onOpenUpdateDatabase,
  onOpenLocationPurge,
  onOpenUpdateModal,
  onNotify,
  productCatalog = [],
  themeColor = 'rose',
  setThemeColor = () => {},
  darkMode = false,
  setDarkMode,
  onToggleDarkMode = () => {},
  darkVariant = 'soft',
  setDarkVariant = () => {},
  themeFont = 'sans',
  setThemeFont = () => {},
  themeFontSize = 'normal',
  setThemeFontSize = () => {},
  themeIconStyle = 'regular',
  setThemeIconStyle = () => {},
  mode = 'modal',
  initialTab,
}) => {
  const userIsSuperadmin = isSuperadmin(session);
  const userRoleLower = (session?.role || '').toLowerCase().replace(/[\s_-]/g, '');
  const canManageUsers = userIsSuperadmin || ['superadmin', 'admin', 'manager', 'hradmin', 'hr'].includes(userRoleLower) || session?.username.toLowerCase() === 'wh0006';
  const canManageSettings = userIsSuperadmin || ['superadmin', 'admin', 'manager'].includes(userRoleLower);
  const canAccessModal = !!session;

  // Default tab: Superadmin/Admin/Manager defaults to 'database' or 'users', User Lain defaults to 'theme'!
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (typeof window !== 'undefined' && (window as any).__wms_pending_settings_tab) {
      const pending = (window as any).__wms_pending_settings_tab as SettingsTab;
      delete (window as any).__wms_pending_settings_tab;
      return pending;
    }
    if (initialTab) return initialTab;
    if (userIsSuperadmin || canManageSettings) return 'database';
    if (canManageUsers) return 'users';
    return 'theme';
  });

  useEffect(() => {
    const handleOpenSettingsTab = (e: Event) => {
      const targetTab = (e as CustomEvent<{ tab?: SettingsTab }>)?.detail?.tab;
      if (targetTab) {
        setActiveTab(targetTab);
      }
    };
    window.addEventListener('wms_open_settings_tab', handleOpenSettingsTab);
    return () => window.removeEventListener('wms_open_settings_tab', handleOpenSettingsTab);
  }, []);

  // Guard: non-authorized users are kept on allowed tabs
  useEffect(() => {
    if (activeTab === 'opname' && !userIsSuperadmin) {
      setActiveTab('theme');
      return;
    }
    if (activeTab === 'supabase_migration' && !canManageSettings) {
      setActiveTab('theme');
      return;
    }
    if (!canManageUsers && !canManageSettings && activeTab !== 'theme' && activeTab !== 'device') {
      setActiveTab('theme');
    }
  }, [canManageUsers, canManageSettings, userIsSuperadmin, activeTab]);

  // Supabase Config State
  const [supabaseUrl, setSupabaseUrl] = useState<string>('');
  const [supabaseKey, setSupabaseKey] = useState<string>('');
  const [isTestingDatabase, setIsTestingDatabase] = useState<boolean>(false);
  const [databaseStatus, setDatabaseStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [databaseStatusMsg, setDatabaseStatusMsg] = useState<string>('');
  const [gdriveFolderUrl, setGdriveFolderUrl] = useState<string>('');
  const [gdriveGasUrl, setGdriveGasUrl] = useState<string>('');
  const [isTestingGdrive, setIsTestingGdrive] = useState<boolean>(false);
  const [gdriveStatus, setGdriveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [gdriveStatusMsg, setGdriveStatusMsg] = useState<string>('');
  // WhatsApp Config State
  const [fonnteToken, setFonnteToken] = useState<string>('');
  const [fonnteGroupTarget, setFonnteGroupTarget] = useState<string>('');
  const [fonnteAutoSend, setFonnteAutoSend] = useState<boolean>(true);
  const [waWebhookGasUrl, setWaWebhookGasUrl] = useState<string>('');
  const [isTestingWa, setIsTestingWa] = useState<boolean>(false);
  const [isTestingWaWebhook, setIsTestingWaWebhook] = useState<boolean>(false);
  const [waWebhookStatus, setWaWebhookStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [waWebhookStatusMsg, setWaWebhookStatusMsg] = useState<string>('');
  const [orientationPref, setOrientationPrefState] = useState<OrientationPreference>(() =>
    getOrientationPreference()
  );
  const [currentScreenOrient, setCurrentScreenOrient] = useState<string>(() => {
    if (typeof window === 'undefined') return 'portrait-primary';
    return window.screen?.orientation?.type || (window.innerWidth > window.innerHeight ? 'landscape' : 'portrait');
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOrient = () => {
      setCurrentScreenOrient(
        window.screen?.orientation?.type || (window.innerWidth > window.innerHeight ? 'landscape' : 'portrait')
      );
      setOrientationPrefState(getOrientationPreference());
    };
    window.addEventListener('resize', syncOrient);
    window.addEventListener('orientationchange', syncOrient);
    window.addEventListener('wms_orientation_pref_changed', syncOrient);
    return () => {
      window.removeEventListener('resize', syncOrient);
      window.removeEventListener('orientationchange', syncOrient);
      window.removeEventListener('wms_orientation_pref_changed', syncOrient);
    };
  }, []);

  // Outlets Management State
  const [outletList, setOutletList] = useState<OutletItem[]>([]);
  const [isLoadingOutlets, setIsLoadingOutlets] = useState<boolean>(false);
  const [editingOutlet, setEditingOutlet] = useState<OutletItem | null>(null);
  const [outletSearch, setOutletSearch] = useState<string>('');

  // Users Management State
  const [userList, setUserList] = useState<LocalUserRecord[]>([]);
  const [karyawanDirectory, setKaryawanDirectory] = useState<KaryawanRecord[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState<boolean>(false);
  const [showPasswords, setShowPasswords] = useState<boolean>(false);
  const [newUsername, setNewUsername] = useState<string>('');
  const [newName, setNewName] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [newNik, setNewNik] = useState<string>('');
  const [newPhone, setNewPhone] = useState<string>('');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newStoreCode, setNewStoreCode] = useState<string>('');
  const [newStoreName, setNewStoreName] = useState<string>('');
  const [newAccountType, setNewAccountType] = useState<AccountType>('employee');
  const [newHrScope, setNewHrScope] = useState<HrScope>('self');
  const [newAllowedWarehouseIds, setNewAllowedWarehouseIds] = useState<string[]>([]);
  const [newRole, setNewRole] = useState<UserRole>('Operator');
  const [newPermissions, setNewPermissions] = useState<Partial<UserPermissions>>({
    ...ROLE_DEFAULT_PERMISSIONS['Operator'],
  });
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isPermissionFormOpen, setIsPermissionFormOpen] = useState<boolean>(false);

  // Quick Password Change Modal
  const [passwordChangeUser, setPasswordChangeUser] = useState<LocalUserRecord | null>(null);
  const [quickPassword, setQuickPassword] = useState<string>('');
  const [showQuickPass, setShowQuickPass] = useState<boolean>(false);
  const [isSavingQuickPass, setIsSavingQuickPass] = useState<boolean>(false);
  const [showEditPassword, setShowEditPassword] = useState<boolean>(false);
  const [showAddPassword, setShowAddPassword] = useState<boolean>(false);

  // Role Templates State
  const [roleList, setRoleList] = useState<LocalRole[]>([]);
  const [isRoleFormOpen, setIsRoleFormOpen] = useState<boolean>(false);
  const [editingRoleIndex, setEditingRoleIndex] = useState<number | null>(null);
  const [newRoleTemplateName, setNewRoleTemplateName] = useState<string>('');
  const [newRoleTemplateIcon, setNewRoleTemplateIcon] = useState<string>('📦');
  const [newRoleTemplateBadge, setNewRoleTemplateBadge] = useState<string>('bg-slate-500');
  const [newRoleTemplatePerms, setNewRoleTemplatePerms] = useState<Partial<UserPermissions>>({});

  // Copied helper
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Custom confirm dialog (replaces window.confirm for TWA/PWA Builder)
  const [settingsConfirmDialog, setSettingsConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  // User Management Filter & Search
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL');

  const filteredUserList = useMemo(() => {
    return userList.filter((usr) => {
      if (userRoleFilter !== 'ALL' && (usr.role || '').toLowerCase() !== userRoleFilter.toLowerCase()) {
        return false;
      }
      if (userSearchQuery.trim()) {
        const q = userSearchQuery.trim().toLowerCase();
        const matchName = (usr.name || '').toLowerCase().includes(q);
        const matchUsername = (usr.username || '').toLowerCase().includes(q);
        const matchNik = (usr.nik || '').toLowerCase().includes(q);
        const matchRole = (usr.role || '').toLowerCase().includes(q);
        const matchStore = (usr.store_name || usr.store_code || '').toLowerCase().includes(q);
        return matchName || matchUsername || matchNik || matchRole || matchStore;
      }
      return true;
    });
  }, [userList, userRoleFilter, userSearchQuery]);

  const loadUsersFromSupabase = async () => {
    setIsLoadingUsers(true);
    try {
      const [dbUsers, karyawanList] = await Promise.all([
        fetchWmsUsersFromSupabase(),
        fetchKaryawanDirectory().catch(() => []),
      ]);

      if (karyawanList && karyawanList.length > 0) {
        setKaryawanDirectory(karyawanList);
      }

      if (dbUsers && dbUsers.length > 0) {
        const mappedUsers: LocalUserRecord[] = dbUsers.map((u: any) => ({
          ...u,
          phone: u.phone || u.no_hp || u.permissions?.phone || '',
          no_hp: u.no_hp || u.phone || u.permissions?.phone || '',
          store_code: u.store_code || u.permissions?.store_code || '',
          store_name: u.store_name || u.permissions?.store_name || '',
        }));
        setUserList(mappedUsers);
        saveLocalUsersList(mappedUsers);
      } else {
        const local = getLocalUsers();
        setUserList(local);
      }
    } catch (err) {
      console.warn('Error fetching users from Supabase:', err);
      setUserList(getLocalUsers());
    } finally {
      setIsLoadingUsers(false);
    }
  };

  const handleCleanupDummyUsers = async () => {
    setIsLoadingUsers(true);
    try {
      let deletedCount = 0;
      const legacyDummyUsernames = [
        'admin', 'superadmin', 'admin2', 'operator',
        'produk_team', 'fulfillment_team', 'peminjaman_team'
      ];
        
      for (const username of legacyDummyUsernames) {
        const result = await deleteWmsUserFromSupabase(username);
        if (result.success) deletedCount++;
      }
      onNotify(`Berhasil membersihkan ${deletedCount} user dummy lama dari database.`, 'success');
      await loadUsersFromSupabase();
    } catch (err) {
      console.error('Gagal membersihkan dummy users:', err);
      onNotify('Gagal membersihkan dummy users', 'error');
    } finally {
      setIsLoadingUsers(false);
    }
  };

  const loadOutlets = async () => {
    setIsLoadingOutlets(true);
    try {
      const data = await fetchOutlets();
      setOutletList(data);
    } catch (err) {
      console.warn('Error fetching outlets', err);
    } finally {
      setIsLoadingOutlets(false);
    }
  };

  const handleDeleteOutlet = (outlet: { id?: string; nama: string }) => {
    if (!outlet || (!outlet.id && !outlet.nama)) return;
    setSettingsConfirmDialog({
      isOpen: true,
      title: 'Hapus Store / Outlet',
      message: `Yakin ingin menghapus store "${outlet.nama}" dari daftar?`,
      onConfirm: async () => {
        setSettingsConfirmDialog(prev => ({ ...prev, isOpen: false }));
        setIsLoadingOutlets(true);
        const res = await deleteOutlet(outlet.id || outlet.nama, outlet.nama);
        if (res.success) {
          onNotify(res.message || 'Store berhasil dihapus', 'success');
          await loadOutlets();
        } else {
          onNotify(res.message, 'error');
        }
        setIsLoadingOutlets(false);
      },
    });
  };

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOutlet) return;
    setIsLoadingOutlets(true);
    const res = await saveOutlet(editingOutlet);
    if (res.success) {
      onNotify(res.message, 'success');
      setEditingOutlet(null);
      loadOutlets();
    } else {
      onNotify(res.message, 'error');
    }
    setIsLoadingOutlets(false);
  };

  // Initialize values when modal opens
  useEffect(() => {
    if (isOpen) {
      const storedSupabase = getStoredSupabaseConfig();
      setSupabaseUrl(storedSupabase.url);
      setSupabaseKey(storedSupabase.key);
      setGdriveFolderUrl(getStoredGdriveFolderUrl());

      setFonnteToken(localStorage.getItem('wms_fonnte_token') || '');
      setFonnteGroupTarget(localStorage.getItem('wms_fonnte_group_target') || '');
      setFonnteAutoSend(localStorage.getItem('wms_fonnte_auto_send') !== 'false');
      setWaWebhookGasUrl(localStorage.getItem('wms_wa_webhook_gas_url') || '');

      // Load unified WMS settings from Supabase (shared across all users)
      fetchWmsSettings(true).then((settings) => {
        if (settings) {
          
          
          if (settings.gdrive_folder_url) {
            setGdriveFolderUrl(settings.gdrive_folder_url);
          }
          if (settings.gdrive_gas_url) {
            setGdriveGasUrl(settings.gdrive_gas_url);
          }
          
          if (settings.fonnte_token !== undefined) {
            setFonnteToken(settings.fonnte_token);
          }
          if (settings.fonnte_group_target !== undefined) {
            setFonnteGroupTarget(settings.fonnte_group_target);
          }
          if (settings.fonnte_auto_send !== undefined) {
            setFonnteAutoSend(settings.fonnte_auto_send);
          }
          if (settings.wa_webhook_gas_url !== undefined) {
            setWaWebhookGasUrl(settings.wa_webhook_gas_url);
          }
        }
      }).catch(err => {
        console.warn('Gagal memuat wms settings dari supabase', err);
      });

      // Load outlets when modal opens
      loadOutlets();

      loadUsersFromSupabase();
      setGdriveStatus('idle');

      const mappedRoles = Object.keys(ROLE_DETAILS).map(k => ({
        name: k,
        icon: ROLE_DETAILS[k]?.icon || '👤',
        badge: ROLE_DETAILS[k]?.badge || 'bg-slate-500',
        permissions: ROLE_DEFAULT_PERMISSIONS[k] || {}
      }));
      setRoleList(mappedRoles);
    }
  }, [isOpen]);

  useEffect(() => {
    if (activeTab === 'outlets' && isOpen) {
      loadOutlets();
    }
  }, [activeTab, isOpen]);

  if (!isOpen) return null;
  if (!canAccessSettings(session)) return null;

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    onNotify(`Berhasil menyalin ${label}`, 'info');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // --- SUPABASE & GDRIVE ACTIONS ---
  const handleSaveDatabase = async () => {
    const cleanUrl = supabaseUrl.trim();
    const cleanKey = supabaseKey.trim();
    const cleanGdrive = gdriveFolderUrl.trim();
    const cleanGas = gdriveGasUrl.trim();

    if (!cleanUrl || !cleanKey) {
      onNotify('URL dan Anon Key Supabase tidak boleh kosong!', 'warning');
      return;
    }

    saveSupabaseConfig(cleanUrl, cleanKey);
    saveGdriveConfig(cleanGdrive, cleanGas);

    try {
      await saveWmsSettings({
        gdrive_folder_url: cleanGdrive,
        gdrive_gas_url: cleanGas,
      });
    } catch {}

    onNotify('Konfigurasi database & Google Drive berhasil disimpan global!', 'success');
    playSuccessBeep();
  };

  const handleTestGdrive = async () => {
    setIsTestingGdrive(true);
    setGdriveStatus('idle');
    setGdriveStatusMsg('');
    try {
      const cleanGas = gdriveGasUrl.trim();
      const cleanFolder = gdriveFolderUrl.trim();
      saveGdriveConfig(cleanFolder, cleanGas);
      const res = await testGdriveConnection(cleanGas, cleanFolder);
      if (res.success) {
        setGdriveStatus('success');
        setGdriveStatusMsg(res.message);
        playSuccessBeep();
      } else {
        setGdriveStatus('error');
        setGdriveStatusMsg(res.message);
        playErrorBeep();
      }
    } catch (err: any) {
      setGdriveStatus('error');
      setGdriveStatusMsg(err?.message || 'Gagal mengetes Google Drive.');
      playErrorBeep();
    } finally {
      setIsTestingGdrive(false);
    }
  };

  const handleResetDatabase = () => {
    setSupabaseUrl(DEFAULT_SUPABASE_URL);
    setSupabaseKey(DEFAULT_SUPABASE_ANON_KEY);
    saveSupabaseConfig(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY);
    onNotify('Database di-reset ke konfigurasi default Chocochips!', 'info');
  };

  const handleTestDatabase = async () => {
    setIsTestingDatabase(true);
    setDatabaseStatus('idle');
    setDatabaseStatusMsg('');

    try {
      saveSupabaseConfig(supabaseUrl.trim(), supabaseKey.trim());
      const client = getSupabaseClient();
      const { error } = await client.from('log_produk').select('id').limit(1);

      if (error) {
        throw new Error(error.message);
      }

      setDatabaseStatus('success');
      setDatabaseStatusMsg('Koneksi database berhasil! Siap menyimpan data.');
      playSuccessBeep();
      vibrateDevice(50);
      onNotify('Koneksi database berhasil terhubung!', 'success');
    } catch (err: unknown) {
      console.warn('Supabase test failed:', err);
      setDatabaseStatus('error');
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi database.';
      setDatabaseStatusMsg(msg);
      playErrorBeep();
      onNotify(`Koneksi database gagal: ${msg}`, 'error');
    } finally {
      setIsTestingDatabase(false);
    }
  };

  // --- WHATSAPP FONNTE ACTIONS ---
  const handleSaveWa = async () => {
    // Save to local storage first for immediate availability
    localStorage.setItem('wms_fonnte_token', fonnteToken.trim());
    localStorage.setItem('wms_fonnte_group_target', fonnteGroupTarget.trim());
    localStorage.setItem('wms_fonnte_auto_send', fonnteAutoSend ? 'true' : 'false');
    localStorage.setItem('wms_wa_webhook_gas_url', waWebhookGasUrl.trim());
    
    try {
      const success = await saveWmsSettings({
        fonnte_token: fonnteToken.trim(),
        fonnte_group_target: fonnteGroupTarget.trim(),
        fonnte_auto_send: fonnteAutoSend,
        wa_webhook_gas_url: waWebhookGasUrl.trim(),
      });
      
      if (success) {
        onNotify('Konfigurasi WhatsApp & Webhook berhasil disimpan global!', 'success');
        playSuccessBeep();
      } else {
        onNotify('Tersimpan di lokal, tapi gagal sinkron ke database.', 'warning');
      }
    } catch (e) {
      onNotify('Tersimpan di lokal. Gagal menyimpan ke cloud.', 'warning');
    }
  };

  const handleTestWaWebhook = async () => {
    if (!waWebhookGasUrl.trim()) {
      onNotify('URL Webhook WA (GAS) belum diisi!', 'warning');
      return;
    }

    setIsTestingWaWebhook(true);
    setWaWebhookStatus('idle');
    setWaWebhookStatusMsg('');

    try {
      // Test simulated payload (ping/test scan)
      const res = await fetch(waWebhookGasUrl.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          sender: '6280000000000',
          pushname: 'Tester System Webhook',
          message: 'PING TEST WEBHOOK',
        }),
      });

      const data = await res.json();
      if (data && (data.success !== false || res.ok)) {
        setWaWebhookStatus('success');
        setWaWebhookStatusMsg('URL Webhook aktif & merespon dengan baik (' + (data.message || 'OK') + ')');
        playSuccessBeep();
        onNotify('Webhook WA berhasil terhubung!', 'success');
      } else {
        throw new Error(data.error || data.message || 'Webhook mengembalikan status error');
      }
    } catch (err: unknown) {
      console.warn('Webhook test failed:', err);
      setWaWebhookStatus('error');
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi URL Webhook.';
      setWaWebhookStatusMsg(msg);
      playErrorBeep();
      onNotify(`Koneksi Webhook gagal: ${msg}`, 'error');
    } finally {
      setIsTestingWaWebhook(false);
    }
  };

  const handleTestWa = async () => {
    if (!fonnteToken.trim()) {
      onNotify('Token Fonnte tidak boleh kosong untuk ditest!', 'warning');
      return;
    }
    
    const target = fonnteGroupTarget.trim() || '6281234567890'; // fallback default untuk test
    
    setIsTestingWa(true);
    try {
      const res = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          'Authorization': fonnteToken.trim(),
        },
        body: new URLSearchParams({
          target: target,
          message: 'Ini adalah pesan test koneksi Fonnte dari WMS System.',
        }),
      });
      
      const data = await res.json();
      if (data.status) {
        playSuccessBeep();
        onNotify('Pesan test Fonnte berhasil dikirim ke ' + target, 'success');
      } else {
        throw new Error(data.reason || data.detail || 'Fonnte merespon dengan error');
      }
    } catch (err: unknown) {
      console.warn('Fonnte test error:', err);
      playErrorBeep();
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Fonnte API.';
      onNotify(`Test WhatsApp Fonnte gagal: ${msg}`, 'error');
    } finally {
      setIsTestingWa(false);
    }
  };

  // --- USER MANAGEMENT & ROLE ACTIONS ---
  const handleRolePresetSelect = (role: UserRole) => {
    setNewRole(role);
    setNewPermissions({ ...ROLE_DEFAULT_PERMISSIONS[role] });
  };

  const handleTogglePermission = (key: UserPermissionKey) => {
    setNewPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSelectAllGroupPermissions = (keys: UserPermissionKey[], selectAll: boolean) => {
    setNewPermissions((prev) => {
      const updated = { ...prev };
      keys.forEach((k) => {
        updated[k] = selectAll;
      });
      return updated;
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanU = newUsername.trim().toLowerCase();
    const cleanName = newName.trim() || cleanU;
    const cleanP = newPassword.trim();

    if (!cleanU) {
      onNotify('Username tidak boleh kosong!', 'warning');
      return;
    }

    const isConflict = userList.some((u, idx) => {
      if (editingIndex !== null && idx === editingIndex) return false;
      return u.username.toLowerCase() === cleanU;
    });
    if (isConflict) {
      onNotify(`Username "${cleanU}" sudah digunakan oleh akun lain!`, 'warning');
      return;
    }

    const originalTarget = editingIndex !== null ? userList[editingIndex] : null;
    if (newAccountType === 'employee' && !newNik.trim()) {
      onNotify('Akun bertipe Karyawan Pribadi wajib ditautkan ke NIK karyawan agar izin HR pribadi tidak bocor/hilang.', 'warning');
      return;
    }
    const effectiveNik = newAccountType === 'store' || newAccountType === 'shared_ops' ? '' : newNik.trim().toUpperCase();
    const effectiveStoreCode = newAccountType === 'store' ? newStoreCode.trim() : '';
    const effectiveStoreName = newAccountType === 'store' ? newStoreName.trim() : '';

    const userToSave: LocalUserRecord = {
      id: originalTarget?.id,
      username: cleanU,
      name: cleanName,
      password: cleanP || (originalTarget ? originalTarget.password : '123456'),
      role: newRole,
      permissions: { ...newPermissions },
      nik: effectiveNik || undefined,
      phone: newPhone.trim() || undefined,
      email: newEmail.trim() || undefined,
      store_code: effectiveStoreCode || undefined,
      store_name: effectiveStoreName || undefined,
      account_type: newAccountType,
      hr_scope: newAccountType === 'store' || newAccountType === 'shared_ops' ? 'none' : newHrScope,
      allowed_warehouse_ids: newAllowedWarehouseIds.length > 0 ? [...newAllowedWarehouseIds] : undefined,
    };

    let updated: LocalUserRecord[];
    if (editingIndex !== null) {
      // Edit existing user in place
      updated = [...userList];
      updated[editingIndex] = userToSave;
      setEditingIndex(null);
    } else {
      // Add new user
      updated = [...userList, userToSave];
    }

    setUserList(updated);
    saveLocalUsersList(updated);

    // Sync to Database table in background
    setIsLoadingUsers(true);
    
    // Simpan permission lengkap pengguna agar tidak terhapus di Supabase
    const finalPermissions: Partial<UserPermissions> = { ...newPermissions };

    const res = await saveWmsUserToSupabase({
      id: userToSave.id,
      username: cleanU,
      name: cleanName,
      role: newRole,
      password: cleanP ? cleanP : undefined,
      permissions: finalPermissions,
      nik: effectiveNik,
      no_hp: newPhone.trim(),
      email: newEmail.trim(),
      store_code: effectiveStoreCode,
      store_name: effectiveStoreName,
      account_type: newAccountType,
      hr_scope: newAccountType === 'store' || newAccountType === 'shared_ops' ? 'none' : newHrScope,
      allowed_warehouse_ids: newAllowedWarehouseIds.length > 0 ? [...newAllowedWarehouseIds] : undefined,
    }, originalTarget?.username);
    setIsLoadingUsers(false);

    if (res.success) {
      if (originalTarget) {
        onNotify(`User "${cleanU}" & izin akses berhasil disimpan dan diperbarui di database!`, 'success');
      } else {
        onNotify(`User "${cleanU}" berhasil ditambahkan ke sistem & database!`, 'success');
      }
    } else {
      onNotify(`Info: Gagal sinkronisasi ke database Supabase (${res.message}). Data disimpan lokal.`, 'warning');
    }

    // Refresh user list from Supabase to guarantee IDs and state are completely aligned
    await loadUsersFromSupabase();

    // If current logged-in user is updated, update active session
    if (session && session.username.toLowerCase() === cleanU) {
      onUpdateSession({
        ...session,
        name: cleanName,
        role: newRole,
        permissions: newPermissions,
        nik: effectiveNik || undefined,
        no_hp: newPhone.trim() || undefined,
        email: newEmail.trim() || undefined,
        store_code: effectiveStoreCode || undefined,
        store_name: effectiveStoreName || undefined,
        account_type: newAccountType,
        hr_scope: newAccountType === 'store' || newAccountType === 'shared_ops' ? 'none' : newHrScope,
        allowed_warehouse_ids: newAllowedWarehouseIds.length > 0 ? [...newAllowedWarehouseIds] : undefined,
      });
    }

    // Reset form
    setNewUsername('');
    setNewName('');
    setNewPassword('');
    setNewNik('');
    setNewPhone('');
    setNewEmail('');
    setNewStoreCode('');
    setNewStoreName('');
    setNewAccountType('employee');
    setNewHrScope('self');
    setNewAllowedWarehouseIds([]);
    setNewRole('Operator');
    setNewPermissions({ ...ROLE_DEFAULT_PERMISSIONS['Operator'] });
    setIsPermissionFormOpen(false);
    playSuccessBeep();
  };

  const handleQuickPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordChangeUser) return;
    const cleanPass = quickPassword.trim();
    if (!cleanPass) {
      onNotify('Password baru tidak boleh kosong!', 'warning');
      return;
    }
    setIsSavingQuickPass(true);
    try {
      const res = await saveWmsUserToSupabase({
        ...passwordChangeUser,
        password: cleanPass,
      }, passwordChangeUser.username);

      if (res.success) {
        onNotify(`Password untuk akun "${passwordChangeUser.username}" berhasil diubah dan disimpan!`, 'success');
        playSuccessBeep();
        setPasswordChangeUser(null);
        setQuickPassword('');
        await loadUsersFromSupabase();
      } else {
        onNotify(`Gagal mengubah password: ${res.message || 'Terjadi kesalahan'}`, 'error');
        playErrorBeep();
      }
    } catch (err: any) {
      onNotify(`Error mengubah password: ${err?.message || 'Terjadi kesalahan'}`, 'error');
      playErrorBeep();
    } finally {
      setIsSavingQuickPass(false);
    }
  };

  const handleEditUser = (idx: number) => {
    const u = userList[idx];
    setEditingIndex(idx);
    setNewUsername(u.username);
    setNewName(u.name || u.username);
    setNewPassword('');
    setShowEditPassword(false);
    setNewNik(u.nik || '');
    setNewPhone(u.phone || (u as any).no_hp || (u.permissions as any)?.phone || '');
    setNewEmail(u.email || (u.permissions as any)?.email || '');
    setNewStoreCode(u.store_code || (u.permissions as any)?.store_code || '');
    setNewStoreName(u.store_name || (u.permissions as any)?.store_name || '');
    const derivedAccType = resolveAccountType(u);
    setNewAccountType(derivedAccType);
    const savedScope = u.hr_scope || ((u.permissions as any)?._hr_scope as HrScope | undefined);
    setNewHrScope(
      savedScope ||
        (derivedAccType === 'admin_management'
          ? 'all'
          : derivedAccType === 'employee'
          ? 'self'
          : 'none')
    );
    const savedWh = u.allowed_warehouse_ids || ((u.permissions as any)?._allowed_warehouse_ids as string[] | undefined);
    setNewAllowedWarehouseIds(Array.isArray(savedWh) ? savedWh : []);
    const userRole = u.role || 'Operator';
    setNewRole(userRole);
    const defaultRolePerms = ROLE_DEFAULT_PERMISSIONS[userRole] || ROLE_DEFAULT_PERMISSIONS['Operator'] || {};
    const cleanUserPerms = { ...(u.permissions || {}) };
    delete (cleanUserPerms as any).store_code;
    delete (cleanUserPerms as any)._store_code;
    delete (cleanUserPerms as any).store_name;
    delete (cleanUserPerms as any)._store_name;
    delete (cleanUserPerms as any).phone;
    delete (cleanUserPerms as any).no_hp;
    delete (cleanUserPerms as any).email;
    delete (cleanUserPerms as any)._account_type;
    delete (cleanUserPerms as any)._allowed_warehouse_ids;
    delete (cleanUserPerms as any)._hr_scope;

    setNewPermissions(
      userRole.toLowerCase() === 'superadmin'
        ? { ...ALL_PERMISSIONS }
        : { ...defaultRolePerms, ...cleanUserPerms }
    );
    setIsPermissionFormOpen(false);
  };

  const handleDeleteUser = (idx: number) => {
    const target = userList[idx];
    if (target.username.toLowerCase() === 'admin' || target.username.toLowerCase() === 'superadmin') {
      onNotify('User admin master sistem diproteksi dan tidak dapat dihapus!', 'warning');
      return;
    }
    if (session && session.username.toLowerCase() === target.username.toLowerCase()) {
      onNotify('Anda tidak dapat menghapus akun yang sedang Anda gunakan saat ini (Akun Anda)!', 'warning');
      return;
    }
    setSettingsConfirmDialog({
      isOpen: true,
      title: 'Hapus Pengguna',
      message: `Hapus pengguna "${target.name || target.username}" (${target.role})? Data akan dihapus permanen dari sistem dan database Supabase.`,
      onConfirm: async () => {
        setSettingsConfirmDialog(prev => ({ ...prev, isOpen: false }));
        
        const updated = userList.filter((_, i) => i !== idx);
        setUserList(updated);
        saveLocalUsersList(updated);

        setIsLoadingUsers(true);
        const res = await deleteWmsUserFromSupabase(target.username, target.id);
        setIsLoadingUsers(false);
        if (res.success) {
          onNotify(`User "${target.name || target.username}" berhasil dihapus permanen dari sistem & database.`, 'success');
        } else {
          onNotify(`Peringatan: Gagal menghapus dari database Supabase (${res.message}).`, 'error');
        }
        await loadUsersFromSupabase();
      }
    });
  };

  const handleSaveRoleTemplate = async () => {
    if (!newRoleTemplateName.trim()) {
      onNotify('Nama Role tidak boleh kosong', 'warning');
      return;
    }
    const roleName = newRoleTemplateName.trim();
    if (roleName.toLowerCase() === 'superadmin') {
      onNotify('Role Superadmin tidak dapat diedit melalui form ini.', 'warning');
      return;
    }

    const newRoleObj: LocalRole = {
      name: roleName,
      icon: newRoleTemplateIcon || '📦',
      badge: newRoleTemplateBadge || 'bg-slate-500',
      permissions: newRoleTemplatePerms
    };

    let updatedList = [...roleList];
    let oldRoleName = '';
    
    if (editingRoleIndex !== null) {
      oldRoleName = updatedList[editingRoleIndex].name;
      updatedList[editingRoleIndex] = newRoleObj;
    } else {
      const existing = updatedList.find(r => r.name.toLowerCase() === roleName.toLowerCase());
      if (existing) {
        onNotify('Role dengan nama tersebut sudah ada', 'warning');
        return;
      }
      updatedList.push(newRoleObj);
    }

    setRoleList(updatedList);
    
    const roleDict: Record<string, any> = {};
    updatedList.forEach(r => {
      roleDict[r.name] = {
        name: r.name,
        icon: r.icon,
        badge: r.badge,
        permissions: r.permissions
      };
    });

    try {
      await saveWmsSettings({ roles: roleDict });
      
      // Jika rename role, update user yang terdampak di supabase & lokal
      if (editingRoleIndex !== null && oldRoleName && oldRoleName !== roleName) {
         const updatedUsers = userList.map(u => u.role === oldRoleName ? { ...u, role: roleName } : u);
         setUserList(updatedUsers);
         saveLocalUsersList(updatedUsers);
         supabaseFetch('wms_users', 'PATCH', { role: roleName }, `role=eq.${encodeURIComponent(oldRoleName)}`, true).catch(console.error);
      }
      
      onNotify('Template Role berhasil disimpan ke Cloud!', 'success');
      setIsRoleFormOpen(false);
      setEditingRoleIndex(null);
    } catch {
      onNotify('Gagal menyimpan template Role ke Cloud', 'error');
    }
  };

  const handleDeleteRoleTemplate = (idx: number) => {
    const target = roleList[idx];
    if (target.name.toLowerCase() === 'superadmin' || target.name.toLowerCase() === 'admin') {
      onNotify('Role master tidak dapat dihapus', 'warning');
      return;
    }
    
    setSettingsConfirmDialog({
      isOpen: true,
      title: 'Hapus Role',
      message: `Hapus role "${target.name}"? Ini akan menghapus dari database global.`,
      onConfirm: async () => {
        setSettingsConfirmDialog(prev => ({ ...prev, isOpen: false }));
        const updatedList = roleList.filter((_, i) => i !== idx);
        setRoleList(updatedList);

        const roleDict: Record<string, any> = {};
        updatedList.forEach(r => {
          roleDict[r.name] = {
            name: r.name,
            icon: r.icon,
            badge: r.badge,
            permissions: r.permissions
          };
        });

        try {
          await saveWmsSettings({ roles: roleDict });
          
          // Cascading delete: fallback user dengan role terhapus ke 'Operator'
          const roleName = target.name;
          const updatedUsers = userList.map(u => u.role === roleName ? { ...u, role: 'Operator' } : u);
          setUserList(updatedUsers);
          saveLocalUsersList(updatedUsers);
          supabaseFetch('wms_users', 'PATCH', { role: 'Operator' }, `role=eq.${encodeURIComponent(roleName)}`, true).catch(console.error);
          
          onNotify(`Role "${target.name}" berhasil dihapus.`, 'success');
        } catch {
          onNotify('Gagal menghapus role dari Cloud', 'error');
        }
      }
    });
  };

  const handleEditRoleTemplate = (idx: number) => {
    const r = roleList[idx];
    if (r.name.toLowerCase() === 'superadmin') {
      onNotify('Role Superadmin tidak dapat diedit', 'info');
      return;
    }
    setEditingRoleIndex(idx);
    setNewRoleTemplateName(r.name);
    setNewRoleTemplateIcon(r.icon);
    setNewRoleTemplateBadge(r.badge);
    setNewRoleTemplatePerms(r.permissions || {});
    setIsRoleFormOpen(true);
  };

  const handleSwitchActiveRole = (targetRole: UserRole) => {
    if (!session) return;
    const targetPermissions = ROLE_DEFAULT_PERMISSIONS[targetRole];
    const updatedSession: UserSession = {
      ...session,
      role: targetRole,
      permissions: targetPermissions,
    };
    onUpdateSession(updatedSession);
    localStorage.setItem('wms_user_role', targetRole);
    onNotify(`Role aktif beralih ke: ${targetRole}`, 'info');
    playCategoryBeep();
  };

  if (mode !== 'page' && !isOpen) return null;

  const innerContent = (
    <div
      id={mode === 'page' ? 'settingsPageContent' : 'settingsModalContent'}
      onClick={(e) => e.stopPropagation()}
      className={
        mode === 'page'
          ? 'bg-white dark:bg-[#131d31] rounded-2xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col w-full'
          : `bg-white dark:bg-[#131d31] rounded-2xl shadow-2xl w-full ${
              activeTab === 'opname' ? 'max-w-[96vw] xl:max-w-7xl' : 'max-w-4xl'
            } border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh] transition-all duration-200 animate-in fade-in zoom-in-95`
      }
    >
      {/* Header */}
      <div className="px-5 py-4 shrink-0 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/70 dark:bg-[#0f172a]/70">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-500/10 border border-primary-500/30 flex items-center justify-center text-primary-500">
            {userIsSuperadmin ? <Settings className="w-5 h-5" /> : <Palette className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                {userIsSuperadmin ? 'Pengaturan Sistem & Database WMS' : 'Tema & Tampilan WMS'}
              </h2>
              {userIsSuperadmin ? (
                <span className="px-2 py-0.5 bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded text-[10px] font-black tracking-wider uppercase border border-purple-300 dark:border-purple-800">
                  SUPERADMIN
                </span>
              ) : (
                <span className="px-2 py-0.5 bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 rounded text-[10px] font-bold border border-primary-200 dark:border-primary-800">
                  TEMA & PREFERENSI
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {userIsSuperadmin
                ? 'Stock Opname (SO), Cloud Database, Pengguna, Role & Tema Tampilan'
                : 'Kustomisasi Warna Aksen, Font, Ukuran Huruf, Gaya Ikon & Mode Gelap/Terang'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenUpdateModal && (
            <button
              type="button"
              onClick={() => {
                onOpenUpdateModal();
                if (mode !== 'page' && onClose) onClose();
              }}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-primary-50 dark:bg-slate-800 dark:hover:bg-primary-950/40 text-slate-700 dark:text-slate-300 hover:text-primary-600 dark:hover:text-primary-400 text-xs font-mono font-bold transition-all border border-slate-200 dark:border-slate-700 cursor-pointer"
              title="Pusat Pembaruan Sistem WMS"
            >
              <Smartphone className="w-3.5 h-3.5 text-primary-500" />
              <span>{CURRENT_APP_VERSION}</span>
              <span className="text-[10px] text-primary-500 font-sans font-bold hover:underline ml-0.5">
                • Cek Update
              </span>
            </button>
          )}
          {mode !== 'page' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

        {/* Tab Navigation */}
        <div className="shrink-0 flex border-b border-slate-200 dark:border-slate-800 px-4 gap-1 bg-slate-100/50 dark:bg-[#0b1324] overflow-x-auto no-scrollbar">
          {/* Tab Stock Opname (SO) - KHUSUS SUPERADMIN */}
          {userIsSuperadmin && (
            <button
              type="button"
              onClick={() => setActiveTab('opname')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'opname'
                  ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ClipboardList className="w-4 h-4 text-emerald-500" />
              <span>Stock Opname & Adjust</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 rounded font-black border border-emerald-200 dark:border-emerald-800">
                SUPERADMIN
              </span>
            </button>
          )}

          {/* Tab 1: Tema & Tampilan - SEMUA USER BOLEH AKSES */}
          <button
            type="button"
            onClick={() => setActiveTab('theme')}
            className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'theme'
                ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Palette className="w-4 h-4 text-primary-500" />
            <span>Tema & Tampilan</span>
            <span className="text-[9px] px-1.5 py-0.2 bg-primary-100 dark:bg-primary-950/70 text-primary-700 dark:text-primary-300 rounded font-bold">
              SEMUA USER
            </span>
          </button>

          {/* Tab 2: Preferensi Perangkat & Suara - SEMUA USER */}
          <button
            type="button"
            onClick={() => setActiveTab('device')}
            className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'device'
                ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Preferensi Perangkat</span>
          </button>

          {canManageSettings && (
            <button
              type="button"
              onClick={() => setActiveTab('database')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'database'
                  ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Database className="w-4 h-4" />
              <span>Cloud Database</span>
              {isRealtimeConnected && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]"></span>
              )}
            </button>
          )}

          {canManageSettings && (
            <button
              type="button"
              onClick={() => setActiveTab('supabase_migration')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'supabase_migration'
                  ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Database className="w-4 h-4 text-amber-500" />
              <span>Migrasi Supabase</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 rounded font-black border border-amber-200 dark:border-amber-800">
                MIGRASI
              </span>
            </button>
          )}

          {canManageUsers && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'users'
                    ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Manajemen Pengguna ({userList.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('roles')}
                className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'roles'
                    ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>Role Templates</span>
              </button>
            </>
          )}

          {canManageSettings && (
            <button
              type="button"
              onClick={() => setActiveTab('deploy_apk')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'deploy_apk'
                  ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Rocket className="w-4 h-4" />
              <span>Deploy & APK</span>
            </button>
          )}
          
          {canManageSettings && (
            <button
              type="button"
              onClick={() => setActiveTab('whatsapp')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'whatsapp'
                  ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Share2 className="w-4 h-4" />
              <span>Integrasi WhatsApp</span>
            </button>
          )}

          {canManageSettings && (
            <button
              type="button"
              onClick={() => setActiveTab('outlets')}
              className={`px-4 py-3 text-xs font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'outlets'
                  ? 'border-primary-500 text-primary-500 bg-white dark:bg-[#131d31]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>Store & Outlet</span>
            </button>
          )}
        </div>

        {/* Tab Content Body */}
        <div className={`p-4 sm:p-6 space-y-6 ${mode === 'page' ? '' : 'overflow-y-auto flex-1'}`}>
          {/* ========================================================================= */}
          {/* TAB: STOCK OPNAME & PENYESUAIAN STOK (KHUSUS SUPERADMIN) */}
          {/* ========================================================================= */}
          {activeTab === 'opname' && userIsSuperadmin && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/40 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                        Otorisasi Stock Opname (SO) &amp; Penyesuaian Stok
                      </h4>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase">
                        Khusus Superadmin
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Hanya Superadmin yang dapat melihat antrean SO serta mengeksekusi persetujuan penyesuaian stok fisik (`ADJ_IN` / `ADJ_OUT`).
                    </p>
                  </div>
                </div>

                {onOpenLocationPurge && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLocationPurge();
                    }}
                    className="py-2 px-3 text-xs font-bold bg-white dark:bg-[#131d31] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 flex items-center gap-1.5 rounded-xl transition-all cursor-pointer shadow-2xs shrink-0"
                    title="Pusat Pembersihan & Reset Log Lokasi ke 0"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    <span>Reset Lokasi (0)</span>
                  </button>
                )}
              </div>

              <StockOpnameView
                session={session}
                productCatalog={productCatalog}
                onNotify={onNotify}
                onRefreshCatalog={() => onRefreshCatalog()}
              />
            </div>
          )}
          {/* ========================================================================= */}
          {/* TAB: TEMA & TAMPILAN (AKSES SEMUA USER) */}
          {/* ========================================================================= */}
          {activeTab === 'theme' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="bg-primary-50/50 dark:bg-primary-950/20 border border-primary-200/50 dark:border-primary-900/30 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-primary-500" />
                    Kustomisasi Tema & Tampilan Pribadi
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Pengaturan tampilan ini berlaku khusus untuk perangkat & sesi Anda. Semua pengguna bebas memilih tema favorit.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-primary-500 text-white text-[11px] font-black uppercase">
                  {themeColor}
                </span>
              </div>

              {/* 1. Mode Warna (Terang vs Gelap) */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                  1. Mode Tampilan
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (setDarkMode) setDarkMode(false);
                      else if (darkMode && onToggleDarkMode) onToggleDarkMode();
                    }}
                    className={`flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      !darkMode
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 shadow-sm ring-2 ring-primary-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    <Sun className={`w-4 h-4 ${!darkMode ? 'text-primary-500' : ''}`} />
                    <span>Mode Terang (Light)</span>
                    {!darkMode && <Check className="w-4 h-4 text-primary-500 ml-1" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (setDarkMode) setDarkMode(true);
                      else if (!darkMode && onToggleDarkMode) onToggleDarkMode();
                    }}
                    className={`flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      darkMode
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 shadow-sm ring-2 ring-primary-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                    }`}
                  >
                    <Moon className={`w-4 h-4 ${darkMode ? 'text-primary-500' : ''}`} />
                    <span>Mode Gelap (Dark)</span>
                    {darkMode && <Check className="w-4 h-4 text-primary-500 ml-1" />}
                  </button>
                </div>

                {/* Pilihan 5 Varian Mode Gelap (Lebih Light & Bebas Navy) */}
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      1B. Varian Mode Gelap (Lebih Terang & Bebas Navy)
                    </span>
                    <span className="text-[10px] font-bold text-primary-600 dark:text-primary-400">
                      {darkVariant === 'dim'
                        ? 'Twilight Dim (Paling Terang)'
                        : darkVariant === 'warm'
                        ? 'Warm Stone (Hangat)'
                        : darkVariant === 'sage'
                        ? 'Sage Mist (Hijau Abu)'
                        : darkVariant === 'zinc'
                        ? 'Modern Zinc (Netral)'
                        : 'Soft Charcoal (Abu Lembut)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                    {[
                      { id: 'soft', name: 'Soft Charcoal', desc: 'Abu Lembut (Default)', canvas: '#22252a', card: '#30353e' },
                      { id: 'dim', name: 'Twilight Dim', desc: 'Paling Terang & Kalem', canvas: '#2a3038', card: '#3a424e' },
                      { id: 'warm', name: 'Warm Stone', desc: 'Hangat Bebas Biru', canvas: '#252220', card: '#36312d' },
                      { id: 'sage', name: 'Sage Mist', desc: 'Hijau Abu Sejuk', canvas: '#212826', card: '#303b37' },
                      { id: 'zinc', name: 'Modern Zinc', desc: 'Monokrom Netral', canvas: '#18181b', card: '#27272a' },
                    ].map((dv) => {
                      const isSelected = darkMode && darkVariant === dv.id;
                      return (
                        <button
                          key={dv.id}
                          type="button"
                          onClick={() => {
                            setDarkVariant(dv.id);
                            if (!darkMode) {
                              if (setDarkMode) setDarkMode(true);
                              else onToggleDarkMode();
                            }
                            onNotify(`Mode Gelap beralih ke: ${dv.name}`, 'info');
                          }}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-primary-500 bg-primary-50/70 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 shadow-sm ring-2 ring-primary-500/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <span className="w-7 h-7 rounded-lg shrink-0 border border-white/15 shadow-inner flex overflow-hidden">
                            <span className="flex-1 h-full" style={{ backgroundColor: dv.canvas }} />
                            <span className="flex-1 h-full" style={{ backgroundColor: dv.card }} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-tight truncate">{dv.name}</div>
                            <div className="text-[10px] text-slate-400 font-normal leading-tight truncate mt-0.5">{dv.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 2. Warna Aksen Tema */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                  2. Pilihan Warna Aksen Utama
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {[
                    { id: 'rose', name: 'Rose / Pink', bg: 'bg-rose-500' },
                    { id: 'pink', name: 'Pastel Pink', bg: 'bg-pink-400' },
                    { id: 'fuchsia', name: 'Fuchsia', bg: 'bg-fuchsia-400' },
                    { id: 'purple', name: 'Purple', bg: 'bg-purple-500' },
                    { id: 'indigo', name: 'Midnight Indigo', bg: 'bg-indigo-500' },
                    { id: 'blue', name: 'Ocean Blue', bg: 'bg-blue-500' },
                    { id: 'sky', name: 'Pastel Sky', bg: 'bg-sky-400' },
                    { id: 'cyan', name: 'Pastel Cyan', bg: 'bg-cyan-400' },
                    { id: 'teal', name: 'Teal Forest', bg: 'bg-teal-500' },
                    { id: 'emerald', name: 'Emerald', bg: 'bg-emerald-500' },
                    { id: 'lime', name: 'Pastel Lime', bg: 'bg-lime-400' },
                    { id: 'orange', name: 'Orange', bg: 'bg-orange-500' },
                    { id: 'amber', name: 'Amber Sunset', bg: 'bg-amber-500' },
                    { id: 'grey', name: 'Grey (Monokrom)', bg: 'bg-slate-500' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setThemeColor(t.id);
                        onNotify(`Tema beralih ke: ${t.name}`, 'info');
                      }}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer text-left ${
                        themeColor === t.id
                          ? 'border-primary-500 bg-primary-50/70 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 shadow-sm ring-2 ring-primary-500/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded-full ${t.bg} shrink-0 shadow-xs flex items-center justify-center`}>
                        {themeColor === t.id && <span className="w-1.5 h-1.5 rounded-full bg-white"></span>}
                      </span>
                      <span className="truncate">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Gaya Tipografi (Font Family) */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                  3. Gaya Huruf (Font Family)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    { id: 'sans', name: 'Default (Plus Jakarta)' },
                    { id: 'system', name: 'Bawaan Sistem (Laptop)' },
                    { id: 'ios', name: 'iPhone (SF Pro)' },
                    { id: 'samsung', name: 'Samsung Sans' },
                    { id: 'inter', name: 'Inter (Modern)' },
                    { id: 'rounded', name: 'Rounded (Quicksand)' },
                    { id: 'serif', name: 'Serif (Playfair)' },
                    { id: 'mono', name: 'Monospace (Tech)' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setThemeFont(f.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        themeFont === f.id
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 ring-2 ring-primary-500/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Ukuran Huruf & Gaya Ikon */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">
                    4. Ukuran Huruf UI
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'small', label: 'Kecil' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'large', label: 'Besar' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setThemeFontSize(s.id)}
                        className={`py-2 px-1 text-xs font-bold rounded-xl border transition-all cursor-pointer text-center ${
                          themeFontSize === s.id
                            ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 ring-2 ring-primary-500/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      5. Ketebalan Ikon (Icon Weight)
                    </label>
                    <span className="text-[10px] text-primary-600 dark:text-primary-400 font-bold">
                      {themeIconStyle === 'light'
                        ? 'Light (Tipis 1.25px)'
                        : themeIconStyle === 'bold'
                        ? 'Bold (Tebal 2.75px)'
                        : 'Regular (Standar 2.0px)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'light', label: 'Light', desc: 'Tipis (1.25px)' },
                      { id: 'regular', label: 'Regular', desc: 'Standar (2.0px)' },
                      { id: 'bold', label: 'Bold', desc: 'Tebal (2.75px)' },
                    ].map((ic) => (
                      <button
                        key={ic.id}
                        type="button"
                        onClick={() => {
                          document.documentElement.setAttribute('data-theme-icon', ic.id);
                          try { localStorage.setItem('wms_theme_icon', ic.id); } catch {}
                          setThemeIconStyle(ic.id);
                        }}
                        className={`py-2 px-1 text-xs font-bold rounded-xl border transition-all cursor-pointer text-center ${
                          themeIconStyle === ic.id
                            ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 ring-2 ring-primary-500/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div>{ic.label}</div>
                        <div className="text-[9px] font-normal opacity-70 mt-0.5">{ic.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          {/* ========================================================================= */}
          {/* TAB: USER MANAGEMENT (RBAC) */}
          {/* ========================================================================= */}
          {activeTab === 'users' && (
            <div className="space-y-6">
              {/* Quick Role Simulation Switcher for Superadmin Testing */}
              {session && userIsSuperadmin && (
                <div className="p-4 bg-gradient-to-r from-primary-500/10 via-primary-500/5 to-transparent border border-primary-500/30 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Shield className="w-4 h-4 text-primary-500" />
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Sesi Login Aktif: <b className="text-primary-500">{session.name || session.username}</b>
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 bg-primary-500 text-white rounded-lg text-[11px] font-black uppercase">
                      {session.role}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ganti role simulasi cepat untuk menguji tampilan menu & izin fitur:
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {roleList.map((rObj) => {
                      const r = rObj.name;
                      const details = rObj;
                      const isCurrent = session.role === r || (r === 'Superadmin' && session.role === 'All');
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleSwitchActiveRole(r)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                            isCurrent
                              ? 'bg-primary-500 text-white shadow-md shadow-primary-500/20'
                              : 'bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-primary-500'
                          }`}
                        >
                          <span className="text-sm">{details?.icon}</span>
                          <span>{r}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add User Form Accordion */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-50/50 dark:bg-[#0f172a]/50">
                <div className="p-4 bg-white dark:bg-[#101726] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-primary-500" />
                    <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                      Tambah Pengguna & Pengaturan Role Baru
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (isPermissionFormOpen && editingIndex === null) {
                        setIsPermissionFormOpen(false);
                      } else {
                        setEditingIndex(null);
                        setNewUsername('');
                        setNewName('');
                        setNewPassword('');
                        setNewNik('');
                        setNewPhone('');
                        setNewEmail('');
                        setNewRole('Operator');
                        setNewPermissions({ ...ROLE_DEFAULT_PERMISSIONS['Operator'] });
                        setIsPermissionFormOpen(true);
                      }
                    }}
                    className="text-xs text-primary-500 font-bold hover:underline cursor-pointer flex items-center gap-1"
                  >
                    {isPermissionFormOpen && editingIndex === null ? 'Tutup Form' : '+ Buka Form Tambah User'}
                  </button>
                </div>

                {isPermissionFormOpen && editingIndex === null && (
                  <form onSubmit={handleSaveUser} className="p-4 sm:p-5 space-y-4">
                    {/* Basic Info: Username, Name, Password, NIK / Data Karyawan */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Username / ID Login <span className="text-primary-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="e.g. gudang1"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Nama Lengkap Staff
                        </label>
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="e.g. Budi Santoso"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tautkan NIK Karyawan
                        </label>
                        {karyawanDirectory.length > 0 ? (
                          <select
                            value={newNik}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewNik(val);
                              const match = karyawanDirectory.find((k) => k.nik === val);
                              if (match && !newName) {
                                setNewName(match.nama);
                              }
                            }}
                            className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          >
                            <option value="">-- Tanpa NIK --</option>
                            {karyawanDirectory.map((k) => (
                              <option key={k.nik} value={k.nik}>
                                {k.nik} - {k.nama} ({k.divisi || 'Umum'})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={newNik}
                            onChange={(e) => setNewNik(e.target.value)}
                            placeholder="e.g. WH0001"
                            className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          />
                        )}
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tautkan Store / Outlet
                        </label>
                        <select
                          value={newStoreCode}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewStoreCode(val);
                            const match = outletList.find(
                              (o) => (o.kode && o.kode.toLowerCase() === val.toLowerCase()) || o.nama.toLowerCase() === val.toLowerCase()
                            );
                            if (match) {
                              const contact = getStoreContact(match.nama);
                              setNewStoreName(match.nama);
                              setNewName(match.nama);
                              const phone = match.no_wa || contact.no_wa || '';
                              if (phone) setNewPhone(phone);
                              const email = match.email_store || contact.email_store || `${match.kode ? match.kode.toLowerCase() : 'store'}.store@chocochips.id`;
                              if (email) setNewEmail(email);
                              if (newRole === 'Operator' || !newRole) {
                                handleRolePresetSelect('Store');
                              }
                            } else {
                              setNewStoreName('');
                            }
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        >
                          <option value="">-- Tanpa Store (Staff Internal) --</option>
                          {outletList.map((o) => {
                            const codeKey = o.kode || o.nama;
                            return (
                              <option key={o.id || codeKey} value={codeKey}>
                                {o.kode ? `[${o.kode}] ` : ''}{o.nama} {o.no_wa ? `(${o.no_wa})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tipe Akun <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={newAccountType}
                          onChange={(e) => {
                            const val = e.target.value as AccountType;
                            setNewAccountType(val);
                            if (val === 'employee') {
                              setNewHrScope('self');
                              setNewStoreCode('');
                              setNewStoreName('');
                            } else if (val === 'store') {
                              setNewHrScope('none');
                              setNewNik('');
                            } else if (val === 'shared_ops') {
                              setNewHrScope('none');
                              setNewNik('');
                              setNewStoreCode('');
                              setNewStoreName('');
                            } else if (val === 'admin_management') {
                              setNewHrScope('all');
                            }
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        >
                          <option value="employee">Karyawan Pribadi (Wajib NIK · HR Self-Service)</option>
                          <option value="store">Store / Outlet (Isolasi Penuh dari HR)</option>
                          <option value="shared_ops">Perangkat Bersama (Tanpa HR Pribadi)</option>
                          <option value="admin_management">Admin / Owner / Manajemen HR</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Cakupan Data HR
                        </label>
                        <select
                          value={newAccountType === 'store' || newAccountType === 'shared_ops' ? 'none' : newHrScope}
                          disabled={newAccountType === 'store' || newAccountType === 'shared_ops'}
                          onChange={(e) => setNewHrScope(e.target.value as HrScope)}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500 disabled:opacity-50"
                        >
                          <option value="none">Tidak Ada Akses HR</option>
                          <option value="self">Hanya Milik Sendiri</option>
                          <option value="warehouse">Hanya Gedung yang Dikelola</option>
                          <option value="all">Semua Gedung &amp; Karyawan</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Cakupan Gedung (Untuk Kepala Gudang / Approver / Tablet Gedung)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {WORK_BUILDING_OPTIONS.map((w) => {
                            const active = newAllowedWarehouseIds.includes(w.id) || newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN);
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => {
                                  setNewAllowedWarehouseIds((prev) => {
                                    const cleaned = prev.filter((x) => x !== ALL_WAREHOUSES_TOKEN);
                                    return cleaned.includes(w.id)
                                      ? cleaned.filter((x) => x !== w.id)
                                      : [...cleaned, w.id];
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                  active
                                    ? `${w.badgeClass} ring-1 ring-current`
                                    : 'bg-white dark:bg-[#131d31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {active ? '✓ ' : ''}{w.shortLabel}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() =>
                              setNewAllowedWarehouseIds((prev) =>
                                prev.includes(ALL_WAREHOUSES_TOKEN) ? [] : [ALL_WAREHOUSES_TOKEN]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN)
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-[#131d31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN) ? '✓ ' : ''}Semua Gedung
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            type={showAddPassword ? "text" : "password"}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Default: 123456"
                            className="w-full px-3 py-2 pr-9 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAddPassword(!showAddPassword)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            title={showAddPassword ? "Sembunyikan" : "Lihat Password"}
                          >
                            {showAddPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          No HP (WhatsApp)
                        </label>
                        <input
                          type="text"
                          value={newPhone}
                          onChange={(e) => setNewPhone(e.target.value)}
                          placeholder="e.g. 628123456"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Email (Opsional)
                        </label>
                        <input
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="e.g. user@email.com"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>
                    </div>

                    {/* Role Preset Selector */}
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                        Pilih Template Role Utama:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {roleList.map((rObj) => {
                          const r = rObj.name;
                          const details = rObj;
                          const isSelected = newRole === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => handleRolePresetSelect(r)}
                              className={`p-2.5 rounded-xl text-left border transition-all cursor-pointer flex flex-col justify-between ${
                                isSelected
                                  ? 'bg-primary-500/10 border-primary-500 text-primary-500 shadow-sm'
                                  : 'bg-white dark:bg-[#131d31] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                              }`}
                            >
                              <div className="text-base mb-1">{details?.icon}</div>
                              <div className="text-xs font-bold truncate">{r}</div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 line-clamp-2 mt-0.5">
                                {Object.values(details?.permissions || {}).filter(Boolean).length} izin
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Granular Permission Checkbox Matrix */}
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        <div>
                          <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight flex items-center gap-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-primary-500" />
                            <span>Pengaturan Hak Akses Spesifik (Granular Permissions)</span>
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            Centang atau hapus centang untuk menyesuaikan fitur apa saja yang boleh dibuka oleh user ini
                          </p>
                        </div>

                        <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-full border border-emerald-300 dark:border-emerald-800">
                          {countGrantedPermissions(newPermissions)} / {TOTAL_PERMISSIONS_COUNT} Izin Aktif
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {PERMISSION_GROUPS.map((group) => {
                          const groupKeys = group.permissions.map((p) => p.key as UserPermissionKey);
                          const isAllGroupSelected = groupKeys.every((k) => newPermissions[k]);

                          return (
                            <div
                              key={group.id}
                              className="p-3.5 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5 shadow-xs"
                            >
                              <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm">{group.badge}</span>
                                  <div>
                                    <div className="text-xs font-bold text-slate-800 dark:text-white">
                                      {group.title}
                                    </div>
                                    <div className="text-[9px] text-slate-400">{group.description}</div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectAllGroupPermissions(groupKeys, !isAllGroupSelected)
                                  }
                                  className="text-[10px] font-bold text-primary-500 hover:underline cursor-pointer"
                                >
                                  {isAllGroupSelected ? 'Batal' : 'Pilih Semua'}
                                </button>
                              </div>

                              <div className="space-y-1.5">
                                {group.permissions.map((perm) => {
                                  const isChecked = !!newPermissions[perm.key];
                                  return (
                                    <label
                                      key={perm.key}
                                      className={`flex items-start gap-2.5 p-1.5 rounded-lg transition-colors cursor-pointer ${
                                        isChecked
                                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-white'
                                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleTogglePermission(perm.key as UserPermissionKey)}
                                        className="mt-0.5 rounded text-primary-500 focus:ring-primary-500 cursor-pointer"
                                      />
                                      <div className="flex-1 min-w-0">
                                        <div className="text-xs font-bold flex items-center gap-1">
                                          <span>{perm.label}</span>
                                          {perm.isSuperadminOnly && (
                                            <span className="text-[8px] font-extrabold px-1 bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded">
                                              SUPERADMIN
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[10px] text-slate-400 leading-tight">
                                          {perm.description}
                                        </div>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Form Buttons */}
                    <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsPermissionFormOpen(false);
                          setEditingIndex(null);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Batal
                      </button>

                      <button
                        type="submit"
                        className="px-5 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-xs font-extrabold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan User Baru</span>
                      </button>
                    </div>
                  </form>)}
      {editingIndex !== null && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingIndex(null);
            }
          }}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#131d31] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/70 dark:bg-[#0f172a]/70">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-blue-500" />
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Edit Data & Izin User: "{newUsername}"
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingIndex(null)}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="p-4 sm:p-5 space-y-4">
                    {/* Basic Info: Username, Name, Password, NIK / Data Karyawan */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Username / ID Login <span className="text-primary-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="e.g. gudang1"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Nama Lengkap Staff
                        </label>
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="e.g. Budi Santoso"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tautkan NIK Karyawan
                        </label>
                        {karyawanDirectory.length > 0 ? (
                          <select
                            value={newNik}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewNik(val);
                              const match = karyawanDirectory.find((k) => k.nik === val);
                              if (match && !newName) {
                                setNewName(match.nama);
                              }
                            }}
                            className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          >
                            <option value="">-- Tanpa NIK --</option>
                            {karyawanDirectory.map((k) => (
                              <option key={k.nik} value={k.nik}>
                                {k.nik} - {k.nama} ({k.divisi || 'Umum'})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={newNik}
                            onChange={(e) => setNewNik(e.target.value)}
                            placeholder="e.g. WH0001"
                            className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          />
                        )}
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tautkan Store / Outlet
                        </label>
                        <select
                          value={newStoreCode}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewStoreCode(val);
                            const match = outletList.find(
                              (o) => (o.kode && o.kode.toLowerCase() === val.toLowerCase()) || o.nama.toLowerCase() === val.toLowerCase()
                            );
                            if (match) {
                              const contact = getStoreContact(match.nama);
                              setNewStoreName(match.nama);
                              setNewName(match.nama);
                              const phone = match.no_wa || contact.no_wa || '';
                              if (phone) setNewPhone(phone);
                              const email = match.email_store || contact.email_store || `${match.kode ? match.kode.toLowerCase() : 'store'}.store@chocochips.id`;
                              if (email) setNewEmail(email);
                              if (newRole === 'Operator' || !newRole) {
                                handleRolePresetSelect('Store');
                              }
                            } else {
                              setNewStoreName('');
                            }
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        >
                          <option value="">-- Tanpa Store (Staff Internal) --</option>
                          {outletList.map((o) => {
                            const codeKey = o.kode || o.nama;
                            return (
                              <option key={o.id || codeKey} value={codeKey}>
                                {o.kode ? `[${o.kode}] ` : ''}{o.nama} {o.no_wa ? `(${o.no_wa})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Tipe Akun <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={newAccountType}
                          onChange={(e) => {
                            const val = e.target.value as AccountType;
                            setNewAccountType(val);
                            if (val === 'employee') {
                              setNewHrScope('self');
                              setNewStoreCode('');
                              setNewStoreName('');
                            } else if (val === 'store') {
                              setNewHrScope('none');
                              setNewNik('');
                            } else if (val === 'shared_ops') {
                              setNewHrScope('none');
                              setNewNik('');
                              setNewStoreCode('');
                              setNewStoreName('');
                            } else if (val === 'admin_management') {
                              setNewHrScope('all');
                            }
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        >
                          <option value="employee">Karyawan Pribadi (Wajib NIK · HR Self-Service)</option>
                          <option value="store">Store / Outlet (Isolasi Penuh dari HR)</option>
                          <option value="shared_ops">Perangkat Bersama (Tanpa HR Pribadi)</option>
                          <option value="admin_management">Admin / Owner / Manajemen HR</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Cakupan Data HR
                        </label>
                        <select
                          value={newAccountType === 'store' || newAccountType === 'shared_ops' ? 'none' : newHrScope}
                          disabled={newAccountType === 'store' || newAccountType === 'shared_ops'}
                          onChange={(e) => setNewHrScope(e.target.value as HrScope)}
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500 disabled:opacity-50"
                        >
                          <option value="none">Tidak Ada Akses HR</option>
                          <option value="self">Hanya Milik Sendiri</option>
                          <option value="warehouse">Hanya Gedung yang Dikelola</option>
                          <option value="all">Semua Gedung &amp; Karyawan</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Cakupan Gedung (Untuk Kepala Gudang / Approver / Tablet Gedung)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {WORK_BUILDING_OPTIONS.map((w) => {
                            const active = newAllowedWarehouseIds.includes(w.id) || newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN);
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => {
                                  setNewAllowedWarehouseIds((prev) => {
                                    const cleaned = prev.filter((x) => x !== ALL_WAREHOUSES_TOKEN);
                                    return cleaned.includes(w.id)
                                      ? cleaned.filter((x) => x !== w.id)
                                      : [...cleaned, w.id];
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                  active
                                    ? `${w.badgeClass} ring-1 ring-current`
                                    : 'bg-white dark:bg-[#131d31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {active ? '✓ ' : ''}{w.shortLabel}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() =>
                              setNewAllowedWarehouseIds((prev) =>
                                prev.includes(ALL_WAREHOUSES_TOKEN) ? [] : [ALL_WAREHOUSES_TOKEN]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN)
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-[#131d31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {newAllowedWarehouseIds.includes(ALL_WAREHOUSES_TOKEN) ? '✓ ' : ''}Semua Gedung
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Password (Kosongkan jika tidak diubah)
                        </label>
                        <div className="relative">
                          <input
                            type={showEditPassword ? "text" : "password"}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Ketik password baru disini..."
                            className="w-full px-3 py-2 pr-9 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditPassword(!showEditPassword)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            title={showEditPassword ? "Sembunyikan" : "Lihat Password"}
                          >
                            {showEditPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          No HP (WhatsApp)
                        </label>
                        <input
                          type="text"
                          value={newPhone}
                          onChange={(e) => setNewPhone(e.target.value)}
                          placeholder="e.g. 628123456"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          Email (Opsional)
                        </label>
                        <input
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="e.g. user@email.com"
                          className="w-full px-3 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                        />
                      </div>
                    </div>

                    {/* Role Preset Selector */}
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                        Pilih Template Role Utama:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {roleList.map((rObj) => {
                          const r = rObj.name;
                          const details = rObj;
                          const isSelected = newRole === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => handleRolePresetSelect(r)}
                              className={`p-2.5 rounded-xl text-left border transition-all cursor-pointer flex flex-col justify-between ${
                                isSelected
                                  ? 'bg-primary-500/10 border-primary-500 text-primary-500 shadow-sm'
                                  : 'bg-white dark:bg-[#131d31] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                              }`}
                            >
                              <div className="text-base mb-1">{details?.icon}</div>
                              <div className="text-xs font-bold truncate">{r}</div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 line-clamp-2 mt-0.5">
                                {Object.values(details?.permissions || {}).filter(Boolean).length} izin
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Granular Permission Checkbox Matrix */}
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                        <div>
                          <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight flex items-center gap-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-primary-500" />
                            <span>Pengaturan Hak Akses Spesifik (Granular Permissions)</span>
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            Centang atau hapus centang untuk menyesuaikan fitur apa saja yang boleh dibuka oleh user ini
                          </p>
                        </div>

                        <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded-full border border-emerald-300 dark:border-emerald-800">
                          {countGrantedPermissions(newPermissions)} / {TOTAL_PERMISSIONS_COUNT} Izin Aktif
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {PERMISSION_GROUPS.map((group) => {
                          const groupKeys = group.permissions.map((p) => p.key as UserPermissionKey);
                          const isAllGroupSelected = groupKeys.every((k) => newPermissions[k]);

                          return (
                            <div
                              key={group.id}
                              className="p-3.5 bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5 shadow-xs"
                            >
                              <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm">{group.badge}</span>
                                  <div>
                                    <div className="text-xs font-bold text-slate-800 dark:text-white">
                                      {group.title}
                                    </div>
                                    <div className="text-[9px] text-slate-400">{group.description}</div>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectAllGroupPermissions(groupKeys, !isAllGroupSelected)
                                  }
                                  className="text-[10px] font-bold text-primary-500 hover:underline cursor-pointer"
                                >
                                  {isAllGroupSelected ? 'Batal' : 'Pilih Semua'}
                                </button>
                              </div>

                              <div className="space-y-1.5">
                                {group.permissions.map((perm) => {
                                  const isChecked = !!newPermissions[perm.key];
                                  return (
                                    <label
                                      key={perm.key}
                                      className={`flex items-start gap-2.5 p-1.5 rounded-lg transition-colors cursor-pointer ${
                                        isChecked
                                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-900 dark:text-white'
                                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleTogglePermission(perm.key as UserPermissionKey)}
                                        className="mt-0.5 rounded text-primary-500 focus:ring-primary-500 cursor-pointer"
                                      />
                                      <div className="flex-1 min-w-0">
                                        <div className="text-xs font-bold flex items-center gap-1">
                                          <span>{perm.label}</span>
                                          {perm.isSuperadminOnly && (
                                            <span className="text-[8px] font-extrabold px-1 bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 rounded">
                                              SUPERADMIN
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[10px] text-slate-400 leading-tight">
                                          {perm.description}
                                        </div>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Form Buttons */}
                    <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsPermissionFormOpen(false);
                          setEditingIndex(null);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Batal
                      </button>

                      <button
                        type="submit"
                        className="px-5 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-xs font-extrabold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan Perubahan User</span>
                      </button>
                    </div>
                  </form>
          </div>
        </div>
      )}

              </div>

              {/* User List Table */}
              <div className="space-y-3">
                {/* Info Notifikasi Perangkat untuk Semua Role */}
                <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 rounded-2xl p-3 sm:p-3.5 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <BellRing className="w-4 h-4" />
                  </div>
                  <div className="text-xs text-blue-900 dark:text-blue-200 space-y-0.5">
                    <div className="font-extrabold flex items-center gap-2 flex-wrap">
                      <span>Status Notifikasi & Hak Akses Seluruh Pengguna</span>
                      <span className="px-2 py-0.2 bg-blue-600 text-white text-[9px] font-black rounded-full uppercase">
                        Otomatis Aktif
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-700 dark:text-blue-300">
                      Seluruh role (Operator, Store, CS, Gudang) sudah memiliki izin bawaan menerima notifikasi sesuai perannya:
                      <b className="font-semibold"> Operator</b> (Tugas Picking Baru & SPS),
                      <b className="font-semibold"> Store</b> (Resi & Chat),
                      <b className="font-semibold"> Superadmin</b> (Pesanan & Retur).
                      Setiap pengguna cukup menekan tombol <strong>"Notifikasi Perangkat"</strong> di sidebar HP/Laptop masing-masing untuk mengizinkan pop-up & suara di perangkat mereka.
                    </p>
                  </div>
                </div>

                {/* Toolbar: Search, Role Filter, Controls */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-primary-500" />
                        <span>Daftar Pengguna ({filteredUserList.length} dari {userList.length})</span>
                      </h4>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        wms_users Cloud DB
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowPasswords((prev) => !prev)}
                        className="px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg flex items-center gap-1 cursor-pointer border border-slate-200 dark:border-slate-700"
                      >
                        <Key className="w-3 h-3 text-primary-500" />
                        <span>{showPasswords ? 'Sembunyikan Pass' : 'Lihat Pass'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCleanupDummyUsers}
                        disabled={isLoadingUsers}
                        className="px-2.5 py-1 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <Trash2 className={`w-3 h-3 ${isLoadingUsers ? 'animate-spin' : ''}`} />
                        <span>Hapus Dummy User</span>
                      </button>

                      <button
                        type="button"
                        onClick={loadUsersFromSupabase}
                        disabled={isLoadingUsers}
                        className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <RefreshCw className={`w-3 h-3 ${isLoadingUsers ? 'animate-spin' : ''}`} />
                        <span>Sync Supabase</span>
                      </button>
                    </div>
                  </div>

                  {/* Search Input & Role Filter Tabs */}
                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearchQuery}
                        onChange={(e) => setUserSearchQuery(e.target.value)}
                        placeholder="Cari nama staff (e.g. Vina), username, NIK (e.g. WH0006), atau store..."
                        className="w-full pl-9 pr-8 py-2 bg-white dark:bg-[#131d31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-primary-500"
                      />
                      {userSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setUserSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
                      {[
                        { key: 'ALL', label: 'Semua', count: userList.length },
                        { key: 'Operator', label: 'Operator', count: userList.filter((u) => (u.role || '').toLowerCase() === 'operator').length },
                        { key: 'Store', label: 'Store', count: userList.filter((u) => (u.role || '').toLowerCase() === 'store').length },
                        { key: 'Customer Service', label: 'CS', count: userList.filter((u) => (u.role || '').toLowerCase() === 'customer service').length },
                        { key: 'Peminjaman', label: 'Peminjaman', count: userList.filter((u) => (u.role || '').toLowerCase() === 'peminjaman').length },
                        { key: 'Superadmin', label: 'Superadmin', count: userList.filter((u) => (u.role || '').toLowerCase() === 'superadmin').length },
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setUserRoleFilter(tab.key)}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                            userRoleFilter === tab.key
                              ? 'bg-primary-500 text-white shadow-xs'
                              : 'bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className={`text-[9px] px-1 py-0.2 rounded-full font-black ${
                            userRoleFilter === tab.key
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}>
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-[#0f172a]">
                  {filteredUserList.length === 0 ? (
                    <div className="p-8 text-center space-y-2 text-slate-400">
                      <UserCheck className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 opacity-60" />
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        Tidak ada pengguna yang cocok dengan pencarian "{userSearchQuery}"
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setUserSearchQuery('');
                          setUserRoleFilter('ALL');
                        }}
                        className="text-xs text-primary-500 font-bold hover:underline cursor-pointer"
                      >
                        Reset Filter &amp; Tampilkan Semua
                      </button>
                    </div>
                  ) : (
                    filteredUserList.map((usr) => {
                      const idx = userList.findIndex((u) => u.username.toLowerCase() === usr.username.toLowerCase());
                    const userRole = usr.role || 'Operator';
                    const roleInfo = ROLE_DETAILS[userRole] || ROLE_DETAILS['Operator'];
                    const defaultRolePerms = ROLE_DEFAULT_PERMISSIONS[userRole] || ROLE_DEFAULT_PERMISSIONS['Operator'] || {};
                    const cleanUserPerms = { ...(usr.permissions || {}) };
                    delete (cleanUserPerms as any).store_code;
                    delete (cleanUserPerms as any)._store_code;
                    delete (cleanUserPerms as any).store_name;
                    delete (cleanUserPerms as any)._store_name;
                    delete (cleanUserPerms as any).phone;
                    delete (cleanUserPerms as any).no_hp;
                    delete (cleanUserPerms as any).email;
                    delete (cleanUserPerms as any)._account_type;
                    delete (cleanUserPerms as any)._allowed_warehouse_ids;
                    delete (cleanUserPerms as any)._hr_scope;

                    const effectivePerms = userRole.toLowerCase() === 'superadmin'
                      ? ALL_PERMISSIONS
                      : { ...defaultRolePerms, ...cleanUserPerms };
                    const grantedCount = countGrantedPermissions(effectivePerms);
                    const isCurrentUser = session?.username.toLowerCase() === usr.username.toLowerCase();
                    const derivedAcc = resolveAccountType(usr);
                    const hasExplicitAcc = Boolean(usr.account_type || (usr.permissions as any)?._account_type);
                    const accBadgeMeta =
                      derivedAcc === 'employee'
                        ? { label: 'Karyawan', cls: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800' }
                        : derivedAcc === 'store'
                        ? { label: 'Store', cls: 'bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800' }
                        : derivedAcc === 'admin_management'
                        ? { label: 'Admin/HR', cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' }
                        : { label: 'Perangkat Bersama', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700' };

                    return (
                      <div
                        key={idx}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black text-white shrink-0 ${roleInfo?.badge || "bg-slate-500"}`}>
                            {roleInfo?.icon || "👤"}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                              <span className="truncate">{usr.name || usr.username}</span>
                              <span className="font-mono text-[10px] text-slate-400 font-normal">
                                (@{usr.username})
                              </span>
                              <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold border ${accBadgeMeta.cls}`}>
                                {accBadgeMeta.label}
                              </span>
                              {!hasExplicitAcc && (
                                <span
                                  className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                  title="Buka Edit dan simpan ulang untuk mengunci tipe akun secara eksplisit"
                                >
                                  Perlu Konfirmasi
                                </span>
                              )}
                              {isCurrentUser && (
                                <span className="text-[9px] px-1.5 py-0.2 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded font-bold">
                                  Akun Anda
                                </span>
                              )}
                              {usr.nik && (
                                <span className="text-[9px] font-mono px-1.5 py-0.2 bg-cyan-100 dark:bg-cyan-950 text-cyan-800 dark:text-cyan-300 rounded font-bold border border-cyan-200 dark:border-cyan-800">
                                  NIK: {usr.nik}
                                </span>
                              )}
                              {(usr.store_code || usr.store_name) && (
                                <span className="text-[9px] px-1.5 py-0.2 bg-pink-100 dark:bg-pink-950/80 text-pink-800 dark:text-pink-300 rounded font-bold border border-pink-200 dark:border-pink-800 flex items-center gap-1">
                                  <span>🏪 Store: {usr.store_name || usr.store_code}</span>
                                  {usr.store_code && <span className="font-mono text-[8px] bg-pink-200 dark:bg-pink-900 px-1 rounded">[{usr.store_code}]</span>}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                              <span>
                                Role: <b className="text-slate-700 dark:text-slate-200">{usr.role}</b>
                              </span>
                              <span>•</span>
                              <span className="font-mono text-slate-600 dark:text-slate-300">
                                Pass:{' '}
                                <b className="font-mono text-primary-500">
                                  {showPasswords ? (usr.password || '123456') : '••••••'}
                                </b>
                              </span>
                              <span>•</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                {usr.role?.toLowerCase() === 'superadmin' 
                                  ? 'Akses Penuh (Sistem)' 
                                  : `${grantedCount}/${TOTAL_PERMISSIONS_COUNT} Izin Aktif`}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-lg font-extrabold uppercase ${
                              usr.role === 'Superadmin' || usr.role === 'All'
                                ? 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800'
                                : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800'
                            }`}
                          >
                            {usr.role}
                          </span>

                          <button
                            type="button"
                            onClick={() => {
                              setPasswordChangeUser(usr);
                              setQuickPassword('');
                              setShowQuickPass(false);
                            }}
                            title="Ganti Password Akun Ini"
                            className="px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg flex items-center gap-1 cursor-pointer border border-amber-200 dark:border-amber-800/60"
                          >
                            <Key className="w-3 h-3 text-amber-500" />
                            <span>Ganti Pass</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleEditUser(idx)}
                            title="Edit Data User, Role & Izin"
                            className="px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg flex items-center gap-1 cursor-pointer border border-blue-200 dark:border-blue-800/60"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Edit Akun & Izin</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteUser(idx)}
                            title={
                              usr.username.toLowerCase() === 'admin' || usr.username.toLowerCase() === 'superadmin'
                                ? 'Akun admin master diproteksi & tidak dapat dihapus demi keamanan'
                                : isCurrentUser
                                ? 'Tidak dapat menghapus akun yang sedang Anda gunakan saat ini (Akun Anda)'
                                : 'Hapus User'
                            }
                            disabled={
                              usr.username.toLowerCase() === 'admin' ||
                              usr.username.toLowerCase() === 'superadmin' ||
                              isCurrentUser
                            }
                            className="p-1.5 text-slate-400 hover:text-primary-500 hover:bg-primary-50 dark:hover:bg-primary-950/40 rounded-lg disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer"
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
          )}

          {/* ========================================================================= */}
          {/* TAB: DATABASE CONFIG (SUPERADMIN ONLY) */}
          {/* ========================================================================= */}
          {activeTab === 'database' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-black">
                    S
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                      Status Database Realtime
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isRealtimeConnected
                        ? '🟢 WebSocket Live Channel Terhubung (log_produk & picking_list sync)'
                        : '🟡 Menghubungkan ke Realtime Channel...'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestDatabase}
                    disabled={isTestingDatabase}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTestingDatabase ? 'animate-spin' : ''}`} />
                    <span>Tes Koneksi</span>
                  </button>
                </div>
              </div>

              {databaseStatus === 'success' && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{databaseStatusMsg}</span>
                </div>
              )}

              {databaseStatus === 'error' && (
                <div className="p-3 bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800/60 rounded-xl text-xs text-primary-800 dark:text-primary-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-primary-600 flex-shrink-0" />
                  <span>{databaseStatusMsg}</span>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Database Project URL
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopy(supabaseUrl, 'Database URL')}
                      className="text-[11px] text-slate-500 hover:text-primary-500 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'Database URL' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>Salin</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    placeholder="https://xyz.database.co"
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Database Anon / Public API Key
                    </label>
                    <button
                      type="button"
                      onClick={() => handleCopy(supabaseKey, 'Database Key')}
                      className="text-[11px] text-slate-500 hover:text-primary-500 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'Database Key' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>Salin</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={supabaseKey}
                    onChange={(e) => setSupabaseKey(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                  />
                </div>
                
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current text-primary-500"><path d="M7.71,9.79l-4,6.93h12.56l4-6.93H7.71z M10.49,11.39h6.98l-2.26,3.93h-6.98L10.49,11.39z M13.71,8.39l-4,6.93L5.71,15.3l4-6.93H13.71z M16.49,10l-2.26,3.93l-4-6.93l2.26-3.93L16.49,10z"/></svg>
                        Google Drive Cloud Storage (Penerimaan Produksi & QC)
                      </label>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Foto barang masuk Penerimaan Produksi & Foto Reject QC otomatis diunggah ke Google Drive (menghemat kuota Supabase).
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestGdrive}
                      disabled={isTestingGdrive}
                      className="px-3 py-1.5 bg-primary-500/10 hover:bg-primary-500/20 text-primary-500 rounded-xl text-xs font-bold transition-all border border-primary-500/30 flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isTestingGdrive ? 'animate-spin' : ''}`} />
                      <span>{isTestingGdrive ? 'Mengetes...' : 'Tes Koneksi GDrive'}</span>
                    </button>
                  </div>

                  {gdriveStatus === 'success' && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <span>{gdriveStatusMsg}</span>
                    </div>
                  )}

                  {gdriveStatus === 'error' && (
                    <div className="p-3 bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800/60 rounded-xl text-xs text-primary-800 dark:text-primary-300 space-y-1.5">
                      <div className="flex items-center gap-2 font-bold">
                        <AlertTriangle className="w-4 h-4 text-primary-600 flex-shrink-0" />
                        <span>{gdriveStatusMsg}</span>
                      </div>
                      {gdriveStatusMsg.includes('DriveApp') && (
                        <div className="text-[11px] text-primary-700 dark:text-primary-300 bg-primary-100/60 dark:bg-primary-900/40 p-2 rounded-lg leading-relaxed">
                          <b>Solusi Otorisasi:</b> Buka editor skrip di <code>script.google.com</code>, buat fungsi <code>function testAuth() &#123; DriveApp.getRootFolder(); &#125;</code>, lalu klik <b>Run (Jalankan)</b> sekali agar Google memunculkan popup izin akses <i>"Allow / Izinkan"</i> akun Google Anda. Pastikan juga deploy Web App diatur ke <b>"Execute as: Me"</b> dan <b>"Who has access: Anyone"</b>.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          1. Google Drive Folder URL / ID
                        </label>
                      </div>
                      <input
                        type="text"
                        value={gdriveFolderUrl}
                        onChange={(e) => setGdriveFolderUrl(e.target.value)}
                        placeholder="https://drive.google.com/drive/folders/1oFx9WFm8Ch_DlOxw66WRy4nH-kIAXwcw"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          2. GAS Web App URL (Google Apps Script)
                        </label>
                      </div>
                      <input
                        type="text"
                        value={gdriveGasUrl}
                        onChange={(e) => setGdriveGasUrl(e.target.value)}
                        placeholder="https://script.google.com/macros/s/AKfycbw.../exec"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-primary-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Master Database CSV Update Box (Warehouse Only) */}
              {canAccessUpdateDatabase(session) && onOpenUpdateDatabase && (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-primary-500/10 via-primary-500/5 to-transparent border border-primary-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary-600 text-white font-black shrink-0">
                      <Database className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-black text-slate-800 dark:text-white">
                          Update Database Master (2 File CSV)
                        </h4>
                        <span className="text-[9px] px-1.5 py-0.2 bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-extrabold rounded">
                          ADMIN & WAREHOUSE
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Import data produk & inventori cabang store ke Supabase (Otomatis hapus database lama & ganti baru).
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUpdateDatabase();
                    }}
                    className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-primary-600/20 flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>Buka Update Database</span>
                  </button>
                </div>
              )}

              {/* Reset & Pembersihan Log Lokasi (Superadmin & Manager) */}
              {canManageSettings && onOpenLocationPurge && (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-500/10 via-rose-500/5 to-transparent border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-rose-600 text-white font-black shrink-0">
                      <Trash2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-black text-slate-800 dark:text-white">
                          Pusat Pembersihan & Reset Lokasi (Purge to 0)
                        </h4>
                        <span className="text-[9px] px-1.5 py-0.2 bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-extrabold rounded">
                          SUPERADMIN / ADMIN
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Hapus riwayat mutasi log anomali per rak / blok / rentang lokasi. Stok fisik lokasi terpilih otomatis kembali ke 0 pcs murni.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLocationPurge();
                    }}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Buka Tool Reset Lokasi</span>
                  </button>
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleResetDatabase}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveDatabase}
                  className="px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Konfigurasi Database</span>
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: GOOGLE APPS SCRIPT CONFIG (SUPERADMIN ONLY) */}
          {/* ========================================================================= */}
          {/* ========================================================================= */}
          {/* TAB: DEVICE & SCANNER PREFERENCES (ACCESSIBLE TO ALL USERS) */}
          {/* ========================================================================= */}

          {/* ========================================================================= */}
          {/* TAB: MIGRASI SUPABASE (KHUSUS SUPERADMIN / PEMILIK) */}
          {/* ========================================================================= */}
          {activeTab === 'supabase_migration' && canManageSettings && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Database className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-black text-sm">Alat Migrasi Akun Supabase (Transfer & Kloning Data)</span>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Pindahkan atau kloning seluruh tabel database ke akun Supabase baru untuk bypass batas limit egress 5GB gratis.
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded font-black text-[10px] bg-amber-200 dark:bg-amber-900/80 text-amber-900 dark:text-amber-100 uppercase shrink-0 w-fit">
                  MIGRASI DB
                </span>
              </div>
              <SupabaseMigrationView />
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: ROLE TEMPLATES */}
          {/* ========================================================================= */}
          {activeTab === 'roles' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#131d31] border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Shield className="w-4 h-4 text-primary-500" />
                      Role Templates
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-1 max-w-lg leading-relaxed">
                      Tambahkan dan atur role (hak akses) pengguna di sini. Role yang Anda buat akan tersedia saat mengatur pengguna.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href="/DOKUMEN_HIERARKI_HAK_AKSES_WMS.pdf"
                      download="DOKUMEN_HIERARKI_HAK_AKSES_WMS.pdf"
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Unduh Dokumen PDF Matriks 4 Hierarki Hak Akses WMS"
                      className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-rose-500" />
                      <span>Unduh PDF Matriks Akses</span>
                    </a>
                    {!isRoleFormOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRoleIndex(null);
                          setNewRoleTemplateName('');
                          setNewRoleTemplateIcon('📦');
                          setNewRoleTemplateBadge('bg-slate-500');
                          setNewRoleTemplatePerms({});
                          setIsRoleFormOpen(true);
                        }}
                        className="px-3 py-1.5 bg-primary-500 text-white rounded-lg text-xs font-bold hover:bg-primary-600 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Role Baru
                      </button>
                    )}
                  </div>
                </div>

                {isRoleFormOpen && (
                  <form 
                    className="mb-6 p-4 rounded-xl border border-primary-500/20 bg-primary-500/5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveRoleTemplate();
                    }}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                          Nama Role <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={newRoleTemplateName}
                          onChange={(e) => setNewRoleTemplateName(e.target.value)}
                          placeholder="misal: Supervisor"
                          className="w-full px-3 py-2 bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
                        />
                      </div>
                      <div className="flex gap-3">
                        <div className="flex-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">Icon (Emoji)</label>
                          <input
                            type="text"
                            value={newRoleTemplateIcon}
                            onChange={(e) => setNewRoleTemplateIcon(e.target.value)}
                            className="w-full px-3 py-2 bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1.5">Warna Badge</label>
                          <select
                            value={newRoleTemplateBadge}
                            onChange={(e) => setNewRoleTemplateBadge(e.target.value)}
                            className="w-full px-3 py-2 bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
                          >
                            <option value="bg-slate-500">Abu-abu</option>
                            <option value="bg-primary-500">Biru (Primary)</option>
                            <option value="bg-purple-500">Ungu</option>
                            <option value="bg-emerald-500">Hijau</option>
                            <option value="bg-amber-500">Kuning</option>
                            <option value="bg-rose-500">Merah</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4 max-h-[40vh] overflow-y-auto pr-2 custom-scrollbar border-t border-slate-200 dark:border-slate-700 pt-4">
                      {PERMISSION_GROUPS.map((group) => (
                        <div key={group.id} className="space-y-2">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-sm">{group.badge}</span>
                            <h5 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider">{group.title}</h5>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                            {group.permissions.map((perm) => {
                              const isChecked = !!newRoleTemplatePerms[perm.key as keyof UserPermissions];
                              return (
                                <label
                                  key={perm.key}
                                  className={`flex items-start gap-2 p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    isChecked ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setNewRoleTemplatePerms(prev => ({
                                        ...prev,
                                        [perm.key]: checked
                                      }));
                                    }}
                                    className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500"
                                  />
                                  <div>
                                    <div className={`text-xs font-bold ${isChecked ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
                                      {perm.label}
                                    </div>
                                    <div className="text-[9px] text-slate-400 leading-tight">
                                      {perm.description}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setIsRoleFormOpen(false)}
                        className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-xl"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 bg-primary-500 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Simpan Role
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {roleList.map((r, idx) => (
                    <div key={r.name} className="flex items-start justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-[#0f172a]/50">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg text-white ${r.badge}`}>
                          {r.icon}
                        </div>
                        <div>
                          <div className="text-sm font-black text-slate-800 dark:text-white leading-none mb-1">{r.name}</div>
                          <div className="text-[10px] text-slate-500 font-medium">
                            {r.name.toLowerCase() === 'superadmin' 
                              ? 'Akses Penuh (Sistem)' 
                              : `${Object.values(r.permissions).filter(Boolean).length} izin akses`}
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditRoleTemplate(idx)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-primary-500 hover:bg-primary-50 dark:hover:bg-primary-500/10 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoleTemplate(idx)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'device' && (
            <div className="space-y-4">
              {/* Audio & Vibration Test */}
              <div className="p-3.5 bg-slate-50 dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-primary-500/10 text-primary-500 flex items-center justify-center">
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 dark:text-white">
                      Feedback Suara & Getaran Scanner
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Uji nada beep scanner fisik/kamera dan getaran haptic HP
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playSuccessBeep();
                      vibrateDevice(50);
                    }}
                    className="px-3 py-1.5 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold hover:bg-emerald-200 cursor-pointer"
                  >
                    🔊 Test Beep Sukses
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playCategoryBeep();
                      vibrateDevice(60);
                    }}
                    className="px-3 py-1.5 bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 rounded-xl text-xs font-bold hover:bg-blue-200 cursor-pointer"
                  >
                    🔊 Test Beep Kategori/Lokasi
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playErrorBeep();
                    }}
                    className="px-3 py-1.5 bg-primary-100 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-300 dark:border-primary-800 rounded-xl text-xs font-bold hover:bg-primary-200 cursor-pointer"
                  >
                    🔊 Test Beep Error (Keras)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playNewTaskChime(true);
                    }}
                    className="px-3 py-1.5 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold hover:bg-amber-200 cursor-pointer"
                  >
                    🔔 Test Notif Tugas Baru
                  </button>
                </div>
              </div>

              {/* Push Notifications */}
              {(() => {
                const isPushOn = Boolean(deviceNotificationEnabled) && notificationPermission === 'granted';
                const isBlocked = notificationPermission === 'denied';
                return (
                  <div className="p-3.5 bg-slate-50 dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isPushOn
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : !deviceNotificationEnabled
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            : 'bg-purple-500/10 text-purple-500'
                        }`}
                      >
                        <Bell className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-slate-800 dark:text-white">
                          Notifikasi Perangkat (Push &amp; Suara)
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Status:{' '}
                          <b className={isPushOn ? 'text-emerald-600 dark:text-emerald-400' : isBlocked ? 'text-rose-600 dark:text-rose-400' : ''}>
                            {isPushOn
                              ? 'AKTIF (ON)'
                              : isBlocked
                              ? 'DIBLOKIR BROWSER'
                              : !deviceNotificationEnabled
                              ? 'NONAKTIF (OFF)'
                              : 'BELUM DIAKTIFKAN'}
                          </b>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {isPushOn && (
                        <button
                          type="button"
                          onClick={onRequestNotification}
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-primary-500 cursor-pointer"
                        >
                          Tes Pop-up
                        </button>
                      )}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isPushOn}
                        aria-label={isPushOn ? 'Matikan Notifikasi Perangkat' : 'Aktifkan Notifikasi Perangkat'}
                        onClick={() => {
                          if (onToggleDeviceNotification) {
                            onToggleDeviceNotification(!isPushOn);
                          } else {
                            onRequestNotification();
                          }
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                          isPushOn ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                            isPushOn ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Kunci Orientasi Layar HP (Portrait Lock vs Ikuti Pengaturan HP) */}
              <div className="p-3.5 bg-slate-50 dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-800 dark:text-white">
                        Orientasi Layar HP (Portrait / Auto-Rotasi)
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Layar saat ini:{' '}
                        <b className={currentScreenOrient.includes('landscape') ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {currentScreenOrient.includes('landscape') ? 'Landscape (Miring)' : 'Portrait (Tegak)'}
                        </b>{' '}
                        · {isStandalonePwa() ? 'Mode Aplikasi PWA' : 'Mode Tab Browser'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await setOrientationPreference('portrait_lock');
                      const ok = await lockOrientationToPortrait();
                      setOrientationPrefState('portrait_lock');
                      if (ok) {
                        onNotify('Layar berhasil dikunci tegak (Portrait).', 'success');
                      } else {
                        onNotify(
                          'Browser di tab biasa memblokir kunci orientasi. Buka lewat ikon Aplikasi PWA di Layar Utama atau gunakan mode "Ikuti Pengaturan HP".',
                          'info'
                        );
                      }
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Kunci Portrait Sekarang</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await setOrientationPreference('portrait_lock');
                      setOrientationPrefState('portrait_lock');
                      onNotify('Mode diubah ke Kunci Tegak (Portrait-Primary).', 'success');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      orientationPref === 'portrait_lock'
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-800 dark:text-white flex items-center justify-between">
                      <span>Kunci Tegak (Default)</span>
                      {orientationPref === 'portrait_lock' && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Mengunci layar aplikasi ke portrait tegak (0°) di perangkat mobile.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await setOrientationPreference('follow_os');
                      setOrientationPrefState('follow_os');
                      onNotify('Mode diubah ke Ikuti Pengaturan HP (Auto-Rotate mengikuti pengaturan Android/iOS).', 'info');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      orientationPref === 'follow_os'
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-800 dark:text-white flex items-center justify-between">
                      <span>Ikuti Pengaturan HP (OS)</span>
                      {orientationPref === 'follow_os' && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Lepas paksaan browser agar 100% patuh pada tombol Auto-Rotate mati/nyala di HP Anda.
                    </p>
                  </button>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[10px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  <strong>Tips jika layar HP masih berputar meski Auto-Rotate mati:</strong> (1) Pilih opsi <b>Ikuti Pengaturan HP (OS)</b> di atas pada HP Xiaomi/Oppo/Vivo, (2) Pastikan opsi <b>Situs Desktop / Desktop Site</b> di Chrome mati, (3) Hapus ikon PWA/APK lama di Layar Utama lalu pasang ulang agar konfigurasi portrait terbaru aktif.
                </div>
              </div>

              {/* Pusat Pembaruan Sistem (OTA Update ala Android) */}
              <div className="p-4 bg-gradient-to-r from-emerald-500/10 via-primary-500/10 to-transparent rounded-2xl border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-md">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-2">
                      Pembaruan Sistem WMS (OTA)
                      <span className="font-mono text-primary-600 dark:text-primary-400 font-extrabold normal-case">
                        {CURRENT_APP_VERSION}
                      </span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Periksa versi terbaru server, unduh dengan progress 0-100%, dan terapkan tanpa reload berulang.
                    </p>
                  </div>
                </div>

                {onOpenUpdateModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenUpdateModal();
                      onClose();
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Periksa Pembaruan</span>
                  </button>
                )}
              </div>

              {/* Clear Cache Per Modul / Semua */}
              <CacheManagerPanel onNotify={onNotify} />
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: DEPLOY & APK */}
          {/* ========================================================================= */}
          {activeTab === 'deploy_apk' && (
            <div className="space-y-6">
              {/* GitHub Pages */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <Github className="w-5 h-5 text-slate-800 dark:text-white" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    1. Cara Deploy Langsung ke GitHub Pages (Gratis)
                  </h3>
                </div>
                
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl">
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-2">
                      Aplikasi ini sudah dilengkapi dengan file otomatisasi <strong>GitHub Actions</strong> (<code>.github/workflows/deploy.yml</code>) yang langsung mem-build web WMS Anda ke GitHub Pages tanpa layanan tambahan.
                    </p>
                    <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside pl-1 font-medium">
                      <li>Buat <strong>Repository Baru</strong> di GitHub Anda.</li>
                      <li>Upload/push semua file dari proyek ini ke branch utama (<code>main</code> atau <code>master</code>).</li>
                      <li>Di repository GitHub Anda, masuk ke tab <strong>Settings</strong> {'>'} <strong>Pages</strong>.</li>
                      <li>Pada bagian <em>Build and deployment</em>, ubah <em>Source</em> menjadi <strong>GitHub Actions</strong>.</li>
                      <li>Selesai! GitHub akan otomatis memproses dan dalam 1-2 menit, link Web App Anda akan muncul di bagian atas halaman Settings tersebut.</li>
                    </ol>
                    <div className="mt-3 p-2 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800/50 rounded-lg">
                      <p className="text-[10px] text-yellow-800 dark:text-yellow-400 font-semibold">
                        *Catatan penting untuk Vite: Jika URL GitHub Pages Anda memiliki subfolder (misal: <code>username.github.io/nama-repo/</code>), pastikan Anda mengubah pengaturan <code>base: '/nama-repo/'</code> di dalam file <code>vite.config.ts</code> sebelum melakukan push.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* PWABuilder Android */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <Smartphone className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    2. Cara Generate File APK Android (.apk / .aab)
                  </h3>
                </div>

                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-xl space-y-3">
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    Aplikasi ini sudah mendukung spesifikasi Progressive Web App (PWA) lengkap dengan <code className="font-mono text-emerald-700 dark:text-emerald-400">manifest.json</code> dan <code className="font-mono text-emerald-700 dark:text-emerald-400">sw.js</code>. Anda dapat mem-build APK nya secara gratis dalam 3 menit:
                  </p>
                  
                  <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside pl-1">
                    <li>Pastikan aplikasi Web sudah online (seperti panduan nomor 1).</li>
                    <li>Buka situs <a href="https://www.pwabuilder.com/" target="_blank" rel="noreferrer" className="text-emerald-600 dark:text-emerald-400 underline font-bold flex inline-flex items-center gap-1">PWABuilder <ExternalLink className="w-3 h-3" /></a> di laptop.</li>
                    <li>Masukkan link URL web WMS Anda (contoh: <code className="text-[10px]">https://chocowms.vercel.app</code>) lalu klik <strong>Start</strong>.</li>
                    <li>Sistem akan menganalisa web Anda dan memberi skor (biasanya sempurna karena manifest dan SW sudah siap).</li>
                    <li>Klik tombol <strong>Package for Android</strong>.</li>
                    <li>Tunggu beberapa saat, lalu unduh file Zip yang berisi <strong>APK</strong> dan <strong>AAB</strong>.</li>
                    <li>Kirim file <code>app-release.apk</code> ke HP operator dan install.</li>
                  </ol>
                </div>
              </div>

              {/* Update & Bug Fixes */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <Workflow className="w-5 h-5 text-primary-500" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    3. Tata Cara Update / Revisi (Tanpa Perlu Install APK Ulang)
                  </h3>
                </div>

                <div className="p-3 bg-primary-500/5 border border-primary-500/20 rounded-xl">
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-3">
                    Keunggulan menggunakan PWABuilder (Webview) adalah Anda <strong>tidak perlu meminta operator install ulang APK</strong> setiap kali ada revisi bug atau fitur baru.
                  </p>
                  
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-3 bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700">
                      <Code2 className="w-6 h-6 text-slate-400" />
                      <div className="flex-1">
                        <h5 className="text-[11px] font-bold text-slate-900 dark:text-white">A. Perbaiki Kode</h5>
                        <p className="text-[10px] text-slate-500">Edit kode fitur/bug di local/AI Studio</p>
                      </div>
                    </div>
                    
                    <div className="flex justify-center -my-1">
                      <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 rotate-90 sm:rotate-0" />
                    </div>

                    <div className="flex items-center gap-3 bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700">
                      <Github className="w-6 h-6 text-slate-400" />
                      <div className="flex-1">
                        <h5 className="text-[11px] font-bold text-slate-900 dark:text-white">B. Push/Deploy Web</h5>
                        <p className="text-[10px] text-slate-500">Push kode baru ke GitHub / Vercel</p>
                      </div>
                    </div>
                    
                    <div className="flex justify-center -my-1">
                      <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 rotate-90 sm:rotate-0" />
                    </div>

                    <div className="flex items-center gap-3 bg-primary-500/10 border border-primary-500/30 p-2.5 rounded-lg">
                      <Sparkles className="w-6 h-6 text-primary-500" />
                      <div className="flex-1">
                        <h5 className="text-[11px] font-bold text-primary-500">C. Update Otomatis!</h5>
                        <p className="text-[10px] text-primary-500/80">APK di HP akan otomatis merefresh & memuat fitur baru saat dibuka.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB: WHATSAPP INTEGRATION */}
          {/* ========================================================================= */}
          {activeTab === 'whatsapp' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-primary-500/10 border border-primary-500/30 rounded-2xl p-4 sm:p-5">
                <div>
                  <h3 className="text-[13px] font-black text-slate-800 dark:text-white flex items-center gap-2">
                    <Share2 className="w-5 h-5 text-primary-500" />
                    WhatsApp API (Fonnte)
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5 max-w-lg leading-relaxed">
                    Kirim notifikasi otomatis ke tim atau peminjam melalui WhatsApp tanpa perlu copy-paste manual.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Fonnte API Token
                  </label>
                  <input
                    type="password"
                    value={fonnteToken}
                    onChange={(e) => setFonnteToken(e.target.value)}
                    placeholder="Masukkan Token dari device Fonnte Anda"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Dapatkan token dari dashboard Fonnte. Jangan bagikan token ini.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nomor Target Default (Grup Gudang)
                  </label>
                  <input
                    type="text"
                    value={fonnteGroupTarget}
                    onChange={(e) => setFonnteGroupTarget(e.target.value)}
                    placeholder="Contoh: 6281234567890 (Tanpa tanda +)"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-500/50"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Nomor WhatsApp grup gudang untuk notifikasi Peminjaman/Picking List (Gunakan ID Grup jika mengirim ke grup Fonnte).
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      URL Webhook Pesan Masuk (Google Apps Script)
                    </label>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      Incoming Scan WA
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={waWebhookGasUrl}
                      onChange={(e) => {
                        setWaWebhookGasUrl(e.target.value);
                        setWaWebhookStatus('idle');
                      }}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary-500/50"
                    />
                    <button
                      type="button"
                      onClick={handleTestWaWebhook}
                      disabled={isTestingWaWebhook || !waWebhookGasUrl.trim()}
                      className="px-3 py-2.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isTestingWaWebhook ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5 text-blue-500" />}
                      <span>Tes URL</span>
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">
                    URL Google Apps Script untuk menerima scan stok (#IN, #OUT, #LOK) dari Fonnte. Masukkan URL ini juga di menu Webhook dashboard Fonnte.
                  </p>

                  {waWebhookStatus !== 'idle' && (
                    <div className={`mt-2 p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                      waWebhookStatus === 'success' 
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' 
                        : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                    }`}>
                      {waWebhookStatus === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                      <span className="leading-tight">{waWebhookStatusMsg}</span>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <label className="flex items-start gap-3 p-3 bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fonnteAutoSend}
                      onChange={(e) => setFonnteAutoSend(e.target.checked)}
                      className="w-4 h-4 mt-0.5 text-emerald-600 rounded focus:ring-emerald-500 cursor-pointer"
                    />
                    <div className="flex-1">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                        Kirim Otomatis Saat Submit Peminjaman
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 leading-relaxed">
                        Setiap kali peminjaman disubmit, otomatis mengirimkan Picking List ke WA Grup Gudang dan pesan konfirmasi ke nomor pribadi peminjam.
                      </span>
                    </div>
                  </label>
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    onClick={handleSaveWa}
                    className="flex-1 px-4 py-3 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-xs font-black shadow-[0_4px_12px_rgba(255,122,0,0.3)] transition-all flex items-center justify-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>Simpan Pengaturan</span>
                  </button>
                  <button
                    onClick={handleTestWa}
                    disabled={isTestingWa}
                    className="flex-1 px-4 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-black shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isTestingWa ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Test Kirim Pesan</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* ========================================================================= */}
          {/* TAB: OUTLETS CONFIGURATION */}
          {/* ========================================================================= */}
          {activeTab === 'outlets' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
                    <Store className="w-4 h-4 text-primary-500" />
                    Manajemen Store & Master Kontak Resmi Toko
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Kelola direktori store/outlet resmi, kode singkatan, nomor WhatsApp toko, alamat store lengkap, serta email resmi toko.
                  </p>
                </div>
                <button
                  onClick={() => setEditingOutlet({ nama: '', kode: '', no_wa: '', alamat_store: '', email_store: '' })}
                  className="px-3.5 py-2 bg-primary-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-primary-600 transition-colors shrink-0 shadow-sm"
                >
                  <Plus className="w-4 h-4" /> Tambah Store Baru
                </button>
              </div>

              {/* Informative Callout Card */}
              <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 rounded-xl border border-blue-200/80 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 space-y-1.5 shadow-sm">
                <div className="flex items-center gap-2 font-bold text-blue-950 dark:text-blue-100">
                  <div className="p-1 rounded bg-emerald-500 text-white shrink-0">
                    <MessageCircle className="w-3.5 h-3.5" />
                  </div>
                  <span>Master Kontak Resmi Toko (DEFAULT_STORE_CONTACTS &amp; Database Direktori)</span>
                </div>
                <p className="leading-relaxed text-[11.5px] text-slate-700 dark:text-slate-300">
                  Nomor WhatsApp, Alamat Store, dan Email yang tercantum di sini digunakan secara otomatis saat menerbitkan <strong>Surat Jalan (SJ) Struk Rangkap 2</strong>, notifikasi WA Fonnte saat terjadi <strong>Fulfillment Antar-Store</strong>, dan koordinasi pengiriman resmi toko.
                </p>
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/50">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Bila nomor / alamat / email toko belum diisi, silakan klik tombol <strong>Edit (Pensil)</strong> pada baris toko terkait untuk melengkapi data resmi toko tersebut.
                  </span>
                </div>
              </div>

              {/* Search Bar & Stats */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={outletSearch}
                    onChange={(e) => setOutletSearch(e.target.value)}
                    placeholder="Cari nama toko, kode, no WA..."
                    className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-primary-500"
                  />
                  {outletSearch && (
                    <button
                      type="button"
                      onClick={() => setOutletSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  Total Terdaftar: <span className="font-bold text-slate-800 dark:text-slate-200">{outletList.length} Store</span>
                </div>
              </div>

              {/* Tabel Daftar Store & Master Kontak */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto shadow-sm max-w-full">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                      <th className="px-4 py-3 min-w-[180px]">Nama Store & Kode</th>
                      <th className="px-4 py-3 min-w-[140px]">No. WhatsApp Resmi</th>
                      <th className="px-4 py-3 min-w-[200px]">Alamat Store</th>
                      <th className="px-4 py-3 min-w-[160px]">Alamat Email</th>
                      <th className="px-4 py-3 text-center whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoadingOutlets && outletList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs flex flex-col items-center justify-center">
                          <Loader2 className="w-6 h-6 animate-spin text-primary-500 mb-2" />
                          Memuat data master kontak store...
                        </td>
                      </tr>
                    ) : outletList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">Belum ada data store.</td>
                      </tr>
                    ) : (
                      outletList
                        .filter(o => {
                          if (!outletSearch) return true;
                          const q = outletSearch.toLowerCase();
                          return (
                            o.nama.toLowerCase().includes(q) ||
                            (o.kode && o.kode.toLowerCase().includes(q)) ||
                            (o.no_wa && o.no_wa.toLowerCase().includes(q)) ||
                            (o.alamat_store && o.alamat_store.toLowerCase().includes(q)) ||
                            (o.email_store && o.email_store.toLowerCase().includes(q))
                          );
                        })
                        .map((outlet, idx) => (
                          <tr key={outlet.id || idx} className="border-b border-slate-100 dark:border-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                  {outlet.nama}
                                </span>
                                {outlet.kode && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded border border-slate-200 dark:border-slate-700 font-bold">
                                    {outlet.kode}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {outlet.no_wa ? (
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-md border border-emerald-200 dark:border-emerald-800 font-mono text-xs font-semibold">
                                  <MessageCircle className="w-3 h-3 text-emerald-500" />
                                  <span>{outlet.no_wa}</span>
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded text-[11px] font-medium border border-amber-200 dark:border-amber-900/40">
                                  Belum diatur
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate" title={outlet.alamat_store || ''}>
                              {outlet.alamat_store ? (
                                <div className="flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                  <span className="truncate">{outlet.alamat_store}</span>
                                </div>
                              ) : (
                                <span className="italic text-slate-400">Belum diisi</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              {outlet.email_store ? (
                                <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium">
                                  <Mail className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                  <span>{outlet.email_store}</span>
                                </div>
                              ) : (
                                <span className="italic text-slate-400">Belum diisi</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => setEditingOutlet(outlet)}
                                  className="px-2.5 py-1 flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-xs font-bold transition-colors cursor-pointer"
                                  title="Edit Kontak & Info Store"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteOutlet(outlet)}
                                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors cursor-pointer"
                                  title="Hapus Store"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a] flex justify-between items-center text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-primary-500" />
            <span className="font-mono">{CURRENT_APP_VERSION} • RBAC Engine</span>
          </div>
          {mode !== 'page' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl font-bold transition-all cursor-pointer"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
  );

  return (
    <>
      {mode === 'page' ? (
        <div className="w-full max-w-full space-y-4 pb-20 animate-in fade-in duration-200">
          {innerContent}
        </div>
      ) : (
        <div
          id="settingsModalOverlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) {
              onClose();
            }
          }}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          {innerContent}
        </div>
      )}

    {/* Custom Confirm Dialog for Settings */}
    {settingsConfirmDialog.isOpen && (
      <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
        <div className="bg-white dark:bg-[#1e293b] rounded-2xl p-6 w-full max-w-sm shadow-xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200">
          <h3 className="text-lg font-black text-slate-800 dark:text-white mb-2">{settingsConfirmDialog.title}</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{settingsConfirmDialog.message}</p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setSettingsConfirmDialog(prev => ({ ...prev, isOpen: false }))}
              className="px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              Batal
            </button>
            <button
              onClick={settingsConfirmDialog.onConfirm}
              className="px-4 py-2 text-sm font-bold bg-primary-500 hover:bg-primary-600 text-white rounded-xl shadow-sm shadow-primary-500/20 transition-all active:scale-95"
            >
              Ya, Lanjutkan
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Modal Popup Tambah / Edit Store (Top-Level Overlay, Layar Penuh Bebas Clipping) */}
    {editingOutlet && (
      <div
        id="outletEditModalOverlay"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setEditingOutlet(null);
          }
        }}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[120] flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
      >
        <div
          id="outletEditModalContent"
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-[#131d31] rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200"
        >
          {/* Header Modal */}
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-[#0f172a]/80 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-500/10 text-primary-500 border border-primary-500/20 flex items-center justify-center shrink-0 shadow-xs">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  {editingOutlet.id || editingOutlet.nama ? (
                    <>
                      <span>Edit Master Store:</span>
                      <span className="text-primary-600 dark:text-primary-400 font-mono">
                        {editingOutlet.nama || '(Belum diberi nama)'}
                      </span>
                    </>
                  ) : (
                    'Tambah Store / Outlet Baru'
                  )}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Konfigurasi identitas toko, nomor WhatsApp resmi, alamat operasional, dan email
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingOutlet(null)}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer"
              title="Tutup Popup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Isi Modal */}
          <form onSubmit={handleSaveOutlet} className="p-5 overflow-y-auto flex-1 space-y-4">
            {/* 1. Bagian Identitas Toko */}
            <div className="bg-slate-50/70 dark:bg-slate-900/40 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-primary-500" />
                <span>1. Identitas Toko</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap Store / Outlet <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editingOutlet.nama}
                    onChange={e => setEditingOutlet({ ...editingOutlet, nama: e.target.value })}
                    className="w-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 font-medium transition-all"
                    placeholder="Misal: Gading Serpong Tangerang"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Kode Singkatan
                  </label>
                  <input
                    type="text"
                    value={editingOutlet.kode || ''}
                    onChange={e => setEditingOutlet({ ...editingOutlet, kode: e.target.value.toUpperCase() })}
                    className="w-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 font-mono font-bold uppercase transition-all"
                    placeholder="Misal: GST"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Kode 2-4 huruf</span>
                </div>
              </div>
            </div>

            {/* 2. Bagian Kontak WhatsApp Resmi & Notifikasi */}
            <div className="bg-slate-50/70 dark:bg-slate-900/40 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                <span>2. Kontak Resmi & Notifikasi</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <Phone className="w-3 h-3 text-emerald-500" />
                    No. WhatsApp Resmi Toko
                  </label>
                  <input
                    type="text"
                    value={editingOutlet.no_wa || ''}
                    onChange={e => setEditingOutlet({ ...editingOutlet, no_wa: e.target.value })}
                    className="w-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-mono transition-all"
                    placeholder="Misal: 081288990022"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Untuk notifikasi Surat Jalan &amp; Pengiriman</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                    <Mail className="w-3 h-3 text-blue-500" />
                    Alamat Email Resmi Toko
                  </label>
                  <input
                    type="email"
                    value={editingOutlet.email_store || ''}
                    onChange={e => setEditingOutlet({ ...editingOutlet, email_store: e.target.value })}
                    className="w-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 font-medium transition-all"
                    placeholder="Misal: gst.store@chocochips.id"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Untuk arsip digital &amp; korespondensi</span>
                </div>
              </div>
            </div>

            {/* 3. Bagian Alamat Operasional Toko */}
            <div className="bg-slate-50/70 dark:bg-slate-900/40 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2">
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-red-500" />
                <span>3. Alamat Lengkap Operasional Store</span>
              </label>
              <textarea
                rows={2}
                value={editingOutlet.alamat_store || ''}
                onChange={e => setEditingOutlet({ ...editingOutlet, alamat_store: e.target.value })}
                className="w-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 font-medium transition-all resize-none"
                placeholder="Misal: Mall Central Park Lt. 1 No. 102, Jl. Letjen S. Parman, Jakarta Barat"
              />
              <span className="text-[10px] text-slate-400 block">Dicetak pada kop Surat Jalan (SJ) Struk Toko</span>
            </div>

            {/* Tombol Aksi Modal */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setEditingOutlet(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoadingOutlets}
                className="px-5 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all shadow-md hover:shadow-lg disabled:opacity-50 cursor-pointer"
              >
                {isLoadingOutlets ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Simpan Store & Kontak</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    {/* Modal Popup Ganti Password Cepat */}
    {passwordChangeUser && (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) setPasswordChangeUser(null);
        }}
        className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-[#131d31] rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
            <div className="flex items-center gap-2">
              <Key className="w-5 h-5 text-amber-500" />
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Ganti Password
                </h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  @{passwordChangeUser.username} ({passwordChangeUser.name || passwordChangeUser.username})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPasswordChangeUser(null)}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleQuickPasswordChange} className="space-y-4">
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Password Baru:
              </label>
              <div className="relative">
                <input
                  type={showQuickPass ? 'text' : 'password'}
                  required
                  autoFocus
                  value={quickPassword}
                  onChange={(e) => setQuickPassword(e.target.value)}
                  placeholder="Ketik password baru disini..."
                  className="w-full px-3 py-2.5 pr-10 bg-slate-50 dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowQuickPass(!showQuickPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title={showQuickPass ? "Sembunyikan" : "Lihat Password"}
                >
                  {showQuickPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Password akan langsung disimpan ke Cloud Database Supabase secara instan.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPasswordChangeUser(null)}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingQuickPass || !quickPassword.trim()}
                className="px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className={`w-3.5 h-3.5 ${isSavingQuickPass ? 'animate-spin' : ''}`} />
                <span>{isSavingQuickPass ? 'Menyimpan...' : 'Simpan Password Baru'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    </>
  );
};
