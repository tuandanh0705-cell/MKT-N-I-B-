"use client";

export const DESKTOP_NOTIFY_ENABLED_KEY = "meta_ecom_desktop_notify_v1";
export const DESKTOP_NOTIFY_SOUND_KEY = "meta_ecom_notify_sound_v1";
export const DESKTOP_WEBPUSH_ACTIVE_KEY = "meta_ecom_webpush_active_v1";
const LAST_PINGED_KEY = "meta_ecom_last_pinged_notif_v1";

export type ClientOs = "MAC" | "WINDOWS" | "IOS" | "ANDROID" | "OTHER";
export type ClientBrowser =
  | "SAFARI"
  | "CHROME"
  | "EDGE"
  | "COCCOC"
  | "FIREFOX"
  | "OTHER";

export interface ClientPlatformInfo {
  os: ClientOs;
  browser: ClientBrowser;
  osLabel: string;
  browserLabel: string;
  isStandalone: boolean;
  isSecureContext: boolean;
}

export function detectClientPlatform(): ClientPlatformInfo {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      os: "OTHER",
      browser: "OTHER",
      osLabel: "Thiết bị",
      browserLabel: "Trình duyệt",
      isStandalone: false,
      isSecureContext: true,
    };
  }

  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const isTouchMac =
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === "number" &&
    navigator.maxTouchPoints > 1;

  let os: ClientOs = "OTHER";
  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) {
    os = "IOS";
  } else if (/Android/i.test(ua)) {
    os = "ANDROID";
  } else if (/Mac|Macintosh/i.test(ua) || /Mac/i.test(platform)) {
    os = "MAC";
  } else if (/Win/i.test(ua) || /Win/i.test(platform)) {
    os = "WINDOWS";
  }

  let browser: ClientBrowser = "OTHER";
  if (/coc_coc_browser/i.test(ua)) {
    browser = "COCCOC";
  } else if (/Edg\//i.test(ua)) {
    browser = "EDGE";
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser = "FIREFOX";
  } else if (/Chrome|CriOS/i.test(ua)) {
    browser = "CHROME";
  } else if (/Safari/i.test(ua)) {
    browser = "SAFARI";
  }

  const osLabel =
    os === "MAC"
      ? "macOS (Mac)"
      : os === "WINDOWS"
        ? "Windows"
        : os === "IOS"
          ? "iPhone / iPad"
          : os === "ANDROID"
            ? "Android"
            : "Máy tính";

  const browserLabel =
    browser === "COCCOC"
      ? "Cốc Cốc"
      : browser === "EDGE"
        ? "Microsoft Edge"
        : browser === "CHROME"
          ? "Google Chrome"
          : browser === "SAFARI"
            ? "Safari"
            : browser === "FIREFOX"
              ? "Firefox"
              : "Trình duyệt";

  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  return {
    os,
    browser,
    osLabel,
    browserLabel,
    isStandalone,
    isSecureContext: Boolean(window.isSecureContext),
  };
}

export function isNotifySoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(DESKTOP_NOTIFY_SOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setNotifySoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DESKTOP_NOTIFY_SOUND_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

export function isDesktopNotifyOptedIn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DESKTOP_NOTIFY_ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setDesktopNotifyOptedIn(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DESKTOP_NOTIFY_ENABLED_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new Event("desktop-notify-settings-changed"));
  } catch {
    // ignore storage errors
  }
}

export function isWebPushMarkedActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DESKTOP_WEBPUSH_ACTIVE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setWebPushMarkedActive(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DESKTOP_WEBPUSH_ACTIVE_KEY, active ? "1" : "0");
    window.dispatchEvent(new Event("desktop-notify-settings-changed"));
  } catch {
    // ignore storage errors
  }
}

/**
 * Chống bắn trùng thông báo khi người dùng mở nhiều tab trình duyệt cùng lúc.
 * Trả về true nếu tab hiện tại là tab đầu tiên đánh dấu eventKey này.
 */
export function claimNotificationEventOnce(eventKey: string): boolean {
  if (typeof window === "undefined" || !eventKey) return true;
  try {
    const prev = window.localStorage.getItem(LAST_PINGED_KEY);
    if (prev === eventKey) return false;
    window.localStorage.setItem(LAST_PINGED_KEY, eventKey);
    return true;
  } catch {
    return true;
  }
}

/** Phát âm thanh chuông báo nhẹ (2 nốt thanh) bằng Web Audio API — chạy mượt trên cả Mac và Windows. */
export function playNotificationChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 880, start: 0, dur: 0.14 },
      { freq: 1174.66, start: 0.1, dur: 0.22 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.065, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Trình duyệt chưa cho phát âm thanh trước khi người dùng tương tác
  }
}

/** Hiển thị thông báo hệ điều hành trực tiếp qua Notification API (Windows / macOS / Linux). */
export function showDesktopBrowserNotification(params: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): boolean {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  try {
    const notif = new Notification(params.title, {
      body: params.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: params.tag,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus error
      }
      if (params.url) {
        window.location.assign(params.url);
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

/** Cập nhật số thông báo chưa đọc trên thanh tiêu đề tab & chấm đỏ trên Dock (Mac) / Taskbar (Windows). */
export function syncBrowserTitleAndAppBadge(
  totalUnread: number,
  baseTitle: string
): void {
  if (typeof document === "undefined") return;
  const count = Math.max(0, Math.floor(totalUnread));
  document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle;

  if (typeof navigator !== "undefined") {
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (count > 0 && typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(count).catch(() => {});
    } else if (count === 0 && typeof nav.clearAppBadge === "function") {
      void nav.clearAppBadge().catch(() => {});
    }
  }
}
