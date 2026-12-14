import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ChatAttachmentKind } from "@/generated/prisma/client";
import type { ChatMessageAttachmentItem } from "@/types/crm";
import { buildChatAttachmentPath } from "@/lib/chat-media";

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
 * Kiểm tra nhanh chữ ký byte đầu (magic bytes) để chặn tệp HTML/script giả mạo ảnh hoặc video.
 */
export function hasValidMediaMagicBytes(
  kind: ChatAttachmentKind,
  mimeType: string,
  bytes: Uint8Array
): boolean {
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
  await prisma.chatMessageAttachment.deleteMany({
    where: {
      messageId: null,
      createdAt: { lt: cutoff },
    },
  });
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
        sortOrder: src.sortOrder,
        width: src.width,
        height: src.height,
        durationSec: src.durationSec,
        chunks: {
          create: src.chunks.map((c) => ({
            chunkIndex: c.chunkIndex,
            sizeBytes: c.sizeBytes,
            data: c.data,
          })),
        },
      },
    });
  }
}
