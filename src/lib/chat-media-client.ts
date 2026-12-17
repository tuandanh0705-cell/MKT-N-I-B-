"use client";

import {
  formatLimitLabel,
  getClientBlobConfig,
  sanitizeBlobPathnameFileName,
} from "@/lib/blob-upload-client";
import {
  CHAT_UPLOAD_CHUNK_BYTES,
  MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
  MAX_CHAT_IMAGE_BYTES,
  MAX_CHAT_VIDEOS_PER_MESSAGE,
  resolveChatMediaType,
} from "@/lib/chat-media";
import type { ChatMessageAttachmentItem } from "@/types/crm";

export interface PendingChatMedia {
  localId: string;
  kind: "IMAGE" | "VIDEO" | "FILE";
  file: File;
  mimeType: string;
  previewUrl: string;
  fileName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

function makeLocalId() {
  return `pm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readImageDimensions(
  file: File
): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = document.createElement("img");
    const done = (width: number | null, height: number | null) => {
      URL.revokeObjectURL(url);
      resolve({ width, height });
    };
    img.onerror = () => done(null, null);
    img.onload = () => done(img.naturalWidth || null, img.naturalHeight || null);
    img.src = url;
  });
}

function compressImageToFile(
  file: File
): Promise<{ file: File; mimeType: string; width: number | null; height: number | null }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = document.createElement("img");
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("File không phải ảnh hợp lệ."));
    };
    img.onload = () => {
      try {
        const maxDim = 1440;
        const naturalW = img.naturalWidth || img.width || 1;
        const naturalH = img.naturalHeight || img.height || 1;

        // Giữ nguyên PNG/WebP nhẹ đã đủ nhỏ (giữ độ nét & nền trong suốt)
        if (
          (file.type === "image/png" || file.type === "image/webp") &&
          file.size <= 1_200_000 &&
          naturalW <= maxDim &&
          naturalH <= maxDim
        ) {
          URL.revokeObjectURL(objectUrl);
          resolve({
            file,
            mimeType: file.type,
            width: naturalW,
            height: naturalH,
          });
          return;
        }

        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        const w = Math.max(1, Math.round(naturalW * scale));
        const h = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({
            file,
            mimeType: file.type || "image/jpeg",
            width: naturalW,
            height: naturalH,
          });
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const tryEncode = (quality: number) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                URL.revokeObjectURL(objectUrl);
                resolve({
                  file,
                  mimeType: file.type || "image/jpeg",
                  width: w,
                  height: h,
                });
                return;
              }
              // Nếu ảnh đã nhẹ hơn 1.8MB hoặc đã giảm chất lượng lần 2 -> chốt
              if (blob.size <= 1_800_000 || quality <= 0.65) {
                URL.revokeObjectURL(objectUrl);
                const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
                const outFile = new File([blob], `${baseName}.jpg`, {
                  type: "image/jpeg",
                });
                resolve({
                  file: outFile,
                  mimeType: "image/jpeg",
                  width: w,
                  height: h,
                });
              } else {
                tryEncode(0.65);
              }
            },
            "image/jpeg",
            quality
          );
        };
        tryEncode(0.82);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.src = objectUrl;
  });
}

function readVideoMetadata(
  file: File
): Promise<{ width: number | null; height: number | null; durationSec: number | null }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    let settled = false;

    const finish = (
      width: number | null,
      height: number | null,
      durationSec: number | null
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve({ width, height, durationSec });
    };

    const timer = setTimeout(() => finish(null, null, null), 2500);
    video.onloadedmetadata = () => {
      const dur =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 10) / 10
          : null;
      finish(video.videoWidth || null, video.videoHeight || null, dur);
    };
    video.onerror = () => finish(null, null, null);
    video.src = objectUrl;
  });
}

export async function preparePendingMediaFiles(
  rawFiles: File[],
  existing: PendingChatMedia[]
): Promise<{ added: PendingChatMedia[]; warnings: string[] }> {
  const warnings: string[] = [];
  const added: PendingChatMedia[] = [];
  const blobCfg = await getClientBlobConfig();

  let totalCount = existing.length;
  let videoCount = existing.filter((m) => m.kind === "VIDEO").length;

  for (const file of rawFiles) {
    if (totalCount >= MAX_CHAT_ATTACHMENTS_PER_MESSAGE) {
      warnings.push(
        `Tối đa ${MAX_CHAT_ATTACHMENTS_PER_MESSAGE} ảnh/video/tệp trong một tin nhắn.`
      );
      break;
    }

    const resolved = resolveChatMediaType(file.type, file.name);
    if (!resolved) {
      warnings.push(
        `Không thể gửi "${file.name}" (định dạng không hỗ trợ hoặc bị chặn bảo mật như .exe/.bat/.sh/.html/.svg).`
      );
      continue;
    }

    if (resolved.kind === "FILE") {
      if (file.size <= 0 || file.size > blobCfg.maxFileBytes) {
        const limitText = formatLimitLabel(blobCfg.maxFileBytes);
        warnings.push(
          blobCfg.enabled
            ? `Tệp "${file.name}" vượt giới hạn tối đa ${limitText}.`
            : `Tệp "${file.name}" vượt ${limitText} (chế độ DB tạm — bật Vercel Blob để gửi tới 500MB hoặc dán link Google Drive).`
        );
        continue;
      }
      added.push({
        localId: makeLocalId(),
        kind: "FILE",
        file,
        mimeType: resolved.mimeType,
        previewUrl: "",
        fileName: file.name || "tep-dinh-kem",
        sizeBytes: file.size,
        width: null,
        height: null,
        durationSec: null,
      });
      totalCount += 1;
      continue;
    }

    if (resolved.kind === "VIDEO") {
      if (videoCount >= MAX_CHAT_VIDEOS_PER_MESSAGE) {
        warnings.push(
          `Mỗi tin nhắn chỉ hỗ trợ tối đa ${MAX_CHAT_VIDEOS_PER_MESSAGE} video.`
        );
        continue;
      }
      if (file.size <= 0 || file.size > blobCfg.maxVideoBytes) {
        const limitText = formatLimitLabel(blobCfg.maxVideoBytes);
        warnings.push(
          blobCfg.enabled
            ? `Video "${file.name}" vượt giới hạn tối đa ${limitText}. Bạn có thể dán link Google Drive để phát trực tiếp trong Chat.`
            : `Video "${file.name}" vượt ${limitText} (chế độ DB tạm — bật Vercel Blob để gửi tới 2GB hoặc dán link Google Drive để phát trực tiếp!).`
        );
        continue;
      }

      const meta = await readVideoMetadata(file);
      const previewUrl = URL.createObjectURL(file);
      added.push({
        localId: makeLocalId(),
        kind: "VIDEO",
        file,
        mimeType: resolved.mimeType,
        previewUrl,
        fileName: file.name || "video.mp4",
        sizeBytes: file.size,
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
      });
      totalCount += 1;
      videoCount += 1;
      continue;
    }

    // IMAGE
    try {
      let preparedFile = file;
      let finalMime = resolved.mimeType;
      let width: number | null = null;
      let height: number | null = null;

      if (resolved.mimeType === "image/gif") {
        // Giữ nguyên GIF động nếu nhẹ hơn 3.5MB
        if (file.size > 3_500_000) {
          warnings.push(`Ảnh GIF "${file.name}" quá lớn (tối đa 3.5MB).`);
          continue;
        }
        const dims = await readImageDimensions(file);
        width = dims.width;
        height = dims.height;
      } else {
        const compressed = await compressImageToFile(file);
        preparedFile = compressed.file;
        finalMime = compressed.mimeType;
        width = compressed.width;
        height = compressed.height;
      }

      if (preparedFile.size > MAX_CHAT_IMAGE_BYTES) {
        warnings.push(`Ảnh "${file.name}" quá nặng sau khi nén.`);
        continue;
      }

      const previewUrl = URL.createObjectURL(preparedFile);
      added.push({
        localId: makeLocalId(),
        kind: "IMAGE",
        file: preparedFile,
        mimeType: finalMime,
        previewUrl,
        fileName: file.name || preparedFile.name || "image.jpg",
        sizeBytes: preparedFile.size,
        width,
        height,
        durationSec: null,
      });
      totalCount += 1;
    } catch {
      warnings.push(`Không đọc được ảnh "${file.name}".`);
    }
  }

  return { added, warnings };
}

export async function uploadChatMediaItem(
  roomId: string,
  item: PendingChatMedia,
  onProgress?: (fraction: number) => void
): Promise<ChatMessageAttachmentItem> {
  const blobCfg = await getClientBlobConfig();

  // Khi bật Vercel Blob: đẩy thẳng mọi video & tệp nặng lên Vercel Blob (multipart tới 2GB)
  if (
    blobCfg.enabled &&
    blobCfg.userId &&
    (item.kind === "VIDEO" ||
      item.kind === "FILE" ||
      item.file.size > CHAT_UPLOAD_CHUNK_BYTES)
  ) {
    const safeName = sanitizeBlobPathnameFileName(
      item.fileName || "tep-dinh-kem",
      "tep-dinh-kem"
    );
    const pathname = `chat-media/${roomId}/${blobCfg.userId}/${safeName}`;
    const { upload } = await import("@vercel/blob/client");
    const blobResult = await upload(pathname, item.file, {
      access: blobCfg.access,
      handleUploadUrl: "/api/blob/upload",
      contentType: item.mimeType || undefined,
      multipart: item.file.size > 5 * 1024 * 1024,
      clientPayload: JSON.stringify({
        purpose: "CHAT_ATTACHMENT",
        roomId,
        fileName: item.fileName || safeName,
        mimeType: item.mimeType,
      }),
      onUploadProgress: ({ percentage }) => {
        onProgress?.(Math.min(0.95, Math.max(0.05, percentage / 100)));
      },
    });

    const regRes = await fetch(`/api/chat/rooms/${roomId}/attachments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "blob",
        blobUrl: blobResult.url,
        fileName: item.fileName || safeName,
        mimeType: item.mimeType,
        width: item.width,
        height: item.height,
        durationSec: item.durationSec,
      }),
    });
    const regData = await regRes.json().catch(() => ({}));
    if (!regRes.ok || !regData.attachment) {
      throw new Error(
        regData.error || `Không lưu được thông tin tệp "${item.fileName}".`
      );
    }
    onProgress?.(1);
    return regData.attachment as ChatMessageAttachmentItem;
  }

  // Fallback DB: Tải trực tiếp 1 request cho ảnh & video nhỏ <= 2MB
  if (item.file.size <= CHAT_UPLOAD_CHUNK_BYTES) {
    const formData = new FormData();
    formData.append("file", item.file, item.fileName);
    if (item.width) formData.append("width", String(item.width));
    if (item.height) formData.append("height", String(item.height));
    if (item.durationSec) formData.append("durationSec", String(item.durationSec));

    const res = await fetch(`/api/chat/rooms/${roomId}/attachments`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.attachment) {
      throw new Error(data.error || `Không tải được tệp "${item.fileName}".`);
    }
    onProgress?.(1);
    return data.attachment as ChatMessageAttachmentItem;
  }

  // Video / tệp > 2MB: chia từng mảnh 2MB để vượt giới hạn body 4.5MB của Vercel
  const chunkSize = CHAT_UPLOAD_CHUNK_BYTES;
  const chunkCount = Math.ceil(item.file.size / chunkSize);

  const initRes = await fetch(`/api/chat/rooms/${roomId}/attachments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "init",
      fileName: item.fileName,
      mimeType: item.mimeType,
      sizeBytes: item.file.size,
      chunkCount,
      width: item.width,
      height: item.height,
      durationSec: item.durationSec,
    }),
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || !initData.attachmentId) {
    throw new Error(
      initData.error || `Không khởi tạo được tải lên "${item.fileName}".`
    );
  }

  const attachmentId: string = initData.attachmentId;
  let finalAttachment: ChatMessageAttachmentItem | null = null;

  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, item.file.size);
    const slice = item.file.slice(start, end);

    const chunkRes = await fetch(
      `/api/chat/attachments/${attachmentId}/chunks?index=${i}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: slice,
      }
    );
    const chunkData = await chunkRes.json().catch(() => ({}));
    if (!chunkRes.ok) {
      throw new Error(
        chunkData.error || `Lỗi khi tải phần ${i + 1}/${chunkCount} của "${item.fileName}".`
      );
    }
    onProgress?.((i + 1) / chunkCount);
    if (chunkData.attachment) {
      finalAttachment = chunkData.attachment as ChatMessageAttachmentItem;
    }
  }

  if (!finalAttachment) {
    throw new Error(`Tệp "${item.fileName}" chưa hoàn tất lưu trữ.`);
  }
  return finalAttachment;
}
