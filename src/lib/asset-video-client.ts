"use client";

import {
  CHAT_UPLOAD_CHUNK_BYTES,
  MAX_CHAT_VIDEO_BYTES,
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
 * - Hỗ trợ MP4, WebM, MOV, M4V, OGV tối đa 25MB/video.
 * - Video <= 2MB tải trực tiếp 1 request; > 2MB tự động chia mảnh 2MB/request (an toàn tuyệt đối trên Vercel).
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
  if (file.size <= 0 || file.size > MAX_CHAT_VIDEO_BYTES) {
    throw new Error(
      `Video "${file.name}" vượt quá giới hạn tối đa ${Math.round(
        MAX_CHAT_VIDEO_BYTES / (1024 * 1024)
      )}MB.`
    );
  }

  const meta = await readVideoFileMeta(file);
  options?.onProgress?.(5);

  // Video <= 2MB: gửi thẳng 1 request multipart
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
