import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canReadTaskAsset } from "@/lib/permissions";
import {
  IMMUTABLE_PRIVATE_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

/**
 * Phục vụ ảnh đính kèm trong bình luận công việc nội bộ (`TaskComment`) có HTTP Cache-Control dài hạn.
 * Bắt buộc đăng nhập và có quyền truy cập công việc (`canAccessTask`).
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
    return NextResponse.json({ error: "Thiếu mã ảnh bình luận." }, { status: 400 });
  }

  const comment = await prisma.taskComment.findUnique({
    where: { id },
    select: {
      id: true,
      taskId: true,
      attachmentUrl: true,
      inlineAttachmentData: true,
      task: { select: { deletedAt: true } },
    },
  });

  if (!comment || !comment.task || comment.task.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy ảnh đính kèm." },
      { status: 404 }
    );
  }

  const allowed = await canReadTaskAsset(user, comment.taskId);
  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập tệp này." },
      { status: 403 }
    );
  }

  return buildInlineImageResponse(
    comment.inlineAttachmentData || comment.attachmentUrl,
    IMMUTABLE_PRIVATE_IMAGE_CACHE
  );
}
