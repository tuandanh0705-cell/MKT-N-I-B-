"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  AtSign,
  Eye,
  EyeOff,
  FileText,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  MessageCircle,
  Music,
  Paperclip,
  Play,
  Plus,
  Quote,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { DenDenMushiIcon } from "@/components/pirate-art";
import { ChatRoomsSidebar } from "@/components/chat-rooms-sidebar";
import { ChatMessageStream } from "@/components/chat-message-stream";
import { ChatEmojiStickerPicker } from "@/components/chat-emoji-sticker-picker";
import { ChatForwardMessageModal } from "@/components/chat-forward-modal";
import { ChatRemindersModal } from "@/components/chat-reminders-modal";
import {
  ChatAnonymousDirectModal,
  ChatCreateGroupModal,
  ChatGroupSettingsModal,
  ChatMediaLightbox,
  type ChatLightboxItem,
} from "@/components/chat-modals";
import { useToast } from "@/components/toast-provider";
import {
  formatMediaFileSize,
  formatVideoDuration,
  getChatMessagePreviewText,
  getFileVisualBadge,
  MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
  type FileVisualBadge,
} from "@/lib/chat-media";
import {
  preparePendingMediaFiles,
  uploadChatMediaItem,
  type PendingChatMedia,
} from "@/lib/chat-media-client";
import {
  formatStickerMessageContent,
  getStickerNameFromContent,
  isImageOrStickerAttachment,
  isStickerMessage,
} from "@/lib/chat-stickers";
import { useImeComposerGuard } from "@/lib/ime";
import { MENTION_ALL_TOKEN, matchesMentionAllQuery } from "@/lib/mentions";
import type {
  ChatMessageItem,
  ChatMessageReactionSummary,
  ChatMessageReplyPreview,
  ChatParticipantUser,
  ChatReminderItem,
  ChatRoomSummary,
  ChatStickerItem,
} from "@/types/crm";
import type { DepartmentScope, UserRole } from "@/generated/prisma/client";

const STEALTH_ALIASES = [
  "🎭 Hải Tặc Bí Ẩn",
  "🦉 Cú Đêm Trên Buồm",
  "👒 Bóng Ma Tàu Sunny",
  "🌊 Thủy Thủ Vô Danh",
  "🪙 Kho Báu Bí Mật",
  "🔥 Kẻ Giấu Mặt",
];

const QUICK_EMOJIS = ["👍", "🔥", "❤️", "😂", "🎉"];

const PENDING_FILE_TONE: Record<FileVisualBadge["tone"], string> = {
  rose: "bg-rose-500 text-white",
  blue: "bg-blue-600 text-white",
  emerald: "bg-emerald-600 text-white",
  orange: "bg-orange-500 text-white",
  amber: "bg-amber-500 text-white",
  violet: "bg-violet-600 text-white",
  slate: "bg-slate-700 text-white",
};

function areReactionsEqual(
  a?: ChatMessageReactionSummary[],
  b?: ChatMessageReactionSummary[]
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const x = listA[i];
    const y = listB[i];
    if (
      x.emoji !== y.emoji ||
      x.count !== y.count ||
      x.reactedByMe !== y.reactedByMe ||
      x.users.length !== y.users.length
    ) {
      return false;
    }
    for (let j = 0; j < x.users.length; j++) {
      if (x.users[j].id !== y.users[j].id || x.users[j].name !== y.users[j].name) {
        return false;
      }
    }
  }
  return true;
}

function buildOptimisticReactions(
  prev: ChatMessageReactionSummary[] | undefined,
  emoji: string,
  user: { id: string; name: string }
): ChatMessageReactionSummary[] {
  const list = (prev ?? []).map((r) => ({ ...r, users: [...r.users] }));
  const idx = list.findIndex((r) => r.emoji === emoji);
  if (idx >= 0) {
    const entry = list[idx];
    if (entry.reactedByMe) {
      const nextCount = entry.count - 1;
      if (nextCount <= 0) {
        list.splice(idx, 1);
      } else {
        list[idx] = {
          ...entry,
          count: nextCount,
          reactedByMe: false,
          users: entry.users.filter((u) => u.id !== user.id),
        };
      }
    } else {
      list[idx] = {
        ...entry,
        count: entry.count + 1,
        reactedByMe: true,
        users: entry.users.some((u) => u.id === user.id)
          ? entry.users
          : [...entry.users, user],
      };
    }
    return list;
  }
  return [
    ...list,
    {
      emoji,
      count: 1,
      reactedByMe: true,
      users: [user],
    },
  ];
}

interface ChatWorkspaceProps {
  currentUser: {
    id: string;
    name: string;
    role: UserRole;
    departmentScope: DepartmentScope;
    avatarColor: string;
    pirateCharacter?: string | null;
  };
  teammates: ChatParticipantUser[];
  initialRooms: ChatRoomSummary[];
  initialRoomId: string | null;
  initialMessages: ChatMessageItem[];
  initialReminders?: ChatReminderItem[];
  initialMobileShowChat?: boolean;
}

export function ChatWorkspace({
  currentUser,
  teammates,
  initialRooms,
  initialRoomId,
  initialMessages,
  initialReminders = [],
  initialMobileShowChat = false,
}: ChatWorkspaceProps) {
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<ChatRoomSummary[]>(initialRooms);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId);
  const [messages, setMessages] = useState<ChatMessageItem[]>(initialMessages);
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(
    initialMobileShowChat
  );
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    top: number;
    keyboardOpen: boolean;
  } | null>(null);

  const [filterTab, setFilterTab] = useState<"ALL" | "GROUP" | "DIRECT" | "ANON">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingRoom, setLoadingRoom] = useState(false);

  const [draft, setDraft] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingChatMedia[]>([]);
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    current: number;
    total: number;
    percent: number;
  } | null>(null);
  const [dragOverChat, setDragOverChat] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    items: ChatLightboxItem[];
    index: number;
  } | null>(null);
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState("");
  const [anonymousMode, setAnonymousMode] = useState<boolean>(() => {
    const first = initialRooms.find((r) => r.id === initialRoomId);
    return Boolean(
      (first?.isAnonymousThread && first?.isAnonymousSender) ||
        (first?.name?.includes("Ẩn Danh") && first?.allowAnonymous)
    );
  });
  const [anonymousAlias, setAnonymousAlias] = useState<string>(() => {
    const first = initialRooms.find((r) => r.id === initialRoomId);
    if (first?.isAnonymousThread && first?.isAnonymousSender && first.anonymousAlias) {
      return first.anonymousAlias;
    }
    return STEALTH_ALIASES[0];
  });

  const [anonDirectOpen, setAnonDirectOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"EMOJI" | "STICKER">("EMOJI");

  const [replyingTo, setReplyingTo] = useState<ChatMessageItem | null>(null);
  const [forwardingMessage, setForwardingMessage] =
    useState<ChatMessageItem | null>(null);
  const [reminders, setReminders] = useState<ChatReminderItem[]>(initialReminders);
  const [remindersModal, setRemindersModal] = useState<{
    open: boolean;
    mode: "LIST" | "CREATE";
    prefillTitle?: string;
  }>({ open: false, mode: "CREATE" });
  const [highlightedMessageId, setHighlightedMessageId] = useState<
    string | null
  >(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeRoomIdRef = useRef<string | null>(activeRoomId);
  const mobileShowChatRef = useRef<boolean>(mobileShowChat);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mobileChatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomCacheRef = useRef<Map<string, ChatMessageItem[]>>(
    new Map(initialRoomId ? [[initialRoomId, initialMessages]] : [])
  );
  const reminderCacheRef = useRef<Map<string, ChatReminderItem[]>>(
    new Map(initialRoomId ? [[initialRoomId, initialReminders]] : [])
  );
  const pollTickRef = useRef<number>(0);
  const pendingMediaRef = useRef<PendingChatMedia[]>([]);
  const sendQueueByRoomRef = useRef<Map<string, Promise<void>>>(new Map());

  useEffect(() => {
    pendingMediaRef.current = pendingMedia;
  }, [pendingMedia]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      for (const item of pendingMediaRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    mobileShowChatRef.current = mobileShowChat;
  }, [mobileShowChat]);

  // Trên Mobile: khi mở phòng chat, đồng bộ chiều cao thực tế theo visualViewport để khung chat bám sát bàn phím iOS/Android giống Messenger/Instagram
  useEffect(() => {
    if (!mobileShowChat || typeof window === "undefined") return;

    const syncViewport = () => {
      if (window.innerWidth >= 768) {
        setMobileViewport(null);
        document.body.style.overflow = "";
        return;
      }
      document.body.style.overflow = "hidden";
      const vv = window.visualViewport;
      if (!vv) {
        setMobileViewport({
          height: window.innerHeight,
          top: 0,
          keyboardOpen: false,
        });
        return;
      }
      const keyboardOpen = window.innerHeight - vv.height > 120;
      setMobileViewport({
        height: Math.round(vv.height),
        top: Math.round(vv.offsetTop),
        keyboardOpen,
      });
    };

    const rafId = requestAnimationFrame(syncViewport);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);

    return () => {
      cancelAnimationFrame(rafId);
      document.body.style.overflow = "";
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
    };
  }, [mobileShowChat]);

  const updateRoomMessages = useCallback(
    (
      roomId: string,
      updater: (prev: ChatMessageItem[]) => ChatMessageItem[]
    ): boolean => {
      const prev = roomCacheRef.current.get(roomId) ?? [];
      const next = updater(prev);
      if (next === prev) return false;
      roomCacheRef.current.set(roomId, next);
      if (activeRoomIdRef.current === roomId) {
        setMessages(next);
      }
      return true;
    },
    []
  );

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId]
  );

  const isLockedAnonymous = Boolean(
    activeRoom?.isAnonymousThread && activeRoom?.isAnonymousSender
  );

  const effectiveAnonymous = Boolean(
    isLockedAnonymous || (anonymousMode && activeRoom?.allowAnonymous)
  );

  const mentionCandidates = useMemo(() => {
    const pool = activeRoom
      ? activeRoom.participants.map((p) => p.user)
      : teammates;
    return pool.filter(
      (u) => u.id !== currentUser.id && u.id !== "anonymous-sender"
    );
  }, [activeRoom, teammates, currentUser.id]);

  const activeMentionQuery = useMemo(() => {
    const match = draft.match(/(?:^|\s)@([^\s@]{0,20})$/);
    return match ? match[1] : null;
  }, [draft]);

  const canMentionAll = Boolean(
    activeRoom?.type === "GROUP" || mentionCandidates.length > 1
  );

  const showMentionAllOption = Boolean(
    activeMentionQuery !== null &&
      canMentionAll &&
      matchesMentionAllQuery(activeMentionQuery)
  );

  const filteredMentions = useMemo(() => {
    if (activeMentionQuery === null) return [];
    const q = activeMentionQuery.toLowerCase();
    return mentionCandidates
      .filter((u) => u.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [activeMentionQuery, mentionCandidates]);

  const mentionNames = useMemo(
    () => [currentUser.name, ...teammates.map((t) => t.name)],
    [currentUser.name, teammates]
  );

  const displayedMessages = useMemo(() => {
    const q = msgSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        !m.isDeleted &&
        (m.content.toLowerCase().includes(q) ||
          (m.sender?.name || "").toLowerCase().includes(q) ||
          (m.anonymousAlias || "").toLowerCase().includes(q))
    );
  }, [messages, msgSearchQuery]);

  const getActiveInputEl = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      return mobileChatInputRef.current ?? chatInputRef.current;
    }
    return chatInputRef.current ?? mobileChatInputRef.current;
  }, []);

  const chatIme = useImeComposerGuard(setDraft, getActiveInputEl);

  function handleInsertMention(name: string) {
    setDraft((prev) =>
      prev.replace(/(?:^|\s)@([^\s@]{0,20})$/, (full) => {
        const leadingSpace =
          full.startsWith(" ") || full.startsWith("\n") ? full[0] : "";
        return `${leadingSpace}@${name} `;
      })
    );
    getActiveInputEl()?.focus();
  }

  function handleInsertEmoji(emoji: string) {
    const el = getActiveInputEl();
    if (!el) {
      setDraft((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    setDraft((prev) => prev.slice(0, start) + emoji + prev.slice(end));
    requestAnimationFrame(() => {
      if (typeof window === "undefined" || window.innerWidth >= 768) {
        el.focus();
      }
      const nextPos = start + emoji.length;
      el.setSelectionRange(nextPos, nextPos);
    });
  }

  async function handleAddMediaFiles(
    input: FileList | File[] | null | undefined
  ) {
    if (!input || input.length === 0) return;
    const files = Array.from(input);
    setPreparingMedia(true);
    try {
      const { added, warnings } = await preparePendingMediaFiles(
        files,
        pendingMediaRef.current
      );
      if (added.length > 0) {
        setPendingMedia((prev) => [...prev, ...added]);
        setShowLinkInput(false);
      }
      if (warnings.length > 0) {
        showToast(warnings[0], "error");
      }
    } finally {
      setPreparingMedia(false);
    }
  }

  function handleRemovePendingMedia(localId: string) {
    setPendingMedia((prev) => {
      const target = prev.find((m) => m.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((m) => m.localId !== localId);
    });
  }

  function clearPendingMedia(itemsToClear?: PendingChatMedia[]) {
    const list = itemsToClear ?? pendingMediaRef.current;
    for (const item of list) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setPendingMedia([]);
  }

  const getDirectPeer = useCallback(
    (room: ChatRoomSummary): ChatParticipantUser | null => {
      if (room.type !== "DIRECT") return null;
      return (
        room.participants.find((p) => p.userId !== currentUser.id)?.user ??
        room.participants[0]?.user ??
        null
      );
    },
    [currentUser.id]
  );

  const getRoomDisplayTitle = useCallback(
    (room: ChatRoomSummary): string => {
      if (room.isAnonymousThread) {
        if (room.isAnonymousSender) {
          const peer = getDirectPeer(room);
          return `Ẩn danh → ${peer?.name || "Đồng đội"}`;
        }
        return room.anonymousAlias || "🎭 Hải Tặc Bí Ẩn";
      }
      if (room.type === "DIRECT") {
        const peer = getDirectPeer(room);
        return peer?.name || "Trò chuyện riêng";
      }
      return room.name || "Nhóm chat";
    },
    [getDirectPeer]
  );

  const broadcastTotalUnread = useCallback((nextRooms: ChatRoomSummary[]) => {
    const total = nextRooms.reduce((sum, r) => sum + (r.unreadCount || 0), 0);
    window.dispatchEvent(
      new CustomEvent("chat-unread-updated", { detail: { unreadCount: total } })
    );
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: smooth ? "smooth" : "auto",
      });
    });
  }, []);

  useEffect(() => {
    scrollToBottom(false);
  }, [activeRoomId, scrollToBottom]);

  // Đồng bộ badge tổng tin chưa đọc ngay khi vào trang Chat & đánh dấu đã đọc bền vững phòng đầu tiên trên Desktop (tránh âm thầm đọc trên Mobile khi đang ở danh sách phòng)
  useEffect(() => {
    broadcastTotalUnread(initialRooms);
    if (!initialRoomId || typeof window === "undefined") return;
    const isDesktopOrDirectRoom =
      window.innerWidth >= 768 || initialMobileShowChat;
    if (!isDesktopOrDirectRoom) return;
    const target = initialRooms.find((r) => r.id === initialRoomId);
    if (!target || target.unreadCount <= 0) return;

    const cached = roomCacheRef.current.get(initialRoomId) ?? [];
    const lastConfirmed = [...cached].reverse().find((m) => !m.pending);
    const url = lastConfirmed
      ? `/api/chat/rooms/${initialRoomId}/messages?after=${encodeURIComponent(
          lastConfirmed.createdAt
        )}&markRead=1`
      : `/api/chat/rooms/${initialRoomId}/messages?markRead=1`;

    fetch(url, { keepalive: true })
      .then((res) => {
        if (!res.ok) return;
        setRooms((prev) => {
          const updated = prev.map((r) =>
            r.id === initialRoomId ? { ...r, unreadCount: 0 } : r
          );
          broadcastTotalUnread(updated);
          return updated;
        });
        window.dispatchEvent(new Event("reviews-count-updated"));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchRoomReminders = useCallback(async (roomId: string) => {
    try {
      const res = await fetch(`/api/chat/rooms/${roomId}/reminders`);
      if (!res.ok) return;
      const data = await res.json();
      const list: ChatReminderItem[] = data.reminders || [];
      reminderCacheRef.current.set(roomId, list);
      if (activeRoomIdRef.current === roomId) {
        setReminders(list);
      }
    } catch {
      // Bỏ qua lỗi mạng thoáng qua khi tải nhắc hẹn
    }
  }, []);

  const handleSelectRoom = useCallback(
    async (roomId: string, roomListSnapshot?: ChatRoomSummary[]) => {
      activeRoomIdRef.current = roomId;
      setActiveRoomId(roomId);
      setMobileShowChat(true);
      setReplyingTo(null);
      setReminders(reminderCacheRef.current.get(roomId) ?? []);
      void fetchRoomReminders(roomId);
      const source = roomListSnapshot ?? rooms;
      const target = source.find((r) => r.id === roomId);
      const lockedAnon = Boolean(
        target?.isAnonymousThread && target.isAnonymousSender
      );
      setAnonymousMode(
        lockedAnon ||
          Boolean(target?.name?.includes("Ẩn Danh") && target.allowAnonymous)
      );
      if (lockedAnon && target?.anonymousAlias) {
        setAnonymousAlias(target.anonymousAlias);
      }

      // Hiển thị tức thì tin nhắn đã cache của phòng này (0ms)
      const cached = roomCacheRef.current.get(roomId);
      if (cached && cached.length > 0) {
        setMessages(cached);
        setLoadingRoom(false);
        scrollToBottom(false);
      } else {
        setMessages([]);
        setLoadingRoom(true);
      }

      const hadUnread = Boolean(target && target.unreadCount > 0);
      if (hadUnread) {
        setRooms((prev) => {
          const updated = prev.map((r) =>
            r.id === roomId ? { ...r, unreadCount: 0 } : r
          );
          broadcastTotalUnread(updated);
          return updated;
        });
      }

      try {
        const lastConfirmed = cached
          ? [...cached].reverse().find((m) => !m.pending)
          : undefined;
        const url = lastConfirmed
          ? `/api/chat/rooms/${roomId}/messages?after=${encodeURIComponent(
              lastConfirmed.createdAt
            )}&markRead=1`
          : `/api/chat/rooms/${roomId}/messages?markRead=1`;

        const res = await fetch(url, { keepalive: true });
        if (res.ok && activeRoomIdRef.current === roomId) {
          const data = await res.json();
          if (data.incremental) {
            const incoming: ChatMessageItem[] = data.messages || [];
            const deletedSet = new Set<string>(data.deletedIds || []);
            const reactionsMap = (data.reactionsByMessageId ?? null) as Record<
              string,
              ChatMessageReactionSummary[]
            > | null;
            const changed = updateRoomMessages(roomId, (prev) => {
              let dirty = false;
              const existingIds = new Set(prev.map((m) => m.id));
              const updated = prev.map((m) => {
                let nextMsg = m;
                if (deletedSet.has(m.id) && !m.isDeleted) {
                  dirty = true;
                  nextMsg = {
                    ...nextMsg,
                    isDeleted: true,
                    content: "",
                    attachmentUrl: null,
                    attachments: [],
                    reactions: [],
                  };
                }
                if (
                  nextMsg.replyTo &&
                  deletedSet.has(nextMsg.replyTo.id) &&
                  !nextMsg.replyTo.isDeleted
                ) {
                  dirty = true;
                  nextMsg = {
                    ...nextMsg,
                    replyTo: {
                      ...nextMsg.replyTo,
                      isDeleted: true,
                      content: "",
                      attachmentUrl: null,
                      attachments: [],
                    },
                  };
                }
                if (reactionsMap && !nextMsg.isDeleted && !nextMsg.pending) {
                  const serverReactions = reactionsMap[nextMsg.id] ?? [];
                  if (!areReactionsEqual(nextMsg.reactions, serverReactions)) {
                    dirty = true;
                    nextMsg = { ...nextMsg, reactions: serverReactions };
                  }
                }
                return nextMsg;
              });
              for (const m of incoming) {
                if (!existingIds.has(m.id)) {
                  dirty = true;
                  updated.push(m);
                }
              }
              return dirty ? updated : prev;
            });
            if (changed && incoming.length > 0) scrollToBottom(false);
          } else {
            const loaded: ChatMessageItem[] = data.messages || [];
            roomCacheRef.current.set(roomId, loaded);
            setMessages(loaded);
            scrollToBottom(false);
          }

          setRooms((prev) => {
            const updated = prev.map((r) =>
              r.id === roomId ? { ...r, unreadCount: 0 } : r
            );
            broadcastTotalUnread(updated);
            return updated;
          });
          if (hadUnread) {
            window.dispatchEvent(new Event("reviews-count-updated"));
          }
        }
      } finally {
        setLoadingRoom(false);
      }
    },
    [
      rooms,
      broadcastTotalUnread,
      scrollToBottom,
      updateRoomMessages,
      fetchRoomReminders,
    ]
  );

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let lastActivityAt = Date.now();

    const refreshRoomsList = async (visibleRoomId: string | null) => {
      const roomsRes = await fetch("/api/chat/rooms?poll=1");
      if (roomsRes.ok && active) {
        const rData = await roomsRes.json();
        const fetchedRooms: ChatRoomSummary[] = rData.rooms || [];
        const normalized = fetchedRooms.map((r) =>
          visibleRoomId && r.id === visibleRoomId ? { ...r, unreadCount: 0 } : r
        );
        setRooms(normalized);
        broadcastTotalUnread(normalized);
      }
    };

    const poll = async (forceRooms = false) => {
      if (document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;
      const currentId = activeRoomIdRef.current;
      const isViewingRoom =
        Boolean(currentId) &&
        (typeof window === "undefined" ||
          window.innerWidth >= 768 ||
          mobileShowChatRef.current);
      const visibleRoomId = isViewingRoom ? currentId : null;
      pollTickRef.current += 1;
      let hasNewIncoming = false;
      let hasReminderIncoming = false;
      const syncReactionsNow = forceRooms || pollTickRef.current % 3 === 0;

      try {
        if (visibleRoomId) {
          const cached = roomCacheRef.current.get(visibleRoomId) ?? [];
          const lastConfirmed = [...cached].reverse().find((m) => !m.pending);
          const url = lastConfirmed
            ? `/api/chat/rooms/${visibleRoomId}/messages?after=${encodeURIComponent(
                lastConfirmed.createdAt
              )}&includeReactions=${syncReactionsNow ? "1" : "0"}`
            : `/api/chat/rooms/${visibleRoomId}/messages`;

          const msgRes = await fetch(url);
          if (msgRes.ok && active && activeRoomIdRef.current === visibleRoomId) {
            const mData = await msgRes.json();
            if (mData.incremental) {
              const incoming: ChatMessageItem[] = mData.messages || [];
              const deletedSet = new Set<string>(mData.deletedIds || []);
              const reactionsMap = (mData.reactionsByMessageId ?? null) as
                | Record<string, ChatMessageReactionSummary[]>
                | null;
              if (incoming.length > 0) {
                hasNewIncoming = true;
                hasReminderIncoming = incoming.some(
                  (m) =>
                    m.content.includes("Nhắc hẹn") || m.content.includes("⏰")
                );
              }

              const changed = updateRoomMessages(visibleRoomId, (prev) => {
                let dirty = false;
                const existingIds = new Set(prev.map((m) => m.id));
                const next = prev.map((m) => {
                  let nextMsg = m;
                  if (deletedSet.has(m.id) && !m.isDeleted) {
                    dirty = true;
                    nextMsg = {
                      ...nextMsg,
                      isDeleted: true,
                      content: "",
                      attachmentUrl: null,
                      attachments: [],
                      reactions: [],
                    };
                  }
                  if (
                    nextMsg.replyTo &&
                    deletedSet.has(nextMsg.replyTo.id) &&
                    !nextMsg.replyTo.isDeleted
                  ) {
                    dirty = true;
                    nextMsg = {
                      ...nextMsg,
                      replyTo: {
                        ...nextMsg.replyTo,
                        isDeleted: true,
                        content: "",
                        attachmentUrl: null,
                        attachments: [],
                      },
                    };
                  }
                  if (reactionsMap && !nextMsg.isDeleted && !nextMsg.pending) {
                    const serverReactions = reactionsMap[nextMsg.id] ?? [];
                    if (!areReactionsEqual(nextMsg.reactions, serverReactions)) {
                      dirty = true;
                      nextMsg = { ...nextMsg, reactions: serverReactions };
                    }
                  }
                  return nextMsg;
                });
                for (const m of incoming) {
                  if (!existingIds.has(m.id)) {
                    dirty = true;
                    next.push(m);
                  }
                }
                return dirty ? next : prev;
              });
              if (changed && incoming.length > 0) {
                scrollToBottom(true);
              }
            } else {
              const loaded: ChatMessageItem[] = mData.messages || [];
              const changed = updateRoomMessages(visibleRoomId, (prev) => {
                if (
                  prev.length === loaded.length &&
                  prev.every(
                    (pm, idx) =>
                      pm.id === loaded[idx]?.id &&
                      pm.isDeleted === loaded[idx]?.isDeleted &&
                      areReactionsEqual(pm.reactions, loaded[idx]?.reactions)
                  )
                ) {
                  return prev;
                }
                return loaded;
              });
              if (changed) scrollToBottom(true);
            }
          }
        }

        if (hasNewIncoming) {
          lastActivityAt = Date.now();
        }
        // Chỉ refresh danh sách phòng mỗi 3 nhịp, khi có tin mới, hoặc khi vừa quay lại tab
        if (forceRooms || hasNewIncoming || pollTickRef.current % 3 === 0) {
          await refreshRoomsList(visibleRoomId);
        }
        // Chỉ tải lại Nhắc hẹn khi có tin nhắc hẹn mới hoặc khi chuyển phòng/mở modal (tránh bắn /reminders liên tục)
        if (currentId && hasReminderIncoming) {
          void fetchRoomReminders(currentId);
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi polling
      } finally {
        inFlight = false;
      }
    };

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let lastFocusSyncAt = 0;
    const CHAT_IDLE_STOP_MS = 10 * 60_000; // Dừng hẳn poll sau 10 phút không thao tác để Neon tự ngủ

    const scheduleNext = () => {
      if (!active) return;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      // Khi tab ẩn hoặc nhàn rỗi >= 10 phút -> dừng hẳn hẹn giờ, sẽ tự đánh thức khi quay lại/gõ phím
      if (document.visibilityState !== "visible") return;
      const idleMs = Date.now() - lastActivityAt;
      if (idleMs >= CHAT_IDLE_STOP_MS) return;

      // Adaptive polling: 4s khi đang nhắn -> 10s sau 25s -> 25s sau 2 phút (giảm ~40% số truy vấn DB)
      const delay =
        idleMs < 25_000 ? 4000 : idleMs < 120_000 ? 10_000 : 25_000;
      timeoutId = setTimeout(async () => {
        await poll(false);
        scheduleNext();
      }, delay);
    };

    const onFocusOrVisible = () => {
      if (document.visibilityState !== "visible") {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        return;
      }
      const now = Date.now();
      lastActivityAt = now;
      // Tránh bắn đúp khi cả focus và visibilitychange cùng kích hoạt liên tiếp
      if (now - lastFocusSyncAt < 1500) {
        scheduleNext();
        return;
      }
      lastFocusSyncAt = now;
      void poll(true).finally(() => scheduleNext());
    };

    const onTypingActivity = () => {
      const now = Date.now();
      const wasPaused = timeoutId === null && document.visibilityState === "visible";
      lastActivityAt = now;
      if (wasPaused) {
        void poll(false).finally(() => scheduleNext());
      }
    };

    const onPointerWake = () => {
      const wasPaused = timeoutId === null && document.visibilityState === "visible";
      if (wasPaused) {
        lastActivityAt = Date.now();
        void poll(false).finally(() => scheduleNext());
      }
    };

    scheduleNext();
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("keydown", onTypingActivity, { passive: true });
    window.addEventListener("pointerdown", onPointerWake, { passive: true });

    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("keydown", onTypingActivity);
      window.removeEventListener("pointerdown", onPointerWake);
    };
  }, [
    broadcastTotalUnread,
    scrollToBottom,
    updateRoomMessages,
    fetchRoomReminders,
  ]);

  async function handleStartDirectChat(targetUserId: string) {
    try {
      const res = await fetch("/api/chat/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "DIRECT", targetUserId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Không mở được phòng chat riêng.", "error");
        return;
      }
      const room: ChatRoomSummary = data.room;
      setRooms((prev) => {
        const exists = prev.some((r) => r.id === room.id);
        return exists ? prev : [room, ...prev];
      });
      await handleSelectRoom(room.id);
    } catch {
      showToast("Lỗi kết nối khi mở chat riêng.", "error");
    }
  }

  async function sendPayload(
    cleanText: string,
    cleanUrl: string,
    options?: { keepComposer?: boolean; mediaItems?: PendingChatMedia[] }
  ) {
    if (!activeRoom) return;
    const mediaItems = options?.mediaItems ?? [];
    if (!cleanText && !cleanUrl && mediaItems.length === 0) return;

    const useAnon = Boolean(
      (activeRoom.isAnonymousThread && activeRoom.isAnonymousSender) ||
        (anonymousMode && activeRoom.allowAnonymous)
    );
    const chosenAlias = useAnon ? anonymousAlias : null;
    const isDataImage = Boolean(cleanUrl && /^data:image\//i.test(cleanUrl));
    const displayContent =
      cleanText ||
      (mediaItems.length > 0
        ? ""
        : isDataImage
          ? "🖼️ Đã gửi 1 hình ảnh"
          : "📎 Đã gửi 1 liên kết tài liệu");

    const sortRoomsList = (list: ChatRoomSummary[]) =>
      [...list].sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (
          new Date(b.lastMessageAt).getTime() -
          new Date(a.lastMessageAt).getTime()
        );
      });

    // Nếu người dùng đang đứng ở phòng 1-1 có tên thật nhưng bật Ẩn danh -> tách sang phòng ẩn danh riêng!
    const isDirectAnonRedirect = Boolean(
      activeRoom.type === "DIRECT" && !activeRoom.isAnonymousThread && useAnon
    );

    const uploadQueuedMedia = async (
      uploadRoomId: string
    ): Promise<string[] | null> => {
      if (mediaItems.length === 0) return [];
      const total = mediaItems.length;
      setUploadStatus({ current: 1, total, percent: 5 });
      const uploadedIds: string[] = [];
      try {
        for (let i = 0; i < total; i++) {
          const item = mediaItems[i];
          setUploadStatus({
            current: i + 1,
            total,
            percent: Math.max(5, Math.round((i / total) * 100)),
          });
          const uploaded = await uploadChatMediaItem(
            uploadRoomId,
            item,
            (frac) => {
              const overall = Math.min(
                99,
                Math.round(((i + frac) / total) * 100)
              );
              setUploadStatus({ current: i + 1, total, percent: overall });
            }
          );
          uploadedIds.push(uploaded.id);
        }
        setUploadStatus({ current: total, total, percent: 100 });
        return uploadedIds;
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Không thể tải ảnh/video lên. Vui lòng thử lại.",
          "error"
        );
        return null;
      } finally {
        setUploadStatus(null);
      }
    };

    if (isDirectAnonRedirect) {
      const peer = getDirectPeer(activeRoom);
      const existingSecret = peer
        ? rooms.find(
            (r) =>
              r.type === "DIRECT" &&
              r.isAnonymousThread &&
              r.isAnonymousSender &&
              r.participants.some((p) => p.userId === peer.id)
          )
        : null;

      const endpointRoomId = existingSecret ? existingSecret.id : activeRoom.id;
      const uploadedIds = await uploadQueuedMedia(endpointRoomId);
      if (uploadedIds === null) return;

      if (!options?.keepComposer) {
        chatIme.clearDraftSafely(cleanText);
        setAttachmentUrl("");
        setShowLinkInput(false);
        setReplyingTo(null);
        if (mediaItems.length > 0) clearPendingMedia(mediaItems);
      }

      try {
        const res = await fetch(`/api/chat/rooms/${endpointRoomId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: cleanText,
            attachmentUrl: cleanUrl || null,
            attachmentIds: uploadedIds.length > 0 ? uploadedIds : undefined,
            isAnonymous: true,
            anonymousAlias: chosenAlias,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (!options?.keepComposer) {
            setDraft((cur) => (cur ? cur : cleanText));
            if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
          }
          showToast(data.error || "Không gửi được tin nhắn ẩn danh.", "error");
          return;
        }

        const sent: ChatMessageItem = data.message;
        const secretRoom: ChatRoomSummary | null =
          data.redirectedRoom ??
          (existingSecret
            ? {
                ...existingSecret,
                anonymousAlias: chosenAlias || existingSecret.anonymousAlias,
                lastMessage: sent,
                lastMessageAt: sent.createdAt,
                unreadCount: 0,
              }
            : null);

        if (secretRoom) {
          setRooms((prev) => {
            const hasRoom = prev.some((r) => r.id === secretRoom.id);
            const next = hasRoom
              ? prev.map((r) => (r.id === secretRoom.id ? secretRoom : r))
              : [secretRoom, ...prev];
            return sortRoomsList(next);
          });

          const hadCache = roomCacheRef.current.has(secretRoom.id);
          activeRoomIdRef.current = secretRoom.id;
          setActiveRoomId(secretRoom.id);
          setAnonymousMode(true);
          if (secretRoom.anonymousAlias) {
            setAnonymousAlias(secretRoom.anonymousAlias);
          }

          updateRoomMessages(secretRoom.id, (prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
          );
          scrollToBottom(true);

          if (!hadCache) {
            // Tải thêm lịch sử cũ của phòng ẩn danh (nếu trước đó đã từng nhắn)
            void fetch(`/api/chat/rooms/${secretRoom.id}/messages`)
              .then((r) => (r.ok ? r.json() : null))
              .then((hist) => {
                if (hist?.messages && activeRoomIdRef.current === secretRoom.id) {
                  roomCacheRef.current.set(secretRoom.id, hist.messages);
                  setMessages(hist.messages);
                  scrollToBottom(false);
                }
              })
              .catch(() => {});
          }

          showToast(
            "🕵️ Đã chuyển sang hội thoại ẩn danh riêng — người nhận sẽ KHÔNG thấy tên bạn!",
            "success"
          );
        }
      } catch {
        if (!options?.keepComposer) {
          setDraft((cur) => (cur ? cur : cleanText));
          if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
        }
        showToast("Lỗi kết nối khi gửi tin nhắn ẩn danh.", "error");
      }
      return;
    }

    const targetRoomId = activeRoom.id;
    const replySnapshot =
      replyingTo && replyingTo.roomId === targetRoomId && !replyingTo.pending
        ? replyingTo
        : null;

    // Nếu có ảnh/video cần tải lên -> tải trước kèm thanh tiến trình rồi gắn vào tin nhắn
    if (mediaItems.length > 0) {
      const uploadedIds = await uploadQueuedMedia(targetRoomId);
      if (uploadedIds === null) return;

      try {
        const res = await fetch(`/api/chat/rooms/${targetRoomId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: cleanText,
            attachmentUrl: cleanUrl || null,
            attachmentIds: uploadedIds,
            isAnonymous: useAnon,
            anonymousAlias: chosenAlias,
            replyToId: replySnapshot?.id ?? null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || "Không gửi được ảnh/video.", "error");
          return;
        }

        const sent: ChatMessageItem = data.message;
        if (!options?.keepComposer) {
          chatIme.clearDraftSafely(cleanText);
          setAttachmentUrl("");
          setShowLinkInput(false);
          if (replySnapshot) setReplyingTo(null);
          clearPendingMedia(mediaItems);
        }

        updateRoomMessages(targetRoomId, (prev) =>
          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
        );
        setRooms((prev) =>
          sortRoomsList(
            prev.map((r) =>
              r.id === targetRoomId
                ? {
                    ...r,
                    anonymousAlias:
                      r.isAnonymousThread && r.isAnonymousSender && chosenAlias
                        ? chosenAlias
                        : r.anonymousAlias,
                    lastMessage: sent,
                    lastMessageAt: sent.createdAt,
                    unreadCount: 0,
                  }
                : r
            )
          )
        );
        scrollToBottom(true);
      } catch {
        showToast("Lỗi kết nối khi gửi ảnh/video.", "error");
      }
      return;
    }

    const optimisticReplyTo: ChatMessageReplyPreview | null = replySnapshot
      ? {
          id: replySnapshot.id,
          content: replySnapshot.content,
          senderName: replySnapshot.isAnonymous
            ? replySnapshot.anonymousAlias || "🎭 Hải Tặc Bí Ẩn"
            : replySnapshot.isMine
              ? currentUser.name
              : replySnapshot.sender?.name || "Đồng đội",
          isAnonymous: replySnapshot.isAnonymous,
          attachmentUrl: replySnapshot.attachmentUrl,
          attachments: replySnapshot.attachments,
          isDeleted: replySnapshot.isDeleted,
        }
      : null;

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticMsg: ChatMessageItem = {
      id: tempId,
      roomId: targetRoomId,
      content: displayContent,
      isAnonymous: useAnon,
      anonymousAlias: chosenAlias,
      attachmentUrl: cleanUrl || null,
      replyToId: replySnapshot?.id ?? null,
      replyTo: optimisticReplyTo,
      isDeleted: false,
      isMine: true,
      pending: true,
      createdAt: new Date().toISOString(),
      sender: useAnon
        ? null
        : {
            id: currentUser.id,
            name: currentUser.name,
            title: "",
            avatarColor: currentUser.avatarColor,
            pirateCharacter: currentUser.pirateCharacter ?? null,
            departmentScope: currentUser.departmentScope,
          },
    };

    // Optimistic UI: hiện bong bóng ngay lập tức (<10ms) & giải phóng ô nhập để gửi liên tiếp
    updateRoomMessages(targetRoomId, (prev) => [...prev, optimisticMsg]);
    if (replySnapshot) setReplyingTo(null);
    if (!options?.keepComposer) {
      chatIme.clearDraftSafely(cleanText);
      setAttachmentUrl("");
      setShowLinkInput(false);
    }
    setRooms((prev) =>
      sortRoomsList(
        prev.map((r) =>
          r.id === targetRoomId
            ? {
                ...r,
                anonymousAlias:
                  r.isAnonymousThread && r.isAnonymousSender && chosenAlias
                    ? chosenAlias
                    : r.anonymousAlias,
                lastMessage: optimisticMsg,
                lastMessageAt: optimisticMsg.createdAt,
                unreadCount: 0,
              }
            : r
        )
      )
    );
    scrollToBottom(true);

    // Xếp hàng tuần tự theo phòng để các tin gửi nhanh liên tiếp luôn giữ đúng thứ tự trong DB
    const runPost = async () => {
      try {
        const res = await fetch(`/api/chat/rooms/${targetRoomId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: cleanText,
            attachmentUrl: cleanUrl || null,
            isAnonymous: useAnon,
            anonymousAlias: chosenAlias,
            replyToId: replySnapshot?.id ?? null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          updateRoomMessages(targetRoomId, (prev) =>
            prev.filter((m) => m.id !== tempId)
          );
          if (replySnapshot) setReplyingTo((cur) => cur ?? replySnapshot);
          if (!options?.keepComposer) {
            setDraft((cur) => (cur ? cur : cleanText));
            if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
          }
          showToast(data.error || "Không gửi được tin nhắn.", "error");
          return;
        }

        const sent: ChatMessageItem = data.message;
        if (data.redirectedRoom) {
          const redirected: ChatRoomSummary = data.redirectedRoom;
          updateRoomMessages(targetRoomId, (prev) =>
            prev.filter((m) => m.id !== tempId)
          );
          setRooms((prev) => {
            const hasRoom = prev.some((r) => r.id === redirected.id);
            const next = hasRoom
              ? prev.map((r) => (r.id === redirected.id ? redirected : r))
              : [redirected, ...prev];
            return sortRoomsList(next);
          });
          activeRoomIdRef.current = redirected.id;
          setActiveRoomId(redirected.id);
          setAnonymousMode(true);
          updateRoomMessages(redirected.id, (prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
          );
          scrollToBottom(true);
          return;
        }

        updateRoomMessages(targetRoomId, (prev) => {
          const alreadyHasReal = prev.some((m) => m.id === sent.id);
          if (alreadyHasReal) {
            return prev.filter((m) => m.id !== tempId);
          }
          return prev.map((m) => (m.id === tempId ? sent : m));
        });
        setRooms((prev) =>
          prev.map((r) =>
            r.id === targetRoomId && r.lastMessage?.id === tempId
              ? { ...r, lastMessage: sent, lastMessageAt: sent.createdAt }
              : r
          )
        );
      } catch {
        updateRoomMessages(targetRoomId, (prev) =>
          prev.filter((m) => m.id !== tempId)
        );
        if (replySnapshot) setReplyingTo((cur) => cur ?? replySnapshot);
        if (!options?.keepComposer) {
          setDraft((cur) => (cur ? cur : cleanText));
          if (cleanUrl) setAttachmentUrl((cur) => (cur ? cur : cleanUrl));
        }
        showToast("Lỗi kết nối khi gửi tin nhắn.", "error");
      }
    };

    const prevQueued =
      sendQueueByRoomRef.current.get(targetRoomId) ?? Promise.resolve();
    const nextQueued = prevQueued.catch(() => {}).then(runPost);
    sendQueueByRoomRef.current.set(targetRoomId, nextQueued);
    void nextQueued.finally(() => {
      if (sendQueueByRoomRef.current.get(targetRoomId) === nextQueued) {
        sendQueueByRoomRef.current.delete(targetRoomId);
      }
    });
    await nextQueued;
  }

  async function handleSendMessage(e?: React.FormEvent, overrideText?: string) {
    e?.preventDefault();
    if (uploadStatus || preparingMedia) return;
    setPickerOpen(false);
    const latestText =
      overrideText !== undefined
        ? overrideText.trim()
        : chatIme.readLatestDraft(draft).trim();
    await sendPayload(latestText, attachmentUrl.trim(), {
      mediaItems: pendingMediaRef.current,
    });
  }

  async function handleSendSticker(sticker: ChatStickerItem) {
    await sendPayload(
      formatStickerMessageContent(sticker.name),
      sticker.imageUrl,
      { keepComposer: true }
    );
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    const targetRoomId = activeRoomIdRef.current;
    if (!targetRoomId) return;

    const currentList = roomCacheRef.current.get(targetRoomId) ?? messages;
    const prevMsg = currentList.find((m) => m.id === messageId);
    if (!prevMsg || prevMsg.isDeleted || prevMsg.pending) return;

    const prevReactions = prevMsg.reactions ?? [];
    const optimistic = buildOptimisticReactions(prevReactions, emoji, {
      id: currentUser.id,
      name: currentUser.name,
    });

    updateRoomMessages(targetRoomId, (prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, reactions: optimistic } : m
      )
    );

    try {
      const res = await fetch(`/api/chat/messages/${messageId}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      const data = await res.json();
      if (!res.ok) {
        updateRoomMessages(targetRoomId, (prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, reactions: prevReactions } : m
          )
        );
        showToast(data.error || "Không thể bày tỏ cảm xúc.", "error");
        return;
      }
      const serverReactions: ChatMessageReactionSummary[] =
        data.reactions ?? [];
      updateRoomMessages(targetRoomId, (prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: serverReactions } : m
        )
      );
    } catch {
      updateRoomMessages(targetRoomId, (prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: prevReactions } : m
        )
      );
      showToast("Lỗi kết nối khi thả cảm xúc.", "error");
    }
  }

  async function handleRecallMessage(messageId: string) {
    const targetRoomId = activeRoomIdRef.current;
    setReplyingTo((cur) => (cur?.id === messageId ? null : cur));
    // Optimistic recall
    if (targetRoomId) {
      updateRoomMessages(targetRoomId, (prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                isDeleted: true,
                content: "",
                attachmentUrl: null,
                attachments: [],
                reactions: [],
              }
            : m
        )
      );
    }
    const res = await fetch(`/api/chat/messages/${messageId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("Đã thu hồi tin nhắn.", "info");
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(data.error || "Không thể thu hồi tin nhắn.", "error");
      if (targetRoomId) void handleSelectRoom(targetRoomId);
    }
  }

  function handleReplyMessage(msg: ChatMessageItem) {
    setReplyingTo(msg);
    requestAnimationFrame(() => {
      getActiveInputEl()?.focus();
    });
  }

  function handleCreateReminderFromMessage(msg: ChatMessageItem) {
    const rawText = isStickerMessage(msg.content, msg.attachmentUrl)
      ? getStickerNameFromContent(msg.content)
      : msg.content;
    setRemindersModal({
      open: true,
      mode: "CREATE",
      prefillTitle: rawText.trim().slice(0, 200),
    });
  }

  function handleJumpToMessage(messageId: string) {
    const safeId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(messageId)
        : messageId.replace(/"/g, '\\"');
    const el = document.querySelector(`[data-msg-id="${safeId}"]`);
    if (!el) {
      showToast("Tin nhắn gốc nằm ngoài lịch sử gần nhất đang hiển thị.", "info");
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedMessageId((cur) => (cur === messageId ? null : cur));
    }, 1800);
  }

  async function handleToggleReminderComplete(
    reminderId: string,
    isCompleted: boolean
  ) {
    const roomId = activeRoomIdRef.current;
    if (!roomId) return;

    const prevList = reminderCacheRef.current.get(roomId) ?? reminders;
    const optimistic = prevList.map((r) =>
      r.id === reminderId
        ? {
            ...r,
            isCompleted,
            completedAt: isCompleted ? new Date().toISOString() : null,
          }
        : r
    );
    reminderCacheRef.current.set(roomId, optimistic);
    setReminders(optimistic);

    try {
      const res = await fetch(`/api/chat/rooms/${roomId}/reminders`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reminderId, isCompleted }),
      });
      const data = await res.json();
      if (!res.ok) {
        reminderCacheRef.current.set(roomId, prevList);
        setReminders(prevList);
        showToast(data.error || "Không cập nhật được nhắc hẹn.", "error");
        return;
      }
      const next = (reminderCacheRef.current.get(roomId) ?? optimistic).map(
        (r) => (r.id === reminderId ? data.reminder : r)
      );
      reminderCacheRef.current.set(roomId, next);
      if (activeRoomIdRef.current === roomId) setReminders(next);
      showToast(
        isCompleted ? "Đã đánh dấu hoàn thành nhắc hẹn." : "Đã mở lại nhắc hẹn.",
        "info"
      );
    } catch {
      reminderCacheRef.current.set(roomId, prevList);
      setReminders(prevList);
      showToast("Lỗi kết nối khi cập nhật nhắc hẹn.", "error");
    }
  }

  function handleForwarded(payload: {
    forwardedCount: number;
    targetRoomIds: string[];
    createdRooms: ChatRoomSummary[];
    messagesByRoom: Record<string, ChatMessageItem[]>;
  }) {
    const sortRoomsList = (list: ChatRoomSummary[]) =>
      [...list].sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (
          new Date(b.lastMessageAt).getTime() -
          new Date(a.lastMessageAt).getTime()
        );
      });

    for (const [roomId, newMsgs] of Object.entries(payload.messagesByRoom)) {
      if (!newMsgs || newMsgs.length === 0) continue;
      if (roomCacheRef.current.has(roomId) || activeRoomIdRef.current === roomId) {
        updateRoomMessages(roomId, (prev) => {
          const existing = new Set(prev.map((m) => m.id));
          const toAdd = newMsgs.filter((m) => !existing.has(m.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
        if (activeRoomIdRef.current === roomId) {
          scrollToBottom(true);
        }
      }
    }

    setRooms((prev) => {
      const merged = [...prev];
      for (const created of payload.createdRooms || []) {
        if (!merged.some((r) => r.id === created.id)) {
          merged.unshift(created);
        }
      }
      const updated = merged.map((r) => {
        const added = payload.messagesByRoom[r.id];
        if (!added || added.length === 0) return r;
        const lastMsg = added[added.length - 1];
        return {
          ...r,
          lastMessage: lastMsg,
          lastMessageAt: lastMsg.createdAt,
        };
      });
      return sortRoomsList(updated);
    });
  }

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (filterTab === "ANON") {
        if (!r.isAnonymousThread && !r.name?.includes("Ẩn Danh")) return false;
      } else if (filterTab !== "ALL" && r.type !== filterTab) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const title = getRoomDisplayTitle(r).toLowerCase();
        const desc = (r.description || "").toLowerCase();
        if (!title.includes(q) && !desc.includes(q)) return false;
      }
      return true;
    });
  }, [rooms, filterTab, searchQuery, getRoomDisplayTitle]);

  return (
    <div className="space-y-2 sm:space-y-3">
      <div
        className={`${
          mobileShowChat ? "hidden md:flex" : "flex"
        } items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-amber-100 border-2 border-amber-300 flex items-center justify-center shrink-0">
            <DenDenMushiIcon className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-black text-slate-900 truncate">
              💬 Ốc Sên Chat Nội Bộ
            </h1>
            <p className="hidden sm:block text-xs text-slate-500">
              Nhắn riêng 1-1, lập nhóm dự án hoặc bật{" "}
              <strong className="text-indigo-700">🕵️ Chế độ Ẩn danh</strong> tách phòng bảo mật
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAnonDirectOpen(true)}
            className="rounded-2xl bg-indigo-900 hover:bg-indigo-800 text-amber-300 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition hover:-translate-y-0.5 cursor-pointer shrink-0"
            title="Nhắn tin ẩn danh 1-1 tách biệt"
          >
            <EyeOff className="w-4 h-4" />
            <span>Ẩn danh</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateGroupOpen(true)}
            className="rounded-2xl bg-gradient-to-r from-red-500 to-amber-500 hover:from-red-600 hover:to-amber-600 text-white px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm transition hover:-translate-y-0.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo nhóm</span>
            <span className="hidden sm:inline">chat</span>
          </button>
        </div>
      </div>

      <div
        className={`clay-card rounded-[24px] grid grid-cols-1 md:grid-cols-12 md:h-[calc(100vh-195px)] md:min-h-[520px] md:overflow-hidden ${
          mobileShowChat
            ? ""
            : "overflow-hidden h-[calc(100dvh-232px)]"
        }`}
      >
        <ChatRoomsSidebar
          teammates={teammates}
          filteredRooms={filteredRooms}
          activeRoomId={activeRoomId}
          mobileShowChat={mobileShowChat}
          searchQuery={searchQuery}
          filterTab={filterTab}
          onSearchQueryChange={setSearchQuery}
          onFilterTabChange={setFilterTab}
          onStartDirectChat={handleStartDirectChat}
          onSelectRoom={(id) => handleSelectRoom(id)}
          getDirectPeer={getDirectPeer}
          getRoomDisplayTitle={getRoomDisplayTitle}
        />

        <div
          style={
            mobileShowChat && mobileViewport
              ? {
                  top: `${mobileViewport.top}px`,
                  height: `${mobileViewport.height}px`,
                }
              : undefined
          }
          onDragOver={(e) => {
            if (!activeRoom) return;
            if (e.dataTransfer?.types?.includes("Files")) {
              e.preventDefault();
              if (!dragOverChat) setDragOverChat(true);
            }
          }}
          onDragLeave={(e) => {
            if (
              e.currentTarget &&
              !e.currentTarget.contains(e.relatedTarget as Node | null)
            ) {
              setDragOverChat(false);
            }
          }}
          onDrop={(e) => {
            if (!activeRoom) return;
            e.preventDefault();
            setDragOverChat(false);
            if (e.dataTransfer?.files?.length) {
              void handleAddMediaFiles(e.dataTransfer.files);
            }
          }}
          className={`relative md:col-span-8 lg:col-span-8 flex flex-col min-h-0 bg-white ${
            mobileShowChat
              ? "fixed inset-x-0 top-0 h-[100dvh] z-40 flex md:static md:inset-auto md:h-auto md:z-auto"
              : "hidden md:flex"
          }`}
        >
          {dragOverChat && activeRoom && (
            <div className="pointer-events-none absolute inset-2 z-30 rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/90 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-blue-800">
              <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-sm font-extrabold">
                Thả ảnh, video hoặc tệp tài liệu vào đây để gửi
              </div>
              <div className="text-xs text-blue-700/80">
                Hỗ trợ chọn nhiều tệp (tối đa {MAX_CHAT_ATTACHMENTS_PER_MESSAGE}) • Video (tới 2GB), PDF, Word, Excel, ZIP, Ảnh…
              </div>
            </div>
          )}
          {!activeRoom ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-400">
              <MessageCircle className="w-10 h-10 mb-2 text-amber-300" />
              <p className="text-sm font-semibold text-slate-600">
                Chọn một phòng chat hoặc bấm vào đồng đội để bắt đầu!
              </p>
            </div>
          ) : (
            <>
              <ChatMessageStream
                activeRoom={activeRoom}
                displayedMessages={displayedMessages}
                reminders={reminders}
                highlightedMessageId={highlightedMessageId}
                hasAnyMessages={messages.length > 0}
                loadingRoom={loadingRoom}
                msgSearchOpen={msgSearchOpen}
                msgSearchQuery={msgSearchQuery}
                mentionNames={mentionNames}
                messagesEndRef={messagesEndRef}
                getDirectPeer={getDirectPeer}
                getRoomDisplayTitle={getRoomDisplayTitle}
                onMobileBack={() => {
                  setPickerOpen(false);
                  setMobileToolsOpen(false);
                  setMobileViewport(null);
                  setMobileShowChat(false);
                }}
                onToggleMsgSearch={() => {
                  setMsgSearchOpen((v) => !v);
                  if (msgSearchOpen) setMsgSearchQuery("");
                }}
                onMsgSearchQueryChange={setMsgSearchQuery}
                onOpenGroupSettings={() => setSettingsOpen(true)}
                onToggleReaction={handleToggleReaction}
                onRecallMessage={handleRecallMessage}
                onReplyMessage={handleReplyMessage}
                onForwardMessage={(msg) => setForwardingMessage(msg)}
                onCreateReminderFromMessage={handleCreateReminderFromMessage}
                onOpenReminders={(mode) =>
                  setRemindersModal({ open: true, mode, prefillTitle: "" })
                }
                onToggleReminderComplete={handleToggleReminderComplete}
                onJumpToMessage={handleJumpToMessage}
                onOpenMediaLightbox={(items, startIndex = 0) =>
                  setLightboxState({ items, index: startIndex })
                }
              />

              {/* Khung soạn tin: Mobile dùng thanh Pill 1 hàng chuẩn Messenger/Instagram bám sát bàn phím; Desktop giữ đầy đủ toolbar */}
              <form
                onSubmit={handleSendMessage}
                className={`relative border-t shrink-0 transition-colors px-2.5 pt-2 md:p-3 ${
                  mobileViewport?.keyboardOpen ? "pb-2" : "pb-safe md:pb-3"
                } ${
                  effectiveAnonymous
                    ? "bg-indigo-950/5 border-indigo-300"
                    : "bg-[#FFFDF7] border-amber-100"
                }`}
              >
                <ChatEmojiStickerPicker
                  open={pickerOpen}
                  initialTab={pickerTab}
                  currentUserId={currentUser.id}
                  currentUserRole={currentUser.role}
                  align="right"
                  onClose={() => setPickerOpen(false)}
                  onSelectEmoji={handleInsertEmoji}
                  onSelectSticker={handleSendSticker}
                />

                {/* === TOOLBAR DESKTOP (md+) === */}
                <div className="hidden md:flex flex-wrap items-center gap-1 mb-1.5">
                  {activeRoom.allowAnonymous &&
                    (isLockedAnonymous ? (
                      <span
                        className="rounded-full px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 border bg-indigo-900 text-amber-300 border-indigo-700 shadow-sm shrink-0"
                        title="Phòng ẩn danh riêng luôn giữ bí mật danh tính thật của bạn"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span className="hidden 2xl:inline">🔒 Luôn bật Ẩn danh</span>
                        <span className="2xl:hidden">🔒 Ẩn danh</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAnonymousMode((v) => !v)}
                        className={`rounded-full px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer shrink-0 ${
                          effectiveAnonymous
                            ? "bg-indigo-900 text-amber-300 border-indigo-700 shadow-sm"
                            : "bg-white text-slate-700 border-amber-200 hover:border-indigo-400"
                        }`}
                        title="Bật/tắt chế độ gửi ẩn danh"
                      >
                        {effectiveAnonymous ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ẩn danh</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            <span className="hidden lg:inline">Ẩn danh</span>
                          </>
                        )}
                      </button>
                    ))}

                  {effectiveAnonymous && (
                    <select
                      value={anonymousAlias}
                      onChange={(e) => setAnonymousAlias(e.target.value)}
                      className="rounded-full border border-indigo-300 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-900 focus:outline-none shrink-0 max-w-[120px]"
                    >
                      {STEALTH_ALIASES.map((alias) => (
                        <option key={alias} value={alias}>
                          {alias}
                        </option>
                      ))}
                    </select>
                  )}

                  <label
                    title={`Chọn 1 hoặc nhiều ảnh (tối đa ${MAX_CHAT_ATTACHMENTS_PER_MESSAGE})`}
                    className="rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border bg-white border-amber-200 text-slate-700 hover:bg-amber-50 cursor-pointer shrink-0"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{preparingMedia ? "Xử lý..." : "Ảnh"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      data-testid="chat-upload-images-input"
                      disabled={Boolean(uploadStatus)}
                      className="hidden"
                      onChange={(e) => {
                        void handleAddMediaFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <label
                    title="Gửi video từ máy (MP4, WebM, MOV • tới 2GB qua Vercel Blob, hoặc dán link Google Drive)"
                    className="rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border bg-white border-amber-200 text-slate-700 hover:bg-amber-50 cursor-pointer shrink-0"
                  >
                    <Film className="w-3.5 h-3.5 text-rose-500" />
                    <span>Video</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/*"
                      multiple
                      data-testid="chat-upload-videos-input"
                      disabled={Boolean(uploadStatus)}
                      className="hidden"
                      onChange={(e) => {
                        void handleAddMediaFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <label
                    title="Gửi tệp tài liệu các loại (PDF, Word, Excel, PowerPoint, ZIP, âm thanh, PSD/AI… • tới 500MB qua Vercel Blob)"
                    className="rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border bg-white border-amber-200 text-slate-700 hover:bg-amber-50 cursor-pointer shrink-0"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-sky-600" />
                    <span>Tệp</span>
                    <input
                      type="file"
                      multiple
                      data-testid="chat-upload-files-input"
                      disabled={Boolean(uploadStatus)}
                      className="hidden"
                      onChange={(e) => {
                        void handleAddMediaFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setDraft((d) =>
                        d && !d.endsWith(" ") ? `${d} @` : `${d}@`
                      );
                      chatInputRef.current?.focus();
                    }}
                    title="Nhắc tên đồng đội (@)"
                    className="rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border bg-white border-amber-200 text-slate-600 hover:bg-amber-50 cursor-pointer shrink-0"
                  >
                    <AtSign className="w-3.5 h-3.5 text-violet-600" />
                    <span className="hidden 2xl:inline">Tag</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLinkInput((v) => !v)}
                    title="Đính kèm link"
                    className={`rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
                      showLinkInput
                        ? "bg-sky-50 border-sky-300 text-sky-700"
                        : "bg-white border-amber-200 text-slate-600 hover:bg-amber-50"
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="hidden 2xl:inline">Link</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setRemindersModal({
                        open: true,
                        mode: "CREATE",
                        prefillTitle: "",
                      })
                    }
                    title="Tạo nhắc hẹn trong cuộc trò chuyện"
                    className="rounded-full px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 border bg-white border-amber-200 text-amber-800 hover:bg-amber-50 cursor-pointer shrink-0"
                  >
                    <AlarmClock className="w-3.5 h-3.5 text-amber-600" />
                    <span className="hidden xl:inline">Nhắc hẹn</span>
                  </button>

                  <div className="flex items-center gap-1 ml-auto shrink-0">
                    <div className="hidden 2xl:flex items-center gap-0.5 mr-1">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => handleInsertEmoji(em)}
                          className="text-sm hover:scale-125 transition px-0.5 cursor-pointer"
                          title={`Chèn nhanh ${em}`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (pickerOpen && pickerTab === "EMOJI") {
                          setPickerOpen(false);
                        } else {
                          setPickerTab("EMOJI");
                          setPickerOpen(true);
                        }
                      }}
                      className={`rounded-full px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer shrink-0 ${
                        pickerOpen && pickerTab === "EMOJI"
                          ? "bg-amber-100 border-amber-400 text-amber-950"
                          : "bg-white border-amber-200 text-slate-700 hover:bg-amber-50"
                      }`}
                      title="Mở kho biểu tượng cảm xúc đầy đủ"
                    >
                      <Smile className="w-3.5 h-3.5 text-amber-500" />
                      <span className="hidden xl:inline">Emoji</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (pickerOpen && pickerTab === "STICKER") {
                          setPickerOpen(false);
                        } else {
                          setPickerTab("STICKER");
                          setPickerOpen(true);
                        }
                      }}
                      className={`rounded-full px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 border transition cursor-pointer shrink-0 ${
                        pickerOpen && pickerTab === "STICKER"
                          ? "bg-[#0B2545] border-blue-600 text-amber-300"
                          : "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
                      }`}
                      title="Mở kho Sticker & tự thêm Sticker"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span className="hidden xl:inline">Sticker</span>
                    </button>
                  </div>
                </div>

                {/* Dải thông báo Ẩn danh: Desktop hiện đầy đủ; Mobile hiện 1 dòng siêu gọn */}
                {effectiveAnonymous && (
                  <>
                    <div className="hidden md:flex mb-2 rounded-xl bg-indigo-900 text-indigo-100 px-3 py-1.5 text-[11px] items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>
                        {activeRoom.type === "DIRECT" && !activeRoom.isAnonymousThread ? (
                          <>
                            Khi gửi, tin nhắn sẽ{" "}
                            <strong className="text-amber-300">
                              tự tách sang hội thoại ẩn danh riêng
                            </strong>{" "}
                            dưới tên <strong className="text-amber-300">{anonymousAlias}</strong> — KHÔNG hiện trong đoạn chat có tên thật của bạn.
                          </>
                        ) : (
                          <>
                            Danh tính thật của bạn sẽ được ẩn hoàn toàn khi gửi — người khác chỉ thấy{" "}
                            <strong className="text-amber-300">{anonymousAlias}</strong>.
                          </>
                        )}
                      </span>
                    </div>
                    <div className="md:hidden mb-1.5 flex items-center justify-between gap-2 rounded-full bg-indigo-900 text-indigo-100 px-2.5 py-1 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <EyeOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <select
                          value={anonymousAlias}
                          onChange={(e) => setAnonymousAlias(e.target.value)}
                          aria-label="Chọn biệt danh ẩn danh"
                          className="bg-transparent text-amber-300 font-bold text-[11px] focus:outline-none truncate"
                        >
                          {STEALTH_ALIASES.map((alias) => (
                            <option
                              key={alias}
                              value={alias}
                              className="text-slate-900 bg-white"
                            >
                              {alias}
                            </option>
                          ))}
                        </select>
                        {activeRoom.type === "DIRECT" &&
                          !activeRoom.isAnonymousThread && (
                            <span className="text-[10px] text-indigo-200 shrink-0">
                              • Tách phòng riêng
                            </span>
                          )}
                      </div>
                      {isLockedAnonymous ? (
                        <span className="text-[10px] font-bold text-amber-300 px-1.5 py-0.5 rounded-full bg-white/10 shrink-0">
                          🔒 Bảo mật
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAnonymousMode(false)}
                          className="text-[10px] font-bold text-indigo-200 hover:text-white px-1.5 py-0.5 rounded-full bg-white/10 shrink-0 cursor-pointer"
                        >
                          Tắt
                        </button>
                      )}
                    </div>
                  </>
                )}

                {/* Khay mở rộng nút phụ trên Mobile khi bấm dấu + */}
                {mobileToolsOpen && (
                  <div className="md:hidden mb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                    {activeRoom.allowAnonymous && !isLockedAnonymous && (
                      <button
                        type="button"
                        onClick={() => {
                          setAnonymousMode((v) => !v);
                          setMobileToolsOpen(false);
                        }}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                          effectiveAnonymous
                            ? "bg-indigo-900 text-amber-300 border-indigo-700"
                            : "bg-white text-slate-700 border-amber-200"
                        }`}
                      >
                        {effectiveAnonymous ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        {effectiveAnonymous ? "Tắt Ẩn danh" : "Bật Ẩn danh"}
                      </button>
                    )}

                    <label className="rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border bg-white border-amber-200 text-slate-700 shrink-0 cursor-pointer">
                      <Film className="w-3.5 h-3.5 text-rose-500" />
                      Gửi Video
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*"
                        multiple
                        disabled={Boolean(uploadStatus)}
                        className="hidden"
                        onChange={(e) => {
                          setMobileToolsOpen(false);
                          void handleAddMediaFiles(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>

                    <label className="rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border bg-white border-amber-200 text-slate-700 shrink-0 cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5 text-sky-600" />
                      Gửi Tệp
                      <input
                        type="file"
                        multiple
                        disabled={Boolean(uploadStatus)}
                        className="hidden"
                        onChange={(e) => {
                          setMobileToolsOpen(false);
                          void handleAddMediaFiles(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setDraft((d) =>
                          d && !d.endsWith(" ") ? `${d} @` : `${d}@`
                        );
                        setMobileToolsOpen(false);
                        mobileChatInputRef.current?.focus();
                      }}
                      className="rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border bg-white border-amber-200 text-slate-700 shrink-0 cursor-pointer"
                    >
                      <AtSign className="w-3.5 h-3.5 text-violet-600" />
                      @Tag tên
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkInput((v) => !v);
                        setMobileToolsOpen(false);
                      }}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                        showLinkInput
                          ? "bg-sky-50 border-sky-300 text-sky-700"
                          : "bg-white border-amber-200 text-slate-700"
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5 text-sky-600" />
                      Gắn Link
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        setRemindersModal({
                          open: true,
                          mode: "CREATE",
                          prefillTitle: "",
                        });
                      }}
                      className="rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border bg-amber-50 border-amber-300 text-amber-900 shrink-0 cursor-pointer"
                    >
                      <AlarmClock className="w-3.5 h-3.5 text-amber-600" />
                      Tạo nhắc hẹn
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        mobileChatInputRef.current?.blur();
                        setPickerTab("STICKER");
                        setPickerOpen(true);
                      }}
                      className="rounded-full px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border bg-amber-50 border-amber-300 text-amber-900 shrink-0 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Kho Sticker
                    </button>
                  </div>
                )}

                {/* Thanh xem trước tin nhắn đang trả lời (Reply bar) */}
                {replyingTo && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-xs">
                    <div className="w-1 self-stretch rounded-full bg-sky-500 shrink-0" />
                    <Quote className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-sky-900 truncate">
                        Đang trả lời{" "}
                        {replyingTo.isAnonymous
                          ? replyingTo.anonymousAlias || "🎭 Hải Tặc Bí Ẩn"
                          : replyingTo.isMine
                            ? "chính bạn"
                            : replyingTo.sender?.name || "Đồng đội"}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {getChatMessagePreviewText(replyingTo) || "📎 Đính kèm"}
                      </div>
                    </div>
                    {(() => {
                      const replyImg =
                        replyingTo.attachments?.find((a) => a.kind === "IMAGE")
                          ?.url ??
                        (replyingTo.attachmentUrl &&
                        isImageOrStickerAttachment(replyingTo.attachmentUrl)
                          ? replyingTo.attachmentUrl
                          : null);
                      const replyVideo = replyingTo.attachments?.some(
                        (a) => a.kind === "VIDEO"
                      );
                      const replyFile = replyingTo.attachments?.some(
                        (a) => a.kind === "FILE"
                      );
                      if (replyImg) {
                        return (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={replyImg}
                            alt=""
                            className="w-8 h-8 rounded-md object-cover border border-sky-200 shrink-0"
                          />
                        );
                      }
                      if (replyVideo) {
                        return (
                          <div className="w-8 h-8 rounded-md bg-slate-900 text-amber-300 flex items-center justify-center shrink-0">
                            <Film className="w-4 h-4" />
                          </div>
                        );
                      }
                      if (replyFile) {
                        return (
                          <div className="w-8 h-8 rounded-md bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                        );
                      }
                      return null;
                    })()}
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      className="p-1 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer shrink-0"
                      title="Hủy trả lời"
                      aria-label="Hủy trả lời"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Khay xem trước nhiều ảnh, video & tệp tài liệu đã chọn */}
                {pendingMedia.length > 0 && (
                  <div
                    data-testid="chat-pending-media-tray"
                    className="mb-2 rounded-2xl border border-emerald-200/90 bg-emerald-50/55 p-2.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-950 truncate">
                        {(() => {
                          const imgCount = pendingMedia.filter(
                            (m) => m.kind === "IMAGE"
                          ).length;
                          const vidCount = pendingMedia.filter(
                            (m) => m.kind === "VIDEO"
                          ).length;
                          const fileCount = pendingMedia.filter(
                            (m) => m.kind === "FILE"
                          ).length;
                          const parts: string[] = [];
                          if (imgCount > 0) parts.push(`${imgCount} ảnh`);
                          if (vidCount > 0) parts.push(`${vidCount} video`);
                          if (fileCount > 0) parts.push(`${fileCount} tệp`);
                          return `Đã chọn ${parts.join(" • ")} (${pendingMedia.length}/${MAX_CHAT_ATTACHMENTS_PER_MESSAGE})`;
                        })()}
                      </span>
                      {!uploadStatus && (
                        <button
                          type="button"
                          onClick={() => clearPendingMedia()}
                          className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer shrink-0"
                        >
                          Xóa tất cả
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {pendingMedia.map((item) => {
                        if (item.kind === "FILE") {
                          const badge = getFileVisualBadge(
                            item.fileName,
                            item.mimeType
                          );
                          return (
                            <div
                              key={item.localId}
                              data-testid="chat-pending-item-file"
                              className="relative w-44 sm:w-48 h-16 sm:h-[72px] rounded-xl border border-emerald-300/90 bg-white px-2.5 py-2 flex items-center gap-2 shrink-0 shadow-2xs"
                            >
                              <div
                                className={`w-9 h-9 rounded-lg flex flex-col items-center justify-center shrink-0 ${PENDING_FILE_TONE[badge.tone]}`}
                              >
                                {badge.isAudio ? (
                                  <Music className="w-4 h-4" />
                                ) : (
                                  <>
                                    <FileText className="w-3.5 h-3.5" />
                                    <span className="text-[8px] font-black leading-none mt-0.5">
                                      {badge.extLabel}
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="min-w-0 flex-1 pr-3">
                                <div
                                  className="text-[11px] font-bold text-slate-900 truncate"
                                  title={item.fileName}
                                >
                                  {item.fileName}
                                </div>
                                <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                                  {badge.extLabel} •{" "}
                                  {formatMediaFileSize(item.sizeBytes)}
                                </div>
                              </div>
                              {!uploadStatus && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemovePendingMedia(item.localId)
                                  }
                                  title="Gỡ tệp này"
                                  aria-label="Gỡ tệp này"
                                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer transition"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        }

                        const dur = formatVideoDuration(item.durationSec);
                        return (
                          <div
                            key={item.localId}
                            data-testid={`chat-pending-item-${item.kind.toLowerCase()}`}
                            className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl overflow-hidden border border-emerald-300/90 bg-slate-900 shrink-0 group/thumb"
                          >
                            {item.kind === "VIDEO" ? (
                              <>
                                <video
                                  src={item.previewUrl}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="w-full h-full object-cover opacity-90"
                                />
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                                  <div className="w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center">
                                    <Play className="w-3 h-3 fill-current ml-0.5" />
                                  </div>
                                </div>
                                <div className="pointer-events-none absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-1 py-0.5 text-[9px] font-bold text-white flex items-center justify-between gap-1">
                                  <span className="truncate">
                                    {dur || "Video"}
                                  </span>
                                  <span className="opacity-85 shrink-0">
                                    {formatMediaFileSize(item.sizeBytes)}
                                  </span>
                                </div>
                              </>
                            ) : (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={item.previewUrl}
                                alt={item.fileName}
                                className="w-full h-full object-cover"
                              />
                            )}

                            {!uploadStatus && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemovePendingMedia(item.localId)
                                }
                                title="Gỡ tệp này"
                                aria-label="Gỡ tệp này"
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-950/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer transition"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {!uploadStatus &&
                        pendingMedia.length < MAX_CHAT_ATTACHMENTS_PER_MESSAGE && (
                          <label
                            title="Thêm ảnh, video hoặc tệp tài liệu"
                            className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl border-2 border-dashed border-emerald-300 bg-white/80 hover:bg-white text-emerald-700 flex flex-col items-center justify-center gap-0.5 cursor-pointer shrink-0 transition"
                          >
                            <Plus className="w-4 h-4" />
                            <span className="text-[10px] font-bold">Thêm</span>
                            <input
                              type="file"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                void handleAddMediaFiles(e.target.files);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        )}
                    </div>

                    {uploadStatus && (
                      <div className="space-y-1 pt-0.5">
                        <div className="flex items-center justify-between text-[11px] font-bold text-blue-800">
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Đang tải tệp {uploadStatus.current}/{uploadStatus.total}...
                          </span>
                          <span className="tabular-nums">{uploadStatus.percent}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-blue-100 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-blue-500 to-sky-400 transition-all duration-150"
                            style={{ width: `${uploadStatus.percent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(showMentionAllOption || filteredMentions.length > 0) && (
                  <div
                    data-testid="chat-mention-picker"
                    className="mb-2 rounded-xl border border-violet-200 bg-white shadow-md p-1.5 flex flex-wrap gap-1.5 text-xs"
                  >
                    <span className="text-[10px] font-bold text-slate-400 self-center px-1.5">
                      Nhắc tên (@):
                    </span>
                    {showMentionAllOption && (
                      <button
                        type="button"
                        data-testid="chat-mention-all-btn"
                        onClick={() => handleInsertMention(MENTION_ALL_TOKEN)}
                        className="rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 px-2.5 py-1 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>@all</span>
                        <span className="text-[10px] font-semibold text-amber-800">
                          Tất cả mọi người ({mentionCandidates.length})
                        </span>
                      </button>
                    )}
                    {filteredMentions.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleInsertMention(u.name)}
                        className="rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-900 px-2.5 py-1 text-xs font-bold cursor-pointer"
                      >
                        @{u.name}
                      </button>
                    ))}
                  </div>
                )}

                {showLinkInput && (
                  <div className="mb-2 flex items-center gap-1.5">
                    <input
                      type="url"
                      value={
                        attachmentUrl.startsWith("data:image/")
                          ? ""
                          : attachmentUrl
                      }
                      onChange={(e) => setAttachmentUrl(e.target.value)}
                      placeholder="Dán link Google Drive / Canva / Tài liệu (https://...)"
                      className="flex-1 rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkInput(false);
                        if (!attachmentUrl.startsWith("data:image/")) {
                          setAttachmentUrl("");
                        }
                      }}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* === MOBILE PILL COMPOSER (chuẩn Messenger / Instagram như Ảnh 3) === */}
                <div className="md:hidden flex items-end gap-1.5">
                  <div
                    className={`flex-1 flex items-center gap-1 rounded-[24px] border px-1.5 py-1 bg-white shadow-xs transition-colors ${
                      effectiveAnonymous
                        ? "border-indigo-400 bg-indigo-50/40"
                        : "border-amber-200 focus-within:border-amber-400"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        setMobileToolsOpen((v) => !v);
                      }}
                      aria-label="Mở thêm công cụ chat"
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                        mobileToolsOpen
                          ? "bg-blue-600 text-white shadow-sm rotate-45"
                          : effectiveAnonymous
                            ? "bg-indigo-700 text-amber-300"
                            : "bg-amber-100 text-amber-900 active:bg-amber-200"
                      }`}
                    >
                      <Plus className="w-5 h-5" />
                    </button>

                    <textarea
                      ref={mobileChatInputRef}
                      rows={1}
                      value={draft}
                      onFocus={() => {
                        setPickerOpen(false);
                        setMobileToolsOpen(false);
                        setTimeout(() => scrollToBottom(false), 180);
                      }}
                      onChange={chatIme.handleChange}
                      onCompositionStart={chatIme.handleCompositionStart}
                      onCompositionEnd={chatIme.handleCompositionEnd}
                      onKeyDown={(e) => {
                        chatIme.handleEnterToSend(e, (committedText) =>
                          handleSendMessage(undefined, committedText)
                        );
                      }}
                      placeholder={
                        effectiveAnonymous
                          ? "Nhắn ẩn danh..."
                          : "Nhắn tin..."
                      }
                      className="flex-1 min-w-0 max-h-24 resize-none bg-transparent px-1.5 py-1.5 text-[16px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none"
                    />

                    {!draft.trim() &&
                    !attachmentUrl.trim() &&
                    pendingMedia.length === 0 ? (
                      <div className="flex items-center gap-0.5 shrink-0 pr-0.5">
                        <label
                          aria-label="Gửi ảnh hoặc video"
                          className="w-9 h-9 rounded-full text-slate-600 hover:bg-slate-100 active:bg-slate-200 flex items-center justify-center cursor-pointer"
                        >
                          <ImagePlus className="w-5 h-5 text-emerald-600" />
                          <input
                            type="file"
                            accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
                            multiple
                            disabled={Boolean(uploadStatus)}
                            className="hidden"
                            onChange={(e) => {
                              void handleAddMediaFiles(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileToolsOpen(false);
                            mobileChatInputRef.current?.blur();
                            if (pickerOpen && pickerTab === "EMOJI") {
                              setPickerOpen(false);
                            } else {
                              setPickerTab("EMOJI");
                              setPickerOpen(true);
                            }
                          }}
                          aria-label="Chọn biểu tượng cảm xúc"
                          className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                            pickerOpen && pickerTab === "EMOJI"
                              ? "bg-amber-100 text-amber-700"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <Smile className="w-5 h-5 text-amber-500" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileToolsOpen(false);
                            mobileChatInputRef.current?.blur();
                            if (pickerOpen && pickerTab === "STICKER") {
                              setPickerOpen(false);
                            } else {
                              setPickerTab("STICKER");
                              setPickerOpen(true);
                            }
                          }}
                          aria-label="Chọn Sticker"
                          className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                            pickerOpen && pickerTab === "STICKER"
                              ? "bg-blue-600 text-white shadow-sm"
                              : "text-amber-700 hover:bg-amber-50"
                          }`}
                        >
                          <Sparkles className="w-5 h-5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-0.5 shrink-0 pr-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileToolsOpen(false);
                            mobileChatInputRef.current?.blur();
                            setPickerTab("EMOJI");
                            setPickerOpen((v) => !v);
                          }}
                          aria-label="Chèn Emoji"
                          className="w-9 h-9 rounded-full text-amber-500 hover:bg-amber-50 flex items-center justify-center cursor-pointer"
                        >
                          <Smile className="w-5 h-5" />
                        </button>
                        <button
                          type="submit"
                          disabled={Boolean(uploadStatus) || preparingMedia}
                          aria-label="Gửi tin nhắn"
                          className={`w-9 h-9 rounded-full text-white flex items-center justify-center shadow-sm cursor-pointer transition disabled:opacity-60 ${
                            effectiveAnonymous
                              ? "bg-indigo-700 active:bg-indigo-800"
                              : "bg-gradient-to-r from-red-500 to-amber-500 active:from-red-600 active:to-amber-600"
                          }`}
                        >
                          {uploadStatus ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* === DESKTOP COMPOSER (md+) === */}
                <div className="hidden md:flex items-end gap-2">
                  <textarea
                    ref={chatInputRef}
                    rows={1}
                    value={draft}
                    onChange={chatIme.handleChange}
                    onCompositionStart={chatIme.handleCompositionStart}
                    onCompositionEnd={chatIme.handleCompositionEnd}
                    onPaste={(e) => {
                      const filesFromClipboard = e.clipboardData?.files;
                      if (filesFromClipboard && filesFromClipboard.length > 0) {
                        e.preventDefault();
                        void handleAddMediaFiles(filesFromClipboard);
                        return;
                      }
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      const pastedFiles: File[] = [];
                      for (const item of Array.from(items)) {
                        if (item.kind === "file") {
                          const file = item.getAsFile();
                          if (file) pastedFiles.push(file);
                        }
                      }
                      if (pastedFiles.length > 0) {
                        e.preventDefault();
                        void handleAddMediaFiles(pastedFiles);
                      }
                    }}
                    onKeyDown={(e) => {
                      chatIme.handleEnterToSend(e, (committedText) =>
                        handleSendMessage(undefined, committedText)
                      );
                    }}
                    placeholder={
                      effectiveAnonymous
                        ? "Nhập tin nhắn ẩn danh..."
                        : `Nhắn tới ${getRoomDisplayTitle(activeRoom)}...`
                    }
                    className={`flex-1 min-h-[40px] max-h-28 resize-none rounded-2xl border px-3.5 py-2.5 text-sm leading-snug bg-white focus:outline-none ${
                      effectiveAnonymous
                        ? "border-indigo-300 focus:border-indigo-500"
                        : "border-amber-200 focus:border-sky-400"
                    }`}
                  />

                  <button
                    type="submit"
                    data-testid="chat-send-btn"
                    disabled={
                      (!draft.trim() &&
                        !attachmentUrl.trim() &&
                        pendingMedia.length === 0) ||
                      Boolean(uploadStatus) ||
                      preparingMedia
                    }
                    className={`rounded-2xl px-4 py-2.5 text-sm font-bold text-white inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50 ${
                      effectiveAnonymous
                        ? "bg-indigo-700 hover:bg-indigo-800"
                        : "bg-gradient-to-r from-red-500 to-amber-500 hover:from-red-600 hover:to-amber-600"
                    }`}
                  >
                    {uploadStatus ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{uploadStatus.percent}%</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Gửi</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      <ChatAnonymousDirectModal
        open={anonDirectOpen}
        teammates={teammates}
        onClose={() => setAnonDirectOpen(false)}
        onOpened={async (room, alias) => {
          const exists = rooms.some((r) => r.id === room.id);
          const nextRooms = exists
            ? rooms.map((r) => (r.id === room.id ? room : r))
            : [room, ...rooms];
          setRooms(nextRooms);
          setAnonDirectOpen(false);
          setAnonymousAlias(alias);
          setAnonymousMode(true);
          await handleSelectRoom(room.id, nextRooms);
        }}
      />

      <ChatCreateGroupModal
        open={createGroupOpen}
        teammates={teammates}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={async (created) => {
          const nextRooms = [created, ...rooms];
          setRooms(nextRooms);
          setCreateGroupOpen(false);
          await handleSelectRoom(created.id, nextRooms);
        }}
      />

      <ChatGroupSettingsModal
        open={settingsOpen}
        activeRoom={activeRoom}
        currentUserId={currentUser.id}
        currentUserRole={currentUser.role}
        teammates={teammates}
        onClose={() => setSettingsOpen(false)}
        onRoomUpdated={(roomId, updated) => {
          setRooms((prev) =>
            prev.map((r) => (r.id === roomId ? { ...r, ...updated } : r))
          );
        }}
        onLeftRoom={async (roomId) => {
          const remaining = rooms.filter((r) => r.id !== roomId);
          setRooms(remaining);
          setActiveRoomId(remaining[0]?.id ?? null);
          if (remaining[0]) {
            await handleSelectRoom(remaining[0].id, remaining);
          } else {
            setMessages([]);
          }
        }}
      />

      <ChatForwardMessageModal
        message={forwardingMessage}
        rooms={rooms}
        teammates={teammates}
        onClose={() => setForwardingMessage(null)}
        onForwarded={handleForwarded}
      />

      {activeRoom && (
        <ChatRemindersModal
          open={remindersModal.open}
          roomId={activeRoom.id}
          roomTitle={getRoomDisplayTitle(activeRoom)}
          initialView={remindersModal.mode}
          prefillTitle={remindersModal.prefillTitle}
          reminders={reminders}
          currentUserRole={currentUser.role}
          isRoomAdmin={Boolean(
            activeRoom.participants.find((p) => p.userId === currentUser.id)
              ?.isAdmin
          )}
          onClose={() =>
            setRemindersModal((prev) => ({ ...prev, open: false }))
          }
          onReminderCreated={(createdRem, createdMsg) => {
            const roomId = activeRoom.id;
            const nextRems = [
              createdRem,
              ...(reminderCacheRef.current.get(roomId) ?? reminders).filter(
                (r) => r.id !== createdRem.id
              ),
            ];
            reminderCacheRef.current.set(roomId, nextRems);
            setReminders(nextRems);
            updateRoomMessages(roomId, (prev) =>
              prev.some((m) => m.id === createdMsg.id)
                ? prev
                : [...prev, createdMsg]
            );
            setRooms((prev) =>
              [...prev]
                .map((r) =>
                  r.id === roomId
                    ? {
                        ...r,
                        lastMessage: createdMsg,
                        lastMessageAt: createdMsg.createdAt,
                      }
                    : r
                )
                .sort((a, b) => {
                  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
                  return (
                    new Date(b.lastMessageAt).getTime() -
                    new Date(a.lastMessageAt).getTime()
                  );
                })
            );
            scrollToBottom(true);
          }}
          onReminderUpdated={(updatedRem) => {
            const roomId = activeRoom.id;
            const nextRems = (
              reminderCacheRef.current.get(roomId) ?? reminders
            ).map((r) => (r.id === updatedRem.id ? updatedRem : r));
            reminderCacheRef.current.set(roomId, nextRems);
            setReminders(nextRems);
          }}
          onReminderDeleted={(deletedId) => {
            const roomId = activeRoom.id;
            const nextRems = (
              reminderCacheRef.current.get(roomId) ?? reminders
            ).filter((r) => r.id !== deletedId);
            reminderCacheRef.current.set(roomId, nextRems);
            setReminders(nextRems);
          }}
        />
      )}

      <ChatMediaLightbox
        items={lightboxState?.items ?? []}
        index={lightboxState?.index ?? 0}
        onChangeIndex={(nextIdx) =>
          setLightboxState((prev) => (prev ? { ...prev, index: nextIdx } : null))
        }
        onClose={() => setLightboxState(null)}
      />
    </div>
  );
}
