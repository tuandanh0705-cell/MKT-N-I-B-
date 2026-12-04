import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  IMMUTABLE_PUBLIC_IMAGE_CACHE,
  buildInlineImageResponse,
} from "@/lib/inline-media-server";

const ALLOWED_PUBLIC_KINDS = new Set(["DEMO", "FINAL", "PUBLISHED_LINK"]);

/**
 * Phục vụ ảnh/tệp Demo & Thành phẩm công khai theo đúng mã đơn ngoài team (`?code=DNT-EXT-...`).
 * Chỉ cho phép xem các asset loại DEMO / FINAL / PUBLISHED_LINK thuộc đơn ngoài team đang hoạt động
 * và khớp chính xác mã đơn, tránh lộ tệp nội bộ.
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
      { error: "Thiếu mã tệp hoặc mã đơn tra cứu." },
      { status: 400 }
    );
  }

  const asset = await prisma.assetLink.findUnique({
    where: { id },
    select: {
      id: true,
      kind: true,
      url: true,
      inlineData: true,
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
    !asset ||
    !asset.task ||
    !asset.task.isOutsideDepartment ||
    asset.task.deletedAt ||
    asset.task.code.toLowerCase() !== code.toLowerCase() ||
    !ALLOWED_PUBLIC_KINDS.has(asset.kind)
  ) {
    return NextResponse.json(
      { error: "Không tìm thấy bản demo phù hợp với mã đơn này." },
      { status: 404 }
    );
  }

  return buildInlineImageResponse(
    asset.inlineData || asset.url,
    IMMUTABLE_PUBLIC_IMAGE_CACHE
  );
}
