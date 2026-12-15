import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/auth";
import type { Prisma } from "@/generated/prisma/client";
import {
  ACCESS_TIER_META,
  getUserAccessTier,
  isLeaderAdmin,
  isProjectLeadFor,
  type AccessTier,
} from "@/lib/access-tier";

export {
  ACCESS_TIER_META,
  getUserAccessTier,
  isLeaderAdmin,
  isProjectLeadFor,
  type AccessTier,
};

/**
 * Trả về bộ lọc Prisma ProjectWhereInput theo nguyên tắc:
 * - LEADER: thấy toàn bộ dự án.
 * - MEMBER: chỉ thấy dự án mình tham gia (ProjectMember) hoặc có task gán cho mình.
 */
export function buildProjectVisibilityWhere(
  user: Pick<AuthUser, "id" | "role">
): Prisma.ProjectWhereInput {
  if (user.role === "LEADER") {
    return { isActive: true };
  }

  return {
    isActive: true,
    OR: [
      { members: { some: { userId: user.id } } },
      {
        tasks: {
          some: {
            deletedAt: null,
            OR: [
              { assigneeId: user.id },
              { assignees: { some: { userId: user.id } } },
              { requesterId: user.id },
            ],
          },
        },
      },
    ],
  };
}

/**
 * Trả về bộ lọc Prisma TaskWhereInput đảm bảo:
 * - Luôn ẩn task đã xóa mềm (deletedAt: null).
 * - LEADER: thấy mọi task của mọi dự án.
 * - MEMBER: thấy TẤT CẢ task của các dự án mình có scope PROJECT_WIDE
 *           + chỉ thấy task được gán/đặt bởi mình ở dự án scope ASSIGNED_ONLY;
 *           ẩn hoàn toàn các dự án khác!
 */
export function buildTaskVisibilityWhere(
  user: AuthUser,
  specificProjectId?: string
): Prisma.TaskWhereInput {
  if (user.role === "LEADER") {
    return specificProjectId
      ? { deletedAt: null, projectId: specificProjectId }
      : { deletedAt: null };
  }

  const visibilityRule: Prisma.TaskWhereInput = {
    deletedAt: null,
    OR: [
      { assigneeId: user.id },
      { assignees: { some: { userId: user.id } } },
      { requesterId: user.id },
      {
        parentTask: {
          OR: [
            { assigneeId: user.id },
            { assignees: { some: { userId: user.id } } },
            {
              AND: [
                { assigneeId: null },
                { assignees: { none: {} } },
                { requesterId: user.id },
              ],
            },
          ],
        },
      },
      {
        project: {
          members: {
            some: {
              userId: user.id,
              scope: "PROJECT_WIDE",
            },
          },
        },
      },
    ],
  };

  if (!specificProjectId) {
    return visibilityRule;
  }

  return {
    AND: [{ projectId: specificProjectId, deletedAt: null }, visibilityRule],
  };
}

export async function canAccessProject(
  user: AuthUser,
  projectId: string
): Promise<boolean> {
  if (user.role === "LEADER") return true;

  const found = await prisma.project.findFirst({
    where: {
      id: projectId,
      ...buildProjectVisibilityWhere(user),
    },
    select: { id: true },
  });

  return Boolean(found);
}

/**
 * Kiểm tra quyền quản trị cấu trúc & điều phối dự án (Cấp 1 — Leader/Admin HOẶC Cấp 2 — Người phụ trách dự án đó).
 * Cấp 3 (chỉ có task được giao trong dự án) trả về `false` — không được sửa cấu trúc dự án hay giao việc chung trong dự án.
 */
export async function canManageProject(
  user: Pick<AuthUser, "id" | "role"> & { leadProjectIds?: string[] },
  projectId: string
): Promise<boolean> {
  if (user.role === "LEADER") return true;
  if (Array.isArray(user.leadProjectIds)) {
    return user.leadProjectIds.includes(projectId);
  }
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.id } },
    select: { scope: true },
  });
  return membership?.scope === "PROJECT_WIDE";
}

export async function canAccessTask(
  user: AuthUser,
  taskId: string
): Promise<boolean> {
  if (user.role === "LEADER") return true;

  const found = await prisma.task.findFirst({
    where: {
      id: taskId,
      ...buildTaskVisibilityWhere(user),
    },
    select: { id: true },
  });

  return Boolean(found);
}

/**
 * Kiểm tra quyền đọc tệp đính kèm (`AssetLink`) gắn trên `taskId`.
 * Ngoài quyền xem trực tiếp task đó, nhân sự được giao đơn con (vd: đơn Order Media)
 * cũng được phép xem ảnh demo / tư liệu tham khảo đính trên bài viết gốc (`parentTask`).
 */
export async function canReadTaskAsset(
  user: AuthUser,
  taskId: string
): Promise<boolean> {
  if (await canAccessTask(user, taskId)) return true;

  const childAllowed = await prisma.task.findFirst({
    where: {
      AND: [{ parentTaskId: taskId }, buildTaskVisibilityWhere(user)],
    },
    select: { id: true },
  });

  return Boolean(childAllowed);
}

/**
 * Trả về danh sách projectId user được quyền thấy.
 * Trả về `null` nếu là LEADER (được thấy toàn bộ dự án đang hoạt động).
 */
export async function getAccessibleProjectIds(
  user: Pick<AuthUser, "id" | "role">
): Promise<string[] | null> {
  if (user.role === "LEADER") return null;

  const rows = await prisma.project.findMany({
    where: buildProjectVisibilityWhere(user),
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
