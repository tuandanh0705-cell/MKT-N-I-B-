import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  IMMUTABLE_PUBLIC_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

/**
 * Phục vụ ảnh đính kèm trong luồng Chat & Feedback công khai của Đơn Ngoài Team
 * (`/order-ngoai?code=DNT-EXT-...`). Bắt buộc khớp chính xác mã đơn đang hoạt động.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const code = (searchParams.get("code") || "").trim();

  if (!id || !code) {
    return NextResponse.json(
      { error: "Thiếu mã ảnh hoặc mã đơn tra cứu." },
      { status: 400 }
    );
  }

  const comment = await prisma.taskComment.findUnique({
    where: { id },
    select: {
      id: true,
      attachmentUrl: true,
      inlineAttachmentData: true,
      task: {
        select: {
          code: true,
          isOutsideDepartment: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !comment ||
    !comment.task ||
    !comment.task.isOutsideDepartment ||
    comment.task.deletedAt ||
    comment.task.code.toLowerCase() !== code.toLowerCase()
  ) {
    return NextResponse.json(
      { error: "Không tìm thấy ảnh feedback phù hợp với mã đơn này." },
      { status: 404 }
    );
  }

  return buildInlineImageResponse(
    comment.inlineAttachmentData || comment.attachmentUrl,
    IMMUTABLE_PUBLIC_IMAGE_CACHE
  );
}
