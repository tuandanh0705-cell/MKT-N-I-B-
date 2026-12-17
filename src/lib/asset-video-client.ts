"use client";

import {
  formatLimitLabel,
  getClientBlobConfig,
  sanitizeBlobPathnameFileName,
} from "@/lib/blob-upload-client";
import {
  CHAT_UPLOAD_CHUNK_BYTES,
  resolveChatMediaType,
} from "@/lib/chat-media";

export interface UploadedDemoVideoResult {
  id: string;
  url: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

function readVideoFileMeta(
  file: File
): Promise<{
  width: number | null;
  height: number | null;
  durationSec: number | null;
}> {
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

/**
 * Tải Video Demo cho bài viết/task:
 * - Khi bật Vercel Blob Storage: trình duyệt đẩy thẳng Multipart Upload (tới 2GB/video, không đi qua giới hạn 4.5MB của Vercel Function).
 * - Khi chạy local chưa bật Blob: tự fallback tải trực tiếp (<=2MB) hoặc chia mảnh 2MB/chunk (<=25MB).
 */
export async function uploadDemoVideoFile(
  file: File,
  options?: {
    onProgress?: (percent: number) => void;
  }
): Promise<UploadedDemoVideoResult> {
  const resolved = resolveChatMediaType(file.type, file.name);
  if (!resolved || resolved.kind !== "VIDEO") {
    throw new Error(
      `Video "${file.name}" chưa được hỗ trợ (vui lòng dùng MP4, WebM hoặc MOV).`
    );
  }

  const blobCfg = await getClientBlobConfig();

  if (file.size <= 0 || file.size > blobCfg.maxVideoBytes) {
    const limitText = formatLimitLabel(blobCfg.maxVideoBytes);
    throw new Error(
      blobCfg.enabled
        ? `Video "${file.name}" vượt quá giới hạn tối đa ${limitText}. Bạn có thể dán link Google Drive ở nút "+ URL" để phát trực tiếp không giới hạn dung lượng.`
        : `Video "${file.name}" vượt quá ${limitText} (chế độ lưu DB tạm). Hãy bật Vercel Blob Storage (tới 2GB) hoặc dán link Google Drive ở nút "+ URL" để phát trực tiếp!`
    );
  }

  const meta = await readVideoFileMeta(file);
  options?.onProgress?.(4);

  // 1. Ưu tiên đẩy thẳng lên Vercel Blob Storage (không giới hạn 4.5MB, hỗ trợ multipart song song tới 2GB)
  if (blobCfg.enabled && blobCfg.userId) {
    const safeName = sanitizeBlobPathnameFileName(
      file.name || "video-demo.mp4",
      "video-demo.mp4"
    );
    const pathname = `demo-videos/${blobCfg.userId}/${safeName}`;
    const { upload } = await import("@vercel/blob/client");
    const blobResult = await upload(pathname, file, {
      access: blobCfg.access,
      handleUploadUrl: "/api/blob/upload",
      contentType: resolved.mimeType,
      multipart: file.size > 5 * 1024 * 1024,
      clientPayload: JSON.stringify({
        purpose: "DEMO_VIDEO",
        fileName: file.name || safeName,
        mimeType: resolved.mimeType,
      }),
      onUploadProgress: ({ percentage }) => {
        options?.onProgress?.(
          Math.min(96, Math.max(5, Math.round(percentage * 0.92 + 4)))
        );
      },
    });

    const regRes = await fetch("/api/assets/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "blob",
        blobUrl: blobResult.url,
        fileName: file.name || safeName,
        mimeType: resolved.mimeType,
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
      }),
    });
    const regData = await regRes.json().catch(() => ({}));
    if (!regRes.ok || !regData.video) {
      throw new Error(
        regData.error || `Không lưu được thông tin video "${file.name}".`
      );
    }
    options?.onProgress?.(100);
    return regData.video as UploadedDemoVideoResult;
  }

  // 2. Fallback DB local: Video <= 2MB gửi thẳng 1 request multipart
  if (file.size <= CHAT_UPLOAD_CHUNK_BYTES) {
    const formData = new FormData();
    formData.append("file", file, file.name || "video-demo.mp4");
    if (meta.width) formData.append("width", String(meta.width));
    if (meta.height) formData.append("height", String(meta.height));
    if (meta.durationSec) formData.append("durationSec", String(meta.durationSec));

    const res = await fetch("/api/assets/video", {
      method: "POST",
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.video) {
      throw new Error(data.error || `Không tải được video "${file.name}".`);
    }
    options?.onProgress?.(100);
    return data.video as UploadedDemoVideoResult;
  }

  // Video > 2MB: chia từng mảnh 2MB
  const chunkSize = CHAT_UPLOAD_CHUNK_BYTES;
  const chunkCount = Math.ceil(file.size / chunkSize);

  const initRes = await fetch("/api/assets/video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "init",
      fileName: file.name || "video-demo.mp4",
      mimeType: resolved.mimeType,
      sizeBytes: file.size,
      chunkCount,
      width: meta.width,
      height: meta.height,
      durationSec: meta.durationSec,
    }),
  });
  const initData = await initRes.json().catch(() => ({}));
  if (!initRes.ok || !initData.videoId) {
    throw new Error(
      initData.error || `Không khởi tạo được tải lên video "${file.name}".`
    );
  }

  const videoId: string = initData.videoId;
  let finalVideo: UploadedDemoVideoResult | null = null;

  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const slice = file.slice(start, end);

    const chunkRes = await fetch(
      `/api/assets/video/${videoId}/chunks?index=${i}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: slice,
      }
    );
    const chunkData = await chunkRes.json().catch(() => ({}));
    if (!chunkRes.ok) {
      throw new Error(
        chunkData.error ||
          `Lỗi khi tải phần ${i + 1}/${chunkCount} của video "${file.name}".`
      );
    }
    options?.onProgress?.(
      Math.min(99, Math.max(10, Math.round(((i + 1) / chunkCount) * 100)))
    );
    if (chunkData.video) {
      finalVideo = chunkData.video as UploadedDemoVideoResult;
    }
  }

  if (!finalVideo) {
    throw new Error(`Video "${file.name}" chưa hoàn tất lưu trữ.`);
  }
  options?.onProgress?.(100);
  return finalVideo;
}
