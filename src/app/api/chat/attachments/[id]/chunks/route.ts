import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  MAX_CHAT_CHUNK_BYTES,
  MAX_CHAT_IMAGE_BYTES,
  MAX_CHAT_VIDEO_BYTES,
} from "@/lib/chat-media";
import {
  CHAT_ATTACHMENT_META_SELECT,
  hasValidMediaMagicBytes,
  serializeChatAttachment,
} from "@/lib/chat-media-server";

/**
 * Tải từng mảnh nhị phân (<= 2MB/request) của video/tệp lớn trong chat.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const indexRaw = searchParams.get("index");
  const chunkIndex =
    indexRaw !== null ? Number.parseInt(indexRaw, 10) : Number.NaN;

  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    return NextResponse.json(
      { error: "Chỉ số mảnh (index) không hợp lệ." },
      { status: 400 }
    );
  }

  const attachment = await prisma.chatMessageAttachment.findUnique({
    where: { id },
    select: {
      ...CHAT_ATTACHMENT_META_SELECT,
      uploaderId: true,
      messageId: true,
      chunkCount: true,
    },
  });

  if (!attachment) {
    return NextResponse.json(
      { error: "Không tìm thấy phiên tải tệp." },
      { status: 404 }
    );
  }

  if (attachment.uploaderId !== user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền ghi dữ liệu vào tệp này." },
      { status: 403 }
    );
  }

  if (attachment.messageId !== null) {
    return NextResponse.json(
      { error: "Tệp này đã được gửi kèm tin nhắn." },
      { status: 400 }
    );
  }

  if (chunkIndex >= attachment.chunkCount) {
    return NextResponse.json(
      { error: "Chỉ số mảnh vượt quá tổng số mảnh đã khai báo." },
      { status: 400 }
    );
  }

  try {
    const arrayBuf = await request.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    if (bytes.byteLength <= 0 || bytes.byteLength > MAX_CHAT_CHUNK_BYTES) {
      return NextResponse.json(
        { error: "Kích thước mảnh tệp vượt quá giới hạn cho phép (3MB)." },
        { status: 400 }
      );
    }

    if (
      chunkIndex === 0 &&
      !hasValidMediaMagicBytes(attachment.kind, attachment.mimeType, bytes)
    ) {
      await prisma.chatMessageAttachment.delete({ where: { id } }).catch(() => {});
      return NextResponse.json(
        { error: "Nội dung tệp không khớp với định dạng ảnh/video hợp lệ." },
        { status: 400 }
      );
    }

    await prisma.chatAttachmentChunk.upsert({
      where: {
        attachmentId_chunkIndex: { attachmentId: id, chunkIndex },
      },
      create: {
        attachmentId: id,
        chunkIndex,
        sizeBytes: bytes.byteLength,
        data: bytes,
      },
      update: {
        sizeBytes: bytes.byteLength,
        data: bytes,
      },
      select: { id: true },
    });

    const chunkSummary = await prisma.chatAttachmentChunk.aggregate({
      where: { attachmentId: id },
      _count: { _all: true },
      _sum: { sizeBytes: true },
    });

    const uploadedChunks = chunkSummary._count._all;
    const totalUploadedBytes = chunkSummary._sum.sizeBytes ?? 0;
    const maxLimit =
      attachment.kind === "VIDEO" ? MAX_CHAT_VIDEO_BYTES : MAX_CHAT_IMAGE_BYTES;

    if (totalUploadedBytes > maxLimit) {
      await prisma.chatMessageAttachment.delete({ where: { id } }).catch(() => {});
      return NextResponse.json(
        { error: "Tổng dung lượng tệp vượt giới hạn cho phép." },
        { status: 400 }
      );
    }

    const complete = uploadedChunks === attachment.chunkCount;
    let finalMeta = attachment;
    if (complete && totalUploadedBytes !== attachment.sizeBytes) {
      const updated = await prisma.chatMessageAttachment.update({
        where: { id },
        data: { sizeBytes: totalUploadedBytes },
        select: CHAT_ATTACHMENT_META_SELECT,
      });
      finalMeta = { ...attachment, ...updated };
    }

    return NextResponse.json({
      ok: true,
      chunkIndex,
      uploadedChunks,
      totalChunks: attachment.chunkCount,
      complete,
      attachment: complete ? serializeChatAttachment(finalMeta) : null,
    });
  } catch (err) {
    console.error("Upload chat attachment chunk error:", err);
    return NextResponse.json(
      { error: "Lỗi khi lưu mảnh tệp." },
      { status: 500 }
    );
  }
}
