import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  IMMUTABLE_PRIVATE_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

/**
 * Phục vụ ảnh Sticker tự thêm (`ChatSticker`) dạng nhị phân có HTTP Cache-Control dài hạn (`immutable`),
 * giúp toàn bộ kho sticker không còn phải kéo hàng chục MB Base64 mỗi lần mở picker.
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
    return NextResponse.json({ error: "Thiếu mã sticker." }, { status: 400 });
  }

  const sticker = await prisma.chatSticker.findUnique({
    where: { id },
    select: {
      id: true,
      imageUrl: true,
      inlineImageData: true,
      isShared: true,
      createdById: true,
    },
  });

  if (!sticker) {
    return NextResponse.json(
      { error: "Không tìm thấy sticker." },
      { status: 404 }
    );
  }

  if (
    !sticker.isShared &&
    sticker.createdById !== user.id &&
    user.role !== "LEADER"
  ) {
    return NextResponse.json(
      { error: "Bạn không có quyền xem sticker riêng tư này." },
      { status: 403 }
    );
  }

  return buildInlineImageResponse(
    sticker.inlineImageData || sticker.imageUrl,
    IMMUTABLE_PRIVATE_IMAGE_CACHE
  );
}
