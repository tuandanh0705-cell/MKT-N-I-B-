import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canReadTaskAsset } from "@/lib/permissions";
import {
  IMMUTABLE_PRIVATE_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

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
    return NextResponse.json({ error: "Thiếu mã ảnh." }, { status: 400 });
  }

  const asset = await prisma.assetLink.findUnique({
    where: { id },
    select: { id: true, taskId: true, url: true, inlineData: true },
  });

  if (!asset) {
    return NextResponse.json({ error: "Không tìm thấy tệp ảnh." }, { status: 404 });
  }

  const allowed = await canReadTaskAsset(user, asset.taskId);
  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập tệp này." },
      { status: 403 }
    );
  }

  return buildInlineImageResponse(
    asset.inlineData || asset.url,
    IMMUTABLE_PRIVATE_IMAGE_CACHE
  );
}
