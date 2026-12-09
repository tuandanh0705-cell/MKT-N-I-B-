import { prisma } from "@/lib/prisma";
import { NO_PROJECT_LABEL, NO_PROJECT_SLUG } from "@/lib/constants";

export function isNoProjectInput(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  const trimmed = String(raw).trim();
  return (
    trimmed === "" ||
    trimmed === "__NONE__" ||
    trimmed === NO_PROJECT_SLUG
  );
}

/**
 * Đảm bảo tồn tại nhóm dự án hệ thống ẩn (`isActive: false`) để lưu trữ các đầu việc
 * không thuộc dự án cụ thể nào. Vì `isActive: false`, nhóm này tự động KHÔNG xuất hiện
 * trên Sidebar / danh sách Hải đồ, đồng thời mọi thẻ việc & báo cáo đều có `project` hợp lệ.
 */
export async function ensureNoProjectBucket() {
  return prisma.project.upsert({
    where: { slug: NO_PROJECT_SLUG },
    update: {},
    create: {
      slug: NO_PROJECT_SLUG,
      name: NO_PROJECT_LABEL,
      description:
        "Nhóm hệ thống lưu trữ các công việc chung, việc phát sinh không thuộc dự án cụ thể nào.",
      channelSummary: "Việc chung • Không gắn dự án",
      color: "#64748b",
      isActive: false,
    },
    select: { id: true, slug: true, name: true, color: true },
  });
}
