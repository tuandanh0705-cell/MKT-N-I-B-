import crypto from "node:crypto";
import { NextResponse } from "next/server";

const DATA_IMAGE_BASE64_RE =
  /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

export const IMMUTABLE_PRIVATE_IMAGE_CACHE =
  "private, max-age=31536000, immutable";
export const IMMUTABLE_PUBLIC_IMAGE_CACHE =
  "public, max-age=31536000, immutable";

/**
 * Tạo ID gọn chuẩn URL-safe để có thể lưu đồng thời `id`, đường dẫn ảnh ngắn `/api/.../${id}`
 * và dữ liệu `inline*` chỉ trong 1 câu INSERT duy nhất (không cần INSERT rồi UPDATE).
 */
export function generateInlineMediaId(
  prefix: "ast" | "cmt" | "msg" | "stk"
): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

export function parseDataImageUri(
  raw: string | null | undefined
): { mimeType: string; base64Data: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(DATA_IMAGE_BASE64_RE);
  if (!match?.[1] || !match?.[2]) return null;
  return {
    mimeType: match[1].toLowerCase(),
    base64Data: match[2].replace(/\s+/g, ""),
  };
}

/**
 * Chuyển chuỗi `data:image/...;base64,...` (hoặc fallback redirect `https://...`)
 * thành HTTP response nhị phân kèm header Cache-Control dài hạn và chặn SVG XSS.
 */
export function buildInlineImageResponse(
  rawValue: string | null | undefined,
  cacheControl = IMMUTABLE_PRIVATE_IMAGE_CACHE
): NextResponse {
  const trimmed = (rawValue || "").trim();
  if (!trimmed) {
    return NextResponse.json(
      { error: "Không tìm thấy dữ liệu ảnh." },
      { status: 404 }
    );
  }

  const parsed = parseDataImageUri(trimmed);
  if (parsed) {
    // Chặn inline SVG để tránh XSS khi mở trực tiếp trên trình duyệt
    if (parsed.mimeType.includes("svg")) {
      return NextResponse.json(
        { error: "Định dạng ảnh không được hỗ trợ." },
        { status: 415 }
      );
    }
    const buffer = Buffer.from(parsed.base64Data, "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": parsed.mimeType,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return NextResponse.redirect(trimmed, 302);
  }

  return NextResponse.json(
    { error: "Đường dẫn tệp không hợp lệ." },
    { status: 404 }
  );
}
