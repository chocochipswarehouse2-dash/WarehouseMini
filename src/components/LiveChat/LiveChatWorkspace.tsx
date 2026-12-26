import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  MessageSquare,
  Users,
  Plus,
  Send,
  Image as ImageIcon,
  Camera,
  Hash,
  Search,
  Check,
  CheckCheck,
  Edit3,
  Trash2,
  Reply,
  X,
  Maximize2,
  Minimize2,
  Lock,
  UserPlus,
  UserMinus,
  RefreshCw,
  ArrowLeft,
  Clock,
  Ban,
  ShieldCheck,
  Sparkles,
  Tag,
  Package,
  AtSign,
  FileText,
  ExternalLink,
  Crown,
  LogOut,
  Smile,
  Truck,
  BellRing,
  CheckCircle2,
  Loader2,
  Copy,
  Table2,
} from 'lucide-react';
import { ProductItem, UserSession } from '../../types';
import { MobileExpandingTabs } from '../common/MobileExpandingTabs';
import {
  liveChatManager,
  LiveChatState,
  ChatRoom,
  ChatMessage,
  ChatContextTag,
  ChatContextTagType,
  ChatOrderContext,
  ChatReplyQuote,
  ChatParticipantProfile,
  canModifyMessage,
  hasOtherUserReadMessage,
  compressAndUploadChatImage,
  isProtectedStoreOpsGroup,
} from '../../services/liveChatService';
import { canManageChatGroups, isStoreAccountSession } from '../../services/permissions';
import {
  confirmStoreSentToWarehouseFromChat,
  ensureStoreOpsGroupsForSession,
  stripInternalOrderMetadata,
} from '../../services/orderChatNotificationService';
import { isSameStore } from '../../services/gasManualShipment';
import { getUserPersonName } from '../../utils/userResolver';
import {
  isInlineClickableOrderToken,
  navigateFromChatReference,
  normalizeChatReferenceCode,
} from '../../utils/orderDeepLink';
import {
  parseChatMessageBlocks,
  type ChatTableBlock,
} from '../../utils/chatMessageTableParser';

interface LiveChatWorkspaceProps {
  session: UserSession | null;
  productCatalog?: ProductItem[];
  mode: 'full' | 'floating';
  initialRoomId?: string | null;
  allSkus?: string[];
  onQuickSearchContext?: (tagLabel: string) => void;
  onCloseFloating?: () => void;
  onExpandToFullPage?: () => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const QUICK_REACTION_EMOJIS = ['👍', '🙏', '✅', '❤️', '😂', '🔥', '📦', '👀'] as const;

type EmojiCategoryKey = 'operasional' | 'ekspresi' | 'gestur' | 'simbol';

const EMOJI_CATEGORIES: Record<
  EmojiCategoryKey,
  { label: string; icon: string; emojis: string[] }
> = {
  operasional: {
    label: 'Gudang & Kerja',
    icon: '📦',
    emojis: [
      '👍', '🙏', '✅', '👌', '🤝', '📦', '🚚', '🏷️', '📋', '🔍',
      '⚠️', '🚨', '⏳', '🕐', '📍', '🛒', '✂️', '🧵', '👕', '👖',
      '👗', '📸', '🖨️', '💯', '🔥', '🚀', '💪', '🫡', '🎉', '✨',
    ],
  },
  ekspresi: {
    label: 'Ekspresi',
    icon: '😊',
    emojis: [
      '😊', '😄', '😁', '😂', '🤣', '😅', '😉', '😍', '🥰', '😎',
      '🤔', '🫡', '😮', '😯', '😢', '😭', '😤', '🥳', '🤩', '😇',
      '🙂', '🙃', '😌', '😴', '🤯', '🥺', '😬', '🤭', '🤫', '🫠',
    ],
  },
  gestur: {
    label: 'Gestur & Sapa',
    icon: '👋',
    emojis: [
      '👋', '🤚', '✋', '👌', '🤌', '✌️', '🤞', '🫶', '👍', '👎',
      '✊', '👊', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '✍️', '💪',
      '☝️', '👆', '👇', '👈', '👉', '🖐️', '🖖', '🤙', '🫡', '🙇',
    ],
  },
  simbol: {
    label: 'Simbol & Tanda',
    icon: '✅',
    emojis: [
      '✅', '☑️', '✔️', '❌', '❎', '⚠️', '🚫', '❗', '❓', '‼️',
      '🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '⭐', '🌟', '⚡', '🔥',
      '💥', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💯',
    ],
  },
};

export const LiveChatWorkspace: React.FC<LiveChatWorkspaceProps> = ({
  session,
  productCatalog = [],
  mode,
  initialRoomId,
  onQuickSearchContext,
  onCloseFloating,
  onExpandToFullPage,
  onNotify,
}) => {
  const [chatState, setChatState] = useState<LiveChatState>(() => liveChatManager.getSnapshot());
  const [activeTab, setActiveTab] = useState<'all' | 'groups' | 'online'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [showMessageSearch, setShowMessageSearch] = useState(false);

  // Composer states
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatReplyQuote | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [selectedTags, setSelectedTags] = useState<ChatContextTag[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [pendingAttachmentUrl, setPendingAttachmentUrl] = useState<string>('');
  const [isSending, setIsSending] = useState(false);

  // Tag Picker & Emoji Picker Popover
  const [isTagPickerOpen, setIsTagPickerOpen] = useState(false);
  const [tagType, setTagType] = useState<ChatContextTagType>('SKU');
  const [tagSearchInput, setTagSearchInput] = useState('');
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [activeEmojiCategory, setActiveEmojiCategory] = useState<EmojiCategoryKey>('operasional');
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);

  // Group Creation / Member Management Modal (Admin & Superadmin only)
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isGroupInfoModalOpen, setIsGroupInfoModalOpen] = useState(false);
  const [groupInfoSearch, setGroupInfoSearch] = useState('');
  const [isRemovingMember, setIsRemovingMember] = useState<string | null>(null);

  // Mention (@) Autocomplete State
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState<number>(-1);

  // Shopee-style Attached Order Context
  const [pendingOrderContext, setPendingOrderContext] = useState<ChatOrderContext | null>(
    liveChatManager.pendingOrderContext
  );

  // Manual Sync Spinner State
  const [isSyncingRooms, setIsSyncingRooms] = useState(false);
  const [groupModalMode, setGroupModalMode] = useState<'create' | 'manage'>('create');
  const [groupNameInput, setGroupNameInput] = useState('');
  const [groupTopicInput, setGroupTopicInput] = useState('');
  const [groupThemeInput, setGroupThemeInput] = useState<'indigo' | 'emerald' | 'amber' | 'rose' | 'purple'>('indigo');
  const [selectedMemberUsernames, setSelectedMemberUsernames] = useState<Set<string>>(new Set());
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [isSavingGroup, setIsSavingGroup] = useState(false);

  // WhatsApp-style "Mulai Chat Baru" picker modal state
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [newChatSearchQuery, setNewChatSearchQuery] = useState('');

  const handleOpenNewChatModal = () => {
    setNewChatSearchQuery('');
    setIsNewChatModalOpen(true);
  };

  // Lightbox image preview, Read Receipt Detail Modal & Room Delete Confirmation
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [inspectReadMessage, setInspectReadMessage] = useState<ChatMessage | null>(null);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<ChatRoom | null>(null);
  const [isDeletingRoom, setIsDeletingRoom] = useState(false);

  // Interactive Store Reminder "Konfirmasi Sudah Kirim" inline state
  const [expandedReminderMsgId, setExpandedReminderMsgId] = useState<string | null>(null);
  const [reminderKurirInput, setReminderKurirInput] = useState<string>('Kurir Internal Toko');
  const [reminderResiInput, setReminderResiInput] = useState<string>('');
  const [submittingReminderMsgId, setSubmittingReminderMsgId] = useState<string | null>(null);

  // 1-click Copy feedback state (table TSV / WhatsApp text / full message)
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyText = async (text: string, key: string, successLabel: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-HTTPS or older WebViews
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        onNotify?.('Gagal menyalin teks. Salin manual dari layar.', 'warning');
        return;
      }
    }
    setCopiedKey(key);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
    onNotify?.(successLabel, 'success');
  };

  const renderChatTableCard = (block: ChatTableBlock, tableKey: string) => {
    const tsvKey = `${tableKey}:tsv`;
    const waKey = `${tableKey}:wa`;
    const isTsvCopied = copiedKey === tsvKey;
    const isWaCopied = copiedKey === waKey;

    return (
      <div
        key={tableKey}
        className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 overflow-hidden shadow-2xs select-text"
      >
        <div className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Table2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
              {block.title || 'Tabel Data'}
            </span>
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
              {block.rows.length} baris
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyText(
                  block.tsvText,
                  tsvKey,
                  `Tabel (${block.rows.length} baris) disalin — siap tempel ke Excel / Google Sheets.`
                );
              }}
              title="Salin format kolom (TSV) siap tempel ke Excel / Google Sheets"
              className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                isTsvCopied
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isTsvCopied ? (
                <>
                  <Check className="w-3 h-3 shrink-0" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 shrink-0" />
                  <span>Salin Tabel</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyText(
                  block.rawText,
                  waKey,
                  'Daftar teks disalin — siap tempel ke WhatsApp.'
                );
              }}
              title="Salin format teks rapi siap kirim ke WhatsApp"
              className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                isWaCopied
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isWaCopied ? (
                <>
                  <Check className="w-3 h-3 shrink-0" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 shrink-0" />
                  <span>Salin WA</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-200 dark:border-slate-700">
                {block.headers.map((col, ci) => (
                  <th
                    key={`${tableKey}_h_${ci}`}
                    className={`py-1.5 px-2 whitespace-nowrap ${
                      col.align === 'center'
                        ? 'text-center'
                        : col.align === 'right'
                        ? 'text-right'
                        : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {block.rows.map((row, ri) => (
                <tr
                  key={`${tableKey}_r_${ri}`}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  {block.headers.map((col, ci) => {
                    const val = row.cells[ci] ?? '';
                    const isDiffCol = col.key === 'diff' || col.label.toLowerCase().includes('selisih');
                    const isNameCol = col.key === 'name' || col.label.toLowerCase().includes('nama');
                    const isSkuCol = col.key === 'sku';
                    const toneCls =
                      isDiffCol && row.tone === 'minus'
                        ? 'text-rose-600 dark:text-rose-400 font-extrabold'
                        : isDiffCol && row.tone === 'plus'
                        ? 'text-amber-700 dark:text-amber-400 font-extrabold'
                        : isNameCol
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : isSkuCol
                        ? 'font-semibold text-slate-700 dark:text-slate-200'
                        : 'text-slate-700 dark:text-slate-200';
                    return (
                      <td
                        key={`${tableKey}_c_${ri}_${ci}`}
                        className={`py-1.5 px-2 align-top ${
                          col.align === 'center'
                            ? 'text-center'
                            : col.align === 'right'
                            ? 'text-right'
                            : 'text-left'
                        } ${col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''} ${
                          isNameCol ? 'min-w-[140px]' : 'whitespace-nowrap'
                        } ${toneCls}`}
                      >
                        <div>{val}</div>
                        {isNameCol && row.subNote && (
                          <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 leading-snug whitespace-normal">
                            {row.subNote}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // Tick every 5 seconds so 5-minute edit/delete countdown badges stay accurate
  const [, setNowTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNowTick((n) => n + 1), 5000);
    return () => clearInterval(timer);
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Reset tinggi textarea (auto-grow) setelah pesan terkirim / dikosongkan
  useEffect(() => {
    if (!inputText && textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [inputText]);

  const handleInsertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : inputText.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : inputText.length;
    const nextText = `${inputText.slice(0, start)}${emoji}${inputText.slice(end)}`;
    setInputText(nextText);
    if (activeRoom) {
      liveChatManager.sendTypingIndicator(activeRoom.id);
    }
    setTimeout(() => {
      if (textareaRef.current) {
        const nextCursor = start + emoji.length;
        textareaRef.current.focus();
        try {
          textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        } catch {}
        textareaRef.current.style.height = 'auto';
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 112)}px`;
      }
    }, 0);
  };

  const myUsername = String(session?.username || '').trim().toLowerCase();
  const isAdminGroupManager = canManageChatGroups(session);
  const isStoreSessionUser = isStoreAccountSession(session);

  const handleConfirmReminderSentToWarehouse = async (msg: ChatMessage) => {
    if (!activeRoom || !msg.order_context?.order_id) return;
    if (submittingReminderMsgId) return;
    setSubmittingReminderMsgId(msg.id);
    try {
      const res = await confirmStoreSentToWarehouseFromChat({
        roomId: activeRoom.id,
        messageId: msg.id,
        orderId: msg.order_context.order_id,
        targetStore: msg.order_context.target_store || msg.order_context.store_name,
        kurir: reminderKurirInput,
        resi: reminderResiInput,
        session,
      });
      if (res.success) {
        setExpandedReminderMsgId(null);
        setReminderResiInput('');
        setReminderKurirInput('Kurir Internal Toko');
        onNotify?.(res.message, res.alreadyConfirmed ? 'info' : 'success');
      } else {
        onNotify?.(res.message || 'Gagal mengonfirmasi pengiriman.', 'error');
      }
    } catch (err: any) {
      onNotify?.(err?.message || 'Gagal mengonfirmasi pengiriman.', 'error');
    } finally {
      setSubmittingReminderMsgId(null);
    }
  };

  useEffect(() => {
    const unsub = liveChatManager.subscribe((next) => {
      setChatState(next);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (initialRoomId) {
      void liveChatManager.selectRoom(initialRoomId);
    }
  }, [initialRoomId]);

  useEffect(() => {
    const handleOpenRoom = (e: Event) => {
      const rid = (e as CustomEvent)?.detail?.roomId;
      if (rid) {
        void liveChatManager.selectRoom(String(rid));
      }
    };
    window.addEventListener('wms_open_live_chat_room', handleOpenRoom);
    return () => window.removeEventListener('wms_open_live_chat_room', handleOpenRoom);
  }, []);

  useEffect(() => {
    const handleOpenOrder = (e: any) => {
      if (e.detail?.orderData) {
        setPendingOrderContext(e.detail.orderData);
        setInputText((prev) =>
          prev
            ? prev
            : `Halo Tim Gudang, mau konfirmasi mengenai pesanan #${e.detail.orderData.order_id} (${e.detail.orderData.store_name || ''}) ini...`
        );
        setTimeout(() => textareaRef.current?.focus(), 100);
      }
    };
    window.addEventListener('wms:open_order_chat', handleOpenOrder);

    if (liveChatManager.pendingOrderContext) {
      const oc = liveChatManager.pendingOrderContext;
      setPendingOrderContext(oc);
      setInputText((prev) =>
        prev
          ? prev
          : `Halo Tim Gudang, mau konfirmasi mengenai pesanan #${oc.order_id} (${oc.store_name || ''}) ini...`
      );
      setTimeout(() => textareaRef.current?.focus(), 250);
    }

    return () => window.removeEventListener('wms:open_order_chat', handleOpenOrder);
  }, []);

  const activeRoom = useMemo(
    () => chatState.rooms.find((r) => r.id === chatState.activeRoomId) || null,
    [chatState.rooms, chatState.activeRoomId]
  );

  const activeMessages = useMemo(() => {
    if (!activeRoom) return [];
    const list = chatState.messagesByRoom[activeRoom.id] || [];
    if (!messageSearchQuery.trim()) return list;
    const q = messageSearchQuery.trim().toLowerCase();
    return list.filter(
      (m) =>
        m.text?.toLowerCase().includes(q) ||
        m.sender_name?.toLowerCase().includes(q) ||
        m.context_tags?.some((t) => t.code.toLowerCase().includes(q))
    );
  }, [activeRoom, chatState.messagesByRoom, messageSearchQuery]);

  // Auto-scroll to bottom when messages change in active room
  useEffect(() => {
    if (!showMessageSearch) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMessages.length, activeRoom?.id, showMessageSearch]);

  // Helper to resolve display title and online status of a room
  const getRoomDisplayMeta = (room: ChatRoom) => {
    if (room.type === 'group') {
      const onlineInGroup = room.participants.filter((u) => Boolean(chatState.onlineUsers[u.toLowerCase()])).length;
      return {
        title: room.name || 'Ruang Diskusi Grup',
        subtitle: room.topic || `${room.participants.length} anggota · ${onlineInGroup} online`,
        isOnline: onlineInGroup > 0,
        roleBadge: 'GRUP',
        otherUsername: '',
      };
    }

    const otherUname =
      room.participants.find((u) => u.toLowerCase() !== myUsername)?.toLowerCase() || myUsername;
    const profile =
      room.participant_profiles?.[otherUname] ||
      chatState.allUsersDirectory.find((u) => u.username.toLowerCase() === otherUname);
    const onlineInfo = chatState.onlineUsers[otherUname];

    const displayName =
      onlineInfo?.name || profile?.name || getUserPersonName(otherUname) || room.name || otherUname;
    const roleLabel = onlineInfo?.role || profile?.role || 'Tim WMS';
    const storeLabel = onlineInfo?.store_name || profile?.store_name;

    return {
      title: displayName,
      subtitle: storeLabel ? `${roleLabel} · ${storeLabel}` : roleLabel,
      isOnline: Boolean(onlineInfo),
      roleBadge: roleLabel,
      otherUsername: otherUname,
    };
  };

  // Typing users in active room
  const typingUsersInActiveRoom = useMemo(() => {
    if (!activeRoom) return [];
    const list: string[] = [];
    for (const [uname, pres] of Object.entries(chatState.onlineUsers)) {
      if (uname !== myUsername && pres.typing_room_id === activeRoom.id) {
        list.push(pres.name || uname);
      }
    }
    return list;
  }, [activeRoom, chatState.onlineUsers, myUsername]);

  // Filtered rooms list (strictly excluding any accidental self-chat room)
  const visibleRooms = useMemo(
    () =>
      chatState.rooms.filter((r) => {
        if (r.type === 'direct') {
          const uniqueParts = new Set(
            (r.participants || []).map((p) => String(p || '').trim().toLowerCase()).filter(Boolean)
          );
          if (uniqueParts.size < 2) return false;
        }
        return true;
      }),
    [chatState.rooms]
  );

  const matchesUserSearch = (
    u: { username: string; name: string; role: string; store_name?: string },
    rawQuery: string
  ): boolean => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return true;
    const qCompact = q.replace(/[\s_-]+/g, '');
    const uname = (u.username || '').toLowerCase();
    const unameCompact = uname.replace(/[\s_-]+/g, '');
    const nameLower = (u.name || '').toLowerCase();
    const nameCompact = nameLower.replace(/[\s_-]+/g, '');
    const roleLower = (u.role || '').toLowerCase();
    const storeLower = (u.store_name || '').toLowerCase();

    if (
      nameLower.includes(q) ||
      uname.includes(q) ||
      roleLower.includes(q) ||
      storeLower.includes(q)
    ) {
      return true;
    }
    if (
      qCompact &&
      (nameCompact.includes(qCompact) ||
        unameCompact.includes(qCompact) ||
        roleLower.replace(/[\s_-]+/g, '').includes(qCompact) ||
        storeLower.replace(/[\s_-]+/g, '').includes(qCompact))
    ) {
      return true;
    }
    // Alias for Customer Service accounts (cs, cs1, cs2, chococs1, chococs2)
    if (
      (qCompact === 'cs' || qCompact === 'cs1' || qCompact === 'cs2') &&
      (unameCompact.includes(qCompact) || (qCompact === 'cs' && roleLower.includes('customer service')))
    ) {
      return true;
    }
    return false;
  };

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qCompact = q.replace(/[\s_-]+/g, '');
    return visibleRooms.filter((r) => {
      if (activeTab === 'groups' && r.type !== 'group') return false;
      if (!q) return true;
      const meta = getRoomDisplayMeta(r);
      const titleLower = meta.title.toLowerCase();
      const subtitleLower = meta.subtitle.toLowerCase();
      const otherUname = (meta.otherUsername || '').toLowerCase();
      return (
        titleLower.includes(q) ||
        subtitleLower.includes(q) ||
        otherUname.includes(q) ||
        (r.last_message_text || '').toLowerCase().includes(q) ||
        (qCompact &&
          (titleLower.replace(/[\s_-]+/g, '').includes(qCompact) ||
            otherUname.replace(/[\s_-]+/g, '').includes(qCompact)))
      );
    });
  }, [visibleRooms, activeTab, searchQuery, chatState.onlineUsers, chatState.allUsersDirectory]);

  // All colleague users (excluding self, independent of searchQuery)
  const allColleagueUsers = useMemo(() => {
    const map = new Map<string, ChatParticipantProfile & { isOnline: boolean; activePage?: string }>();

    for (const u of chatState.allUsersDirectory) {
      const uname = u.username.toLowerCase();
      if (uname === myUsername) continue;
      const online = chatState.onlineUsers[uname];
      map.set(uname, {
        ...u,
        isOnline: Boolean(online),
        activePage: online?.active_page,
      });
    }

    for (const [uname, online] of Object.entries(chatState.onlineUsers)) {
      if (uname === myUsername) continue;
      if (!map.has(uname)) {
        map.set(uname, {
          username: uname,
          name: online.name,
          role: online.role,
          store_name: online.store_name,
          isOnline: true,
          activePage: online.active_page,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.name.localeCompare(b.name, 'id');
    });
  }, [chatState.allUsersDirectory, chatState.onlineUsers, myUsername]);

  // Online & Directory users list filtered by searchQuery
  const sortedDirectoryUsers = useMemo(
    () => allColleagueUsers.filter((u) => matchesUserSearch(u, searchQuery)),
    [allColleagueUsers, searchQuery]
  );

  // Exact count of online colleagues (excluding self & independent of searchQuery), matching Sidebar badge 100%
  const onlineOthersCount = useMemo(
    () =>
      Object.keys(chatState.onlineUsers).filter(
        (uname) => uname.trim().toLowerCase() !== myUsername
      ).length,
    [chatState.onlineUsers, myUsername]
  );

  // Quick SKU suggestions from local productCatalog (0 Egress!)
  const skuSuggestions = useMemo(() => {
    if (tagType !== 'SKU' || !tagSearchInput.trim()) return [];
    const q = tagSearchInput.trim().toUpperCase();
    const seen = new Set<string>();
    const results: Array<{ sku: string; nama: string }> = [];
    for (const p of productCatalog) {
      const sku = String(p.sku || '').trim().toUpperCase();
      if (!sku || seen.has(sku)) continue;
      if (sku.includes(q) || String(p.namaProduk || '').toUpperCase().includes(q)) {
        seen.add(sku);
        results.push({ sku, nama: String(p.namaProduk || '') });
        if (results.length >= 6) break;
      }
    }
    return results;
  }, [productCatalog, tagType, tagSearchInput]);

  // Mention candidates for active room
  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null || !activeRoom) return [];
    const q = mentionQuery.toLowerCase();
    const list: Array<{ username: string; name: string; role: string; isAll?: boolean }> = [];

    if (activeRoom.type === 'group') {
      if ('semua'.includes(q) || 'all'.includes(q) || q === '') {
        list.push({
          username: 'semua',
          name: 'Semua Anggota Grup',
          role: 'Tag All',
          isAll: true,
        });
      }
      for (const uname of activeRoom.participants) {
        const uLower = uname.toLowerCase();
        if (uLower === myUsername) continue;
        const prof =
          activeRoom.participant_profiles?.[uLower] ||
          chatState.allUsersDirectory.find((u) => u.username.toLowerCase() === uLower);
        const name = prof?.name || getUserPersonName(uLower) || uLower;
        if (uLower.includes(q) || name.toLowerCase().includes(q) || q === '') {
          list.push({
            username: uLower,
            name,
            role: prof?.role || 'Operator',
          });
        }
      }
    } else {
      for (const u of chatState.allUsersDirectory) {
        const uLower = u.username.toLowerCase();
        if (uLower === myUsername) continue;
        if (uLower.includes(q) || u.name.toLowerCase().includes(q)) {
          list.push({
            username: uLower,
            name: u.name,
            role: u.role,
          });
        }
      }
    }
    return list.slice(0, 8);
  }, [mentionQuery, activeRoom, myUsername, chatState.allUsersDirectory]);

  const handleSelectMention = (candidate: { username: string }) => {
    if (mentionIndex < 0) return;
    const before = inputText.slice(0, mentionIndex);
    const after = inputText.slice(mentionIndex + (mentionQuery?.length || 0) + 1);
    const newText = `${before}@${candidate.username} ${after}`;
    setInputText(newText);
    setMentionQuery(null);
    setMentionIndex(-1);
    textareaRef.current?.focus();
  };

  const handleNavigateChatRef = (
    type: ChatContextTagType,
    code: string,
    messageText?: string
  ) => {
    const res = navigateFromChatReference({
      type,
      code,
      session,
      messageText,
      onQuickSearchContext,
      onNotify,
    });
    if (res.handled && type !== 'SKU' && mode === 'floating' && onCloseFloating) {
      onCloseFloating();
    }
  };

  const renderInlineTokens = (
    segment: string,
    isMine: boolean,
    fullMessageText: string,
    keyPrefix: string
  ) => {
    const tokens = segment.split(/(\s+)/);
    return tokens.map((word, wIdx) => {
      const k = `${keyPrefix}_${wIdx}`;
      if (!word || /^\s+$/.test(word)) {
        return <span key={k}>{word}</span>;
      }

      if (word.startsWith('@') && word.length > 1) {
        const cleanWord = word.replace(/^[^\w@]+|[^\w]+$/g, '');
        const targetUname = cleanWord.slice(1).toLowerCase();
        const isMe = targetUname === myUsername || targetUname === 'semua' || targetUname === 'all';
        return (
          <span
            key={k}
            className={`inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold text-[11px] mx-0.5 ${
              isMe
                ? 'bg-amber-300 dark:bg-amber-900/80 text-amber-950 dark:text-amber-100 font-bold border border-amber-400 dark:border-amber-700'
                : isMine
                ? 'bg-indigo-700/90 text-white font-bold border border-indigo-400/40'
                : 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
            }`}
          >
            {word}
          </span>
        );
      }

      if (/^https?:\/\/\S+$/i.test(word)) {
        const cleanUrl = word.replace(/[),.;!?]+$/, '');
        const trailing = word.slice(cleanUrl.length);
        return (
          <React.Fragment key={k}>
            <a
              href={cleanUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={`underline break-all font-medium ${
                isMine ? 'text-amber-200 hover:text-white' : 'text-indigo-600 dark:text-indigo-400 hover:underline'
              }`}
            >
              {cleanUrl}
            </a>
            {trailing}
          </React.Fragment>
        );
      }

      if (isInlineClickableOrderToken(word)) {
        const cleanCode = normalizeChatReferenceCode(word);
        const leadMatch = word.match(/^[([{#]+/);
        const lead = leadMatch ? leadMatch[0] : '';
        const coreStart = lead.length;
        const coreEnd = coreStart + cleanCode.length;
        const displayCore = word.slice(0, coreEnd);
        const trail = word.slice(coreEnd);
        return (
          <React.Fragment key={k}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNavigateChatRef('ORDER', cleanCode, fullMessageText);
              }}
              title={`Klik untuk membuka pesanan ${cleanCode}`}
              className={`font-mono font-bold underline decoration-dotted underline-offset-2 cursor-pointer transition-opacity hover:opacity-85 ${
                isMine
                  ? 'text-amber-200 hover:text-white'
                  : 'text-indigo-600 dark:text-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-200'
              }`}
            >
              {displayCore}
            </button>
            {trail}
          </React.Fragment>
        );
      }

      return <span key={k}>{word}</span>;
    });
  };

  const renderMessageTextWithMentions = (text: string, isMine: boolean) => {
    const cleanText = stripInternalOrderMetadata(text);
    if (!cleanText) return null;

    // Parse *bold* segments cleanly per line so WhatsApp-style bold headings & values render neatly without raw asterisks
    const boldRegex = /\*([^\s*\r\n](?:[^*\r\n]*[^\s*\r\n])?)\*/g;
    const nodes: React.ReactNode[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let segIdx = 0;

    while ((match = boldRegex.exec(cleanText)) !== null) {
      if (match.index > lastIdx) {
        const plainPart = cleanText.slice(lastIdx, match.index);
        nodes.push(
          <React.Fragment key={`p_${segIdx}`}>
            {renderInlineTokens(plainPart, isMine, cleanText, `p_${segIdx}`)}
          </React.Fragment>
        );
        segIdx++;
      }
      const boldContent = match[1];
      nodes.push(
        <strong key={`b_${segIdx}`} className="font-bold">
          {renderInlineTokens(boldContent, isMine, cleanText, `b_${segIdx}`)}
        </strong>
      );
      segIdx++;
      lastIdx = match.index + match[0].length;
    }

    if (lastIdx < cleanText.length) {
      const rest = cleanText.slice(lastIdx);
      nodes.push(
        <React.Fragment key={`p_${segIdx}`}>
          {renderInlineTokens(rest, isMine, cleanText, `p_${segIdx}`)}
        </React.Fragment>
      );
    }

    return nodes;
  };

  // Handlers
  const handleOpenCreateGroupModal = () => {
    setGroupModalMode('create');
    setGroupNameInput('');
    setGroupTopicInput('');
    setGroupThemeInput('indigo');
    setSelectedMemberUsernames(new Set());
    setMemberSearchQuery('');
    void liveChatManager.refreshUsersDirectory(true);
    setIsGroupModalOpen(true);
  };

  const handleOpenManageGroupModal = () => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setGroupModalMode('manage');
    setGroupNameInput(activeRoom.name);
    setGroupTopicInput(activeRoom.topic || '');
    setGroupThemeInput(activeRoom.theme_color || 'indigo');
    // Pastikan seluruh anggota yang ada (termasuk user pembuat/pengelola) tetap dipilih
    setSelectedMemberUsernames(
      new Set(activeRoom.participants.map((u) => u.toLowerCase()))
    );
    setMemberSearchQuery('');
    void liveChatManager.refreshUsersDirectory(true);
    setIsGroupModalOpen(true);
  };

  const handleSaveGroupModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingGroup) return;
    setIsSavingGroup(true);

    try {
      // Pastikan user saat ini (pembuat/pengelola) selalu tetap ada di dalam daftar anggota
      const members = Array.from(
        new Set([myUsername, ...Array.from(selectedMemberUsernames)])
      );
      if (groupModalMode === 'create') {
        const res = await liveChatManager.createGroupRoom({
          name: groupNameInput,
          topic: groupTopicInput,
          theme_color: groupThemeInput,
          participantUsernames: members,
        });
        if (!res.success) {
          onNotify?.(res.error || 'Gagal membuat ruang diskusi', 'error');
        } else {
          onNotify?.(`Ruang diskusi "${groupNameInput}" berhasil dibuat!`, 'success');
          setIsGroupModalOpen(false);
        }
      } else if (activeRoom) {
        const res = await liveChatManager.updateGroupMembers(
          activeRoom.id,
          members,
          groupNameInput,
          groupTopicInput
        );
        if (!res.success) {
          onNotify?.(res.error || 'Gagal memperbarui anggota grup', 'error');
        } else {
          onNotify?.('Anggota & detail Ruang Diskusi berhasil diperbarui!', 'success');
          setIsGroupModalOpen(false);
        }
      }
    } finally {
      setIsSavingGroup(false);
    }
  };

  const handleAddContextTag = (code: string, label?: string) => {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) return;
    setSelectedTags((prev) => {
      if (prev.some((t) => t.type === tagType && t.code === cleanCode)) return prev;
      return [...prev, { type: tagType, code: cleanCode, label }];
    });
    setTagSearchInput('');
    setIsTagPickerOpen(false);
    textareaRef.current?.focus();
  };

  const handleImageFileSelect = async (file: File) => {
    if (!file || isUploadingImage) return;
    setIsUploadingImage(true);
    try {
      const res = await compressAndUploadChatImage(file, myUsername);
      if (!res.success || !res.url) {
        onNotify?.(res.error || 'Gagal mengunggah gambar', 'error');
      } else {
        setPendingAttachmentUrl(res.url);
        onNotify?.('Foto berhasil dilampirkan', 'success');
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handlePasteClipboard = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (blob) {
          await handleImageFileSelect(blob);
        }
        return;
      }
    }
  };

  const handleSendOrSaveEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeRoom || isSending) return;

    // If editing an existing message (within 5-min & unread rule)
    if (editingMessage) {
      const cleanEdit = inputText.trim();
      if (!cleanEdit) return;
      setIsSending(true);
      try {
        const res = await liveChatManager.editMessage(activeRoom.id, editingMessage.id, cleanEdit);
        if (!res.success) {
          onNotify?.(res.error || 'Pesan tidak dapat diedit', 'warning');
        } else {
          setEditingMessage(null);
          setInputText('');
          setIsEmojiPickerOpen(false);
        }
      } finally {
        setIsSending(false);
      }
      return;
    }

    if (!inputText.trim() && !pendingAttachmentUrl && selectedTags.length === 0 && !pendingOrderContext) {
      return;
    }

    setIsSending(true);
    try {
      const res = await liveChatManager.sendMessage({
        roomId: activeRoom.id,
        text: inputText,
        attachmentUrl: pendingAttachmentUrl || undefined,
        contextTags: selectedTags.length > 0 ? selectedTags : undefined,
        orderContext: pendingOrderContext || undefined,
        replyTo: replyTo || undefined,
      });

      if (!res.success) {
        onNotify?.(res.error || 'Gagal mengirim pesan', 'error');
      } else {
        setInputText('');
        setPendingAttachmentUrl('');
        setSelectedTags([]);
        setPendingOrderContext(null);
        setReplyTo(null);
        setMentionQuery(null);
        setIsEmojiPickerOpen(false);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleStartEditMessage = (msg: ChatMessage) => {
    const check = canModifyMessage(msg, myUsername);
    if (!check.allowed) {
      onNotify?.(check.reason || 'Pesan tidak dapat diedit', 'warning');
      return;
    }
    setEditingMessage(msg);
    setReplyTo(null);
    setInputText(msg.text);
    textareaRef.current?.focus();
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (!activeRoom) return;
    const check = canModifyMessage(msg, myUsername);
    if (!check.allowed) {
      onNotify?.(check.reason || 'Pesan tidak dapat dihapus', 'warning');
      return;
    }
    const res = await liveChatManager.deleteMessage(activeRoom.id, msg.id);
    if (!res.success) {
      onNotify?.(res.error || 'Gagal menghapus pesan', 'warning');
    } else {
      onNotify?.('Pesan telah ditarik/dihapus.', 'info');
    }
  };

  const formatTimeShort = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatDateBadge = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return '';
    }
  };

  const isFloating = mode === 'floating';
  const showMobileDetail = Boolean(activeRoom);

  return (
    <div
      className={
        isFloating
          ? 'flex flex-col w-full h-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 overflow-hidden'
          : 'w-full max-w-full p-0 h-[calc(100dvh-112px-env(safe-area-inset-bottom))] lg:h-[calc(100vh-45px)] flex flex-col overflow-hidden bg-white dark:bg-slate-900'
      }
    >
      <div
        className={
          isFloating
            ? 'flex-1 flex flex-col min-h-0 overflow-hidden'
            : 'flex-1 min-h-0 w-full bg-white dark:bg-slate-900 overflow-hidden flex flex-col lg:grid lg:grid-cols-12'
        }
      >
        {/* LEFT PANE: ROOMS & ONLINE USERS DIRECTORY */}
        <div
          className={`relative ${
            isFloating
              ? showMobileDetail
                ? 'hidden'
                : 'flex-1 flex flex-col min-h-0 h-full overflow-hidden'
              : `${
                  showMobileDetail ? 'hidden lg:flex' : 'flex'
                } flex-1 lg:flex-none lg:col-span-4 xl:col-span-3 flex-col lg:border-r border-slate-200 dark:border-slate-800 min-h-0 h-full overflow-hidden bg-white dark:bg-slate-900`
          }`}
        >
          {/* Left Header */}
          <div className="px-3.5 py-2.5 sm:py-3 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  {isFloating ? 'Live Chat Tim' : 'Live Chat & Diskusi'}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {onlineOthersCount}
                </span>{' '}
                rekan online · {isFloating ? 'Realtime' : 'Riwayat tersimpan'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenNewChatModal}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                title="Mulai Chat Baru (Pilih Rekan Kerja / Store / Buat Grup)"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Chat Baru</span>
              </button>

              {isAdminGroupManager && (
                <button
                  type="button"
                  onClick={handleOpenCreateGroupModal}
                  className="px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-600 dark:hover:text-indigo-400 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Buat Ruang Diskusi Grup & Tambah Beberapa User (Khusus Admin/Superadmin)"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grup</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSyncingRooms}
                onClick={async () => {
                  setIsSyncingRooms(true);
                  try {
                    const syncRes = await ensureStoreOpsGroupsForSession(session, { forceBackfill: true });
                    await liveChatManager.syncRoomsFromServer(true);
                    await liveChatManager.refreshUsersDirectory(true);
                    if (syncRes.ensuredCount > 0 || syncRes.backfilledOrders > 0) {
                      onNotify?.(
                        `Daftar chat disegarkan (${syncRes.ensuredCount} grup Store dipulihkan, ${syncRes.backfilledOrders} notif pesanan disinkronkan).`,
                        'success'
                      );
                    } else {
                      onNotify?.('Daftar percakapan & user berhasil disegarkan.', 'success');
                    }
                  } finally {
                    setIsSyncingRooms(false);
                  }
                }}
                className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors cursor-pointer"
                title="Segarkan daftar percakapan"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingRooms || chatState.isLoadingRooms ? 'animate-spin text-indigo-600' : ''}`} />
              </button>

              {isFloating && onExpandToFullPage && (
                <button
                  type="button"
                  onClick={onExpandToFullPage}
                  className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors cursor-pointer"
                  title="Buka di Halaman Penuh"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}

              {isFloating && onCloseFloating && (
                <button
                  type="button"
                  onClick={onCloseFloating}
                  className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 transition-colors cursor-pointer"
                  title="Tutup panel chat"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Horizontal Swipe Sub-Navigation Tabs (Unified Capsule Bar) */}
          <div className="px-3 pt-2.5 pb-2 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
            <MobileExpandingTabs<'all' | 'groups' | 'online'>
              ariaLabel="Tab Daftar Obrolan"
              activeId={activeTab}
              onChange={(id) => {
                setActiveTab(id);
                if (id === 'online') {
                  void liveChatManager.refreshUsersDirectory();
                }
              }}
              expandOnMobile={false}
              fullWidth
              items={[
                {
                  id: 'all',
                  label: 'Semua Chat',
                  shortLabel: 'Semua',
                  icon: MessageSquare,
                  badge: visibleRooms.length,
                },
                {
                  id: 'groups',
                  label: 'Grup Diskusi',
                  shortLabel: 'Grup',
                  icon: Users,
                  badge: visibleRooms.filter((r) => r.type === 'group').length,
                },
                {
                  id: 'online',
                  label: 'Rekan',
                  shortLabel: 'Rekan',
                  icon: UserPlus,
                  badge: allColleagueUsers.length,
                },
              ]}
            />

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'online'
                    ? 'Cari nama user, role, atau store...'
                    : 'Cari ruang diskusi atau rekan...'
                }
                className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Left Scrollable Content */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800/60">
            {activeTab === 'online' ? (
              sortedDirectoryUsers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada user yang cocok dengan pencarian.
                </div>
              ) : (
                sortedDirectoryUsers.map((u) => (
                  <button
                    key={u.username}
                    type="button"
                    onClick={() => {
                      void liveChatManager.openOrCreateDirectRoom(u);
                      setActiveTab('all');
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200 uppercase">
                          {u.name.slice(0, 2)}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                            u.isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                          title={u.isOnline ? 'Sedang Online' : 'Offline'}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          <span>{u.role}</span>
                          {u.store_name ? ` · ${u.store_name}` : ''}
                          {u.isOnline ? ' · Online' : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                      Chat →
                    </span>
                  </button>
                ))
              )
            ) : filteredRooms.length === 0 && (!searchQuery.trim() || sortedDirectoryUsers.length === 0) ? (
              <div className="p-6 text-center space-y-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {searchQuery.trim() ? 'Tidak ada percakapan atau rekan yang cocok' : 'Belum ada percakapan aktif'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pilih tab <strong>Rekan</strong> untuk mulai chat 1-on-1
                    {isAdminGroupManager ? ' atau klik "+ Buat Grup" untuk membuka Ruang Diskusi.' : '.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('online');
                      void liveChatManager.refreshUsersDirectory();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 transition-colors cursor-pointer"
                  >
                    Pilih Rekan Chat ({allColleagueUsers.length})
                  </button>
                  {isAdminGroupManager && (
                    <button
                      type="button"
                      onClick={handleOpenCreateGroupModal}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      + Buat Grup
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {filteredRooms.map((room) => {
                  const meta = getRoomDisplayMeta(room);
                  const isSelected = activeRoom?.id === room.id;
                  const unreadCount = liveChatManager.getRoomUnreadCount(room);
                  const isProtectedOpsGroup = isProtectedStoreOpsGroup(room);
                  const canDeleteThisRoom =
                    !isProtectedOpsGroup &&
                    (room.type === 'direct' ||
                      isAdminGroupManager ||
                      String(room.created_by || '').trim().toLowerCase() === myUsername);

                  return (
                    <div
                      key={room.id}
                      onClick={() => void liveChatManager.selectRoom(room.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void liveChatManager.selectRoom(room.id);
                        }
                      }}
                      className={`group w-full px-3.5 py-3 flex items-start justify-between gap-2.5 transition-colors text-left cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="relative shrink-0 mt-0.5">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold uppercase border ${
                              room.type === 'group'
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-300'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {room.type === 'group' ? <Users className="w-4 h-4" /> : meta.title.slice(0, 2)}
                          </div>
                          {meta.isOnline && (
                            <span
                              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
                              title="Online"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {meta.title}
                              </span>
                              {room.system_group_kind === 'store_ops' && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold uppercase tracking-wide shrink-0 border border-indigo-200 dark:border-indigo-800"
                                  title="Grup Otomatis Manual Shipment & Alteration"
                                >
                                  Order
                                </span>
                              )}
                            </div>
                            {room.last_message_at && (
                              <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                                {formatTimeShort(room.last_message_at)}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {meta.subtitle}
                          </div>

                          {room.last_message_text && (
                            <div
                              className={`text-xs truncate mt-0.5 ${
                                unreadCount > 0
                                  ? 'font-semibold text-slate-900 dark:text-white'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {room.last_message_sender &&
                              room.last_message_sender.toLowerCase() === myUsername
                                ? 'Anda: '
                                : room.type === 'group' && room.last_message_sender_name
                                ? `${room.last_message_sender_name}: `
                                : ''}
                              {stripInternalOrderMetadata(room.last_message_text)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                        {unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 min-w-[20px] rounded-full bg-indigo-600 text-white text-[10px] font-mono tabular-nums font-bold text-center shrink-0">
                            {unreadCount}
                          </span>
                        )}

                        {canDeleteThisRoom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteRoom(room);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                            title={
                              room.type === 'group'
                                ? 'Hapus Ruang Diskusi Grup'
                                : `Hapus Chat dengan ${meta.title}`
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {searchQuery.trim() && sortedDirectoryUsers.length > 0 && (
                  <div className="bg-slate-50/40 dark:bg-slate-900/40">
                    <div className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-slate-800/60 border-y border-slate-200/70 dark:border-slate-800">
                      Mulai Chat 1-on-1 dengan Rekan ({sortedDirectoryUsers.length})
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {sortedDirectoryUsers.map((u) => (
                        <button
                          key={`search_user_${u.username}`}
                          type="button"
                          onClick={() => {
                            void liveChatManager.openOrCreateDirectRoom(u);
                            setSearchQuery('');
                            setActiveTab('all');
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200 uppercase">
                                {u.name.slice(0, 2)}
                              </div>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                                  u.isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                                }`}
                                title={u.isOnline ? 'Sedang Online' : 'Offline'}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {u.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                <span>{u.role}</span>
                                {u.store_name ? ` · ${u.store_name}` : ''}
                                {` · @${u.username}`}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                            Chat →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* RIGHT PANE: ACTIVE CONVERSATION WORKSPACE */}
        <div
          className={`${
            isFloating
              ? showMobileDetail
                ? 'flex-1 flex flex-col min-h-0'
                : 'hidden'
              : `${
                  showMobileDetail
                    ? 'fixed inset-0 z-[50] flex bg-white dark:bg-slate-900 lg:static lg:z-auto'
                    : 'hidden lg:flex'
                } lg:col-span-8 xl:col-span-9 flex-col min-h-0 h-full bg-slate-50/40 dark:bg-slate-950/40`
          }`}
        >
          {!activeRoom ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                <MessageSquare className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Pilih Percakapan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mt-1">
                Pilih rekan kerja atau ruang diskusi grup di sebelah kiri untuk memulai percakapan.
              </p>
            </div>
          ) : (
            <>
              {/* Active Room Header */}
              {(() => {
                const meta = getRoomDisplayMeta(activeRoom);
                return (
                  <div className="px-3.5 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void liveChatManager.selectRoom(null)}
                        className={`${
                          isFloating ? 'flex' : 'lg:hidden flex'
                        } p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer shrink-0`}
                        title="Kembali ke daftar chat"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>

                      <div
                        onClick={() => {
                          if (activeRoom.type === 'group') setIsGroupInfoModalOpen(true);
                        }}
                        className={`min-w-0 ${activeRoom.type === 'group' ? 'cursor-pointer group/hdr' : ''}`}
                        title={activeRoom.type === 'group' ? 'Klik untuk melihat Info & Anggota Grup' : undefined}
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate group-hover/hdr:text-indigo-600 transition-colors">
                            {meta.title}
                          </h3>
                          {activeRoom.system_group_kind === 'store_ops' && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold shrink-0 border border-indigo-200 dark:border-indigo-800">
                              Grup Order Store
                            </span>
                          )}
                          {meta.isOnline && (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Online" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {typingUsersInActiveRoom.length > 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {typingUsersInActiveRoom.join(', ')} sedang mengetik...
                            </span>
                          ) : activeRoom.type === 'group' ? (
                            <span>
                              {meta.subtitle} · <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Klik Info</span>
                            </span>
                          ) : (
                            meta.subtitle
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowMessageSearch((v) => !v);
                          if (showMessageSearch) setMessageSearchQuery('');
                        }}
                        className={`p-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                          showMessageSearch
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                        title="Cari pesan di riwayat ruang ini"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>

                      {activeRoom.type === 'group' && (
                        <button
                          type="button"
                          onClick={() => setIsGroupInfoModalOpen(true)}
                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          title="Lihat info grup, daftar anggota & kelola obrolan"
                        >
                          <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span className="hidden sm:inline">Info ({activeRoom.participants.length})</span>
                        </button>
                      )}

                      {!isProtectedStoreOpsGroup(activeRoom) &&
                        (activeRoom.type === 'direct' ||
                          isAdminGroupManager ||
                          String(activeRoom.created_by || '').trim().toLowerCase() === myUsername) && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoom(activeRoom)}
                          className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                          title={activeRoom.type === 'group' ? 'Hapus Ruang Diskusi Grup' : 'Hapus Percakapan Ini'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {activeRoom.type === 'group' &&
                        !isProtectedStoreOpsGroup(activeRoom) &&
                        !isAdminGroupManager &&
                        String(activeRoom.created_by || '').trim().toLowerCase() !== myUsername && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`Yakin ingin keluar dari ruang diskusi "${activeRoom.name}"?`)) return;
                              const res = await liveChatManager.leaveGroupRoom(activeRoom.id);
                              if (!res.success) {
                                onNotify?.(res.error || 'Gagal keluar dari grup', 'error');
                              } else {
                                onNotify?.(`Anda telah keluar dari ruang diskusi "${activeRoom.name}".`, 'info');
                                void liveChatManager.selectRoom(null);
                              }
                            }}
                            className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                            title="Keluar dari Ruang Diskusi Grup ini"
                          >
                            <LogOut className="w-3.5 h-3.5 text-rose-500" />
                          </button>
                        )}

                      {isFloating && onExpandToFullPage && (
                        <button
                          type="button"
                          onClick={onExpandToFullPage}
                          className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 cursor-pointer"
                          title="Perbesar ke Halaman Penuh"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isFloating && onCloseFloating && (
                        <button
                          type="button"
                          onClick={onCloseFloating}
                          className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
                          title="Tutup panel chat"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* In-Room Message Search Bar */}
              {showMessageSearch && (
                <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center gap-2 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={messageSearchQuery}
                    onChange={(e) => setMessageSearchQuery(e.target.value)}
                    placeholder="Cari kata kunci, SKU, atau nomor SJ di riwayat pesan..."
                    className="flex-1 bg-transparent text-xs text-slate-900 dark:text-white focus:outline-none"
                    autoFocus
                  />
                  {messageSearchQuery && (
                    <span className="text-[10px] font-mono tabular-nums text-slate-500">
                      {activeMessages.length} hasil
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMessageSearchQuery('');
                      setShowMessageSearch(false);
                    }}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
                {activeMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {messageSearchQuery
                        ? 'Tidak ada pesan yang cocok dengan kata kunci.'
                        : 'Belum ada pesan di ruang ini. Kirim pesan pertama Anda di bawah!'}
                    </p>
                  </div>
                ) : (
                  activeMessages.map((msg, idx) => {
                    const isMine = msg.sender_username.toLowerCase() === myUsername;
                    const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
                    const showDateDivider =
                      !prevMsg ||
                      formatDateBadge(prevMsg.created_at) !== formatDateBadge(msg.created_at);

                    const modCheck = isMine
                      ? canModifyMessage(msg, myUsername)
                      : { allowed: false, remainingSeconds: 0, isReadByOthers: false };
                    const isReadByOthers = hasOtherUserReadMessage(msg, msg.sender_username);
                    const otherReaders = (msg.read_by || []).filter(
                      (r) => r.username.toLowerCase() !== msg.sender_username.toLowerCase()
                    );
                    const cleanBodyText = !msg.is_deleted && msg.text ? stripInternalOrderMetadata(msg.text) : '';
                    const parsedBody = cleanBodyText ? parseChatMessageBlocks(cleanBodyText) : null;
                    const msgCopyKey = `msg:${msg.id}`;
                    const isMsgCopied = copiedKey === msgCopyKey;

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateDivider && (
                          <div className="flex items-center justify-center my-2">
                            <span className="px-2.5 py-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {formatDateBadge(msg.created_at)}
                            </span>
                          </div>
                        )}

                        <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`${
                              parsedBody?.hasTable
                                ? 'max-w-[96%] sm:max-w-[88%]'
                                : 'max-w-[86%] sm:max-w-[75%]'
                            } rounded-2xl px-3.5 py-2.5 border transition-all ${
                              msg.is_deleted
                                ? 'bg-slate-100/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 italic'
                                : isMine
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {/* System Audit Update Badge */}
                            {msg.is_system_update && !msg.is_deleted && (
                              <div
                                className={`flex items-center gap-1.5 mb-1.5 px-2 py-0.5 rounded-lg text-[10px] font-bold w-fit ${
                                  isMine
                                    ? 'bg-indigo-700/80 text-indigo-100 border border-indigo-400/40'
                                    : 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                                }`}
                              >
                                <ShieldCheck className="w-3 h-3 shrink-0" />
                                <span>Notifikasi Pesanan</span>
                                {msg.actor_name && (
                                  <span className="font-normal opacity-85 truncate max-w-[160px]">
                                    · {msg.actor_name}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Sender Name Header (for others in group or direct) */}
                            {!isMine && (
                              <div className="flex items-center gap-1.5 mb-1 text-[11px]">
                                <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                  {msg.sender_name}
                                </span>
                                <span className="text-slate-400" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {msg.sender_store || msg.sender_role}
                                </span>
                              </div>
                            )}

                            {/* Deleted Message Audit Trail */}
                            {msg.is_deleted ? (
                              <div className="flex items-center gap-1.5 text-xs">
                                <Ban className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Pesan ini telah dihapus oleh {msg.deleted_by || msg.sender_name}
                                  {msg.deleted_at ? ` · ${formatTimeShort(msg.deleted_at)}` : ''}
                                </span>
                              </div>
                            ) : (
                              <>
                                {/* Quoted Reply Block */}
                                {msg.reply_to && (
                                  <div
                                    className={`mb-2 px-2.5 py-1.5 rounded-xl text-[11px] border ${
                                      isMine
                                        ? 'bg-indigo-700/70 border-indigo-500/50 text-indigo-100'
                                        : 'bg-slate-100 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <div className="font-bold truncate">{msg.reply_to.sender_name}</div>
                                    <div className="truncate opacity-90">{stripInternalOrderMetadata(msg.reply_to.text)}</div>
                                  </div>
                                )}

                                {/* Operational Context Tags (#SKU / #SJ / #Order) — 1-Click Deep Link */}
                                {Array.isArray(msg.context_tags) && msg.context_tags.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 mb-2">
                                    {msg.context_tags.map((tag, tIdx) => (
                                      <button
                                        key={`${tag.type}_${tag.code}_${tIdx}`}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleNavigateChatRef(tag.type, tag.code, msg.text);
                                        }}
                                        title={
                                          tag.type === 'ORDER'
                                            ? `Klik untuk membuka halaman pesanan ${tag.code}`
                                            : tag.type === 'SJ'
                                            ? `Klik untuk membuka Surat Jalan ${tag.code}`
                                            : `Klik untuk mencari SKU ${tag.code}`
                                        }
                                        className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums border transition-all cursor-pointer active:scale-[0.98] ${
                                          isMine
                                            ? 'bg-indigo-700/85 hover:bg-indigo-800 border-indigo-300/40 text-white'
                                            : 'bg-slate-100 hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-indigo-950/70 border-slate-200 hover:border-indigo-300 dark:border-slate-700 dark:hover:border-indigo-700 text-amber-700 dark:text-amber-300'
                                        }`}
                                      >
                                        <span className="font-extrabold">{tag.type}:</span>
                                        <span className="font-bold underline decoration-dotted underline-offset-2">
                                          {tag.code}
                                        </span>
                                        {tag.label && (
                                          <span className="font-sans opacity-80 truncate max-w-[140px]">
                                            ({tag.label})
                                          </span>
                                        )}
                                        <ExternalLink className="w-3 h-3 opacity-75 group-hover:opacity-100 shrink-0" />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Google Drive Image Attachment */}
                                {msg.attachment_url && (
                                  <div className="mb-2">
                                    <button
                                      type="button"
                                      onClick={() => setPreviewImageUrl(msg.attachment_url!)}
                                      className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 max-w-[240px] cursor-pointer group relative"
                                    >
                                      <img
                                        src={msg.attachment_url}
                                        alt="Lampiran Chat"
                                        referrerPolicy="no-referrer"
                                        className="w-full max-h-52 object-cover group-hover:opacity-95 transition-opacity"
                                      />
                                    </button>
                                  </div>
                                )}

                                {/* Shopee-Style Attached Order Context Card */}
                                {msg.order_context && (() => {
                                  const ctx = msg.order_context;
                                  const isReminderCard = ctx.action_type === 'store_kirim_gudang_reminder';
                                  const isConfirmed = Boolean(ctx.action_confirmed_at);
                                  const canStoreConfirmThisCard =
                                    isReminderCard &&
                                    !isConfirmed &&
                                    isStoreSessionUser &&
                                    (!ctx.target_store ||
                                      !session?.store_name ||
                                      isSameStore(session.store_name, ctx.target_store));
                                  const isExpanded = expandedReminderMsgId === msg.id;
                                  const isSubmitting = submittingReminderMsgId === msg.id;

                                  return (
                                    <div
                                      className={`mb-2 rounded-xl border text-left overflow-hidden ${
                                        isMine
                                          ? 'bg-indigo-700/80 border-indigo-400/40 text-white'
                                          : isReminderCard && !isConfirmed
                                          ? 'bg-amber-50/70 dark:bg-slate-900 border-amber-300/90 dark:border-amber-700/70 text-slate-800 dark:text-slate-100 shadow-2xs'
                                          : isReminderCard && isConfirmed
                                          ? 'bg-emerald-50/70 dark:bg-slate-900 border-emerald-300/90 dark:border-emerald-700/70 text-slate-800 dark:text-slate-100 shadow-2xs'
                                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-2xs'
                                      }`}
                                    >
                                      <div
                                        onClick={() => handleNavigateChatRef('ORDER', ctx.order_id, msg.text)}
                                        title={`Klik untuk membuka halaman pesanan #${ctx.order_id}`}
                                        className="p-2.5 cursor-pointer transition-opacity hover:opacity-95"
                                      >
                                        <div className="flex items-center justify-between gap-2 border-b border-black/10 dark:border-slate-800 pb-1.5 mb-1.5">
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            {isReminderCard ? (
                                              <BellRing
                                                className={`w-3.5 h-3.5 shrink-0 ${
                                                  isMine
                                                    ? 'text-amber-300'
                                                    : isConfirmed
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : 'text-amber-600 dark:text-amber-400'
                                                }`}
                                              />
                                            ) : (
                                              <Package
                                                className={`w-3.5 h-3.5 shrink-0 ${
                                                  isMine ? 'text-amber-300' : 'text-indigo-600 dark:text-indigo-400'
                                                }`}
                                              />
                                            )}
                                            <span className="text-xs font-mono font-bold truncate underline decoration-dotted">
                                              #{ctx.order_id}
                                            </span>
                                          </div>
                                          {ctx.status && (
                                            <span
                                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                                isConfirmed
                                                  ? isMine
                                                    ? 'bg-emerald-500/30 text-emerald-100'
                                                    : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                                                  : isMine
                                                  ? 'bg-indigo-800 text-indigo-100'
                                                  : isReminderCard
                                                  ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                              }`}
                                            >
                                              {isConfirmed ? 'Sudah Dikirim ✓' : ctx.status}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] space-y-0.5">
                                          {ctx.store_name && (
                                            <div className="truncate">
                                              <span className="opacity-75">Toko:</span>{' '}
                                              <span className="font-semibold">{ctx.store_name}</span>
                                            </div>
                                          )}
                                          {ctx.items_summary && (
                                            <div className="truncate">
                                              <span className="opacity-75">Item:</span>{' '}
                                              <span className="font-semibold">{ctx.items_summary}</span>
                                            </div>
                                          )}
                                          {ctx.no_resi && (
                                            <div className="font-mono text-[10px] truncate">
                                              <span className="opacity-75">Resi:</span> {ctx.no_resi}
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      {/* Interactive Store Reminder Confirmation Footer */}
                                      {isReminderCard && (
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className={`px-2.5 py-2 border-t ${
                                            isMine
                                              ? 'border-indigo-400/30 bg-indigo-800/40'
                                              : isConfirmed
                                              ? 'border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/40'
                                              : 'border-amber-200/80 dark:border-slate-700 bg-white/80 dark:bg-slate-950/50'
                                          }`}
                                        >
                                          {isConfirmed ? (
                                            <div className="flex items-start gap-2">
                                              <CheckCircle2
                                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                                  isMine
                                                    ? 'text-emerald-300'
                                                    : 'text-emerald-600 dark:text-emerald-400'
                                                }`}
                                              />
                                              <div className="min-w-0 text-[11px] leading-snug">
                                                <div
                                                  className={`font-bold ${
                                                    isMine
                                                      ? 'text-emerald-100'
                                                      : 'text-emerald-800 dark:text-emerald-300'
                                                  }`}
                                                >
                                                  Sudah Dikonfirmasi Kirim ke Gudang
                                                </div>
                                                <div
                                                  className={`text-[10px] mt-0.5 ${
                                                    isMine
                                                      ? 'text-indigo-100/90'
                                                      : 'text-slate-600 dark:text-slate-400'
                                                  }`}
                                                >
                                                  {ctx.action_confirmed_by ? `Oleh ${ctx.action_confirmed_by}` : 'Oleh Store'}
                                                  {ctx.action_confirmed_kurir ? ` · ${ctx.action_confirmed_kurir}` : ''}
                                                  {ctx.action_confirmed_resi ? (
                                                    <span className="font-mono"> · Resi: {ctx.action_confirmed_resi}</span>
                                                  ) : null}
                                                </div>
                                              </div>
                                            </div>
                                          ) : canStoreConfirmThisCard ? (
                                            !isExpanded ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setExpandedReminderMsgId(msg.id);
                                                  setReminderKurirInput('Kurir Internal Toko');
                                                  setReminderResiInput('');
                                                }}
                                                className="w-full min-h-[40px] sm:min-h-[36px] px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-2xs"
                                              >
                                                <Truck className="w-4 h-4 shrink-0" />
                                                <span>Konfirmasi Sudah Kirim</span>
                                              </button>
                                            ) : (
                                              <div className="space-y-2">
                                                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                                  <Truck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                                  <span>Konfirmasi Kirim ke Gudang Pusat</span>
                                                </div>
                                                <div className="space-y-1.5">
                                                  <select
                                                    value={reminderKurirInput}
                                                    onChange={(e) => setReminderKurirInput(e.target.value)}
                                                    disabled={isSubmitting}
                                                    className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-base sm:text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                  >
                                                    <option value="Kurir Internal Toko">Kurir Internal Toko</option>
                                                    <option value="Gosend / Grab Express">Gosend / Grab Express</option>
                                                    <option value="JNE / Ekspedisi">JNE / Ekspedisi</option>
                                                    <option value="Drop Langsung ke WH">Drop Langsung ke WH</option>
                                                  </select>
                                                  <input
                                                    type="text"
                                                    value={reminderResiInput}
                                                    onChange={(e) => setReminderResiInput(e.target.value)}
                                                    disabled={isSubmitting}
                                                    placeholder="No. Resi / Catatan kurir (opsional)"
                                                    className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-base sm:text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                  />
                                                </div>
                                                <div className="flex items-center gap-2">
                                                  <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => void handleConfirmReminderSentToWarehouse(msg)}
                                                    className="flex-1 min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                                  >
                                                    {isSubmitting ? (
                                                      <>
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                                        <span>Menyimpan...</span>
                                                      </>
                                                    ) : (
                                                      <>
                                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                                        <span>Ya, Sudah Dikirim</span>
                                                      </>
                                                    )}
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => setExpandedReminderMsgId(null)}
                                                    className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                                                  >
                                                    Batal
                                                  </button>
                                                </div>
                                              </div>
                                            )
                                          ) : (
                                            <div
                                              className={`flex items-center gap-1.5 text-[10.5px] font-medium ${
                                                isMine
                                                  ? 'text-indigo-100/90'
                                                  : 'text-amber-700 dark:text-amber-300'
                                              }`}
                                            >
                                              <Clock className="w-3.5 h-3.5 shrink-0" />
                                              <span>
                                                Menunggu Store ({ctx.target_store || ctx.store_name || 'terkait'}) klik Konfirmasi Sudah Kirim...
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}

                                {/* Message Text Body (auto-renders structured lists & pasted TSV/Markdown as copyable tables) */}
                                {parsedBody && parsedBody.blocks.length > 0 && (
                                  <div className="space-y-1.5">
                                    {parsedBody.blocks.map((block, bIdx) =>
                                      block.type === 'table' ? (
                                        renderChatTableCard(block, `${msg.id}_tbl_${bIdx}`)
                                      ) : (
                                        <div
                                          key={`${msg.id}_txt_${bIdx}`}
                                          className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed"
                                        >
                                          {renderMessageTextWithMentions(block.text, isMine)}
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}

                                {/* Active Emoji Reaction Pills */}
                                {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                                  <div className="mt-2 flex flex-wrap items-center gap-1">
                                    {Object.entries(msg.reactions).map(([emojiKey, users]) => {
                                      if (!Array.isArray(users) || users.length === 0) return null;
                                      const iReacted = users.some((u) => u.toLowerCase() === myUsername);
                                      const reactorNames = users
                                        .map((u) => {
                                          const uLower = u.toLowerCase();
                                          const prof =
                                            activeRoom.participant_profiles?.[uLower] ||
                                            chatState.allUsersDirectory.find(
                                              (d) => d.username.toLowerCase() === uLower
                                            );
                                          return prof?.name || getUserPersonName(uLower) || uLower;
                                        })
                                        .join(', ');
                                      return (
                                        <button
                                          key={emojiKey}
                                          type="button"
                                          onClick={() =>
                                            void liveChatManager.toggleMessageReaction(
                                              activeRoom.id,
                                              msg.id,
                                              emojiKey
                                            )
                                          }
                                          title={`Reaksi ${emojiKey} oleh: ${reactorNames} (Klik untuk tambah/lepas)`}
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                                            isMine
                                              ? iReacted
                                                ? 'bg-white text-indigo-700 border-white font-bold shadow-2xs'
                                                : 'bg-indigo-700/80 text-indigo-100 border-indigo-400/50 hover:bg-indigo-700'
                                              : iReacted
                                              ? 'bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 font-bold'
                                              : 'bg-slate-100 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                          }`}
                                        >
                                          <span>{emojiKey}</span>
                                          <span className="font-mono text-[10px] tabular-nums">
                                            {users.length}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Quick Emoji Reaction Picker Bar */}
                                {activeReactionMsgId === msg.id && (
                                  <div
                                    className={`mt-2 p-1.5 rounded-xl border flex items-center gap-1 flex-wrap ${
                                      isMine
                                        ? 'bg-indigo-800/90 border-indigo-500/60'
                                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {QUICK_REACTION_EMOJIS.map((em) => {
                                      const iReacted = Boolean(
                                        msg.reactions?.[em]?.some((u) => u.toLowerCase() === myUsername)
                                      );
                                      return (
                                        <button
                                          key={em}
                                          type="button"
                                          onClick={() => {
                                            void liveChatManager.toggleMessageReaction(
                                              activeRoom.id,
                                              msg.id,
                                              em
                                            );
                                            setActiveReactionMsgId(null);
                                          }}
                                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                                            iReacted
                                              ? 'bg-indigo-600/30 ring-1 ring-indigo-400'
                                              : 'hover:bg-black/10 dark:hover:bg-white/10'
                                          }`}
                                          title={`Beri reaksi ${em}`}
                                        >
                                          {em}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </>
                            )}

                            {/* Footer: Timestamp, (Diedit) badge, ✓/✓✓ Read Receipt & Actions */}
                            <div
                              className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] ${
                                isMine ? 'text-indigo-100/90' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                                <span>{formatTimeShort(msg.created_at)}</span>
                                {msg.is_edited && !msg.is_deleted && (
                                  <span title={msg.edited_at ? `Diedit pada ${formatTimeShort(msg.edited_at)}` : 'Diedit'}>
                                    · Diedit {msg.edited_at ? formatTimeShort(msg.edited_at) : ''}
                                  </span>
                                )}
                              </div>

                              {!msg.is_deleted && (
                                <div className="flex items-center gap-2">
                                  {/* Quick Emoji Reaction Trigger */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveReactionMsgId((prev) => (prev === msg.id ? null : msg.id))
                                    }
                                    className={`hover:underline flex items-center gap-0.5 cursor-pointer opacity-85 hover:opacity-100 py-1.5 sm:py-0 px-1 sm:px-0 ${
                                      activeReactionMsgId === msg.id ? 'font-bold underline opacity-100' : ''
                                    }`}
                                    title="Beri reaksi emoticon pada pesan ini"
                                  >
                                    <Smile className="w-3 h-3" />
                                    <span>Emot</span>
                                  </button>

                                  {/* Reply button */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo({
                                        id: msg.id,
                                        sender_username: msg.sender_username,
                                        sender_name: msg.sender_name,
                                        text: stripInternalOrderMetadata(msg.text) || '📷 Foto Lampiran',
                                        attachment_url: msg.attachment_url,
                                      });
                                      textareaRef.current?.focus();
                                    }}
                                    className="hover:underline flex items-center gap-0.5 cursor-pointer opacity-85 hover:opacity-100 py-1.5 sm:py-0 px-1 sm:px-0"
                                    title="Balas pesan ini"
                                  >
                                    <Reply className="w-3 h-3" />
                                    <span>Balas</span>
                                  </button>

                                  {/* Copy full message button */}
                                  {cleanBodyText && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(
                                          cleanBodyText.replace(/\*([^\r\n*]+)\*/g, '$1'),
                                          msgCopyKey,
                                          'Pesan berhasil disalin.'
                                        )
                                      }
                                      className="hover:underline flex items-center gap-0.5 cursor-pointer opacity-85 hover:opacity-100 py-1.5 sm:py-0 px-1 sm:px-0"
                                      title="Salin seluruh isi pesan"
                                    >
                                      {isMsgCopied ? (
                                        <>
                                          <Check className="w-3 h-3" />
                                          <span>Tersalin</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" />
                                          <span>Salin</span>
                                        </>
                                      )}
                                    </button>
                                  )}

                                  {/* Edit & Delete Controls (Strict: <= 5 min AND unread by others) */}
                                  {isMine && modCheck.allowed && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditMessage(msg)}
                                        className="hover:underline flex items-center gap-0.5 cursor-pointer text-amber-200 hover:text-white py-1.5 sm:py-0 px-1 sm:px-0"
                                        title={`Edit pesan (Sisa waktu ${Math.floor(modCheck.remainingSeconds / 60)}m ${modCheck.remainingSeconds % 60}d sebelum dibaca)`}
                                      >
                                        <Edit3 className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteMessage(msg)}
                                        className="hover:underline flex items-center gap-0.5 cursor-pointer text-rose-200 hover:text-white py-1.5 sm:py-0 px-1 sm:px-0"
                                        title="Tarik / Hapus pesan (Sebelum dibaca)"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Hapus</span>
                                      </button>
                                    </>
                                  )}

                                  {/* Read Receipt Checkmarks (✓ Sent vs ✓✓ Read) */}
                                  {isMine && (
                                    <button
                                      type="button"
                                      onClick={() => setInspectReadMessage(msg)}
                                      className="inline-flex items-center gap-0.5 cursor-pointer"
                                      title={
                                        isReadByOthers
                                          ? `Sudah dibaca (✓✓) oleh: ${otherReaders.map((r) => `${r.name} (${formatTimeShort(r.read_at)})`).join(', ')} — Edit/Hapus terkunci`
                                          : 'Terkirim (✓) belum dibaca — Klik untuk info'
                                      }
                                    >
                                      {isReadByOthers ? (
                                        <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                                      ) : (
                                        <Check className="w-3.5 h-3.5 text-indigo-200" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer Area */}
              <div className="p-2.5 sm:p-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                {/* Active Edit Banner */}
                {editingMessage && (
                  <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0 text-amber-800 dark:text-amber-300">
                      <Edit3 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Mengedit pesan: <strong>{editingMessage.text}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessage(null);
                        setInputText('');
                      }}
                      className="text-amber-700 dark:text-amber-300 hover:underline text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      Batal
                    </button>
                  </div>
                )}

                {/* Active Reply Quote Banner */}
                {replyTo && !editingMessage && (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        Membalas {replyTo.sender_name}:
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300 truncate">{replyTo.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Attached Order Context Card (Shopee-Style "Tanya Pesanan") */}
                {pendingOrderContext && (
                  <div className="mb-2 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4 text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                          <span>Diskusi Pesanan #{pendingOrderContext.order_id}</span>
                          {pendingOrderContext.status && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-semibold">
                              {pendingOrderContext.status}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {pendingOrderContext.store_name || ''}{pendingOrderContext.items_summary ? ` · ${pendingOrderContext.items_summary}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingOrderContext(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                      title="Batal lampirkan pesanan"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Selected Context Tags & Pending Photo Attachment Preview */}
                {(selectedTags.length > 0 || pendingAttachmentUrl) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedTags.map((t, idx) => (
                      <div
                        key={`${t.type}_${t.code}_${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-mono tabular-nums"
                      >
                        <span className="font-bold">{t.type}:</span>
                        <span>{t.code}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTags((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}

                    {pendingAttachmentUrl && (
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px]">
                        <img
                          src={pendingAttachmentUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded object-cover"
                        />
                        <span>Foto terlampir</span>
                        <button
                          type="button"
                          onClick={() => setPendingAttachmentUrl('')}
                          className="hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Tag Picker Popover (#SKU / #SJ / #Order / #Retur) */}
                {isTagPickerOpen && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                        {(['SKU', 'SJ', 'ORDER', 'RETUR'] as ChatContextTagType[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTagType(t)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              tagType === t
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            #{t}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsTagPickerOpen(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={tagSearchInput}
                        onChange={(e) => setTagSearchInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddContextTag(tagSearchInput);
                          }
                        }}
                        placeholder={
                          tagType === 'SKU'
                            ? 'Ketik kode SKU atau nama produk (contoh: F26KTN07BAD)...'
                            : tagType === 'SJ'
                            ? 'Ketik No. Surat Jalan (contoh: 26.10.00315)...'
                            : tagType === 'ORDER'
                            ? 'Ketik No. Pesanan Store (contoh: MSMKG-261024)...'
                            : 'Ketik No. Retur (contoh: RTR-261027)...'
                        }
                        className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleAddContextTag(tagSearchInput)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Sisipkan
                      </button>
                    </div>

                    {skuSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {skuSuggestions.map((item) => (
                          <button
                            key={item.sku}
                            type="button"
                            onClick={() => handleAddContextTag(item.sku, item.nama)}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-[11px] text-left cursor-pointer"
                          >
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                              {item.sku}
                            </span>{' '}
                            <span className="text-slate-500 dark:text-slate-400">{item.nama}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Emoji / Emoticon Picker Popover */}
                {isEmojiPickerOpen && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 space-y-2 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
                        {(Object.keys(EMOJI_CATEGORIES) as EmojiCategoryKey[]).map((catKey) => {
                          const cat = EMOJI_CATEGORIES[catKey];
                          const isActive = activeEmojiCategory === catKey;
                          return (
                            <button
                              key={catKey}
                              type="button"
                              onClick={() => setActiveEmojiCategory(catKey)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                                isActive
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                              }`}
                            >
                              <span>{cat.icon}</span>
                              <span>{cat.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsEmojiPickerOpen(false)}
                        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
                        title="Tutup panel emoticon"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-8 sm:grid-cols-10 gap-1 max-h-40 overflow-y-auto pr-0.5">
                      {EMOJI_CATEGORIES[activeEmojiCategory].emojis.map((em, idx) => (
                        <button
                          key={`${activeEmojiCategory}_${em}_${idx}`}
                          type="button"
                          onClick={() => handleInsertEmoji(em)}
                          className="h-8 rounded-lg flex items-center justify-center text-lg hover:bg-white dark:hover:bg-slate-700/80 transition-transform active:scale-90 cursor-pointer select-none"
                          title={`Sisipkan ${em}`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Input Row */}
                <form onSubmit={handleSendOrSaveEdit} className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageFileSelect(file);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageFileSelect(file);
                      e.target.value = '';
                    }}
                  />

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEmojiPickerOpen((v) => !v);
                        setIsTagPickerOpen(false);
                      }}
                      className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                        isEmojiPickerOpen
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                      }`}
                      title="Sisipkan Emoticon / Emoji"
                      aria-label="Sisipkan Emoticon"
                    >
                      <Smile className="w-4 h-4" />
                    </button>

                    {!editingMessage && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setInputText((prev) => `${prev}@`);
                            setMentionQuery('');
                            setMentionIndex(inputText.length);
                            textareaRef.current?.focus();
                          }}
                          className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Tag Pengguna / Sebut Anggota (@)"
                        >
                          <AtSign className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsTagPickerOpen((v) => !v);
                            setIsEmojiPickerOpen(false);
                          }}
                          className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                            isTagPickerOpen
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                          }`}
                          title="Sisipkan Tag Nomor Order, SJ, atau SKU Produk"
                        >
                          <Hash className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => cameraInputRef.current?.click()}
                          className="p-2.5 sm:p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors cursor-pointer disabled:opacity-50"
                          title="Ambil Foto dari Kamera (HP)"
                          aria-label="Ambil foto dari kamera"
                        >
                          <Camera className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => fileInputRef.current?.click()}
                          className="p-2.5 sm:p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors cursor-pointer disabled:opacity-50"
                          title="Lampirkan foto dari perangkat"
                          aria-label="Lampirkan foto dari galeri"
                        >
                          {isUploadingImage ? (
                            <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex-1 relative min-w-0">
                    {/* Mention (@) Autocomplete Popover */}
                    {mentionQuery !== null && mentionCandidates.length > 0 && (
                      <div className="absolute bottom-full left-0 mb-2 w-64 max-h-52 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-30 divide-y divide-slate-100 dark:divide-slate-800">
                        <div className="p-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                          <span>Sebut Pengguna (@)</span>
                          <span className="text-[9px] font-normal text-slate-400">Tab / Enter</span>
                        </div>
                        {mentionCandidates.map((c) => (
                          <button
                            key={c.username}
                            type="button"
                            onClick={() => handleSelectMention(c)}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {c.name}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono truncate">
                                @{c.username}
                              </div>
                            </div>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 font-semibold shrink-0">
                              {c.role}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={inputText}
                      onPaste={handlePasteClipboard}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInputText(val);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 112)}px`;
                        if (activeRoom) {
                          liveChatManager.sendTypingIndicator(val.trim() ? activeRoom.id : null);
                        }
                        const cursorPos = e.target.selectionStart || val.length;
                        const textUpToCursor = val.slice(0, cursorPos);
                        const match = textUpToCursor.match(/@([a-zA-Z0-9_\-]*)$/);
                        if (match) {
                          setMentionQuery(match[1]);
                          setMentionIndex(cursorPos - match[0].length);
                        } else {
                          setMentionQuery(null);
                          setMentionIndex(-1);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (mentionQuery !== null && mentionCandidates.length > 0) {
                          if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                            e.preventDefault();
                            handleSelectMention(mentionCandidates[0]);
                            return;
                          }
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setMentionQuery(null);
                            return;
                          }
                        }
                        if (e.key === 'Enter' && !e.shiftKey) {
                          // HP/tablet (layar sentuh): Enter = baris baru seperti WhatsApp; kirim lewat tombol Kirim
                          const isTouchDevice =
                            typeof window !== 'undefined' &&
                            typeof window.matchMedia === 'function' &&
                            window.matchMedia('(pointer: coarse)').matches;
                          if (isTouchDevice) return;
                          e.preventDefault();
                          void handleSendOrSaveEdit();
                        }
                      }}
                      placeholder={
                        editingMessage
                          ? 'Ketik perubahan pesan...'
                          : 'Tulis pesan...'
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-none max-h-28 overflow-y-auto"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={
                      isSending ||
                      isUploadingImage ||
                      (!inputText.trim() && !pendingAttachmentUrl && selectedTags.length === 0 && !pendingOrderContext)
                    }
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {editingMessage ? 'Simpan' : 'Kirim'}
                    </span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* MODAL: WHATSAPP-STYLE "MULAI CHAT BARU" COLLEAGUE PICKER */}
      {isNewChatModalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setIsNewChatModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Mulai Chat Baru</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Pilih rekan kerja, CS, atau cabang Store untuk memulai percakapan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewChatModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={newChatSearchQuery}
                  onChange={(e) => setNewChatSearchQuery(e.target.value)}
                  placeholder="Cari nama rekan, CS, role, atau store..."
                  className="w-full pl-8 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
                {newChatSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setNewChatSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isAdminGroupManager && (
                <button
                  type="button"
                  onClick={() => {
                    setIsNewChatModalOpen(false);
                    handleOpenCreateGroupModal();
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 border border-indigo-200/80 dark:border-indigo-800/70 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-indigo-950 dark:text-indigo-200 truncate">
                        Buat Ruang Diskusi Grup Baru
                      </div>
                      <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                        Gabungkan beberapa rekan / Store dalam 1 ruang diskusi
                      </div>
                    </div>
                  </div>
                  <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {(() => {
                const candidates = allColleagueUsers.filter((u) =>
                  matchesUserSearch(u, newChatSearchQuery)
                );
                if (candidates.length === 0) {
                  return (
                    <div className="p-8 text-center">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Tidak ada rekan kerja yang cocok dengan pencarian &ldquo;{newChatSearchQuery}&rdquo;
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Coba ketik nama depan, username, role (Admin, CS, Store), atau nama cabang.
                      </p>
                    </div>
                  );
                }
                return candidates.map((u) => (
                  <button
                    key={u.username}
                    type="button"
                    onClick={() => {
                      setIsNewChatModalOpen(false);
                      setNewChatSearchQuery('');
                      setSearchQuery('');
                      setActiveTab('all');
                      void liveChatManager.openOrCreateDirectRoom(u);
                    }}
                    className="w-full px-4 py-2.5 hover:bg-indigo-50/60 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center">
                          {(u.name || u.username).slice(0, 2).toUpperCase()}
                        </div>
                        <span
                          className={`w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 absolute -bottom-0.5 -right-0.5 ${
                            u.isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {u.name}
                          </span>
                          {u.isOnline && (
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
                              Online
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          <span>{u.role}</span>
                          {u.store_name ? ` · ${u.store_name}` : ''}
                          <span className="font-mono">{` · @${u.username}`}</span>
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                      Chat →
                    </span>
                  </button>
                ));
              })()}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE OR MANAGE GROUP DISCUSSION ROOM (ADMIN & SUPERADMIN ONLY) */}
      {isGroupModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {groupModalMode === 'create'
                    ? 'Buat Ruang Diskusi Grup Baru'
                    : 'Kelola Anggota & Ruang Diskusi'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih beberapa user untuk dimasukkan ke dalam ruang diskusi ini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGroupModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGroupModal} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Ruang Diskusi *
                  </label>
                  <input
                    type="text"
                    required
                    value={groupNameInput}
                    onChange={(e) => setGroupNameInput(e.target.value)}
                    placeholder="Contoh: Koordinasi SO Blok A / Urgent Kiriman Store"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Topik / Deskripsi Singkat (Opsional)
                  </label>
                  <input
                    type="text"
                    value={groupTopicInput}
                    onChange={(e) => setGroupTopicInput(e.target.value)}
                    placeholder="Contoh: Diskusi percepatan picking & resi cabang"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Member Checklist */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Pilih Anggota Grup ({selectedMemberUsernames.size} dipilih)
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const allUnames = allColleagueUsers.map((u) => u.username.toLowerCase());
                          setSelectedMemberUsernames(new Set(allUnames));
                        }}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedMemberUsernames(new Set())}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memberSearchQuery}
                      onChange={(e) => setMemberSearchQuery(e.target.value)}
                      placeholder="Cari nama user, role, atau store..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {allColleagueUsers
                      .filter((u) => matchesUserSearch(u, memberSearchQuery))
                      .map((u) => {
                        const uname = u.username.toLowerCase();
                        const isMe = uname === myUsername;
                        const isChecked = isMe || selectedMemberUsernames.has(uname);
                        return (
                          <label
                            key={uname}
                            className={`flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer ${
                              isMe ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isMe}
                                onChange={(e) => {
                                  if (isMe) return;
                                  setSelectedMemberUsernames((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(uname);
                                    else next.delete(uname);
                                    return next;
                                  });
                                }}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-70"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                                  <span>{u.name}</span>
                                  {isMe && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-bold shrink-0">
                                      Anda (Pembuat/Admin)
                                    </span>
                                  )}
                                  {u.isOnline && (
                                    <span className="w-2 h-2 rounded-full bg-emerald-500" title="Online" />
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {u.role}
                                  {u.store_name ? ` · ${u.store_name}` : ''} · @{u.username}
                                </div>
                              </div>
                            </div>
                            {u.isOnline && (
                              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                Online
                              </span>
                            )}
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-2">
                {groupModalMode === 'manage' && activeRoom && !isProtectedStoreOpsGroup(activeRoom) ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await liveChatManager.deleteGroupRoom(activeRoom.id);
                      if (res.success) {
                        onNotify?.('Ruang diskusi grup telah dihapus.', 'info');
                        setIsGroupModalOpen(false);
                      } else {
                        onNotify?.(res.error || 'Grup ini tidak dapat dihapus.', 'error');
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 cursor-pointer"
                  >
                    Hapus Grup
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsGroupModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGroup || !groupNameInput.trim() || selectedMemberUsernames.size === 0}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {isSavingGroup
                      ? 'Menyimpan...'
                      : groupModalMode === 'create'
                      ? 'Buat Ruang Diskusi'
                      : 'Simpan Perubahan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: READ RECEIPT & AUDIT STATUS INSPECTOR */}
      {inspectReadMessage && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setInspectReadMessage(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm p-4 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4 text-emerald-500" />
                <span>Info Status Baca & Audit Pesan</span>
              </h4>
              <button
                type="button"
                onClick={() => setInspectReadMessage(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
              {inspectReadMessage.text || '📷 Lampiran Foto'}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Dibaca oleh (✓✓):
              </div>
              {inspectReadMessage.read_by.filter(
                (r) => r.username.toLowerCase() !== inspectReadMessage.sender_username.toLowerCase()
              ).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum dibaca oleh penerima (Status: ✓ Terkirim).
                </p>
              ) : (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {inspectReadMessage.read_by
                    .filter(
                      (r) =>
                        r.username.toLowerCase() !== inspectReadMessage.sender_username.toLowerCase()
                    )
                    .map((r) => (
                      <div
                        key={r.username}
                        className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {r.name}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-emerald-600 dark:text-emerald-400">
                          ✓✓ {formatTimeShort(r.read_at)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              <span>
                Pesan dapat diedit atau dihapus dalam 5 menit selama belum dibaca penerima.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM DELETE CHAT ROOM */}
      {confirmDeleteRoom && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => !isDeletingRoom && setConfirmDeleteRoom(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm p-4 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {confirmDeleteRoom.type === 'group'
                      ? 'Hapus Ruang Diskusi Grup?'
                      : 'Hapus Percakapan Chat?'}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {getRoomDisplayMeta(confirmDeleteRoom).title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingRoom}
                onClick={() => setConfirmDeleteRoom(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Seluruh daftar dan riwayat pesan pada percakapan{' '}
              <strong>{getRoomDisplayMeta(confirmDeleteRoom).title}</strong> akan dihapus secara permanen.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeletingRoom}
                onClick={() => setConfirmDeleteRoom(null)}
                className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingRoom}
                onClick={async () => {
                  setIsDeletingRoom(true);
                  try {
                    const res = await liveChatManager.deleteChatRoom(confirmDeleteRoom.id);
                    if (!res.success) {
                      onNotify?.(res.error || 'Gagal menghapus percakapan', 'error');
                    } else {
                      onNotify?.('Percakapan berhasil dihapus.', 'info');
                      setConfirmDeleteRoom(null);
                    }
                  } finally {
                    setIsDeletingRoom(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingRoom ? 'Menghapus...' : 'Ya, Hapus Chat'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GROUP INFO & MEMBER MANAGEMENT */}
      {isGroupInfoModalOpen && activeRoom && activeRoom.type === 'group' && (() => {
        const isCreator = String(activeRoom.created_by || '').trim().toLowerCase() === myUsername;
        const canManageMembers = isAdminGroupManager || isCreator;
        const filteredMembers = activeRoom.participants.filter((uname) => {
          if (!groupInfoSearch.trim()) return true;
          const q = groupInfoSearch.trim().toLowerCase();
          const prof = activeRoom.participant_profiles?.[uname.toLowerCase()];
          const name = prof?.name || getUserPersonName(uname) || uname;
          return uname.toLowerCase().includes(q) || name.toLowerCase().includes(q);
        });

        return (
          <div
            className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setIsGroupInfoModalOpen(false)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-sm font-bold shadow-xs shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {activeRoom.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {activeRoom.topic || `${activeRoom.participants.length} Anggota`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGroupInfoModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Info Meta */}
              <div className="px-4 py-2.5 bg-indigo-50/60 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                <div className="flex items-center gap-1.5 truncate">
                  <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">
                    Pembuat: <strong>{activeRoom.created_by_name || activeRoom.created_by}</strong>
                    {isCreator && ' (Anda)'}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {formatDateBadge(activeRoom.created_at)}
                </span>
              </div>

              {/* Member Search Bar */}
              <div className="p-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={groupInfoSearch}
                    onChange={(e) => setGroupInfoSearch(e.target.value)}
                    placeholder="Cari anggota dalam grup..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Scrollable Members List */}
              <div className="flex-1 min-h-0 overflow-y-auto p-2 divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredMembers.map((uname) => {
                  const uLower = uname.toLowerCase();
                  const prof =
                    activeRoom.participant_profiles?.[uLower] ||
                    chatState.allUsersDirectory.find((u) => u.username.toLowerCase() === uLower);
                  const isOnline = Boolean(chatState.onlineUsers[uLower]);
                  const isTargetCreator = uLower === String(activeRoom.created_by || '').trim().toLowerCase();
                  const isMe = uLower === myUsername;

                  return (
                    <div
                      key={uLower}
                      className="p-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200 uppercase">
                            {(prof?.name || uLower).slice(0, 2)}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                              isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                            title={isOnline ? 'Online' : 'Offline'}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {prof?.name || getUserPersonName(uLower) || uLower}
                            </span>
                            {isTargetCreator && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300 text-[10px] font-bold shrink-0">
                                <Crown className="w-2.5 h-2.5" /> Pembuat
                              </span>
                            )}
                            {isMe && (
                              <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                                (Anda)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span>@{uLower}</span>
                            {prof?.role && <span> · {prof.role}</span>}
                            {prof?.store_name && <span> ({prof.store_name})</span>}
                            {isOnline && <span className="text-emerald-600 dark:text-emerald-400"> · Online</span>}
                          </div>
                        </div>
                      </div>

                      {/* Remove member button (Creator or Admin only, cannot remove creator) */}
                      {canManageMembers && !isTargetCreator && !isMe && (
                        <button
                          type="button"
                          disabled={isRemovingMember === uLower}
                          onClick={async () => {
                            if (!confirm(`Keluarkan ${prof?.name || uLower} dari ruang diskusi ini?`)) return;
                            setIsRemovingMember(uLower);
                            try {
                              const remaining = activeRoom.participants.filter((p) => p.toLowerCase() !== uLower);
                              const res = await liveChatManager.updateGroupMembers(activeRoom.id, remaining);
                              if (!res.success) {
                                onNotify?.(res.error || 'Gagal mengeluarkan anggota', 'error');
                              } else {
                                onNotify?.(`${prof?.name || uLower} telah dikeluarkan dari grup.`, 'info');
                              }
                            } finally {
                              setIsRemovingMember(null);
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer shrink-0"
                          title="Keluarkan dari grup"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Modal Action Footer */}
              <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  {canManageMembers ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsGroupInfoModalOpen(false);
                          handleOpenManageGroupModal();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Tambah / Edit</span>
                      </button>
                      {!isProtectedStoreOpsGroup(activeRoom) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsGroupInfoModalOpen(false);
                            setConfirmDeleteRoom(activeRoom);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Grup</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <Lock className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span>Grup Order Permanen</span>
                        </span>
                      )}
                    </>
                  ) : !isProtectedStoreOpsGroup(activeRoom) ? (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`Yakin ingin keluar dari ruang diskusi "${activeRoom.name}"?`)) return;
                        const res = await liveChatManager.leaveGroupRoom(activeRoom.id);
                        if (!res.success) {
                          onNotify?.(res.error || 'Gagal keluar dari grup', 'error');
                        } else {
                          onNotify?.(`Anda telah keluar dari ruang diskusi "${activeRoom.name}".`, 'info');
                          setIsGroupInfoModalOpen(false);
                          void liveChatManager.selectRoom(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Keluar dari Grup</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Lock className="w-3 h-3 text-indigo-500 shrink-0" />
                      <span>Grup Order Permanen</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsGroupInfoModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* LIGHTBOX IMAGE PREVIEW */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              className="absolute -top-10 right-0 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              Tutup ✕
            </button>
            <img
              src={previewImageUrl}
              alt="Preview Lampiran Chat"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
