export const MENTION_ALL_TOKEN = "all";

/**
 * Kiểm tra chuỗi tìm kiếm sau ký tự `@` có khớp gợi ý `@all` (Tất cả mọi người) hay không.
 */
export function matchesMentionAllQuery(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    "all".startsWith(q) ||
    "tat".startsWith(q) ||
    "tất".startsWith(q) ||
    "moi".startsWith(q) ||
    "mọi".startsWith(q)
  );
}

/**
 * Kiểm tra nội dung tin nhắn có chứa cú pháp `@all` độc lập
 * (vd: "@all họp nhé", "Alo @all!", tránh bắt nhầm email `test@all.com` hay `@allison`).
 */
export function hasMentionAll(content: string): boolean {
  if (!content || !content.includes("@")) return false;
  return /(?:^|[\s([{"',!?;:\-])@all(?=$|[\s)\]}"',!?;:\-]|\.(?:\s|$))/i.test(
    content
  );
}

/** Kiểm tra token tách ra có phải `@all` hay không. */
export function isMentionAllToken(part: string): boolean {
  return part.toLowerCase() === `@${MENTION_ALL_TOKEN}`;
}
