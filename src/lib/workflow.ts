import type { TaskStatus, TaskType, UserRole } from "@/generated/prisma/client";

export interface WorkflowTaskLike {
  taskType: TaskType;
  isMediaOrder?: boolean | null;
  status?: TaskStatus | string;
  requesterId?: string | null;
  requester?: { id: string; name?: string; role?: UserRole | string } | null;
  assigneeId?: string | null;
  assignee?: { id: string } | null;
  assignees?: Array<{ userId?: string; user?: { id: string } }> | null;
  parentTaskId?: string | null;
  parentTask?: {
    id: string;
    code?: string;
    title?: string;
    assigneeId?: string | null;
    requesterId?: string | null;
    assignees?: Array<{ userId?: string; user?: { id: string } }> | null;
    project?: { slug: string } | null;
  } | null;
}

/**
 * Xác định đầu việc có phải sản phẩm Media (Design ảnh / Quay dựng video / Order Media) hay không.
 */
export function isMediaDeliverableTask(task: {
  taskType: TaskType;
  isMediaOrder?: boolean | null;
}): boolean {
  return (
    Boolean(task.isMediaOrder) ||
    task.taskType === "MEDIA_IMAGE" ||
    task.taskType === "MEDIA_VIDEO"
  );
}

function collectTaskAssigneeIdSet(task: WorkflowTaskLike): Set<string> {
  const set = new Set<string>();
  if (task.assigneeId) set.add(task.assigneeId);
  if (task.assignee?.id) set.add(task.assignee.id);
  if (Array.isArray(task.assignees)) {
    for (const entry of task.assignees) {
      const uid = entry.user?.id || entry.userId;
      if (uid) set.add(uid);
    }
  }
  return set;
}

/**
 * Trả về danh sách userId có quyền check vòng 1 (Người đặt đơn Order + PIC bài viết gốc).
 * Không bao gồm người đang trực tiếp thực hiện đơn Media này (trừ khi họ là Leader).
 */
export function getRound1ReviewerIds(task: WorkflowTaskLike): string[] {
  const assignees = collectTaskAssigneeIdSet(task);
  const candidates = new Set<string>();

  const reqId = task.requester?.id || task.requesterId || null;
  const requesterIsLeader = task.requester?.role === "LEADER";
  // Leader đã có quyền duyệt tổng ở tầng 2; tránh đưa Leader vào danh sách nhắc/check vòng 1
  if (reqId && !requesterIsLeader && !assignees.has(reqId)) {
    candidates.add(reqId);
  }

  if (task.parentTask) {
    const parentPics = new Set<string>();
    if (task.parentTask.assigneeId) parentPics.add(task.parentTask.assigneeId);
    if (Array.isArray(task.parentTask.assignees)) {
      for (const a of task.parentTask.assignees) {
        const uid = a.user?.id || a.userId;
        if (uid) parentPics.add(uid);
      }
    }
    if (parentPics.size === 0 && task.parentTask.requesterId) {
      parentPics.add(task.parentTask.requesterId);
    }
    for (const picId of parentPics) {
      if (!assignees.has(picId)) {
        candidates.add(picId);
      }
    }
  }

  return Array.from(candidates);
}

/**
 * Xác định khi Media bấm "Nộp / Gửi duyệt" thì đơn có đi qua vòng 1 (REQUESTER_REVIEW)
 * cho Người Order / Phụ trách dự án check trước hay đẩy thẳng lên Leader (WAITING_APPROVAL).
 */
export function shouldRouteToRequesterReview(
  task: WorkflowTaskLike,
  submitterUserId?: string | null,
  submitterRole?: UserRole | string | null
): boolean {
  if (!isMediaDeliverableTask(task)) return false;
  if (submitterRole === "LEADER") return false;

  const round1Ids = getRound1ReviewerIds(task);
  if (round1Ids.length === 0) return false;

  // Nếu người bấm nộp chính là người nằm trong danh sách check vòng 1 (VD: người Order tự bấm gửi) -> đẩy thẳng Leader
  if (submitterUserId && round1Ids.includes(submitterUserId)) {
    return false;
  }

  return true;
}

/**
 * Kiểm tra user hiện tại có quyền check vòng 1 & bấm Trả Media sửa / Chốt nhận / Đẩy lên Leader hay không.
 * - LEADER: luôn có quyền can thiệp mọi lúc.
 * - MEMBER: chỉ áp dụng cho đơn Media (isMediaDeliverableTask) mà họ là Người Order hoặc PIC bài viết gốc.
 */
export function canUserReviewRound1(
  task: WorkflowTaskLike,
  user: { id: string; role: UserRole | string }
): boolean {
  if (user.role === "LEADER") return true;
  if (!isMediaDeliverableTask(task)) {
    return false;
  }
  const round1Ids = getRound1ReviewerIds(task);
  return round1Ids.includes(user.id);
}

/**
 * Nhãn ngắn gọn cho nút nộp bài của nhân sự (Media thấy "Gửi [Tên người Order] check" thay vì "Gửi Leader duyệt").
 */
export function getSubmitReviewButtonLabel(
  task: WorkflowTaskLike,
  currentUserId?: string | null,
  currentUserRole?: UserRole | string | null
): {
  routesToRequester: boolean;
  label: string;
  revisionLabel: string;
  shortHint: string;
} {
  const routesToRequester = shouldRouteToRequesterReview(
    task,
    currentUserId,
    currentUserRole
  );
  if (routesToRequester) {
    const reqName =
      task.requester?.role === "LEADER" ? "" : task.requester?.name?.trim();
    const targetLabel = reqName || (task.parentTask ? "PIC bài gốc" : "người Order");
    return {
      routesToRequester: true,
      label: `Gửi ${targetLabel} check`,
      revisionLabel: `Gửi lại ${targetLabel} check`,
      shortHint: `Nộp thành phẩm cho ${targetLabel} kiểm tra vòng 1 trước khi trình Leader`,
    };
  }
  return {
    routesToRequester: false,
    label: "Gửi Leader duyệt",
    revisionLabel: "Gửi duyệt lại",
    shortHint: "Nộp thành phẩm lên hàng đợi Leader duyệt chốt cuối",
  };
}
