import type { UserRole } from "@/generated/prisma/client";

export type AccessTier =
  | "TIER_1_LEADER"
  | "TIER_2_PROJECT_LEAD"
  | "TIER_3_TASK_ASSIGNEE";

export interface AccessTierUserLike {
  role: UserRole | string;
  leadProjectIds?: string[] | null;
}

export const ACCESS_TIER_META: Record<
  AccessTier,
  {
    level: 1 | 2 | 3;
    code: AccessTier;
    label: string;
    shortLabel: string;
    badgeLabel: string;
    emoji: string;
    description: string;
    badgeClass: string;
    sidebarPillClass: string;
  }
> = {
  TIER_1_LEADER: {
    level: 1,
    code: "TIER_1_LEADER",
    label: "Cấp 1 • Leader / Admin",
    shortLabel: "Leader / Admin",
    badgeLabel: "Cấp 1 • Leader / Admin",
    emoji: "👑",
    description:
      "Toàn quyền hệ thống, giao việc cho bất kỳ ai (thuộc dự án hoặc task riêng) và duyệt Final cuối cùng.",
    badgeClass:
      "bg-amber-100 text-amber-900 border border-amber-300",
    sidebarPillClass:
      "bg-amber-400/25 text-amber-100 border border-amber-300/40",
  },
  TIER_2_PROJECT_LEAD: {
    level: 2,
    code: "TIER_2_PROJECT_LEAD",
    label: "Cấp 2 • Người phụ trách dự án",
    shortLabel: "Phụ trách dự án",
    badgeLabel: "Cấp 2 • Phụ trách dự án",
    emoji: "🧭",
    description:
      "Quản trị toàn bộ không gian dự án được giao phụ trách, điều phối việc trong dự án, Order Media và check vòng 1 trước khi gửi Leader.",
    badgeClass:
      "bg-blue-50 text-blue-800 border border-blue-200",
    sidebarPillClass:
      "bg-sky-400/25 text-white border border-sky-200/40",
  },
  TIER_3_TASK_ASSIGNEE: {
    level: 3,
    code: "TIER_3_TASK_ASSIGNEE",
    label: "Cấp 3 • Người được giao task",
    shortLabel: "Người nhận task",
    badgeLabel: "Cấp 3 • Nhận task",
    emoji: "🎯",
    description:
      "Tập trung thực hiện các task được giao, chủ động Order Media (Des / Edit) cho task mình nhận và check vòng 1 trước khi gửi Leader duyệt cuối.",
    badgeClass:
      "bg-slate-100 text-slate-700 border border-slate-200",
    sidebarPillClass:
      "bg-white/15 text-blue-50 border border-white/25",
  },
};

export function isLeaderAdmin(user: Pick<AccessTierUserLike, "role"> | null | undefined): boolean {
  return user?.role === "LEADER";
}

export function isProjectLeadFor(
  user: AccessTierUserLike | null | undefined,
  projectId?: string | null
): boolean {
  if (!user) return false;
  if (user.role === "LEADER") return true;
  const leads = user.leadProjectIds ?? [];
  if (!projectId) return leads.length > 0;
  return leads.includes(projectId);
}

/**
 * Xác định cấp bậc hiện tại của user:
 * - Nếu truyền `projectId`: trả về cấp bậc thực tế của user TẠI DỰ ÁN ĐÓ
 *   (1 người có thể là Cấp 2 ở Dự án A, nhưng là Cấp 3 khi chỉ nhận task lẻ ở Dự án B).
 * - Nếu bỏ trống `projectId`: trả về cấp bậc cao nhất của user trên hệ thống.
 */
export function getUserAccessTier(
  user: AccessTierUserLike | null | undefined,
  projectId?: string | null
): AccessTier {
  if (!user) return "TIER_3_TASK_ASSIGNEE";
  if (user.role === "LEADER") return "TIER_1_LEADER";
  const leads = user.leadProjectIds ?? [];
  if (projectId) {
    return leads.includes(projectId)
      ? "TIER_2_PROJECT_LEAD"
      : "TIER_3_TASK_ASSIGNEE";
  }
  return leads.length > 0 ? "TIER_2_PROJECT_LEAD" : "TIER_3_TASK_ASSIGNEE";
}
