import type { Prisma } from "@/generated/prisma/client";
import {
  buildAssetImagePath,
  buildCommentAttachmentPath,
  isDataImageUri,
} from "@/lib/inline-media";

/**
 * Prisma include dùng chung cho danh sách & thẻ công việc (Projects, Outputs, Media Orders, AI Check).
 * Tuyệt đối KHÔNG select các cột `inlineData` / `inlineAttachmentData` chứa Base64 nặng
 * để tránh kéo hàng MB dữ liệu ảnh qua băng thông Neon trong mọi truy vấn danh sách.
 */
export const TASK_ASSIGNEE_USER_SELECT = {
  id: true,
  name: true,
  title: true,
  avatarColor: true,
  pirateCharacter: true,
  departmentScope: true,
} satisfies Prisma.UserSelect;

export const ASSET_LINK_LIGHT_SELECT = {
  id: true,
  taskId: true,
  kind: true,
  label: true,
  url: true,
  version: true,
  sortOrder: true,
  createdById: true,
  createdAt: true,
} satisfies Prisma.AssetLinkSelect;

export const ASSET_LINK_DETAIL_SELECT = {
  ...ASSET_LINK_LIGHT_SELECT,
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.AssetLinkSelect;

export const TASK_COMMENT_AUTHOR_SELECT = {
  id: true,
  name: true,
  role: true,
  avatarColor: true,
  pirateCharacter: true,
} satisfies Prisma.UserSelect;

export const TASK_COMMENT_LIGHT_SELECT = {
  id: true,
  taskId: true,
  authorId: true,
  content: true,
  attachmentUrl: true,
  qcFlagsJson: true,
  isExternal: true,
  externalAuthorName: true,
  externalDepartment: true,
  createdAt: true,
  author: {
    select: TASK_COMMENT_AUTHOR_SELECT,
  },
} satisfies Prisma.TaskCommentSelect;

export const TASK_CARD_INCLUDE = {
  project: {
    select: { id: true, slug: true, name: true, color: true },
  },
  assignee: {
    select: TASK_ASSIGNEE_USER_SELECT,
  },
  assignees: {
    orderBy: { assignedAt: "asc" },
    include: {
      user: { select: TASK_ASSIGNEE_USER_SELECT },
    },
  },
  requester: {
    select: {
      id: true,
      name: true,
      role: true,
      title: true,
      avatarColor: true,
      pirateCharacter: true,
    },
  },
  reviewer: { select: { id: true, name: true } },
  parentTask: {
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      isTrackingOnly: true,
      assigneeId: true,
      requesterId: true,
      assignees: { select: { userId: true } },
      project: { select: { slug: true } },
    },
  },
  childTasks: {
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      taskType: true,
      isMediaOrder: true,
      isTrackingOnly: true,
    },
  },
  sourceTask: {
    select: {
      id: true,
      code: true,
      title: true,
      platform: true,
      project: { select: { id: true, slug: true, name: true, color: true } },
    },
  },
  assets: {
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
    select: ASSET_LINK_LIGHT_SELECT,
  },
  _count: { select: { comments: true } },
} satisfies Prisma.TaskInclude;

/**
 * Phiên bản `TASK_CARD_INCLUDE` kèm thêm 5 bình luận gần nhất của chính task
 * và 3 bình luận gần nhất của bài viết gốc `parentTask` (dùng cho Outputs Hub, Review & Nhật Ký Media).
 */
export const TASK_WITH_RECENT_COMMENTS_INCLUDE = {
  ...TASK_CARD_INCLUDE,
  parentTask: {
    select: {
      ...TASK_CARD_INCLUDE.parentTask.select,
      comments: {
        orderBy: { createdAt: "desc" },
        take: 3,
        select: TASK_COMMENT_LIGHT_SELECT,
      },
    },
  },
  comments: {
    orderBy: { createdAt: "desc" },
    take: 5,
    select: TASK_COMMENT_LIGHT_SELECT,
  },
} satisfies Prisma.TaskInclude;

/**
 * Phiên bản đầy đủ nhất dùng cho Task Drawer / chi tiết đầu việc (`GET /api/tasks/[id]`).
 */
export const TASK_DETAIL_INCLUDE = {
  project: TASK_CARD_INCLUDE.project,
  assignee: TASK_CARD_INCLUDE.assignee,
  assignees: TASK_CARD_INCLUDE.assignees,
  requester: TASK_CARD_INCLUDE.requester,
  reviewer: TASK_CARD_INCLUDE.reviewer,
  parentTask: {
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      isTrackingOnly: true,
      assigneeId: true,
      requesterId: true,
      assignees: { select: { userId: true } },
      caption: true,
      platform: true,
      postFormat: true,
      fbPostLayout: true,
      project: { select: { slug: true } },
      assets: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
        select: ASSET_LINK_DETAIL_SELECT,
      },
      comments: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: TASK_COMMENT_LIGHT_SELECT,
      },
    },
  },
  sourceTask: TASK_CARD_INCLUDE.sourceTask,
  childTasks: {
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      taskType: true,
      isMediaOrder: true,
      isTrackingOnly: true,
      dueAt: true,
      requesterId: true,
      requesterCheckedAt: true,
      requesterCheckedByName: true,
      assignee: { select: TASK_ASSIGNEE_USER_SELECT },
      assignees: {
        orderBy: { assignedAt: "asc" },
        include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
      },
      requester: {
        select: { id: true, name: true, role: true },
      },
    },
  },
  assets: {
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
    select: ASSET_LINK_DETAIL_SELECT,
  },
  comments: {
    orderBy: { createdAt: "asc" },
    select: TASK_COMMENT_LIGHT_SELECT,
  },
  activityLogs: {
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      actor: {
        select: {
          id: true,
          name: true,
          avatarColor: true,
          pirateCharacter: true,
        },
      },
    },
  },
} satisfies Prisma.TaskInclude;

/**
 * Fallback an toàn: rút gọn `AssetLink` / `TaskComment` nếu vẫn còn bản ghi cũ chưa kịp migrate
 * dạng `data:image/...` thành đường dẫn API có HTTP cache dài hạn.
 */
export function rewriteInlineAssetUrl(assetId: string, url: string): string {
  if (isDataImageUri(url)) {
    return buildAssetImagePath(assetId);
  }
  return url;
}

export function rewriteInlineCommentAttachmentUrl(
  commentId: string,
  attachmentUrl: string | null | undefined,
  publicOrderCode?: string | null
): string | null {
  if (!attachmentUrl) return null;
  if (isDataImageUri(attachmentUrl)) {
    return buildCommentAttachmentPath(commentId, publicOrderCode);
  }
  if (
    publicOrderCode &&
    attachmentUrl.startsWith("/api/comments/") &&
    !attachmentUrl.includes("code=")
  ) {
    return buildCommentAttachmentPath(commentId, publicOrderCode);
  }
  return attachmentUrl;
}

export function sanitizeTaskAssets<
  T extends {
    assets?: Array<{ id: string; url: string }>;
    comments?: Array<{ id: string; attachmentUrl?: string | null }>;
    parentTask?: {
      id?: string;
      assets?: Array<{ id: string; url: string }>;
      comments?: Array<{ id: string; attachmentUrl?: string | null }>;
    } | null;
  },
>(task: T): T {
  let changed = false;
  let nextAssets = task.assets;
  if (task.assets && task.assets.length > 0) {
    let assetsChanged = false;
    const mapped = task.assets.map((a) => {
      const rewritten = rewriteInlineAssetUrl(a.id, a.url);
      if (rewritten !== a.url) {
        assetsChanged = true;
        return { ...a, url: rewritten };
      }
      return a;
    });
    if (assetsChanged) {
      nextAssets = mapped;
      changed = true;
    }
  }

  let nextParentTask = task.parentTask;
  if (task.parentTask) {
    let parentChanged = false;
    let nextParentAssets = task.parentTask.assets;
    if (task.parentTask.assets && task.parentTask.assets.length > 0) {
      let parentAssetsChanged = false;
      const mapped = task.parentTask.assets.map((a) => {
        const rewritten = rewriteInlineAssetUrl(a.id, a.url);
        if (rewritten !== a.url) {
          parentAssetsChanged = true;
          return { ...a, url: rewritten };
        }
        return a;
      });
      if (parentAssetsChanged) {
        nextParentAssets = mapped;
        parentChanged = true;
      }
    }

    let nextParentComments = task.parentTask.comments;
    if (task.parentTask.comments && task.parentTask.comments.length > 0) {
      let parentCommentsChanged = false;
      const mapped = task.parentTask.comments.map((c) => {
        if (!c.attachmentUrl) return c;
        const rewritten = rewriteInlineCommentAttachmentUrl(c.id, c.attachmentUrl);
        if (rewritten !== c.attachmentUrl) {
          parentCommentsChanged = true;
          return { ...c, attachmentUrl: rewritten };
        }
        return c;
      });
      if (parentCommentsChanged) {
        nextParentComments = mapped;
        parentChanged = true;
      }
    }

    if (parentChanged) {
      nextParentTask = {
        ...task.parentTask,
        ...(nextParentAssets !== task.parentTask.assets
          ? { assets: nextParentAssets }
          : {}),
        ...(nextParentComments !== task.parentTask.comments
          ? { comments: nextParentComments }
          : {}),
      };
      changed = true;
    }
  }

  let nextComments = task.comments;
  if (task.comments && task.comments.length > 0) {
    let commentsChanged = false;
    const mapped = task.comments.map((c) => {
      if (!c.attachmentUrl) return c;
      const rewritten = rewriteInlineCommentAttachmentUrl(c.id, c.attachmentUrl);
      if (rewritten !== c.attachmentUrl) {
        commentsChanged = true;
        return { ...c, attachmentUrl: rewritten };
      }
      return c;
    });
    if (commentsChanged) {
      nextComments = mapped;
      changed = true;
    }
  }

  if (!changed) return task;
  return {
    ...task,
    ...(nextAssets !== task.assets ? { assets: nextAssets } : {}),
    ...(nextParentTask !== task.parentTask ? { parentTask: nextParentTask } : {}),
    ...(nextComments !== task.comments ? { comments: nextComments } : {}),
  };
}

export function sanitizeTasksAssets<
  T extends {
    assets?: Array<{ id: string; url: string }>;
    comments?: Array<{ id: string; attachmentUrl?: string | null }>;
    parentTask?: {
      id?: string;
      assets?: Array<{ id: string; url: string }>;
      comments?: Array<{ id: string; attachmentUrl?: string | null }>;
    } | null;
  },
>(tasks: T[]): T[] {
  return tasks.map((t) => sanitizeTaskAssets(t));
}

/**
 * Projection gọn cho danh sách `Project` ở các trang không cần JSON lớn (`overviewJson`, `contentMatrixJson`).
 */
export const SIMPLE_PROJECT_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  channelSummary: true,
  masterResourceUrl: true,
  masterResourceNote: true,
  weeklySocialTarget: true,
  weeklyAdsTarget: true,
  weeklyVideoTarget: true,
  weeklyImageTarget: true,
  kpiNote: true,
  color: true,
  isActive: true,
} satisfies Prisma.ProjectSelect;
