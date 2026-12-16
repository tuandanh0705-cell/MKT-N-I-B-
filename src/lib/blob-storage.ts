import { del, getDownloadUrl, head } from "@vercel/blob";

export type BlobAccessMode = "public" | "private";

export function isBlobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function getBlobAccessMode(): BlobAccessMode {
  return process.env.BLOB_ACCESS?.trim().toLowerCase() === "private"
    ? "private"
    : "public";
}

/**
 * Xác thực URL thực sự thuộc Vercel Blob Storage (chống SSRF / chèn link giả mạo).
 */
export function isValidVercelBlobUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith(".public.blob.vercel-storage.com") ||
      host.endsWith(".private.blob.vercel-storage.com") ||
      host.endsWith(".blob.vercel-storage.com")
    );
  } catch {
    return false;
  }
}

export function isPrivateVercelBlobUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.toLowerCase().endsWith(".private.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/**
 * Xác minh tệp thực sự tồn tại trên Vercel Blob Store của hệ thống (qua `head()`)
 * và nằm đúng thư mục prefix cho phép.
 */
export async function verifyStoredBlob(
  blobUrl: string,
  expectedPrefix: string
): Promise<{
  ok: true;
  url: string;
  size: number;
  contentType: string;
  pathname: string;
} | { ok: false; error: string }> {
  if (!isBlobStorageConfigured()) {
    return { ok: false, error: "Vercel Blob chưa được cấu hình trên máy chủ." };
  }
  if (!isValidVercelBlobUrl(blobUrl)) {
    return { ok: false, error: "Đường dẫn Vercel Blob không hợp lệ." };
  }

  try {
    const meta = await head(blobUrl);
    if (!meta.pathname.startsWith(expectedPrefix)) {
      return { ok: false, error: "Tệp không khớp thư mục lưu trữ hợp lệ." };
    }
    return {
      ok: true,
      url: meta.url,
      size: meta.size,
      contentType: meta.contentType,
      pathname: meta.pathname,
    };
  } catch {
    return {
      ok: false,
      error: "Không tìm thấy tệp vừa tải lên trên Vercel Blob Storage.",
    };
  }
}

/**
 * Tạo đường dẫn chuyển hướng tối ưu cho Public Blob (CDN stream thẳng với HTTP Range 206 native).
 */
export function buildPublicBlobRedirectUrl(
  blobUrl: string,
  forceDownload: boolean
): string {
  return forceDownload ? getDownloadUrl(blobUrl) : blobUrl;
}

/**
 * Xóa best-effort một hoặc nhiều URL trên Vercel Blob Storage (không làm lỗi luồng chính).
 */
export async function safeDeleteBlobUrls(
  urls: Array<string | null | undefined>
): Promise<void> {
  if (!isBlobStorageConfigured()) return;
  const valid = Array.from(
    new Set(
      urls
        .filter((u): u is string => typeof u === "string" && isValidVercelBlobUrl(u))
        .map((u) => u.trim())
    )
  );
  if (valid.length === 0) return;
  try {
    await del(valid);
  } catch (err) {
    console.warn("Best-effort Vercel Blob delete failed:", err);
  }
}
