/**
 * Client- & server-safe helpers for inline uploaded media URLs.
 *
 * Ảnh upload dạng Base64 (`data:image/...`) được tách riêng sang các cột `inline*` trong PostgreSQL
 * và thay thế bằng đường dẫn API ngắn có HTTP Cache-Control dài hạn (`immutable`).
 * Nhờ đó mọi câu truy vấn danh sách (Task, Comment, Chat, Sticker) không bao giờ kéo hàng MB
 * Base64 qua băng thông mạng Neon nữa.
 */

const ASSET_PATH_RE = /^\/api\/assets\/([a-zA-Z0-9_-]+)(?:\?.*)?$/i;
const UPLOADED_VIDEO_ASSET_PATH_RE =
  /^\/api\/assets\/video\/([a-zA-Z0-9_-]+)(?:\?.*)?$/i;
const GDRIVE_FILE_PATH_RE =
  /drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i;
const GDRIVE_ID_PARAM_RE =
  /drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#\s]*&)?id=([a-zA-Z0-9_-]+)/i;
const GDRIVE_PREVIEW_URL_RE =
  /drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)\/preview(?:\?[^#\s]*)?(?:#\S*)?$/i;
const PUBLIC_ASSET_PATH_RE =
  /^\/api\/intake\/public\/assets\/([a-zA-Z0-9_-]+)(?:\?.*)?$/i;
const COMMENT_ATTACHMENT_PATH_RE =
  /^\/api\/comments\/([a-zA-Z0-9_-]+)\/attachment(?:\?.*)?$/i;
const PUBLIC_COMMENT_ATTACHMENT_PATH_RE =
  /^\/api\/intake\/public\/comments\/([a-zA-Z0-9_-]+)\/attachment(?:\?.*)?$/i;
const CHAT_MESSAGE_ATTACHMENT_PATH_RE =
  /^\/api\/chat\/messages\/([a-zA-Z0-9_-]+)\/attachment(?:\?.*)?$/i;
const CHAT_STICKER_IMAGE_PATH_RE =
  /^\/api\/chat\/stickers\/([a-zA-Z0-9_-]+)\/image(?:\?.*)?$/i;

export function isDataImageUri(url: string | null | undefined): boolean {
  if (!url) return false;
  return /^data:image\//i.test(url.trim());
}

export function isAssetImagePath(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return ASSET_PATH_RE.test(trimmed) || PUBLIC_ASSET_PATH_RE.test(trimmed);
}

export function isUploadedVideoAssetPath(
  url: string | null | undefined
): boolean {
  if (!url) return false;
  return UPLOADED_VIDEO_ASSET_PATH_RE.test(url.trim());
}

export function extractUploadedVideoAssetId(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const m = url.trim().match(UPLOADED_VIDEO_ASSET_PATH_RE);
  return m?.[1] ?? null;
}

export function extractGoogleDriveFileId(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const m1 = trimmed.match(GDRIVE_FILE_PATH_RE);
  if (m1?.[1]) return m1[1];
  const m2 = trimmed.match(GDRIVE_ID_PARAM_RE);
  if (m2?.[1]) return m2[1];
  return null;
}

export function buildGoogleDrivePreviewEmbedUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

export function buildGoogleDriveViewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

export function buildGoogleDriveThumbnailUrl(
  fileId: string,
  width = 1000
): string {
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w${width}`;
}

export function isGoogleDriveVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (GDRIVE_PREVIEW_URL_RE.test(trimmed)) return true;
  if (
    extractGoogleDriveFileId(trimmed) &&
    /#(?:video|media=video)\b/i.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function markGoogleDriveVideoUrl(rawUrl: string): string {
  const fileId = extractGoogleDriveFileId(rawUrl);
  if (!fileId) return rawUrl.trim();
  return buildGoogleDrivePreviewEmbedUrl(fileId);
}

export function extractGoogleDriveFileIdsFromText(text: string): string[] {
  if (!text || !text.includes("drive.google.com")) return [];
  const matches = text.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  const ids: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;!?]+$/, "");
    const id = extractGoogleDriveFileId(cleaned);
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

export function isVideoMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (isUploadedVideoAssetPath(trimmed)) return true;
  if (isGoogleDriveVideoUrl(trimmed)) return true;
  if (/^data:video\//i.test(trimmed)) return true;
  if (/\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i.test(trimmed)) return true;
  return false;
}

export function extractAssetIdFromPath(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const m1 = trimmed.match(ASSET_PATH_RE);
  if (m1?.[1]) return m1[1];
  const m2 = trimmed.match(PUBLIC_ASSET_PATH_RE);
  if (m2?.[1]) return m2[1];
  return null;
}

export function isCommentAttachmentPath(
  url: string | null | undefined
): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    COMMENT_ATTACHMENT_PATH_RE.test(trimmed) ||
    PUBLIC_COMMENT_ATTACHMENT_PATH_RE.test(trimmed)
  );
}

export function isChatMessageAttachmentPath(
  url: string | null | undefined
): boolean {
  if (!url) return false;
  return CHAT_MESSAGE_ATTACHMENT_PATH_RE.test(url.trim());
}

export function isCustomStickerImagePath(
  url: string | null | undefined
): boolean {
  if (!url) return false;
  return CHAT_STICKER_IMAGE_PATH_RE.test(url.trim());
}

export function isUploadedInlineImagePath(
  url: string | null | undefined
): boolean {
  if (!url) return false;
  return (
    isAssetImagePath(url) ||
    isCommentAttachmentPath(url) ||
    isChatMessageAttachmentPath(url) ||
    isCustomStickerImagePath(url)
  );
}

export function isInlineUploadedMedia(url: string | null | undefined): boolean {
  return isDataImageUri(url) || isUploadedInlineImagePath(url);
}

export function buildAssetImagePath(assetId: string): string {
  return `/api/assets/${assetId}`;
}

export function buildUploadedVideoAssetPath(videoId: string): string {
  return `/api/assets/video/${videoId}`;
}

export function buildUploadedVideoAssetDownloadPath(videoId: string): string {
  return `/api/assets/video/${videoId}?download=1`;
}

export function buildPublicAssetImagePath(
  assetId: string,
  orderCode: string
): string {
  return `/api/intake/public/assets/${assetId}?code=${encodeURIComponent(orderCode)}`;
}

export function buildCommentAttachmentPath(
  commentId: string,
  publicOrderCode?: string | null
): string {
  if (publicOrderCode) {
    return `/api/intake/public/comments/${commentId}/attachment?code=${encodeURIComponent(publicOrderCode)}`;
  }
  return `/api/comments/${commentId}/attachment`;
}

export function buildChatMessageAttachmentPath(messageId: string): string {
  return `/api/chat/messages/${messageId}/attachment`;
}

export function buildChatStickerImagePath(stickerId: string): string {
  return `/api/chat/stickers/${stickerId}/image`;
}
