import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getBlobAccessMode,
  isBlobStorageConfigured,
} from "@/lib/blob-storage";
import {
  ALLOWED_CHAT_VIDEO_MIMES,
  BLOCKED_CHAT_FILE_EXTENSIONS,
  MAX_BLOB_FILE_BYTES,
  MAX_BLOB_VIDEO_BYTES,
  MAX_CHAT_FILE_BYTES,
  MAX_CHAT_VIDEO_BYTES,
  resolveChatMediaType,
} from "@/lib/chat-media";

/**
 * Báo cho trình duyệt biết Vercel Blob Storage đã bật chưa (để tự chuyển sang Client Direct Multipart Upload tới 2GB).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const enabled = isBlobStorageConfigured();
  return NextResponse.json({
    enabled,
    userId: user.id,
    access: getBlobAccessMode(),
    maxVideoBytes: enabled ? MAX_BLOB_VIDEO_BYTES : MAX_CHAT_VIDEO_BYTES,
    maxFileBytes: enabled ? MAX_BLOB_FILE_BYTES : MAX_CHAT_FILE_BYTES,
  });
}

/**
 * Cấp client token cho `@vercel/blob/client` (`upload(..., { handleUploadUrl: "/api/blob/upload", multipart: true })`)
 * giúp trình duyệt đẩy thẳng video/file dung lượng lớn (tới 2GB) lên Vercel Blob, không đi qua giới hạn 4.5MB của Vercel Function.
 */
export async function POST(request: Request) {
  if (!isBlobStorageConfigured()) {
    return NextResponse.json(
      { error: "Vercel Blob Storage chưa được cấu hình (thiếu BLOB_READ_WRITE_TOKEN)." },
      { status: 503 }
    );
  }

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Payload không hợp lệ." }, { status: 400 });
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const user = await getCurrentUser();
        if (!user) {
          throw new Error("Bạn cần đăng nhập để tải tệp lên.");
        }

        let parsed: {
          purpose?: string;
          roomId?: string;
          fileName?: string;
          mimeType?: string;
        } = {};
        if (clientPayload) {
          try {
            parsed = JSON.parse(clientPayload) as typeof parsed;
          } catch {
            throw new Error("Thông tin tải tệp không hợp lệ.");
          }
        }

        const ext = pathname.split(".").pop()?.toLowerCase() ?? "";
        if (ext && BLOCKED_CHAT_FILE_EXTENSIONS.has(ext)) {
          throw new Error(
            "Định dạng tệp này bị chặn vì lý do bảo mật (.exe/.bat/.sh/.html/.svg...)."
          );
        }

        const purpose = parsed.purpose || "DEMO_VIDEO";

        if (purpose === "DEMO_VIDEO") {
          const expectedPrefix = `demo-videos/${user.id}/`;
          if (!pathname.startsWith(expectedPrefix)) {
            throw new Error("Đường dẫn lưu video demo không hợp lệ.");
          }
          const resolved = resolveChatMediaType(
            parsed.mimeType || null,
            parsed.fileName || pathname
          );
          if (!resolved || resolved.kind !== "VIDEO") {
            throw new Error(
              "Chỉ chấp nhận tệp video hợp lệ (MP4, WebM, MOV, M4V, OGV)."
            );
          }

          return {
            allowedContentTypes: Array.from(ALLOWED_CHAT_VIDEO_MIMES),
            maximumSizeInBytes: MAX_BLOB_VIDEO_BYTES,
            addRandomSuffix: true,
            tokenPayload: JSON.stringify({
              userId: user.id,
              purpose: "DEMO_VIDEO",
            }),
          };
        }

        if (purpose === "CHAT_ATTACHMENT") {
          const roomId = typeof parsed.roomId === "string" ? parsed.roomId.trim() : "";
          if (!roomId) {
            throw new Error("Thiếu mã phòng chat.");
          }
          const expectedPrefix = `chat-media/${roomId}/${user.id}/`;
          if (!pathname.startsWith(expectedPrefix)) {
            throw new Error("Đường dẫn lưu tệp chat không hợp lệ.");
          }

          const membership = await prisma.chatParticipant.findUnique({
            where: { roomId_userId: { roomId, userId: user.id } },
            select: { id: true },
          });
          if (!membership) {
            throw new Error("Bạn không có quyền tải tệp vào phòng chat này.");
          }

          const resolved = resolveChatMediaType(
            parsed.mimeType || null,
            parsed.fileName || pathname
          );
          if (!resolved) {
            throw new Error(
              "Định dạng tệp không được hỗ trợ hoặc bị chặn bảo mật."
            );
          }

          const maxBytes =
            resolved.kind === "VIDEO"
              ? MAX_BLOB_VIDEO_BYTES
              : MAX_BLOB_FILE_BYTES;

          return {
            maximumSizeInBytes: maxBytes,
            addRandomSuffix: true,
            ...(resolved.kind === "VIDEO"
              ? { allowedContentTypes: Array.from(ALLOWED_CHAT_VIDEO_MIMES) }
              : {}),
            tokenPayload: JSON.stringify({
              userId: user.id,
              purpose: "CHAT_ATTACHMENT",
              roomId,
            }),
          };
        }

        throw new Error("Mục đích tải tệp không được hỗ trợ.");
      },
      onUploadCompleted: async () => {
        // Metadata DB được đăng ký trực tiếp sau khi client nhận PutBlobResult để hỗ trợ cả preview ngay lập tức lẫn môi trường local/Vercel Preview.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Không thể cấp quyền tải tệp lên Vercel Blob.";
    const status = message.includes("đăng nhập")
      ? 401
      : message.includes("không có quyền")
        ? 403
        : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
