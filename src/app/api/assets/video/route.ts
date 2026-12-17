import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  CHAT_UPLOAD_CHUNK_BYTES,
  MAX_BLOB_VIDEO_BYTES,
  MAX_CHAT_CHUNK_BYTES,
  MAX_CHAT_VIDEO_BYTES,
  resolveChatMediaType,
} from "@/lib/chat-media";
import {
  safeDeleteBlobUrls,
  verifyStoredBlob,
} from "@/lib/blob-storage";
import { cleanupUnreferencedBlobUrls } from "@/lib/workflow-server";
import { hasValidMediaMagicBytes } from "@/lib/chat-media-server";
import { buildUploadedVideoAssetPath } from "@/lib/inline-media";

function generateVideoAssetId(): string {
  return `vid_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

function parseOptionalInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(10_000, Math.round(n));
}

function parseOptionalDuration(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(36_000, Math.round(n * 10) / 10);
}

async function cleanupOrphanVideoAssets() {
  const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const stale = await prisma.uploadedVideoAsset.findMany({
    where: {
      assetLinkId: null,
      createdAt: { lt: cutoff },
    },
    select: { id: true, blobUrl: true },
    take: 100,
  });
  if (stale.length === 0) return;
  const deleted = await prisma.uploadedVideoAsset.deleteMany({
    where: {
      id: { in: stale.map((s) => s.id) },
      assetLinkId: null,
    },
  });
  if (deleted.count > 0) {
    await cleanupUnreferencedBlobUrls(stale.map((s) => s.blobUrl));
  }
}

/**
 * Tải Video Demo cho bài viết / nhiệm vụ:
 * - `multipart/form-data`: tải trực tiếp 1 request cho video <= 3MB.
 * - `application/json` (`{ mode: "init", ... }`): khởi tạo phiên chia mảnh 2MB/chunk cho video tới 25MB.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();

  try {
    if (contentType.includes("application/json")) {
      const body = await request.json();

      // Chế độ Blob: Đăng ký video đã tải trực tiếp từ trình duyệt lên Vercel Blob Storage (tới 2GB)
      if (body.mode === "blob") {
        const rawBlobUrl =
          typeof body.blobUrl === "string" ? body.blobUrl.trim() : "";
        const verified = await verifyStoredBlob(
          rawBlobUrl,
          `demo-videos/${user.id}/`
        );
        if (!verified.ok) {
          return NextResponse.json({ error: verified.error }, { status: 400 });
        }

        const fileName =
          typeof body.fileName === "string" && body.fileName.trim()
            ? body.fileName.trim().slice(0, 180)
            : verified.pathname.split("/").pop() || "video-demo.mp4";
        const resolved = resolveChatMediaType(
          verified.contentType ||
            (typeof body.mimeType === "string" ? body.mimeType : null),
          fileName
        );
        if (!resolved || resolved.kind !== "VIDEO") {
          await safeDeleteBlobUrls([verified.url]);
          return NextResponse.json(
            {
              error:
                "Định dạng video chưa hỗ trợ (vui lòng dùng MP4, WebM, MOV hoặc M4V).",
            },
            { status: 400 }
          );
        }
        if (verified.size <= 0 || verified.size > MAX_BLOB_VIDEO_BYTES) {
          await safeDeleteBlobUrls([verified.url]);
          return NextResponse.json(
            { error: "Video vượt quá giới hạn tối đa 2GB." },
            { status: 400 }
          );
        }

        const videoId = generateVideoAssetId();
        const created = await prisma.uploadedVideoAsset.create({
          data: {
            id: videoId,
            uploaderId: user.id,
            mimeType: resolved.mimeType,
            fileName,
            sizeBytes: verified.size,
            chunkCount: 0,
            blobUrl: verified.url,
            width: parseOptionalInt(body.width),
            height: parseOptionalInt(body.height),
            durationSec: parseOptionalDuration(body.durationSec),
          },
          select: {
            id: true,
            mimeType: true,
            fileName: true,
            sizeBytes: true,
            width: true,
            height: true,
            durationSec: true,
          },
        });

        after(async () => {
          try {
            await cleanupOrphanVideoAssets();
          } catch {
            // Bỏ qua lỗi dọn nền
          }
        });

        return NextResponse.json(
          {
            video: {
              ...created,
              fileName: created.fileName || "video-demo.mp4",
              url: buildUploadedVideoAssetPath(created.id),
            },
          },
          { status: 201 }
        );
      }

      if (body.mode !== "init") {
        return NextResponse.json(
          { error: "Yêu cầu khởi tạo tải video không hợp lệ." },
          { status: 400 }
        );
      }

      const fileName =
        typeof body.fileName === "string"
          ? body.fileName.trim().slice(0, 180)
          : "video-demo.mp4";
      const resolved = resolveChatMediaType(
        typeof body.mimeType === "string" ? body.mimeType : null,
        fileName
      );
      if (!resolved || resolved.kind !== "VIDEO") {
        return NextResponse.json(
          {
            error:
              "Định dạng video chưa hỗ trợ (vui lòng dùng MP4, WebM, MOV hoặc M4V).",
          },
          { status: 400 }
        );
      }

      const sizeBytes = Number(body.sizeBytes);
      if (
        !Number.isFinite(sizeBytes) ||
        sizeBytes <= 0 ||
        sizeBytes > MAX_CHAT_VIDEO_BYTES
      ) {
        return NextResponse.json(
          {
            error: `Video vượt giới hạn tối đa ${Math.round(
              MAX_CHAT_VIDEO_BYTES / (1024 * 1024)
            )}MB.`,
          },
          { status: 400 }
        );
      }

      const expectedChunks = Math.ceil(sizeBytes / CHAT_UPLOAD_CHUNK_BYTES);
      const chunkCount = Number(body.chunkCount);
      if (
        !Number.isInteger(chunkCount) ||
        chunkCount < 1 ||
        chunkCount > Math.max(expectedChunks + 1, 15)
      ) {
        return NextResponse.json(
          { error: "Số lượng mảnh video không hợp lệ." },
          { status: 400 }
        );
      }

      const videoId = generateVideoAssetId();
      await prisma.uploadedVideoAsset.create({
        data: {
          id: videoId,
          uploaderId: user.id,
          mimeType: resolved.mimeType,
          fileName,
          sizeBytes: Math.round(sizeBytes),
          chunkCount,
          width: parseOptionalInt(body.width),
          height: parseOptionalInt(body.height),
          durationSec: parseOptionalDuration(body.durationSec),
        },
        select: { id: true },
      });

      after(async () => {
        try {
          await cleanupOrphanVideoAssets();
        } catch {
          // Bỏ qua lỗi dọn nền
        }
      });

      return NextResponse.json(
        { videoId, chunkSize: CHAT_UPLOAD_CHUNK_BYTES },
        { status: 201 }
      );
    }

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");
      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { error: "Thiếu tệp video cần tải lên." },
          { status: 400 }
        );
      }

      const fileName = fileEntry.name
        ? fileEntry.name.trim().slice(0, 180)
        : "video-demo.mp4";
      const resolved = resolveChatMediaType(fileEntry.type, fileName);
      if (!resolved || resolved.kind !== "VIDEO") {
        return NextResponse.json(
          {
            error:
              "Định dạng video chưa hỗ trợ (vui lòng dùng MP4, WebM, MOV hoặc M4V).",
          },
          { status: 400 }
        );
      }

      const maxSingle = Math.min(MAX_CHAT_CHUNK_BYTES, MAX_CHAT_VIDEO_BYTES);
      if (fileEntry.size <= 0 || fileEntry.size > maxSingle) {
        return NextResponse.json(
          {
            error:
              "Video quá lớn cho tải trực tiếp (vui lòng dùng tải chia mảnh cho video > 3MB).",
          },
          { status: 400 }
        );
      }

      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      if (!hasValidMediaMagicBytes("VIDEO", resolved.mimeType, bytes)) {
        return NextResponse.json(
          { error: "Nội dung tệp không khớp định dạng video hợp lệ." },
          { status: 400 }
        );
      }

      const videoId = generateVideoAssetId();
      const created = await prisma.uploadedVideoAsset.create({
        data: {
          id: videoId,
          uploaderId: user.id,
          mimeType: resolved.mimeType,
          fileName,
          sizeBytes: bytes.byteLength,
          chunkCount: 1,
          width: parseOptionalInt(formData.get("width")),
          height: parseOptionalInt(formData.get("height")),
          durationSec: parseOptionalDuration(formData.get("durationSec")),
          chunks: {
            create: {
              chunkIndex: 0,
              sizeBytes: bytes.byteLength,
              data: bytes,
            },
          },
        },
        select: {
          id: true,
          mimeType: true,
          fileName: true,
          sizeBytes: true,
          width: true,
          height: true,
          durationSec: true,
        },
      });

      after(async () => {
        try {
          await cleanupOrphanVideoAssets();
        } catch {
          // Bỏ qua lỗi dọn nền
        }
      });

      return NextResponse.json(
        {
          video: {
            ...created,
            fileName: created.fileName || "video-demo.mp4",
            url: buildUploadedVideoAssetPath(created.id),
          },
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { error: "Content-Type không được hỗ trợ." },
      { status: 415 }
    );
  } catch (err) {
    console.error("Upload demo video asset error:", err);
    return NextResponse.json(
      { error: "Không thể tải video demo lên lúc này." },
      { status: 500 }
    );
  }
}
