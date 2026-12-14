import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  CHAT_UPLOAD_CHUNK_BYTES,
  MAX_CHAT_CHUNK_BYTES,
  MAX_CHAT_IMAGE_BYTES,
  MAX_CHAT_VIDEO_BYTES,
  resolveChatMediaType,
} from "@/lib/chat-media";
import {
  CHAT_ATTACHMENT_META_SELECT,
  cleanupOrphanChatAttachments,
  generateChatAttachmentId,
  hasValidMediaMagicBytes,
  serializeChatAttachment,
} from "@/lib/chat-media-server";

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

/**
 * Tải lên tệp ảnh hoặc video cho phòng chat:
 * - `multipart/form-data`: tải trực tiếp 1 request cho ảnh/video <= 3MB.
 * - `application/json` (`{ mode: "init", ... }`): khởi tạo phiên tải chia mảnh (2MB/mảnh) cho video tới 25MB.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: roomId } = await context.params;
  const membership = await prisma.chatParticipant.findUnique({
    where: { roomId_userId: { roomId, userId: user.id } },
    select: { id: true },
  });

  if (!membership) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải tệp vào phòng chat này." },
      { status: 403 }
    );
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();

  try {
    // Chế độ 1: Khởi tạo phiên upload chia mảnh cho video dung lượng lớn (tối đa 25MB)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      if (body.mode !== "init") {
        return NextResponse.json(
          { error: "Yêu cầu khởi tạo tải tệp không hợp lệ." },
          { status: 400 }
        );
      }

      const fileName =
        typeof body.fileName === "string"
          ? body.fileName.trim().slice(0, 180)
          : null;
      const resolved = resolveChatMediaType(
        typeof body.mimeType === "string" ? body.mimeType : null,
        fileName
      );
      if (!resolved) {
        return NextResponse.json(
          {
            error:
              "Định dạng chưa hỗ trợ. Vui lòng dùng ảnh (JPG, PNG, WebP, GIF) hoặc video (MP4, WebM, MOV).",
          },
          { status: 400 }
        );
      }

      const sizeBytes = Number(body.sizeBytes);
      const maxSize =
        resolved.kind === "VIDEO" ? MAX_CHAT_VIDEO_BYTES : MAX_CHAT_IMAGE_BYTES;
      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxSize) {
        const limitMb = Math.round(maxSize / (1024 * 1024));
        return NextResponse.json(
          {
            error: `${
              resolved.kind === "VIDEO" ? "Video" : "Ảnh"
            } vượt giới hạn tối đa ${limitMb}MB.`,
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
          { error: "Số lượng mảnh tải lên không hợp lệ." },
          { status: 400 }
        );
      }

      const attachmentId = generateChatAttachmentId();
      await prisma.chatMessageAttachment.create({
        data: {
          id: attachmentId,
          roomId,
          uploaderId: user.id,
          kind: resolved.kind,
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
          await cleanupOrphanChatAttachments();
        } catch {
          // Bỏ qua lỗi dọn nền
        }
      });

      return NextResponse.json(
        {
          attachmentId,
          chunkSize: CHAT_UPLOAD_CHUNK_BYTES,
        },
        { status: 201 }
      );
    }

    // Chế độ 2: Tải thẳng 1 request bằng multipart/form-data (ảnh hoặc video <= 3MB)
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");
      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { error: "Thiếu tệp cần tải lên." },
          { status: 400 }
        );
      }

      const fileName = fileEntry.name ? fileEntry.name.trim().slice(0, 180) : null;
      const resolved = resolveChatMediaType(fileEntry.type, fileName);
      if (!resolved) {
        return NextResponse.json(
          {
            error:
              "Định dạng chưa hỗ trợ. Vui lòng dùng ảnh (JPG, PNG, WebP, GIF) hoặc video (MP4, WebM, MOV).",
          },
          { status: 400 }
        );
      }

      const maxSingle = Math.min(
        MAX_CHAT_CHUNK_BYTES,
        resolved.kind === "VIDEO" ? MAX_CHAT_VIDEO_BYTES : MAX_CHAT_IMAGE_BYTES
      );
      if (fileEntry.size <= 0 || fileEntry.size > maxSingle) {
        return NextResponse.json(
          {
            error:
              "Tệp quá lớn cho tải trực tiếp (vui lòng dùng tải chia mảnh cho tệp lớn hơn 3MB).",
          },
          { status: 400 }
        );
      }

      const arrayBuf = await fileEntry.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      if (!hasValidMediaMagicBytes(resolved.kind, resolved.mimeType, bytes)) {
        return NextResponse.json(
          { error: "Nội dung tệp không khớp với định dạng ảnh/video hợp lệ." },
          { status: 400 }
        );
      }

      const attachmentId = generateChatAttachmentId();
      const created = await prisma.chatMessageAttachment.create({
        data: {
          id: attachmentId,
          roomId,
          uploaderId: user.id,
          kind: resolved.kind,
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
        select: CHAT_ATTACHMENT_META_SELECT,
      });

      after(async () => {
        try {
          await cleanupOrphanChatAttachments();
        } catch {
          // Bỏ qua lỗi dọn nền
        }
      });

      return NextResponse.json(
        { attachment: serializeChatAttachment(created) },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { error: "Content-Type không được hỗ trợ." },
      { status: 415 }
    );
  } catch (err) {
    console.error("Upload chat attachment error:", err);
    return NextResponse.json(
      { error: "Không thể tải tệp lên lúc này." },
      { status: 500 }
    );
  }
}
