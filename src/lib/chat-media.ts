import type {
  ChatAttachmentKindType,
  ChatMessageAttachmentItem,
  ChatMessageItem,
  ChatMessageReplyPreview,
} from "@/types/crm";
import {
  getStickerNameFromContent,
  isImageOrStickerAttachment,
  isStickerMessage,
} from "@/lib/chat-stickers";

export const MAX_CHAT_ATTACHMENTS_PER_MESSAGE = 10;
export const MAX_CHAT_VIDEOS_PER_MESSAGE = 3;
export const MAX_CHAT_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_CHAT_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const CHAT_UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB / request (an toàn tuyệt đối dưới giới hạn 4.5MB của Vercel)
export const MAX_CHAT_CHUNK_BYTES = 3 * 1024 * 1024; // 3 MB hard ceiling cho 1 request đơn
export const MAX_CHAT_RANGE_WINDOW_BYTES = 2 * 1024 * 1024; // 2 MB / Range slice cho streaming video mượt trên Vercel

export const ALLOWED_CHAT_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const ALLOWED_CHAT_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
  "video/x-m4v",
]);

const EXT_TO_MIME: Record<string, { kind: ChatAttachmentKindType; mime: string }> = {
  jpg: { kind: "IMAGE", mime: "image/jpeg" },
  jpeg: { kind: "IMAGE", mime: "image/jpeg" },
  png: { kind: "IMAGE", mime: "image/png" },
  webp: { kind: "IMAGE", mime: "image/webp" },
  gif: { kind: "IMAGE", mime: "image/gif" },
  mp4: { kind: "VIDEO", mime: "video/mp4" },
  m4v: { kind: "VIDEO", mime: "video/mp4" },
  webm: { kind: "VIDEO", mime: "video/webm" },
  mov: { kind: "VIDEO", mime: "video/quicktime" },
  ogv: { kind: "VIDEO", mime: "video/ogg" },
  ogg: { kind: "VIDEO", mime: "video/ogg" },
};

export function buildChatAttachmentPath(attachmentId: string): string {
  return `/api/chat/attachments/${attachmentId}`;
}

export function buildChatAttachmentDownloadPath(attachmentId: string): string {
  return `/api/chat/attachments/${attachmentId}?download=1`;
}

export function resolveChatMediaType(
  rawMime: string | null | undefined,
  fileName: string | null | undefined
): { kind: ChatAttachmentKindType; mimeType: string } | null {
  const mime = (rawMime || "").trim().toLowerCase().split(";")[0];
  if (mime === "image/jpg") {
    return { kind: "IMAGE", mimeType: "image/jpeg" };
  }
  if (ALLOWED_CHAT_IMAGE_MIMES.has(mime)) {
    return { kind: "IMAGE", mimeType: mime };
  }
  if (ALLOWED_CHAT_VIDEO_MIMES.has(mime)) {
    return {
      kind: "VIDEO",
      mimeType: mime === "video/x-m4v" ? "video/mp4" : mime,
    };
  }
  if (fileName) {
    const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
    const mapped = EXT_TO_MIME[ext];
    if (mapped) {
      return { kind: mapped.kind, mimeType: mapped.mime };
    }
  }
  return null;
}

export function formatMediaFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoDuration(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.max(1, Math.round(sec));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function summarizeAttachmentsLabel(
  attachments: ReadonlyArray<{ kind: ChatAttachmentKindType }>
): string {
  if (!attachments || attachments.length === 0) return "";
  let images = 0;
  let videos = 0;
  for (const a of attachments) {
    if (a.kind === "VIDEO") videos += 1;
    else images += 1;
  }
  if (images > 0 && videos > 0) {
    return `🖼️ ${images} ảnh • 🎬 ${videos} video`;
  }
  if (videos > 0) {
    return videos === 1 ? "🎬 Đã gửi 1 video" : `🎬 Đã gửi ${videos} video`;
  }
  return images === 1 ? "🖼️ Đã gửi 1 hình ảnh" : `🖼️ Đã gửi ${images} hình ảnh`;
}

export function getChatMessagePreviewText(
  msg: Pick<ChatMessageItem, "content" | "attachmentUrl" | "attachments" | "isDeleted"> |
    Pick<ChatMessageReplyPreview, "content" | "attachmentUrl" | "attachments" | "isDeleted">
): string {
  if (msg.isDeleted) return "Tin nhắn đã được thu hồi";
  if (isStickerMessage(msg.content, msg.attachmentUrl)) {
    return `[Sticker] ${getStickerNameFromContent(msg.content)}`;
  }
  const cleanText = (msg.content || "").trim();
  const atts = msg.attachments ?? [];
  if (cleanText) {
    if (atts.length > 0) {
      let images = 0;
      let videos = 0;
      for (const a of atts) {
        if (a.kind === "VIDEO") videos += 1;
        else images += 1;
      }
      const prefix =
        images > 0 && videos > 0
          ? `[${images} ảnh, ${videos} video] `
          : videos > 0
            ? `[${videos > 1 ? `${videos} video` : "Video"}] `
            : `[${images > 1 ? `${images} ảnh` : "Ảnh"}] `;
      return `${prefix}${cleanText}`;
    }
    return cleanText;
  }
  if (atts.length > 0) {
    return summarizeAttachmentsLabel(atts);
  }
  if (msg.attachmentUrl) {
    return isImageOrStickerAttachment(msg.attachmentUrl)
      ? "🖼️ Đã gửi 1 hình ảnh"
      : "📎 Đã gửi 1 liên kết";
  }
  return "";
}

/**
 * Chuẩn hóa toàn bộ ảnh/video trong một tin nhắn (cả kiểu mới `attachments[]`
 * và ảnh đơn cũ lưu ở `attachmentUrl`) để hiển thị đồng nhất.
 */
export function getNormalizedMessageMedia(
  msg: Pick<ChatMessageItem, "id" | "content" | "attachmentUrl" | "attachments">
): {
  images: ChatMessageAttachmentItem[];
  videos: ChatMessageAttachmentItem[];
  externalLinkUrl: string | null;
} {
  const images: ChatMessageAttachmentItem[] = [];
  const videos: ChatMessageAttachmentItem[] = [];

  if (msg.attachments && msg.attachments.length > 0) {
    for (const att of msg.attachments) {
      if (att.kind === "VIDEO") videos.push(att);
      else images.push(att);
    }
  }

  let externalLinkUrl: string | null = null;
  if (msg.attachmentUrl && !isStickerMessage(msg.content, msg.attachmentUrl)) {
    if (isImageOrStickerAttachment(msg.attachmentUrl)) {
      if (images.length === 0) {
        images.push({
          id: `legacy-${msg.id}`,
          kind: "IMAGE",
          url: msg.attachmentUrl,
          mimeType: "image/jpeg",
          fileName: null,
          sizeBytes: 0,
          width: null,
          height: null,
          durationSec: null,
          sortOrder: 0,
        });
      }
    } else {
      externalLinkUrl = msg.attachmentUrl;
    }
  }

  return { images, videos, externalLinkUrl };
}
