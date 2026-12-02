import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const DATA_IMAGE_RE = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;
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

  const trimmed = asset.url.trim();
  const match = trimmed.match(DATA_IMAGE_RE);
  if (match) {
    const mimeType = match[1].toLowerCase();
    if (mimeType.includes("svg")) {
      return NextResponse.json(
        { error: "Định dạng ảnh không được hỗ trợ." },
        { status: 415 }
      );
    }
    const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return NextResponse.redirect(trimmed, 302);
  }

  return NextResponse.json(
    { error: "Đường dẫn tệp demo không hợp lệ." },
    { status: 404 }
  );
}
