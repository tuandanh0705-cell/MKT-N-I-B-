"use client";

import {
  MAX_CHAT_FILE_BYTES,
  MAX_CHAT_VIDEO_BYTES,
} from "@/lib/chat-media";

export interface ClientBlobConfig {
  enabled: boolean;
  userId: string;
  access: "public" | "private";
  maxVideoBytes: number;
  maxFileBytes: number;
}

const DEFAULT_FALLBACK_CONFIG: ClientBlobConfig = {
  enabled: false,
  userId: "",
  access: "public",
  maxVideoBytes: MAX_CHAT_VIDEO_BYTES,
  maxFileBytes: MAX_CHAT_FILE_BYTES,
};

let cachedConfig: { fetchedAt: number; value: ClientBlobConfig } | null = null;
let inflightPromise: Promise<ClientBlobConfig> | null = null;
const CONFIG_TTL_MS = 5 * 60_000;

/**
 * Đọc cấu hình lưu trữ Vercel Blob từ server (cache 5 phút trên trình duyệt).
 * Nếu `enabled = true`, trình duyệt sẽ đẩy thẳng tệp dung lượng lớn lên Vercel Blob (multipart tới 2GB).
 * Nếu `enabled = false` (chạy local dev chưa gắn token), tự fallback lưu chia mảnh trong DB local.
 */
export async function getClientBlobConfig(): Promise<ClientBlobConfig> {
  const now = Date.now();
  if (cachedConfig && now - cachedConfig.fetchedAt < CONFIG_TTL_MS) {
    return cachedConfig.value;
  }
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch("/api/blob/upload", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return DEFAULT_FALLBACK_CONFIG;
      const data = (await res.json()) as Partial<ClientBlobConfig>;
      const value: ClientBlobConfig = {
        enabled: Boolean(data.enabled && data.userId),
        userId: typeof data.userId === "string" ? data.userId : "",
        access: data.access === "private" ? "private" : "public",
        maxVideoBytes:
          typeof data.maxVideoBytes === "number" && data.maxVideoBytes > 0
            ? data.maxVideoBytes
            : MAX_CHAT_VIDEO_BYTES,
        maxFileBytes:
          typeof data.maxFileBytes === "number" && data.maxFileBytes > 0
            ? data.maxFileBytes
            : MAX_CHAT_FILE_BYTES,
      };
      cachedConfig = { fetchedAt: Date.now(), value };
      return value;
    })
    .catch(() => DEFAULT_FALLBACK_CONFIG)
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function formatLimitLabel(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = bytes / (1024 * 1024 * 1024);
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)}GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))}MB`;
}

export function sanitizeBlobPathnameFileName(
  fileName: string,
  fallback = "media.mp4"
): string {
  const trimmed = (fileName || "").trim();
  const base = trimmed.split(/[\\/]/).pop() || fallback;
  const ascii = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (ascii || fallback).slice(0, 120);
}
