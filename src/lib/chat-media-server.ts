import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ChatAttachmentKind } from "@/generated/prisma/client";
import type { ChatMessageAttachmentItem } from "@/types/crm";
import { buildChatAttachmentPath } from "@/lib/chat-media";
import { safeDeleteBlobUrls } from "@/lib/blob-storage";

export interface RawChatAttachmentMeta {
  id: string;
  kind: ChatAttachmentKind;
  mimeType: string;
  fileName: string | null;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  sortOrder: number;
}

export const CHAT_ATTACHMENT_META_SELECT = {
  id: true,
  kind: true,
  mimeType: true,
  fileName: true,
  sizeBytes: true,
  width: true,
  height: true,
  durationSec: true,
  sortOrder: true,
} as const;

export function generateChatAttachmentId(): string {
  return `att_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

export function serializeChatAttachment(
  att: RawChatAttachmentMeta
): ChatMessageAttachmentItem {
  return {
    id: att.id,
    kind: att.kind,
    url: buildChatAttachmentPath(att.id),
    mimeType: att.mimeType,
    fileName: att.fileName,
    sizeBytes: att.sizeBytes,
    width: att.width,
    height: att.height,
    durationSec: att.durationSec,
    sortOrder: att.sortOrder,
  };
}

/**
 * Kiểm tra chữ ký byte đầu (magic bytes):
 * - IMAGE / VIDEO: khớp đúng định dạng nhị phân chuẩn.
 * - FILE: cho phép mọi tệp tài liệu/nén/âm thanh/thiết kế hợp lệ, nhưng chặn tệp giả mạo HTML/SVG/script và thực thi PE/ELF.
 */
export function hasValidMediaMagicBytes(
  kind: ChatAttachmentKind,
  mimeType: string,
  bytes: Uint8Array
): boolean {
  if (bytes.byteLength === 0) return false;

  if (kind === "FILE") {
    // Chặn file thực thi Windows PE ("MZ") hoặc Linux ELF (7F 45 4C 46)
    if (
      bytes.byteLength >= 4 &&
      bytes[0] === 0x7f &&
      bytes[1] === 0x45 &&
      bytes[2] === 0x4c &&
      bytes[3] === 0x46
    ) {
      return false;
    }
    if (
      bytes.byteLength >= 64 &&
      bytes[0] === 0x4d &&
      bytes[1] === 0x5a &&
      mimeType === "application/octet-stream"
    ) {
      // Kiểm tra chữ ký PE header để tránh chặn nhầm file văn bản bắt đầu bằng "MZ"
      const peOffset =
        bytes[60] | (bytes[61] << 8) | (bytes[62] << 16) | (bytes[63] << 24);
      if (
        peOffset > 0 &&
        peOffset + 4 <= bytes.byteLength &&
        bytes[peOffset] === 0x50 &&
        bytes[peOffset + 1] === 0x45 &&
        bytes[peOffset + 2] === 0x00 &&
        bytes[peOffset + 3] === 0x00
      ) {
        return false;
      }
    }

    // Nếu là PDF thì yêu cầu chữ ký %PDF-
    if (mimeType === "application/pdf") {
      return (
        bytes.byteLength >= 5 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46 &&
        bytes[4] === 0x2d
      );
    }

    // Chặn tài liệu giả mạo chứa thẻ HTML / SVG / Script mở đầu
    const headStr = Buffer.from(
      bytes.subarray(0, Math.min(256, bytes.byteLength))
    )
      .toString("utf8")
      .trimStart()
      .toLowerCase();
    if (
      headStr.startsWith("<!doctype html") ||
      headStr.startsWith("<html") ||
      headStr.startsWith("<script") ||
      headStr.startsWith("<svg")
    ) {
      return false;
    }
    return true;
  }

  if (bytes.byteLength < 8) return false;

  if (kind === "IMAGE") {
    // JPEG: FF D8 FF
    if (mimeType === "image/jpeg") {
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (mimeType === "image/png") {
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
      );
    }
    // GIF: GIF87a / GIF89a
    if (mimeType === "image/gif") {
      return (
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38
      );
    }
    // WebP: RIFF....WEBP
    if (mimeType === "image/webp") {
      return (
        bytes.byteLength >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    }
    return false;
  }

  // VIDEO
  // MP4 / MOV (ISO Base Media): thường có 'ftyp' ở offset 4..7 (hoặc 'moov'/'mdat'/'wide'/'free')
  if (mimeType === "video/mp4" || mimeType === "video/quicktime") {
    if (bytes.byteLength < 12) return false;
    const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    return (
      boxType === "ftyp" ||
      boxType === "moov" ||
      boxType === "mdat" ||
      boxType === "wide" ||
      boxType === "free" ||
      boxType === "skip"
    );
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (mimeType === "video/webm") {
    return (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    );
  }
  // Ogg: OggS
  if (mimeType === "video/ogg") {
    return (
      bytes[0] === 0x4f &&
      bytes[1] === 0x67 &&
      bytes[2] === 0x67 &&
      bytes[3] === 0x53
    );
  }
  return false;
}

export function sanitizeDownloadFilename(
  rawName: string | null | undefined,
  fallbackBase: string,
  mimeType: string
): string {
  const extFromMime: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "video/ogg": ".ogv",
    "application/pdf": ".pdf",
    "application/zip": ".zip",
    "text/plain": ".txt",
    "text/csv": ".csv",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/mp4": ".m4a",
  };
  const fallbackExt = extFromMime[mimeType] || "";
  const cleaned = (rawName || "")
    .replace(/[\r\n"\\/:*?<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!cleaned) return `${fallbackBase}${fallbackExt}`;
  if (cleaned.includes(".")) return cleaned;
  return `${cleaned}${fallbackExt}`;
}

export function parseHttpRangeHeader(
  rangeHeader: string | null,
  totalSize: number,
  maxWindowBytes: number
):
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "range"; start: number; end: number } {
  if (!rangeHeader) return { kind: "none" };
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) return { kind: "invalid" };

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return { kind: "invalid" };

  let start = 0;
  let end = totalSize - 1;

  if (!rawStart && rawEnd) {
    // Suffix range: bytes=-500
    const suffixLen = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
      return { kind: "invalid" };
    }
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    if (!Number.isFinite(start) || start < 0 || start >= totalSize) {
      return { kind: "invalid" };
    }
    if (rawEnd) {
      const requestedEnd = Number.parseInt(rawEnd, 10);
      if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
        return { kind: "invalid" };
      }
      end = Math.min(requestedEnd, totalSize - 1);
    } else {
      end = Math.min(start + maxWindowBytes - 1, totalSize - 1);
    }
  }

  // Giới hạn kích thước mỗi response 206 để luôn nhẹ và an toàn dưới 4.5MB trên Vercel
  if (end - start + 1 > maxWindowBytes) {
    end = Math.min(start + maxWindowBytes - 1, totalSize - 1);
  }

  return { kind: "range", start, end };
}

/**
 * Dọn các tệp đã tải lên nhưng người dùng hủy không gửi (cũ hơn 2 giờ) để tiết kiệm dung lượng DB.
 */
export async function cleanupOrphanChatAttachments(): Promise<void> {
  const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const stale = await prisma.chatMessageAttachment.findMany({
    where: {
      messageId: null,
      createdAt: { lt: cutoff },
    },
    select: { id: true, blobUrl: true },
    take: 100,
  });
  if (stale.length === 0) return;
  await prisma.chatMessageAttachment.deleteMany({
    where: { id: { in: stale.map((s) => s.id) } },
  });
  const candidateUrls = stale
    .map((s) => s.blobUrl)
    .filter((u): u is string => Boolean(u));
  if (candidateUrls.length > 0) {
    const stillUsed = await prisma.chatMessageAttachment.findMany({
      where: { blobUrl: { in: candidateUrls } },
      select: { blobUrl: true },
    });
    const usedSet = new Set(stillUsed.map((r) => r.blobUrl));
    await safeDeleteBlobUrls(candidateUrls.filter((u) => !usedSet.has(u)));
  }
}

/**
 * Nhân bản toàn bộ tệp ảnh/video đính kèm sang tin nhắn được chia sẻ (Forward)
 * để bản chuyển tiếp hoạt động độc lập kể cả khi tin gốc bị thu hồi.
 */
export async function cloneAttachmentsToMessage(
  sourceMessageId: string,
  targetRoomId: string,
  targetMessageId: string,
  uploaderId: string
): Promise<void> {
  const sourceAttachments = await prisma.chatMessageAttachment.findMany({
    where: { messageId: sourceMessageId },
    orderBy: { sortOrder: "asc" },
    include: {
      chunks: {
        orderBy: { chunkIndex: "asc" },
      },
    },
  });

  for (const src of sourceAttachments) {
    const newId = generateChatAttachmentId();
    await prisma.chatMessageAttachment.create({
      data: {
        id: newId,
        roomId: targetRoomId,
        messageId: targetMessageId,
        uploaderId,
        kind: src.kind,
        mimeType: src.mimeType,
        fileName: src.fileName,
        sizeBytes: src.sizeBytes,
        chunkCount: src.chunkCount,
        blobUrl: src.blobUrl,
        sortOrder: src.sortOrder,
        width: src.width,
        height: src.height,
        durationSec: src.durationSec,
        ...(src.chunks.length > 0
          ? {
              chunks: {
                create: src.chunks.map((c) => ({
                  chunkIndex: c.chunkIndex,
                  sizeBytes: c.sizeBytes,
                  data: c.data,
                })),
              },
            }
          : {}),
      },
    });
  }
}
