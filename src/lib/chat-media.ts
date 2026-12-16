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
export const MAX_CHAT_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB (giới hạn an toàn khi lưu trực tiếp trong DB local/fallback)
export const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB (fallback DB)
export const MAX_BLOB_VIDEO_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB / video khi bật Vercel Blob Storage
export const MAX_BLOB_FILE_BYTES = 500 * 1024 * 1024; // 500 MB / tệp bất kỳ khi bật Vercel Blob Storage
export const CHAT_UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB / request (an toàn dưới giới hạn 4.5MB của Vercel)
export const MAX_CHAT_CHUNK_BYTES = 3 * 1024 * 1024; // 3 MB hard ceiling cho 1 request đơn
export const MAX_CHAT_RANGE_WINDOW_BYTES = 2 * 1024 * 1024; // 2 MB / Range slice cho streaming video/audio mượt trên Vercel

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

/**
 * Chặn các tệp thực thi & mã kịch bản web nguy hiểm để tránh XSS / malware nội bộ.
 */
export const BLOCKED_CHAT_FILE_EXTENSIONS = new Set([
  "exe",
  "msi",
  "bat",
  "cmd",
  "com",
  "scr",
  "pif",
  "vbs",
  "vbe",
  "js",
  "mjs",
  "cjs",
  "jse",
  "wsf",
  "wsh",
  "ps1",
  "psm1",
  "hta",
  "jar",
  "sh",
  "bash",
  "zsh",
  "dll",
  "sys",
  "reg",
  "cpl",
  "inf",
  "lnk",
  "html",
  "htm",
  "xhtml",
  "svg",
  "svgz",
  "swf",
  "php",
  "asp",
  "aspx",
  "jsp",
]);

const BLOCKED_CHAT_MIMES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/x-msdownload",
  "application/x-msdos-program",
  "application/x-dosexec",
  "application/x-sh",
  "application/x-bat",
]);

const IMAGE_VIDEO_EXT_TO_MIME: Record<
  string,
  { kind: "IMAGE" | "VIDEO"; mime: string }
> = {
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
};

const FILE_EXT_TO_MIME: Record<string, string> = {
  // Tài liệu & Văn phòng
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  pages: "application/vnd.apple.pages",
  numbers: "application/vnd.apple.numbers",
  key: "application/vnd.apple.keynote",
  // Nén & Đóng gói
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
  // Âm thanh
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  opus: "audio/opus",
  // Thiết kế, Dựng phim & Font
  psd: "image/vnd.adobe.photoshop",
  ai: "application/postscript",
  eps: "application/postscript",
  fig: "application/octet-stream",
  sketch: "application/octet-stream",
  xd: "application/octet-stream",
  prproj: "application/octet-stream",
  aep: "application/octet-stream",
  srt: "text/plain",
  vtt: "text/vtt",
  heic: "image/heic",
  heif: "image/heif",
  tif: "image/tiff",
  tiff: "image/tiff",
  bmp: "image/bmp",
  ico: "image/x-icon",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  // Dữ liệu
  json: "application/json",
  xml: "application/xml",
  yaml: "text/yaml",
  yml: "text/yaml",
  ics: "text/calendar",
  vcf: "text/vcard",
  // Video định dạng khác gửi dạng tệp tải về
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
  wmv: "video/x-ms-wmv",
  flv: "video/x-flv",
};

export function extractFileExtension(fileName: string | null | undefined): string {
  if (!fileName) return "";
  const base = fileName.trim().split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function buildChatAttachmentPath(attachmentId: string): string {
  return `/api/chat/attachments/${attachmentId}`;
}

export function buildChatAttachmentDownloadPath(attachmentId: string): string {
  return `/api/chat/attachments/${attachmentId}?download=1`;
}

export function getMaxBytesForAttachmentKind(kind: ChatAttachmentKindType): number {
  if (kind === "IMAGE") return MAX_CHAT_IMAGE_BYTES;
  if (kind === "VIDEO") return MAX_CHAT_VIDEO_BYTES;
  return MAX_CHAT_FILE_BYTES;
}

export function resolveChatMediaType(
  rawMime: string | null | undefined,
  fileName: string | null | undefined
): { kind: ChatAttachmentKindType; mimeType: string } | null {
  const mime = (rawMime || "").trim().toLowerCase().split(";")[0];
  const ext = extractFileExtension(fileName);

  // 1) Chặn tuyệt đối các phần mở rộng hoặc MIME thực thi / HTML / SVG
  if (ext && BLOCKED_CHAT_FILE_EXTENSIONS.has(ext)) {
    return null;
  }
  if (mime && BLOCKED_CHAT_MIMES.has(mime)) {
    return null;
  }

  // 2) Nhận diện ảnh hiển thị trực tiếp (JPG, PNG, WebP, GIF)
  if (mime === "image/jpg") {
    return { kind: "IMAGE", mimeType: "image/jpeg" };
  }
  if (ALLOWED_CHAT_IMAGE_MIMES.has(mime)) {
    return { kind: "IMAGE", mimeType: mime };
  }

  // 3) Nhận diện video phát trực tiếp trên trình duyệt (MP4, WebM, MOV, M4V, OGV)
  if (ALLOWED_CHAT_VIDEO_MIMES.has(mime) && ext !== "ogg") {
    return {
      kind: "VIDEO",
      mimeType: mime === "video/x-m4v" ? "video/mp4" : mime,
    };
  }

  if (ext && IMAGE_VIDEO_EXT_TO_MIME[ext]) {
    const mapped = IMAGE_VIDEO_EXT_TO_MIME[ext];
    return { kind: mapped.kind, mimeType: mapped.mime };
  }

  // 4) Các định dạng tệp tài liệu, nén, âm thanh, thiết kế, dữ liệu khác -> kind: "FILE"
  if (ext && FILE_EXT_TO_MIME[ext]) {
    return { kind: "FILE", mimeType: FILE_EXT_TO_MIME[ext] };
  }

  // Hỗ trợ thêm mọi tệp có đuôi hợp lệ khác (không nằm trong danh sách chặn)
  if (ext && /^[a-z0-9]{1,10}$/i.test(ext)) {
    const safeMime =
      mime && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(mime)
        ? mime
        : "application/octet-stream";
    return { kind: "FILE", mimeType: safeMime };
  }

  // Không có đuôi file nhưng có MIME an toàn rõ ràng (VD: application/pdf, text/plain, audio/mpeg)
  if (
    mime &&
    (mime === "application/pdf" ||
      mime.startsWith("audio/") ||
      mime === "text/plain" ||
      mime === "text/csv" ||
      mime === "application/zip" ||
      mime === "application/json")
  ) {
    return { kind: "FILE", mimeType: mime };
  }

  return null;
}

export interface FileVisualBadge {
  extLabel: string;
  tone: "rose" | "blue" | "emerald" | "orange" | "amber" | "violet" | "slate";
  isPdf: boolean;
  isAudio: boolean;
}

export function getFileVisualBadge(
  fileName: string | null | undefined,
  mimeType: string | null | undefined
): FileVisualBadge {
  const ext = extractFileExtension(fileName);
  const mime = (mimeType || "").toLowerCase();
  const isPdf = ext === "pdf" || mime === "application/pdf";
  const isAudio =
    mime.startsWith("audio/") ||
    ["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus"].includes(ext);

  if (isPdf) {
    return { extLabel: "PDF", tone: "rose", isPdf: true, isAudio: false };
  }
  if (["doc", "docx", "odt", "rtf", "pages"].includes(ext)) {
    return {
      extLabel: (ext || "DOC").toUpperCase(),
      tone: "blue",
      isPdf: false,
      isAudio: false,
    };
  }
  if (["xls", "xlsx", "csv", "ods", "numbers"].includes(ext)) {
    return {
      extLabel: (ext || "XLS").toUpperCase(),
      tone: "emerald",
      isPdf: false,
      isAudio: false,
    };
  }
  if (["ppt", "pptx", "odp", "key"].includes(ext)) {
    return {
      extLabel: (ext || "PPT").toUpperCase(),
      tone: "orange",
      isPdf: false,
      isAudio: false,
    };
  }
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) {
    return {
      extLabel: (ext || "ZIP").toUpperCase(),
      tone: "amber",
      isPdf: false,
      isAudio: false,
    };
  }
  if (isAudio || ["psd", "ai", "eps", "fig", "sketch", "xd", "aep", "prproj"].includes(ext)) {
    return {
      extLabel: (ext || "AUDIO").toUpperCase().slice(0, 5),
      tone: "violet",
      isPdf: false,
      isAudio,
    };
  }
  return {
    extLabel: (ext || "FILE").toUpperCase().slice(0, 5),
    tone: "slate",
    isPdf: false,
    isAudio: false,
  };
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
  attachments: ReadonlyArray<{
    kind: ChatAttachmentKindType;
    fileName?: string | null;
  }>
): string {
  if (!attachments || attachments.length === 0) return "";
  let images = 0;
  let videos = 0;
  let files = 0;
  let firstFileName: string | null = null;
  for (const a of attachments) {
    if (a.kind === "VIDEO") videos += 1;
    else if (a.kind === "FILE") {
      files += 1;
      if (!firstFileName && a.fileName) firstFileName = a.fileName;
    } else images += 1;
  }

  const typesCount = [images > 0, videos > 0, files > 0].filter(Boolean).length;
  if (typesCount > 1) {
    const parts: string[] = [];
    if (images > 0) parts.push(`🖼️ ${images} ảnh`);
    if (videos > 0) parts.push(`🎬 ${videos} video`);
    if (files > 0) parts.push(`📎 ${files} tệp`);
    return parts.join(" • ");
  }
  if (videos > 0) {
    return videos === 1 ? "🎬 Đã gửi 1 video" : `🎬 Đã gửi ${videos} video`;
  }
  if (files > 0) {
    return files === 1
      ? firstFileName
        ? `📎 ${firstFileName}`
        : "📎 Đã gửi 1 tệp"
      : `📎 Đã gửi ${files} tệp`;
  }
  return images === 1 ? "🖼️ Đã gửi 1 hình ảnh" : `🖼️ Đã gửi ${images} hình ảnh`;
}

export function getChatMessagePreviewText(
  msg:
    | Pick<ChatMessageItem, "content" | "attachmentUrl" | "attachments" | "isDeleted">
    | Pick<
        ChatMessageReplyPreview,
        "content" | "attachmentUrl" | "attachments" | "isDeleted"
      >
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
      let files = 0;
      for (const a of atts) {
        if (a.kind === "VIDEO") videos += 1;
        else if (a.kind === "FILE") files += 1;
        else images += 1;
      }
      const tags: string[] = [];
      if (images > 0) tags.push(images > 1 ? `${images} ảnh` : "Ảnh");
      if (videos > 0) tags.push(videos > 1 ? `${videos} video` : "Video");
      if (files > 0) tags.push(files > 1 ? `${files} tệp` : "Tệp");
      return `[${tags.join(", ")}] ${cleanText}`;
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
 * Chuẩn hóa toàn bộ ảnh, video và tệp tài liệu trong một tin nhắn
 * (cả kiểu mới `attachments[]` và ảnh đơn cũ lưu ở `attachmentUrl`).
 */
export function getNormalizedMessageMedia(
  msg: Pick<ChatMessageItem, "id" | "content" | "attachmentUrl" | "attachments">
): {
  images: ChatMessageAttachmentItem[];
  videos: ChatMessageAttachmentItem[];
  files: ChatMessageAttachmentItem[];
  externalLinkUrl: string | null;
} {
  const images: ChatMessageAttachmentItem[] = [];
  const videos: ChatMessageAttachmentItem[] = [];
  const files: ChatMessageAttachmentItem[] = [];

  if (msg.attachments && msg.attachments.length > 0) {
    for (const att of msg.attachments) {
      if (att.kind === "VIDEO") videos.push(att);
      else if (att.kind === "FILE") files.push(att);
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

  return { images, videos, files, externalLinkUrl };
}
