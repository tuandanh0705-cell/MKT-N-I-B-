"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Compass,
  CheckSquare,
  ScrollText,
  Search,
  Users,
  LogOut,
  Map as MapIcon,
  Menu,
  X,
  CheckCheck,
  Coins,
  MessageCircle,
  FolderCheck,
  FolderOpen,
  GraduationCap,
  CalendarClock,
  Camera,
  ChevronDown,
  Plus,
  Trash2,
} from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { ACCESS_TIER_META, getUserAccessTier } from "@/lib/access-tier";
import type { NotificationItem, SimpleProject } from "@/types/crm";
import { isMediaProductionUser } from "@/lib/constants";
import { formatVnDateTime } from "@/lib/dates";
import {
  claimNotificationEventOnce,
  isDesktopNotifyOptedIn,
  isNotifySoundEnabled,
  isWebPushMarkedActive,
  playNotificationChime,
  showDesktopBrowserNotification,
  syncBrowserTitleAndAppBadge,
} from "@/lib/desktop-notify";
import type { AccountSettingsTab } from "@/components/account-settings-modal";
import { PushNotificationButton } from "@/components/push-notification-button";
import {
  DenDenMushiIcon,
  LogPose3DIcon,
  Pirate3DCharacterCutout,
  StrawHatLogo,
  getPirateRankLabel,
} from "@/components/pirate-art";

const AccountSettingsModal = dynamic(
  () =>
    import("@/components/account-settings-modal").then(
      (m) => m.AccountSettingsModal
    ),
  { ssr: false }
);
const GlobalSearchModal = dynamic(
  () =>
    import("@/components/global-search-modal").then((m) => m.GlobalSearchModal),
  { ssr: false }
);
const TrashBinDrawer = dynamic(
  () => import("@/components/trash-bin-drawer").then((m) => m.TrashBinDrawer),
  { ssr: false }
);
const CreateProjectModal = dynamic(
  () =>
    import("@/components/create-project-modal").then(
      (m) => m.CreateProjectModal
    ),
  { ssr: false }
);

interface AppShellProps {
  user: AuthUser;
  projects: SimpleProject[];
  initialNotifications: NotificationItem[];
  pendingReviewsCount: number;
  pendingExternalOrdersCount?: number;
  initialChatUnreadCount?: number;
  children: React.ReactNode;
}

export function AppShell({
  user,
  projects,
  initialNotifications,
  pendingReviewsCount,
  pendingExternalOrdersCount = 0,
  initialChatUnreadCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [prevUserProp, setPrevUserProp] = useState<AuthUser>(user);
  const [liveUser, setLiveUser] = useState<AuthUser>(user);
  if (prevUserProp !== user) {
    setPrevUserProp(user);
    setLiveUser(user);
  }

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminGroupOverride, setAdminGroupOverride] = useState<boolean | null>(
    null
  );
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    initialNotifications
  );
  const [chatUnreadOverride, setChatUnreadOverride] = useState<{
    base: number;
    value: number;
  } | null>(null);
  const chatUnread =
    chatUnreadOverride && chatUnreadOverride.base === initialChatUnreadCount
      ? chatUnreadOverride.value
      : initialChatUnreadCount;

  const [pendingReviewsOverride, setPendingReviewsOverride] = useState<{
    base: number;
    value: number;
  } | null>(null);
  const livePendingReviews =
    pendingReviewsOverride && pendingReviewsOverride.base === pendingReviewsCount
      ? pendingReviewsOverride.value
      : pendingReviewsCount;

  const [pendingExternalOverride, setPendingExternalOverride] = useState<{
    base: number;
    value: number;
  } | null>(null);
  const livePendingExternalOrders =
    pendingExternalOverride &&
    pendingExternalOverride.base === pendingExternalOrdersCount
      ? pendingExternalOverride.value
      : pendingExternalOrdersCount;

  // Modal Cài đặt Tài khoản Cá nhân, Tìm nhanh Ctrl+K, Thùng rác & Tạo Dự án mới
  const [accountModalTab, setAccountModalTab] =
    useState<AccountSettingsTab | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createdProjectsBuffer, setCreatedProjectsBuffer] = useState<
    SimpleProject[]
  >([]);

  const liveProjects: SimpleProject[] = (() => {
    if (createdProjectsBuffer.length === 0) return projects;
    const seen = new Set(projects.map((p) => p.id));
    const extras = createdProjectsBuffer.filter((p) => !seen.has(p.id));
    return extras.length > 0 ? [...projects, ...extras] : projects;
  })();

  const seenNotifIdsRef = useRef<Set<string>>(
    new Set(initialNotifications.map((n) => n.id))
  );
  const lastChatUnreadRef = useRef<number>(initialChatUnreadCount);
  const baseChatUnreadRef = useRef<number>(initialChatUnreadCount);
  const basePendingReviewsRef = useRef<number>(pendingReviewsCount);
  const basePendingExternalRef = useRef<number>(pendingExternalOrdersCount);

  useEffect(() => {
    baseChatUnreadRef.current = initialChatUnreadCount;
    basePendingReviewsRef.current = pendingReviewsCount;
    basePendingExternalRef.current = pendingExternalOrdersCount;
  }, [initialChatUnreadCount, pendingReviewsCount, pendingExternalOrdersCount]);

  useEffect(() => {
    let active = true;
    let backgroundPollCounter = 0;
    let lastInteractionAt = Date.now();
    let lastSyncAt = Date.now();
    let lastReviewsEventAt = 0;
    const ACTIVE_POLL_MS = 90_000; // 90s khi đang dùng (giảm 3x truy vấn Neon)
    const IDLE_PAUSE_MS = 12 * 60_000; // Tạm ngưng sau 12 phút không thao tác để Neon auto-suspend
    const HIDDEN_IDLE_CUTOFF_MS = 30 * 60_000; // Dừng hẳn poll nền sau 30 phút không dùng máy

    const handleIncomingAlerts = (
      nextNotifications: NotificationItem[] | undefined,
      nextChatUnread: number | undefined
    ) => {
      const soundOn = isNotifySoundEnabled();
      const directDesktopEnabled =
        isDesktopNotifyOptedIn() && !isWebPushMarkedActive();

      if (Array.isArray(nextNotifications)) {
        const freshUnread = nextNotifications.filter(
          (n) => !n.isRead && !seenNotifIdsRef.current.has(n.id)
        );
        for (const n of nextNotifications) {
          seenNotifIdsRef.current.add(n.id);
        }
        if (freshUnread.length > 0) {
          const latest = freshUnread[0];
          const shouldAlert = claimNotificationEventOnce(`notif:${latest.id}`);
          if (shouldAlert) {
            if (soundOn) playNotificationChime();
            if (directDesktopEnabled) {
              showDesktopBrowserNotification({
                title: `[MKT Hub] ${latest.title}`,
                body: latest.message,
                url: latest.linkUrl || "/",
                tag: `mkt-notif-${latest.id}`,
              });
            }
          }
        }
      }

      if (typeof nextChatUnread === "number") {
        const prevChat = lastChatUnreadRef.current;
        lastChatUnreadRef.current = nextChatUnread;
        if (
          nextChatUnread > prevChat &&
          !window.location.pathname.startsWith("/chat")
        ) {
          const bucket = Math.floor(Date.now() / 15_000);
          const shouldAlert = claimNotificationEventOnce(
            `chat:${nextChatUnread}:${bucket}`
          );
          if (shouldAlert) {
            if (soundOn) playNotificationChime();
            if (directDesktopEnabled) {
              showDesktopBrowserNotification({
                title: "💬 Tin nhắn mới — Meta Ecom MKT Hub",
                body: `Bạn có ${nextChatUnread} tin nhắn chưa đọc trong Chat Băng Mũ Rơm.`,
                url: "/chat",
                tag: "mkt-chat-unread",
              });
            }
          }
        }
      }
    };

    const syncUnread = (allowHiddenFallback = false, force = false) => {
      const now = Date.now();
      const idleMs = now - lastInteractionAt;

      if (document.visibilityState !== "visible") {
        // Khi thu nhỏ tab: chỉ kiểm tra thưa (mỗi ~6 phút) nếu đã bật thông báo trình duyệt
        // và người dùng chưa rời máy quá 30 phút.
        const canPollInBackground =
          allowHiddenFallback &&
          idleMs < HIDDEN_IDLE_CUTOFF_MS &&
          isDesktopNotifyOptedIn() &&
          !isWebPushMarkedActive() &&
          typeof Notification !== "undefined" &&
          Notification.permission === "granted";
        if (!canPollInBackground) return;
        backgroundPollCounter += 1;
        if (backgroundPollCounter % 4 !== 0) return;
      } else {
        backgroundPollCounter = 0;
        if (!force && idleMs >= IDLE_PAUSE_MS) {
          return;
        }
        if (!force && now - lastSyncAt < 15_000) {
          return;
        }
      }

      lastSyncAt = now;
      fetch("/api/notifications")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          if (data.notifications) setNotifications(data.notifications);
          if (typeof data.chatUnreadCount === "number") {
            setChatUnreadOverride({
              base: baseChatUnreadRef.current,
              value: data.chatUnreadCount,
            });
          }
          if (typeof data.pendingReviewsCount === "number") {
            setPendingReviewsOverride({
              base: basePendingReviewsRef.current,
              value: data.pendingReviewsCount,
            });
          }
          if (typeof data.pendingExternalOrdersCount === "number") {
            setPendingExternalOverride({
              base: basePendingExternalRef.current,
              value: data.pendingExternalOrdersCount,
            });
          }
          handleIncomingAlerts(data.notifications, data.chatUnreadCount);
        })
        .catch(() => {});
    };

    const onUserActivity = () => {
      const now = Date.now();
      const wasIdle = now - lastInteractionAt >= IDLE_PAUSE_MS;
      if (now - lastInteractionAt < 5_000) return;
      lastInteractionAt = now;
      if (wasIdle && document.visibilityState === "visible" && now - lastSyncAt > 60_000) {
        syncUnread(false, true);
      }
    };

    const timer = setInterval(() => syncUnread(true), ACTIVE_POLL_MS);
    const onChatSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ unreadCount?: number }>).detail;
      if (typeof detail?.unreadCount === "number") {
        lastChatUnreadRef.current = detail.unreadCount;
        setChatUnreadOverride({
          base: baseChatUnreadRef.current,
          value: detail.unreadCount,
        });
      } else {
        syncUnread(false, true);
      }
    };
    const onReviewsSync = () => {
      const now = Date.now();
      if (now - lastReviewsEventAt < 3_000) return;
      lastReviewsEventAt = now;
      syncUnread(false, true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      lastInteractionAt = Date.now();
      // Khi quay lại tab: đồng bộ nhẹ badge/thông báo (có throttle 15s), không tự ép reload SSR
      syncUnread(false, false);
    };

    window.addEventListener("chat-unread-updated", onChatSync);
    window.addEventListener("reviews-count-updated", onReviewsSync);
    window.addEventListener("pointerdown", onUserActivity, { passive: true });
    window.addEventListener("keydown", onUserActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("chat-unread-updated", onChatSync);
      window.removeEventListener("reviews-count-updated", onReviewsSync);
      window.removeEventListener("pointerdown", onUserActivity);
      window.removeEventListener("keydown", onUserActivity);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onGlobalKey);
    return () => document.removeEventListener("keydown", onGlobalKey);
  }, []);

  useEffect(() => {
    if (!bellOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBellOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [bellOpen]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const totalUnreadAlerts = unreadCount + chatUnread;

  useEffect(() => {
    syncBrowserTitleAndAppBadge(
      totalUnreadAlerts,
      "Meta Ecom MKT Hub — Quản lý công việc nội bộ"
    );
  }, [totalUnreadAlerts]);
  const pirateRank = getPirateRankLabel(
    liveUser.departmentScope,
    liveUser.name,
    liveUser.pirateCharacter
  );

  const isMediaProduction = isMediaProductionUser(
    user.role,
    user.departmentScope
  );

  const isAdminRouteActive = [
    "/knowledge",
    "/resources",
    "/schedule",
    "/budgets",
    "/team",
  ].some((p) => pathname === p || pathname.startsWith(p + "/"));
  const isAdminGroupOpen = adminGroupOverride ?? isAdminRouteActive;

  const navGroups = [
    {
      label: "Hằng ngày",
      collapsible: false,
      items: [
        ...(user.role === "LEADER"
          ? [
              {
                href: "/leader",
                label: "Boong Thuyền Trưởng",
                icon: Compass,
                badge: 0,
              },
            ]
          : []),
        {
          href: "/my-work",
          label: "Nhật Ký Hải Trình",
          icon: CheckSquare,
          badge: 0,
        },
        ...(!isMediaProduction
          ? [
              {
                href: "/media-orders",
                label: "Order",
                icon: Camera,
                badge: user.role === "LEADER" ? livePendingExternalOrders : 0,
              },
            ]
          : []),
        {
          href: "/chat",
          label: "Chat Team",
          icon: MessageCircle,
          badge: chatUnread,
        },
      ],
    },
    {
      label: "Kiểm tra & Báo cáo",
      collapsible: false,
      items: [
        {
          href: "/outputs",
          label:
            user.role === "LEADER"
              ? "Duyệt Output"
              : isMediaProduction
                ? "Output Của Tôi"
                : "Kiểm Tra Output",
          icon: FolderCheck,
          badge: livePendingReviews,
        },
        {
          href: "/reports",
          label: isMediaProduction ? "Báo Cáo Việc" : "Báo Cáo",
          icon: ScrollText,
          badge: 0,
          matchPrefixes: ["/reports", "/fanpage-reports"],
        },
      ],
    },
    {
      label: "Quản trị & Tiện ích",
      collapsible: true,
      items: [
        {
          href: "/knowledge",
          label: "Khu Luyện Tập",
          icon: GraduationCap,
          badge: 0,
        },
        {
          href: "/resources",
          label: "Tài Nguyên",
          icon: FolderOpen,
          badge: 0,
        },
        {
          href: "/schedule",
          label: "Lịch Team",
          icon: CalendarClock,
          badge: 0,
        },
        {
          href: "/budgets",
          label: "Ngân Sách",
          icon: Coins,
          badge: 0,
        },
        ...(user.role === "LEADER"
          ? [
              {
                href: "/team",
                label: "Quản Trị Team",
                icon: Users,
                badge: 0,
              },
            ]
          : []),
      ],
    },
  ];

  const activePageTitle = (() => {
    if (pathname === "/fanpage-reports" || pathname.startsWith("/fanpage-reports/")) {
      return "Báo Cáo Dữ Liệu Fanpage";
    }
    const matchedNav = navGroups
      .flatMap((g) => g.items)
      .find((item) => {
        const baseHref = item.href.split("?")[0];
        return pathname === baseHref || pathname.startsWith(baseHref + "/");
      });
    if (matchedNav) return matchedNav.label;
    const matchedProj = liveProjects.find((p) => pathname === `/projects/${p.slug}`);
    if (matchedProj) return `Dự án • ${matchedProj.name}`;
    return "Meta Ecom MKT Hub";
  })();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  async function handleClickNotification(item: NotificationItem) {
    if (!item.isRead) {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
    }
    setBellOpen(false);
    if (item.linkUrl) {
      router.push(item.linkUrl);
    }
  }

  const sidebarContent = (
    <div className="flex flex-col h-full clay-sidebar rounded-[24px] text-white overflow-hidden">
      {/* Header thương hiệu + Nút đóng trên mobile */}
      <div className="px-3 pt-3 pb-1.5 flex items-center justify-between gap-2">
        <Link
          href={user.role === "LEADER" ? "/leader" : "/my-work"}
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex items-center gap-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 px-2.5 py-1 transition"
        >
          <StrawHatLogo className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-extrabold tracking-tight text-white">
            Băng Mũ Rơm • Sunny
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Đóng menu"
          className="md:hidden p-1.5 rounded-xl bg-white/15 text-white hover:bg-white/25 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Huy chương Nhân vật 3D cá nhân ở đỉnh Sidebar */}
      <div className="px-3 pb-2">
        <button
          type="button"
          data-testid="sidebar-account-btn"
          onClick={() => {
            setMobileMenuOpen(false);
            setAccountModalTab("PROFILE");
          }}
          title={`${pirateRank.rank} — Nhấn để chỉnh tài khoản, nhân vật 3D & mật khẩu`}
          className="w-full rounded-[16px] bg-white/15 hover:bg-white/25 border border-white/25 px-2.5 py-1.5 flex items-center gap-2 text-left transition cursor-pointer shadow-[inset_0_1px_2px_rgba(255,255,255,0.28)]"
        >
          <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-[#FFFDF7] via-[#EBF5FF] to-[#FFEFC7] p-0.5 shrink-0 shadow-[0_6px_14px_-4px_rgba(15,42,118,0.35),inset_0_2px_3px_rgba(255,255,255,1)] flex items-center justify-center overflow-visible">
            <Pirate3DCharacterCutout
              name={liveUser.name}
              scope={liveUser.departmentScope}
              pirateCharacter={liveUser.pirateCharacter}
              className="w-9 h-9 -mt-0.5 animate-pirate-bob"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[12.5px] font-black text-white truncate leading-snug">
              {liveUser.name} {liveUser.preferredIcon || "👋"}
            </div>
            {(() => {
              const tier = getUserAccessTier(liveUser);
              const meta = ACCESS_TIER_META[tier];
              const label =
                tier === "TIER_2_PROJECT_LEAD"
                  ? `${meta.emoji} Cấp 2 • ${liveUser.leadProjectIds.length} dự án`
                  : `${meta.emoji} ${meta.badgeLabel}`;
              return (
                <div className="mt-0.5">
                  <span
                    data-testid="sidebar-tier-badge"
                    className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none ${meta.sidebarPillClass}`}
                  >
                    {label}
                  </span>
                </div>
              );
            })()}
          </div>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-2.5 no-scrollbar">
        <nav className="space-y-2.5">
          {navGroups.map((group) => {
            const isOpen = group.collapsible ? isAdminGroupOpen : true;
            return (
              <div key={group.label} className="space-y-0.5">
                {group.collapsible ? (
                  <button
                    type="button"
                    data-testid="sidebar-admin-group-toggle"
                    onClick={() => setAdminGroupOverride(!isAdminGroupOpen)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-blue-100/85 hover:bg-white/10 hover:text-white transition cursor-pointer"
                  >
                    <span className="truncate">{group.label}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9.5px] font-bold leading-none text-blue-50">
                        {group.items.length}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>
                ) : (
                  <div className="px-2.5 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-100/75">
                    {group.label}
                  </div>
                )}

                {isOpen &&
                  group.items.map((item) => {
                    const Icon = item.icon;
                    const baseHref = item.href.split("?")[0];
                    const prefixes =
                      "matchPrefixes" in item && Array.isArray(item.matchPrefixes)
                        ? item.matchPrefixes
                        : [baseHref];
                    const active = prefixes.some(
                      (p) => pathname === p || pathname.startsWith(p + "/")
                    );
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[12.5px] transition-all duration-150 ${
                          active
                            ? "clay-nav-active font-extrabold"
                            : "text-white/90 font-semibold hover:bg-white/15 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? "text-blue-600" : "text-blue-100/90"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge > 0 && (
                          <span
                            className={`rounded-full text-[10px] font-black px-1.5 py-0.5 leading-none shrink-0 ${
                              active
                                ? "bg-rose-500 text-white shadow-xs"
                                : "bg-amber-300 text-slate-950 shadow-xs"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
              </div>
            );
          })}
        </nav>

        {!isMediaProduction && (
          <div className="pt-0.5 border-t border-white/15">
            <div className="px-2 mt-1.5 mb-1 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-100/85">
                <LogPose3DIcon className="w-3.5 h-3.5 shrink-0" />
                {user.role === "LEADER" ? "Toàn bộ Hải Đồ" : "Hải Đồ Của Bạn"}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] font-bold text-blue-100/75">
                  {liveProjects.length}
                </span>
                {user.role === "LEADER" && (
                  <button
                    type="button"
                    data-testid="sidebar-create-project-btn"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setCreateProjectOpen(true);
                    }}
                    title="Tạo dự án / Hải đồ mới"
                    aria-label="Tạo dự án mới"
                    className="w-5 h-5 rounded-lg bg-white/20 hover:bg-amber-300 hover:text-slate-950 text-white inline-flex items-center justify-center transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-0.5">
              {liveProjects.length === 0 ? (
                <div className="px-2.5 py-1.5 text-xs text-blue-100/70">
                  Chưa tham gia đảo nào
                </div>
              ) : (
                liveProjects.map((p) => {
                  const href = `/projects/${p.slug}`;
                  const active = pathname === href;
                  const isLeadHere =
                    user.role !== "LEADER" &&
                    liveUser.leadProjectIds.includes(p.id);
                  return (
                    <Link
                      key={p.id}
                      href={href}
                      title={p.name}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[12.5px] transition-all duration-150 ${
                        active
                          ? "clay-nav-active font-extrabold"
                          : "text-white/90 font-semibold hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            active ? "ring-2 ring-blue-200" : "ring-2 ring-white/40"
                          }`}
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate">{p.name}</span>
                      </span>
                      {isLeadHere && (
                        <span
                          title="Bạn là Cấp 2 — Người phụ trách dự án này"
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                            active
                              ? "bg-blue-100 text-blue-800"
                              : "bg-white/20 text-white"
                          }`}
                        >
                          Phụ trách
                        </span>
                      )}
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Thẻ Tiện Ích Đáy Sidebar (gọn: Thùng rác & Rời tàu) */}
      <div className="p-2.5 pt-1.5">
        <div className="rounded-[16px] bg-white/15 border border-white/25 p-1.5 flex items-center gap-1.5 shadow-[inset_0_1px_2px_rgba(255,255,255,0.22)]">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setTrashOpen(true);
            }}
            title="Thùng rác & Khôi phục"
            aria-label="Thùng rác & Khôi phục"
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white px-2 py-1.5 text-[11.5px] font-bold transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-amber-200" />
            <span>Thùng rác</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Rời tàu (Đăng xuất)"
            aria-label="Đăng xuất"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 hover:bg-rose-500 text-white px-2 py-1.5 text-[11.5px] font-bold transition cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Rời tàu</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      <aside className="hidden md:block w-[244px] shrink-0 sticky top-0 h-screen p-2.5 pr-1 print:hidden">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex p-2.5">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col md:my-2.5 md:mr-2.5 md:ml-1 md:rounded-[24px] clay-shell pb-24 md:pb-5">
        <header className="sticky top-0 z-30 bg-gradient-to-r from-[#EEF6FF]/85 via-[#FFFDF9]/92 to-[#FFF8E8]/80 backdrop-blur-md md:rounded-t-[24px] pt-safe print:hidden">
          <div className="px-3.5 sm:px-5 h-[50px] flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở menu điều hướng"
                className="md:hidden p-1.5 -ml-1 rounded-xl clay-pill text-blue-700 hover:bg-blue-50 shrink-0 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-display text-[15px] sm:text-base font-black text-slate-900 truncate tracking-tight">
                {activePageTitle}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 relative shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full clay-pill hover:bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer transition hover:-translate-y-0.5"
                title="Tìm nhanh toàn hệ thống (Ctrl + K)"
                aria-label="Tìm nhanh toàn hệ thống"
              >
                <Search className="w-3.5 h-3.5 text-blue-500" />
                <span className="hidden sm:inline text-slate-500">
                  Tìm nhanh...
                </span>
                <kbd className="hidden lg:inline-block rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 leading-none">
                  Ctrl K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setBellOpen((prev) => !prev)}
                className="relative px-2.5 py-1 rounded-full clay-pill hover:bg-amber-50/70 transition hover:-translate-y-0.5 cursor-pointer inline-flex items-center gap-1.5"
                aria-label="Ốc sên truyền tin"
                aria-expanded={bellOpen}
                title="Den Den Mushi — Thông báo"
              >
                <DenDenMushiIcon className="w-5 h-5" />
                <span className="hidden sm:inline text-xs font-extrabold text-slate-700">
                  Tin Bão
                </span>
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-gradient-to-b from-rose-400 to-rose-600 text-white text-[9.5px] font-black flex items-center justify-center px-1 border-2 border-white shadow-sm">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Popup Thông báo Den Den Mushi — Sunny Clay 3D */}
      {bellOpen && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Đóng bảng thông báo"
            onClick={() => setBellOpen(false)}
            className="fixed inset-0 w-full h-full clay-backdrop cursor-default"
          />
          <div
            role="dialog"
            aria-label="Danh sách thông báo"
            style={{
              top: "calc(env(safe-area-inset-top) + 4.25rem)",
            }}
            className="fixed left-3 right-3 sm:left-auto sm:right-6 sm:w-[400px] max-h-[75dvh] clay-modal rounded-[28px] z-10 flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3.5 clay-modal-header flex items-center justify-between gap-2 shrink-0">
              <span className="font-display text-sm font-black text-slate-900 flex items-center gap-2 min-w-0 truncate">
                <DenDenMushiIcon className="w-7 h-7 shrink-0" />
                <span className="truncate">
                  Den Den Mushi ({unreadCount} tin mới)
                </span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="rounded-full bg-white/90 hover:bg-white text-blue-700 px-2.5 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 shadow-sm cursor-pointer transition"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Đọc hết
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBellOpen(false)}
                  aria-label="Đóng thông báo"
                  className="p-1.5 rounded-full bg-white/80 hover:bg-white text-slate-500 hover:text-slate-800 shadow-sm cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="px-4 py-2.5 border-b border-blue-100/70 bg-white/90 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-bold text-slate-500">
                Thông báo đẩy trên thiết bị
              </span>
              <PushNotificationButton compact />
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100/80 p-1.5">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-sm font-semibold text-slate-500">
                  Biển êm gió lặng — chưa có Tin Bão mới.
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleClickNotification(n)}
                    className={`w-full text-left px-3.5 py-3 rounded-2xl hover:bg-blue-50/70 active:bg-blue-50 transition cursor-pointer ${
                      !n.isRead ? "bg-sky-50/70" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {n.title}
                      </span>
                      {!n.isRead && (
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-100 shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                      {n.message}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10.5px] font-medium text-slate-400">
                      <span>{formatVnDateTime(n.createdAt)}</span>
                      {n.emailSent && (
                        <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 font-bold">
                          Đã gửi Email
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {accountModalTab !== null && (
        <AccountSettingsModal
          open
          initialTab={accountModalTab}
          user={liveUser}
          onClose={() => setAccountModalTab(null)}
          onProfileSaved={(updated) =>
            setLiveUser((prev) => ({
              ...prev,
              ...updated,
            }))
          }
        />
      )}

      {searchOpen && (
        <GlobalSearchModal
          open
          userRole={user.role}
          isMediaProduction={isMediaProduction}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {trashOpen && (
        <TrashBinDrawer
          open
          onClose={() => setTrashOpen(false)}
          userRole={liveUser.role}
          toneMode={liveUser.preferredTone}
        />
      )}

      {liveUser.role === "LEADER" && createProjectOpen && (
        <CreateProjectModal
          open
          onClose={() => setCreateProjectOpen(false)}
          onCreated={(created) => {
            setCreatedProjectsBuffer((prev) => [
              ...prev,
              {
                id: created.id,
                slug: created.slug,
                name: created.name,
                color: created.color,
                channelSummary: created.channelSummary ?? null,
                kpiNote: created.kpiNote ?? null,
                weeklySocialTarget: created.weeklySocialTarget ?? 0,
                weeklyAdsTarget: created.weeklyAdsTarget ?? 0,
                weeklyVideoTarget: created.weeklyVideoTarget ?? 0,
                weeklyImageTarget: created.weeklyImageTarget ?? 0,
                overviewJson: created.overviewJson ?? null,
              },
            ]);
          }}
        />
      )}

      {/* Mobile Bottom Navigation (Floating Clay Dock 5 cột kiểu Ảnh 2) */}
      <nav
        className="md:hidden fixed bottom-2.5 inset-x-2.5 z-30 clay-mobile-dock rounded-[24px] grid grid-cols-5 min-h-[60px] py-1.5 px-1.5 pb-safe print:hidden"
      >
        <Link
          href={user.role === "LEADER" ? "/leader" : "/my-work"}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
            user.role === "LEADER"
              ? pathname === "/leader"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500"
              : pathname === "/my-work"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500"
          }`}
        >
          {user.role === "LEADER" ? (
            <Compass className="w-4 h-4" />
          ) : (
            <CheckSquare className="w-4 h-4" />
          )}
          <span className="truncate max-w-full px-0.5">
            {user.role === "LEADER" ? "Boong tàu" : "Hải trình"}
          </span>
        </Link>

        {!isMediaProduction ? (
          <>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition cursor-pointer ${
                pathname.startsWith("/projects")
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-500"
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">
                Hải đồ ({liveProjects.length})
              </span>
            </button>

            <Link
              href="/media-orders"
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
                pathname === "/media-orders"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-500"
              }`}
            >
              <Camera className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">Order</span>
              {user.role === "LEADER" && livePendingExternalOrders > 0 && (
                <span className="absolute top-0.5 right-1.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black px-1.5 leading-tight shadow-xs">
                  {livePendingExternalOrders}
                </span>
              )}
            </Link>
          </>
        ) : (
          <Link
            href="/reports"
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
              pathname === "/reports"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500"
            }`}
          >
            <ScrollText className="w-4 h-4" />
            <span className="truncate max-w-full px-0.5">Báo cáo</span>
          </Link>
        )}

        <Link
          href="/chat"
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
            pathname === "/chat"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-500"
          }`}
        >
          <MessageCircle className="w-4 h-4" />
          <span className="truncate max-w-full px-0.5">Chat</span>
          {chatUnread > 0 && (
            <span className="absolute top-0.5 right-1.5 rounded-full bg-rose-500 text-white text-[9px] font-black px-1.5 leading-tight shadow-xs">
              {chatUnread}
            </span>
          )}
        </Link>

        <Link
          href="/outputs"
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
            pathname === "/outputs"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-500"
          }`}
        >
          <FolderCheck className="w-4 h-4" />
          <span className="truncate max-w-full px-0.5">
            {user.role === "LEADER" ? "Duyệt QC" : "Output"}
          </span>
          {livePendingReviews > 0 && (
            <span className="absolute top-0.5 right-1.5 rounded-full bg-rose-500 text-white text-[9px] font-black px-1.5 leading-tight shadow-xs">
              {livePendingReviews}
            </span>
          )}
        </Link>

        {isMediaProduction && (
          <Link
            href="/schedule"
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-2xl py-1 transition ${
              pathname === "/schedule"
                ? "bg-blue-600 text-white shadow-sm"
                : "text-slate-500"
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span className="truncate max-w-full px-0.5">Lịch</span>
          </Link>
        )}
      </nav>
    </div>
  );
}
