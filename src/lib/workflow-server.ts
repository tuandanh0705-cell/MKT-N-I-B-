import { prisma } from "@/lib/prisma";
import { buildTaskVisibilityWhere } from "@/lib/permissions";
import type { AuthUser } from "@/lib/auth";
import type {
  Prisma,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@/generated/prisma/client";

const PG_INT4_MAX = 2_147_483_647;

export const VALID_TASK_STATUSES = new Set<TaskStatus>([
  "DRAFT",
  "BRIEF_REVIEW",
  "IN_PROGRESS",
  "REQUESTER_REVIEW",
  "WAITING_APPROVAL",
  "REVISION_NEEDED",
  "APPROVED_FINAL",
  "PUBLISHED",
  "DONE",
]);

export const VALID_TASK_TYPES = new Set<TaskType>([
  "CONTENT_SOCIAL",
  "CONTENT_ADS",
  "CONTENT_WEB",
  "MEDIA_IMAGE",
  "MEDIA_VIDEO",
  "WEB_SEO",
  "ADS_CAMPAIGN",
  "SEEDING_SUPPORT",
  "OTHER",
]);

export const VALID_TASK_PRIORITIES = new Set<TaskPriority>([
  "LOW",
  "NORMAL",
  "HIGH",
  "URGENT",
]);

/**
 * Điều kiện Prisma chuẩn cho các đơn Media đang chờ `user` kiểm tra vòng 1 (`REQUESTER_REVIEW`).
 * Khớp 100% với `getRound1ReviewerIds` / `canUserReviewRound1` trong `src/lib/workflow.ts`:
 * - Task ở trạng thái `REQUESTER_REVIEW`, chưa bị xóa/lưu trữ, là sản phẩm Media.
 * - `user` không phải người trực tiếp thực hiện đơn này.
 * - `user` là Người đặt đơn (`requesterId`) HOẶC PIC bài viết gốc (`parentTask.assigneeId` / `assignees`,
 *   hoặc `parentTask.requesterId` CHỈ KHI `parentTask` chưa gán ai).
 */
export function buildMemberRound1ReviewWhere(
  userId: string
): Prisma.TaskWhereInput {
  return {
    deletedAt: null,
    archivedAt: null,
    status: "REQUESTER_REVIEW",
    OR: [
      { isMediaOrder: true },
      { taskType: { in: ["MEDIA_IMAGE", "MEDIA_VIDEO"] } },
    ],
    NOT: {
      OR: [
        { assigneeId: userId },
        { assignees: { some: { userId } } },
      ],
    },
    AND: [
      {
        OR: [
          { requesterId: userId },
          {
            parentTask: {
              OR: [
                { assigneeId: userId },
                { assignees: { some: { userId } } },
                {
                  AND: [
                    { assigneeId: null },
                    { assignees: { none: {} } },
                    { requesterId: userId },
                  ],
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

/**
 * Đếm đồng bộ số badge sidebar cho cả `layout.tsx` và `GET /api/notifications`:
 * - LEADER: đếm `WAITING_APPROVAL` + `BRIEF_REVIEW` (KHÔNG gồm `REQUESTER_REVIEW`) và số Đơn Ngoài Team chờ tiếp nhận.
 * - MEMBER (không chuyên trách sản xuất Media): đếm đơn `REQUESTER_REVIEW` chờ chính mình check vòng 1.
 */
export async function getSidebarBadgeCounts(user: AuthUser): Promise<{
  pendingReviewsCount: number;
  pendingExternalOrdersCount: number;
}> {
  if (user.role === "LEADER") {
    const [pendingReviewsCount, pendingExternalOrdersCount] = await Promise.all([
      prisma.task.count({
        where: {
          AND: [
            buildTaskVisibilityWhere(user),
            { archivedAt: null },
            { status: { in: ["WAITING_APPROVAL", "BRIEF_REVIEW"] } },
          ],
        },
      }),
      prisma.task.count({
        where: {
          deletedAt: null,
          archivedAt: null,
          isOutsideDepartment: true,
          status: { notIn: ["DONE", "PUBLISHED"] },
          OR: [
            { status: "BRIEF_REVIEW" },
            { AND: [{ assigneeId: null }, { assignees: { none: {} } }] },
          ],
        },
      }),
    ]);
    return { pendingReviewsCount, pendingExternalOrdersCount };
  }

  const pendingReviewsCount = await prisma.task.count({
    where: buildMemberRound1ReviewWhere(user.id),
  });
  return { pendingReviewsCount, pendingExternalOrdersCount: 0 };
}

/**
 * Phân tích ngày/giờ tùy chọn an toàn, trả về `{ ok: false }` thay vì `Invalid Date` gây lỗi 500 ở Prisma / Intl.
 */
export function parseOptionalDate(
  raw: unknown
): { ok: true; date: Date | null } | { ok: false } {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, date: null };
  }
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    return { ok: false };
  }
  return { ok: true, date: d };
}

/**
 * Phân tích số nguyên an toàn chống `NaN` và tràn PostgreSQL `INT4`.
 */
export function parseSafeInt(
  raw: unknown,
  options: { min?: number; max?: number; fallback?: number } = {}
): { ok: true; value: number } | { ok: false } {
  const min = options.min ?? 0;
  const max = Math.min(options.max ?? PG_INT4_MAX, PG_INT4_MAX);
  if (raw === null || raw === undefined || raw === "") {
    if (options.fallback !== undefined) {
      return { ok: true, value: Math.max(min, Math.min(max, options.fallback)) };
    }
    return { ok: false };
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return { ok: false };
  }
  const rounded = Math.round(n);
  if (rounded < min || rounded > max) {
    return { ok: false };
  }
  return { ok: true, value: rounded };
}

/**
 * Chỉ chấp nhận đường dẫn nội bộ tương đối an toàn (bắt đầu bằng đúng 1 dấu `/`, không cho `//evil.com` hay `javascript:`).
 */
export function sanitizeInternalPath(
  raw: unknown,
  fallback: string
): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text && /^\/(?!\/)/.test(text) && !/[\r\n]/.test(text)) {
    return text.slice(0, 500);
  }
  return fallback;
}

/**
 * Chặn URI độc hại (`javascript:`, `vbscript:`, `data:text/html`...) trên các đường dẫn ngoài `AssetLink`.
 */
export function isSafeExternalHttpUrl(raw: string): boolean {
  return normalizeSafeExternalHttpUrl(raw) !== null;
}

/**
 * Chuẩn hóa URL tài nguyên bên ngoài an toàn (`http:` / `https:`), tự thêm `https://` nếu user dán domain trần (vd: `drive.google.com/...`).
 * Trả `null` với mọi scheme nguy hiểm (`javascript:`, `data:`, `vbscript:`, `file:`...).
 */
export function normalizeSafeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return null;
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme
    ? trimmed
    : /^[^/\s]+\.[^/\s]+/.test(trimmed)
      ? `https://${trimmed}`
      : "";
  if (!candidate) return null;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Chặn SSRF cơ bản khi server thực hiện `fetch()` ra ngoài:
 * chỉ cho phép `https:` (hoặc `http:` công khai) và chặn loopback, private RFC1918, link-local / cloud metadata.
 */
export function isSafePublicOutboundUrl(
  raw: string,
  options?: { allowedDomains?: string[]; requireHttps?: boolean }
): boolean {
  try {
    const u = new URL(raw.trim());
    if (options?.requireHttps) {
      if (u.protocol !== "https:") return false;
    } else if (u.protocol !== "https:" && u.protocol !== "http:") {
      return false;
    }

    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host === "[::1]" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    ) {
      return false;
    }

    // Chặn IPv4 nội bộ & cloud metadata (169.254.169.254)
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }

    if (options?.allowedDomains && options.allowedDomains.length > 0) {
      return options.allowedDomains.some(
        (d) => host === d || host.endsWith(`.${d}`)
      );
    }

    return true;
  } catch {
    return false;
  }
}
