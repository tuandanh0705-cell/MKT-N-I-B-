"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Download,
  Laptop,
  Send,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useToast } from "@/components/toast-provider";
import {
  detectClientPlatform,
  isDesktopNotifyOptedIn,
  isNotifySoundEnabled,
  playNotificationChime,
  setDesktopNotifyOptedIn,
  setNotifySoundEnabled,
  setWebPushMarkedActive,
  showDesktopBrowserNotification,
  type ClientPlatformInfo,
} from "@/lib/desktop-notify";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type GuideTab = "MAC" | "WINDOWS" | "MOBILE";

const emptySubscribe = () => () => {};
const PUSH_STATUS_CACHE_TTL_MS = 5 * 60_000;
let cachedPushSubCount: { fetchedAt: number; count: number } | null = null;

function useHasNotificationApi(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && "Notification" in window,
    () => false
  );
}

function useCanUseWebPush(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () =>
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window,
    () => false
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationButton({ compact = false }: { compact?: boolean }) {
  const { showToast } = useToast();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const hasNotificationApi = useHasNotificationApi();
  const pushSupported = useCanUseWebPush();

  const [installedOverride, setInstalledOverride] = useState(false);
  const platformInfo = useMemo<ClientPlatformInfo | null>(() => {
    if (!isHydrated) return null;
    const base = detectClientPlatform();
    return installedOverride ? { ...base, isStandalone: true } : base;
  }, [isHydrated, installedOverride]);

  const [permissionOverride, setPermissionOverride] =
    useState<NotificationPermission | null>(null);
  const permission: NotificationPermission =
    permissionOverride ??
    (isHydrated && hasNotificationApi ? Notification.permission : "default");

  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [desktopDirectOverride, setDesktopDirectOverride] = useState<
    boolean | null
  >(null);
  const desktopDirectActive =
    desktopDirectOverride ??
    (isHydrated &&
      hasNotificationApi &&
      permission === "granted" &&
      isDesktopNotifyOptedIn());

  const [soundOverride, setSoundOverride] = useState<boolean | null>(null);
  const soundEnabled =
    soundOverride ?? (isHydrated ? isNotifySoundEnabled() : true);

  const [subCount, setSubCount] = useState(
    () => cachedPushSubCount?.count ?? 0
  );
  const [loading, setLoading] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [manualGuideTab, setManualGuideTab] = useState<GuideTab | null>(null);
  const guideTab: GuideTab =
    manualGuideTab ??
    (platformInfo?.os === "MAC"
      ? "MAC"
      : platformInfo?.os === "IOS" || platformInfo?.os === "ANDROID"
        ? "MOBILE"
        : "WINDOWS");
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (!isHydrated) return;

    if (pushSupported && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          const active = Boolean(sub);
          setPushSubscribed(active);
          setWebPushMarkedActive(active);
          if (active) {
            setDesktopNotifyOptedIn(true);
          }
        })
        .catch(() => {});
    }

    if (
      !cachedPushSubCount ||
      Date.now() - cachedPushSubCount.fetchedAt >= PUSH_STATUS_CACHE_TTL_MS
    ) {
      fetch("/api/push/subscribe")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && typeof data.subscribedCount === "number") {
            cachedPushSubCount = {
              fetchedAt: Date.now(),
              count: data.subscribedCount,
            };
            setSubCount(data.subscribedCount);
          }
        })
        .catch(() => {});
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setInstalledOverride(true);
      showToast("Đã cài Meta Ecom MKT Hub thành ứng dụng trên máy!");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [isHydrated, pushSupported, showToast]);

  const notificationsActive =
    pushSubscribed || (permission === "granted" && desktopDirectActive);
  const isBlocked = permission === "denied";

  async function enableNotifications() {
    const info = platformInfo ?? detectClientPlatform();
    if (!info.isSecureContext) {
      showToast(
        "Cần mở qua HTTPS (mktteam.vercel.app) hoặc localhost để bật thông báo.",
        "error"
      );
      setGuideOpen(true);
      return;
    }

    if (!hasNotificationApi) {
      setGuideOpen(true);
      return;
    }

    setLoading(true);
    try {
      const nextPerm = await Notification.requestPermission();
      setPermissionOverride(nextPerm);
      if (nextPerm !== "granted") {
        showToast(
          "Trình duyệt đang chặn thông báo — xem hướng dẫn bật cho máy của bạn.",
          "error"
        );
        setGuideOpen(true);
        return;
      }

      setDesktopNotifyOptedIn(true);
      setDesktopDirectOverride(true);

      // Thử đăng ký Web Push nền (nhận thông báo kể cả khi đóng tab trên Chrome/Edge/Safari Mac/iOS/Android)
      let webPushOk = false;
      if (pushSupported) {
        try {
          const keyRes = await fetch("/api/push/subscribe");
          const keyData = await keyRes.json();
          if (keyRes.ok && keyData.publicKey) {
            const reg = await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
            const applicationServerKey = urlBase64ToUint8Array(keyData.publicKey);
            const sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
            });
            const saveRes = await fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ subscription: sub.toJSON() }),
            });
            const saveData = await saveRes.json();
            if (saveRes.ok) {
              webPushOk = true;
              setPushSubscribed(true);
              setWebPushMarkedActive(true);
              const nextCount = saveData.subscribedCount || 1;
              cachedPushSubCount = { fetchedAt: Date.now(), count: nextCount };
              setSubCount(nextCount);
            }
          }
        } catch (pushErr) {
          // Một số trình duyệt (Cốc Cốc / Brave / mạng chặn FCM) không hỗ trợ Push nền
          // -> Tự động chuyển sang chế độ thông báo trực tiếp qua Notification API
          console.warn("Web Push fallback to direct desktop notification:", pushErr);
          setWebPushMarkedActive(false);
        }
      }

      if (soundEnabled) {
        playNotificationChime();
      }

      if (webPushOk) {
        showToast(
          "Đã bật thông báo đẩy (kể cả khi tắt tab) trên thiết bị này!"
        );
      } else {
        showDesktopBrowserNotification({
          title: "🔔 Đã bật Thông báo Máy tính!",
          body: "Meta Ecom MKT Hub sẽ tự động hiện thông báo & chuông nhẹ mỗi khi có tin nhắn hoặc bài mới.",
          url: "/",
          tag: `desktop-enabled-${Date.now()}`,
        });
        showToast(
          "Đã bật thông báo trực tiếp trên trình duyệt (hiện banner + chuông nhẹ khi mở web)!"
        );
      }
    } catch (err) {
      console.error("Notification setup failed:", err);
      showToast(
        "Không bật được thông báo. Hãy kiểm tra cài đặt trình duyệt / hệ điều hành.",
        "error"
      );
      setGuideOpen(true);
    } finally {
      setLoading(false);
    }
  }

  async function disableNotifications() {
    setLoading(true);
    try {
      if (pushSupported) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          const endpoint = sub?.endpoint;
          if (sub) await sub.unsubscribe();
          if (endpoint) {
            await fetch("/api/push/subscribe", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint }),
            });
          }
        } catch {
          // ignore SW cleanup errors
        }
      }
      setPushSubscribed(false);
      setDesktopDirectOverride(false);
      setWebPushMarkedActive(false);
      setDesktopNotifyOptedIn(false);
      setSubCount((c) => {
        const nextCount = Math.max(0, c - 1);
        cachedPushSubCount = { fetchedAt: Date.now(), count: nextCount };
        return nextCount;
      });
      showToast("Đã tắt thông báo trên thiết bị này.");
    } finally {
      setLoading(false);
    }
  }

  async function sendTestNotification() {
    setLoading(true);
    try {
      if (soundEnabled) {
        playNotificationChime();
      }

      if (pushSubscribed) {
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "TEST_PUSH" }),
        });
        const data = await res.json();
        if (res.ok && data.sent > 0) {
          showToast(
            `Đã gửi thông báo test tới ${data.sent} thiết bị! Nếu không thấy hiện góc màn hình, hãy kiểm tra mục Cài đặt thông báo của ${platformInfo?.osLabel || "máy tính"}.`
          );
          return;
        }
      }

      const fired = showDesktopBrowserNotification({
        title: "🔔 Test Thông Báo Máy Tính Thành Công!",
        body: "Meta Ecom MKT Hub đã kết nối thông báo trên thiết bị này. Bấm vào đây để quay lại làm việc.",
        url: window.location.pathname,
        tag: `desktop-test-${Date.now()}`,
      });
      if (fired) {
        showToast(
          `Đã bắn thông báo thử lên ${platformInfo?.osLabel || "máy tính"}! Nếu chưa thấy banner hiện ra, hãy kiểm tra Cài đặt thông báo hệ điều hành bên dưới.`
        );
      } else {
        showToast(
          "Hãy bấm 'Bật thông báo ngay' và chọn Cho phép (Allow) trước nhé.",
          "error"
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleInstallDesktopApp() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallPrompt(null);
      }
    } catch {
      // ignore cancelled prompt
    }
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundOverride(next);
    setNotifySoundEnabled(next);
    if (next) {
      playNotificationChime();
      showToast("Đã bật âm thanh chuông thông báo nhẹ.");
    } else {
      showToast("Đã tắt âm thanh chuông thông báo.");
    }
  }

  return (
    <>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          data-testid="notification-settings-btn"
          onClick={() => setGuideOpen(true)}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
            notificationsActive
              ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
              : isBlocked
                ? "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100"
                : "bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100"
          }`}
          title="Cài đặt thông báo cho Máy tính (Windows / Mac) & Điện thoại"
        >
          {notificationsActive ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : isBlocked ? (
            <BellOff className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <BellRing className="w-3.5 h-3.5 shrink-0" />
          )}
          {compact ? (
            <span className="hidden sm:inline">
              {notificationsActive
                ? "Thông báo: Bật"
                : isBlocked
                  ? "Bị chặn TB"
                  : "Bật thông báo"}
            </span>
          ) : (
            <span>
              {notificationsActive
                ? `Thông báo đã bật${subCount > 0 ? ` (${subCount} máy)` : ""}`
                : isBlocked
                  ? "Thông báo đang bị chặn"
                  : "Bật thông báo (PC / Mac / ĐT)"}
            </span>
          )}
        </button>
      </div>

      {guideOpen &&
        isHydrated &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
            <div
              className="fixed inset-0 clay-backdrop"
              onClick={() => setGuideOpen(false)}
            />
            <div
              data-testid="notification-setup-modal"
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-lg max-h-[88vh] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            >
            {/* Header */}
            <div className="px-5 py-3.5 clay-sidebar !rounded-none !border-0 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm min-w-0">
                <BellRing className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">
                  Thông báo Máy tính (Win / Mac) &amp; Điện thoại
                </span>
              </div>
              <button
                type="button"
                aria-label="Đóng cửa sổ cài đặt thông báo"
                onClick={() => setGuideOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 text-xs text-slate-700 overflow-y-auto">
              {/* Thẻ trạng thái thiết bị hiện tại */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    {platformInfo?.os === "IOS" ||
                    platformInfo?.os === "ANDROID" ? (
                      <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                    ) : (
                      <Laptop className="w-3.5 h-3.5 text-blue-600" />
                    )}
                    <span>
                      Thiết bị hiện tại:{" "}
                      {platformInfo
                        ? `${platformInfo.osLabel} • ${platformInfo.browserLabel}`
                        : "Đang nhận diện..."}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold border ${
                      notificationsActive
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : isBlocked
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {pushSubscribed
                      ? "Đã bật Push nền"
                      : notificationsActive
                        ? "Thông báo trực tiếp"
                        : isBlocked
                          ? "Đang bị chặn"
                          : "Chưa bật"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                  <span className="text-[11px] text-slate-600">
                    {pushSubscribed
                      ? "Nhận banner kể cả khi đóng tab • Tự cập nhật chấm đỏ Dock/Taskbar."
                      : notificationsActive
                        ? "Nhận banner + âm thanh trực tiếp khi mở web (phù hợp cả Cốc Cốc / Safari)."
                        : "Bấm Bật thông báo bên dưới để nhận báo bài duyệt, tin nhắn & nhắc hẹn."}
                  </span>

                  <button
                    type="button"
                    data-testid="toggle-notify-sound-btn"
                    onClick={handleToggleSound}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition shrink-0 ${
                      soundEnabled
                        ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        : "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                    }`}
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    {soundEnabled ? "Chuông: Bật" : "Chuông: Tắt"}
                  </button>
                </div>
              </div>

              {platformInfo && !platformInfo.isSecureContext && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 space-y-1">
                  <div className="font-bold">
                    ⚠️ Địa chỉ hiện tại chưa dùng HTTPS
                  </div>
                  <p>
                    Trình duyệt chỉ cho phép thông báo trên{" "}
                    <strong>https://mktteam.vercel.app</strong> hoặc{" "}
                    <strong>http://localhost:3000</strong> (không hỗ trợ qua IP mạng nội bộ{" "}
                    <code>192.168.x.x</code>).
                  </p>
                </div>
              )}

              {/* Các nút thao tác nhanh */}
              <div className="flex flex-wrap items-center gap-2">
                {!notificationsActive ? (
                  <button
                    type="button"
                    data-testid="enable-notifications-btn"
                    disabled={loading}
                    onClick={() => void enableNotifications()}
                    className="flex-1 min-w-[180px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2.5 font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Bell className="w-4 h-4" />
                    {loading ? "Đang kích hoạt..." : "Bật thông báo ngay"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="test-notification-btn"
                      disabled={loading}
                      onClick={() => void sendTestNotification()}
                      className="flex-1 min-w-[160px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3.5 py-2.5 font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Gửi thông báo test
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void disableNotifications()}
                      className="rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 px-3 py-2.5 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      Tắt máy này
                    </button>
                  </>
                )}

                {installPrompt && !platformInfo?.isStandalone && (
                  <button
                    type="button"
                    data-testid="install-pwa-btn"
                    onClick={() => void handleInstallDesktopApp()}
                    className="w-full rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-3.5 py-2 font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Cài Meta Ecom MKT Hub thành App trên{" "}
                    {platformInfo?.os === "MAC"
                      ? "Mac (Dock)"
                      : platformInfo?.os === "WINDOWS"
                        ? "Windows (Taskbar)"
                        : "thiết bị"}
                  </button>
                )}
              </div>

              {/* Tab hướng dẫn chi tiết theo Hệ điều hành */}
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200">
                  {(
                    [
                      ["MAC", "🍎 macOS (Mac)"],
                      ["WINDOWS", "🪟 Windows"],
                      ["MOBILE", "📱 Điện thoại"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-testid={`guide-tab-${id.toLowerCase()}`}
                      onClick={() => setManualGuideTab(id)}
                      className={`rounded-lg py-1.5 px-2 text-[11px] font-extrabold transition cursor-pointer ${
                        guideTab === id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {guideTab === "MAC" && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-slate-700 leading-relaxed min-h-[215px]">
                    <div className="font-extrabold text-slate-900">
                      🍎 Cài &amp; bật thông báo trên MacBook / iMac:
                    </div>
                    <p>
                      <strong>1. Bật trong phần mềm:</strong> Bấm{" "}
                      <em>&ldquo;Bật thông báo ngay&rdquo;</em> ở trên → chọn{" "}
                      <strong>Cho phép (Allow)</strong> (hỗ trợ Chrome, Safari macOS 13+, Microsoft Edge).
                    </p>
                    <p>
                      <strong>2. Bật quyền trên macOS (rất hay bị tắt sẵn):</strong>{" "}
                      Mở <strong>System Settings (Cài đặt hệ thống) → Notifications (Thông báo)</strong> → chọn trình duyệt bạn dùng (<strong>Chrome / Safari / Edge</strong>) → bật{" "}
                      <strong>Allow Notifications</strong> và chọn kiểu{" "}
                      <strong>Banners</strong> hoặc <strong>Alerts</strong>.
                    </p>
                    <p>
                      <strong>3. Tắt Tập trung (Focus):</strong> Đảm bảo góc trên bên phải thanh menu Mac không bật <em>Do Not Disturb (Không làm phiền)</em>.
                    </p>
                    <p>
                      <strong>4. Ghim thành App trên Dock như Zalo:</strong>{" "}
                      • <strong>Safari (macOS 14 Sonoma trở lên):</strong> menu thanh trên cùng chọn <strong>File (Tệp) → Add to Dock (Thêm vào Dock)</strong>.<br />
                      • <strong>Chrome / Edge:</strong> bấm nút <em>Cài thành App</em> ở trên hoặc biểu tượng cài đặt ở góc phải thanh địa chỉ.
                    </p>
                  </div>
                )}

                {guideTab === "WINDOWS" && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-2 text-slate-700 leading-relaxed min-h-[215px]">
                    <div className="font-extrabold text-amber-950">
                      🪟 Cài &amp; bật thông báo trên Windows 10 / 11:
                    </div>
                    <p>
                      <strong>1. Bật trong phần mềm:</strong> Bấm{" "}
                      <em>&ldquo;Bật thông báo ngay&rdquo;</em> ở trên → chọn{" "}
                      <strong>Cho phép (Allow)</strong>. Khuyên dùng{" "}
                      <strong>Chrome / Edge</strong> để nhận thông báo kể cả khi đóng tab (trên{" "}
                      <strong>Cốc Cốc</strong> vẫn nhận banner + chuông khi đang mở web).
                    </p>
                    <p>
                      <strong>2. Kiểm tra Windows Notifications:</strong> Nhấn{" "}
                      <code>Win + I</code> → <strong>System → Notifications</strong> → bật{" "}
                      <strong>On</strong>, tắt <strong>Do not disturb / Focus Assist</strong>, rồi bật thông báo cho{" "}
                      <strong>Chrome / Edge / Cốc Cốc</strong> ở danh sách bên dưới.
                    </p>
                    <p>
                      <strong>3. Ghim xuống Taskbar như Zalo PC:</strong> Bấm nút{" "}
                      <em>Cài thành App</em> (nếu hiện) hoặc trên Chrome/Edge vào{" "}
                      <strong>⋮ → Lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng</strong>.
                    </p>
                  </div>
                )}

                {guideTab === "MOBILE" && (
                  <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-2 text-slate-700 leading-relaxed min-h-[215px]">
                    <div className="font-extrabold text-sky-950">
                      📱 Nhận thông báo ngoài màn hình khóa trên Điện thoại:
                    </div>
                    <p>
                      • <strong>iPhone / iPad (iOS 16.4+ Safari):</strong> Bấm biểu tượng{" "}
                      <strong>Chia sẻ (⬆️)</strong> → chọn{" "}
                      <strong>Thêm vào Màn hình chính</strong> → Mở app từ icon vừa tạo ngoài màn hình chính rồi bấm{" "}
                      <em>Bật thông báo ngay</em>.
                    </p>
                    <p>
                      • <strong>Android (Chrome):</strong> Bấm{" "}
                      <em>Bật thông báo ngay</em> ở trên và chọn{" "}
                      <strong>Cài đặt ứng dụng / Thêm vào màn hình chính</strong>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
