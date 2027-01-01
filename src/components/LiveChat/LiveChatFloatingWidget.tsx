import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { UserSession, ActivePage, ProductItem } from '../../types';
import {
  liveChatManager,
  ChatRoom,
  ChatPresenceUser,
} from '../../services/liveChatService';
import { canAccessLiveChat } from '../../services/permissions';
import { LiveChatWorkspace } from './LiveChatWorkspace';

interface LiveChatFloatingWidgetProps {
  session: UserSession;
  activePage: ActivePage;
  onSelectPage: (page: ActivePage) => void;
  productCatalog?: ProductItem[];
  onNotify?: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  allSkus?: string[];
  onQuickSearchContext?: (tagLabel: string) => void;
  isCompactSplit?: boolean;
}

export const LiveChatFloatingWidget: React.FC<LiveChatFloatingWidgetProps> = ({
  session,
  activePage,
  onSelectPage,
  productCatalog = [],
  onNotify,
  allSkus = [],
  onQuickSearchContext,
  isCompactSplit = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [, setRooms] = useState<ChatRoom[]>(() => liveChatManager.getVisibleRooms());
  const [onlineUsers, setOnlineUsers] = useState<ChatPresenceUser[]>(() => liveChatManager.getOnlineUsers());

  const myUsernameLower = String(session?.username || '').trim().toLowerCase();
  const dismissStorageKey = `wms_live_chat_bubble_dismissed_v1:${myUsernameLower || 'anon'}`;
  const [dismissedBubbleKeys, setDismissedBubbleKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem(dismissStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = sessionStorage.getItem(dismissStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setDismissedBubbleKeys(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
    } catch {
      setDismissedBubbleKeys([]);
    }
  }, [dismissStorageKey]);

  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const selectedRoomIdRef = useRef(selectedRoomId);
  selectedRoomIdRef.current = selectedRoomId;

  const hasAccess = canAccessLiveChat(session);

  const setFloatingDrawerOpen = (open: boolean) => {
    isOpenRef.current = open;
    setIsOpen(open);
    liveChatManager.setFloatingOpen(open);
  };

  useEffect(() => {
    if (!hasAccess) return;
    const unsubState = liveChatManager.subscribe((state) => {
      setRooms([...liveChatManager.getVisibleRooms()]);
      setOnlineUsers([...liveChatManager.getOnlineUsers()]);
      if (typeof state.isFloatingOpen === 'boolean' && state.isFloatingOpen !== isOpenRef.current) {
        isOpenRef.current = state.isFloatingOpen;
        setIsOpen(state.isFloatingOpen);
      }
      if (state.activeRoomId !== selectedRoomIdRef.current) {
        selectedRoomIdRef.current = state.activeRoomId;
        setSelectedRoomId(state.activeRoomId);
      }
    });

    // Listen to explicit room deep-links (e.g. from OS Push / Notification Hub / Order Chat)
    const handleOpenRoomEvent = (e: Event) => {
      const custom = e as CustomEvent<{ roomId?: string; openFullPage?: boolean }>;
      const targetRoomId = custom.detail?.roomId;
      if (targetRoomId) {
        selectedRoomIdRef.current = targetRoomId;
        setSelectedRoomId(targetRoomId);
        void liveChatManager.selectRoom(targetRoomId);
        if (custom.detail?.openFullPage) {
          setFloatingDrawerOpen(false);
          onSelectPage('live_chat');
        } else {
          setFloatingDrawerOpen(true);
        }
      }
    };
    window.addEventListener('wms_open_live_chat_room', handleOpenRoomEvent as EventListener);

    return () => {
      unsubState();
      window.removeEventListener('wms_open_live_chat_room', handleOpenRoomEvent as EventListener);
    };
  }, [hasAccess, activePage, onSelectPage, myUsernameLower]);

  // Hide floating widget when user is already on the full-page Live Chat screen
  if (!hasAccess || activePage === 'live_chat') {
    return null;
  }

  const visibleRooms = liveChatManager.getVisibleRooms();
  const unreadRooms = visibleRooms.filter((r) => liveChatManager.getRoomUnreadCount(r) > 0);
  const totalUnread = liveChatManager.getTotalUnreadCount();
  const otherOnlineCount = onlineUsers.filter(
    (u) => u.username.toLowerCase() !== myUsernameLower
  ).length;

  const getRoomDismissKey = (r: ChatRoom): string =>
    `${r.id}:${r.last_message_id || r.last_message_at || r.updated_at || '0'}`;

  const dismissedSet = new Set(dismissedBubbleKeys);
  const hasUndismissedUnread = unreadRooms.some((r) => !dismissedSet.has(getRoomDismissKey(r)));

  // Bubble Live Chat HANYA muncul di pojok kanan bawah saat ada pesan belum dibaca yang belum ditutup
  const shouldShowBubble = !isOpen && hasUndismissedUnread && totalUnread > 0;

  const handleDismissBubble = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const currentKeys = unreadRooms.map(getRoomDismissKey);
    const nextKeys = Array.from(new Set([...dismissedBubbleKeys, ...currentKeys])).slice(-100);
    setDismissedBubbleKeys(nextKeys);
    try {
      sessionStorage.setItem(dismissStorageKey, JSON.stringify(nextKeys));
    } catch {}
  };

  // Selalu buka Daftar Obrolan (Inbox) terlebih dahulu saat bubble diklik agar user bisa memilih sendiri pesan mana yang ingin dibuka
  const handleBubbleClick = () => {
    selectedRoomIdRef.current = null;
    setSelectedRoomId(null);
    void liveChatManager.selectRoom(null);
    setFloatingDrawerOpen(true);
  };

  const unreadSubtitle =
    unreadRooms.length > 1
      ? `${totalUnread} belum dibaca · ${unreadRooms.length} chat`
      : unreadRooms.length === 1
      ? `${totalUnread} pesan · ${unreadRooms[0].type === 'group' ? unreadRooms[0].name : unreadRooms[0].last_message_sender_name || '1 chat'}`
      : `${totalUnread} belum dibaca`;

  return (
    <>
      {/* Floating Drawer Panel */}
      {isOpen && (
        <div className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-4 sm:right-5 z-[90] sm:w-[430px] md:w-[460px] h-[calc(100dvh-1.5rem)] max-h-[560px] sm:h-[580px] sm:max-h-[calc(100vh-2rem)] flex flex-col shadow-2xl rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-in zoom-in-95 duration-150 print:hidden">
          <LiveChatWorkspace
            session={session}
            productCatalog={productCatalog}
            onNotify={onNotify}
            mode="floating"
            initialRoomId={selectedRoomId}
            onCloseFloating={() => setFloatingDrawerOpen(false)}
            onExpandToFullPage={() => {
              setFloatingDrawerOpen(false);
              onSelectPage('live_chat');
            }}
            allSkus={allSkus}
            onQuickSearchContext={onQuickSearchContext}
          />
        </div>
      )}

      {/* Anchored Calm Bottom-Right Unread Bubble (Compact circular FAB in Split View so rows stay unobstructed) */}
      {shouldShowBubble && isCompactSplit ? (
        <div className="fixed bottom-3 right-3 z-40 print:hidden select-none">
          <div className="relative">
            <button
              type="button"
              onClick={handleBubbleClick}
              className="relative w-10 h-10 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/30 border border-indigo-400/40 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
              title={`Pesan Baru (${unreadSubtitle}) — Klik untuk membuka Inbox Live Chat`}
              aria-label={`Buka Inbox Live Chat (${totalUnread} pesan belum dibaca)`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="pointer-events-none absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-extrabold shadow-xs flex items-center justify-center ring-2 ring-white dark:ring-slate-900 tabular-nums">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDismissBubble}
              className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-slate-800/95 hover:bg-slate-900 text-white border border-white/80 shadow-xs flex items-center justify-center cursor-pointer"
              title="Tutup bubble chat"
              aria-label="Tutup bubble chat"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      ) : shouldShowBubble ? (
        <div className="fixed bottom-[84px] lg:bottom-5 right-3 sm:right-5 z-40 flex items-center print:hidden select-none">
          <div className="relative flex items-center rounded-full sm:rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 border border-indigo-400/40">
            <button
              type="button"
              onClick={handleBubbleClick}
              className="group relative flex items-center justify-center gap-2.5 p-3.5 sm:pl-3.5 sm:pr-2.5 sm:py-2 rounded-full sm:rounded-l-2xl sm:rounded-r-none hover:bg-indigo-700 active:scale-95 text-white transition-colors cursor-pointer select-none"
              title="Buka Daftar Pesan Belum Dibaca (Inbox Live Chat)"
            >
              <div className="relative flex items-center justify-center pointer-events-none">
                <MessageSquare className="w-5 h-5" />
                {otherOnlineCount > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-indigo-600" />
                )}
              </div>
              <div className="hidden sm:flex flex-col items-start leading-tight pointer-events-none max-w-[190px]">
                <span className="text-xs font-bold tracking-tight">Pesan Baru</span>
                <span className="text-[10px] text-indigo-100 font-medium truncate max-w-full">
                  {unreadSubtitle}
                </span>
              </div>

              <span className="pointer-events-none absolute -top-1.5 -right-1.5 sm:static sm:ml-0.5 min-w-[20px] h-5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shadow-xs flex items-center justify-center ring-2 ring-white dark:ring-slate-900 sm:ring-0 tabular-nums">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            </button>

            {/* Desktop inline Close button */}
            <button
              type="button"
              onClick={handleDismissBubble}
              className="hidden sm:flex items-center justify-center self-stretch px-2.5 border-l border-white/20 rounded-r-2xl text-indigo-100 hover:text-white hover:bg-indigo-700/90 active:bg-indigo-800 transition-colors cursor-pointer"
              title="Tutup notifikasi bubble ini"
              aria-label="Tutup bubble chat"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Mobile corner Close button */}
            <button
              type="button"
              onClick={handleDismissBubble}
              className="sm:hidden absolute -top-2 -left-2 w-6 h-6 rounded-full bg-slate-800/95 hover:bg-slate-900 text-white border border-white/80 shadow-md flex items-center justify-center active:scale-90 transition-transform cursor-pointer after:content-[''] after:absolute after:-inset-2"
              title="Tutup bubble chat"
              aria-label="Tutup bubble chat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};
