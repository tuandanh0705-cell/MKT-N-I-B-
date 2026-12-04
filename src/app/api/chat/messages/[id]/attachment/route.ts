import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  IMMUTABLE_PRIVATE_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

/**
 * Phục vụ ảnh đính kèm trong tin nhắn Chat nội bộ (`ChatMessage`) dạng nhị phân có HTTP Cache-Control dài hạn.
 * Chỉ thành viên thuộc đúng phòng chat (`ChatParticipant`) mới được phép truy cập.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Thiếu mã tin nhắn." }, { status: 400 });
  }

  const msg = await prisma.chatMessage.findUnique({
    where: { id },
    select: {
      id: true,
      roomId: true,
      isDeleted: true,
      attachmentUrl: true,
      inlineAttachmentData: true,
    },
  });

  if (!msg || msg.isDeleted) {
    return NextResponse.json(
      { error: "Không tìm thấy hình ảnh hoặc tin nhắn đã thu hồi." },
      { status: 404 }
    );
  }

  const membership = await prisma.chatParticipant.findUnique({
    where: { roomId_userId: { roomId: msg.roomId, userId: user.id } },
    select: { id: true },
  });

  if (!membership) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập hình ảnh trong phòng chat này." },
      { status: 403 }
    );
  }

  return buildInlineImageResponse(
    msg.inlineAttachmentData || msg.attachmentUrl,
    IMMUTABLE_PRIVATE_IMAGE_CACHE
  );
}
