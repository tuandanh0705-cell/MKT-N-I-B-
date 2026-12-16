import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { safeDeleteBlobUrls } from "@/lib/blob-storage";
import {
  canAccessProject,
  canAccessTask,
  canManageProject,
} from "@/lib/permissions";
import { createNotification } from "@/lib/notifications";
import { evaluateOrderTiming } from "@/lib/dates";
import { buildFieldDiffs, recordActivity } from "@/lib/activity";
import { normalizeSubtasks } from "@/lib/subtasks";
import { normalizeMediaBriefItems } from "@/lib/media-brief";
import {
  buildTaskAppUrl,
  isNoProjectSlug,
  taskRequiresLeaderApproval,
} from "@/lib/constants";
import {
  canUserReviewRound1,
  getRound1ReviewerIds,
  isMediaDeliverableTask,
  shouldRouteToRequesterReview,
} from "@/lib/workflow";
import {
  ensureNoProjectBucket,
  isNoProjectInput,
} from "@/lib/no-project-server";
import { TASK_DETAIL_INCLUDE, sanitizeTaskAssets } from "@/lib/task-queries";
import { parseAssigneeIdsFromBody } from "@/lib/task-assignees";
import {
  buildAssetImagePath,
  buildUploadedVideoAssetPath,
  extractUploadedVideoAssetId,
  isDataImageUri,
} from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
import {
  VALID_TASK_PRIORITIES,
  VALID_TASK_STATUSES,
  VALID_TASK_TYPES,
  normalizeSafeExternalHttpUrl,
  parseOptionalDate,
  parseSafeInt,
  sanitizeInternalPath,
} from "@/lib/workflow-server";
import type {
  ActivityAction,
  AssetKind,
  Prisma,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@/generated/prisma/client";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const allowed = await canAccessTask(user, id);
  if (!allowed) {
    return NextResponse.json(
      { error: "Không tìm thấy công việc hoặc bạn không có quyền xem." },
      { status: 403 }
    );
  }

  const task = await prisma.task.findUnique({
    where: { id },
    include: TASK_DETAIL_INCLUDE,
  });

  if (!task || task.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy công việc hoặc đã bị xóa." },
      { status: 404 }
    );
  }

  return NextResponse.json({ task: sanitizeTaskAssets(task) });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const allowed = await canAccessTask(user, id);
  if (!allowed) {
    return NextResponse.json(
      { error: "Bạn không có quyền cập nhật công việc này." },
      { status: 403 }
    );
  }

  const existing = await prisma.task.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, slug: true, name: true } },
      assignees: { select: { userId: true } },
      requester: { select: { id: true, name: true, role: true } },
      parentTask: {
        select: {
          id: true,
          code: true,
          title: true,
          assigneeId: true,
          requesterId: true,
          assignees: { select: { userId: true } },
          project: { select: { slug: true } },
        },
      },
    },
  });
  if (!existing || existing.deletedAt) {
    return NextResponse.json(
      { error: "Không tìm thấy công việc hoặc đã bị xóa." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const action = typeof body.action === "string" ? body.action : undefined;

    // ------------------------------------------------------------------
    // GIAI ĐOẠN A: Xác thực toàn bộ dữ liệu & quyền nghiệp vụ TRƯỚC KHI ghi DB
    // (Tránh ghi dở ảnh / comment / thông báo nếu request bị từ chối 400/403)
    // ------------------------------------------------------------------
    const updateData: Record<string, unknown> = {};
    const isRound1NonLeaderAction =
      user.role !== "LEADER" &&
      (action === "REQUESTER_APPROVE_FINAL" ||
        action === "REQUESTER_ESCALATE_TO_LEADER");

    if (body.title !== undefined && String(body.title).trim()) {
      updateData.title = String(body.title).trim();
    }
    if (body.description !== undefined) {
      updateData.description = body.description ? String(body.description) : null;
    }
    if (body.caption !== undefined) {
      updateData.caption = body.caption ? String(body.caption) : null;
    }
    if (body.platform !== undefined) updateData.platform = String(body.platform);
    if (body.publishChannel !== undefined) {
      updateData.publishChannel = body.publishChannel
        ? String(body.publishChannel).trim()
        : null;
    }
    if (body.taskType !== undefined && !isRound1NonLeaderAction) {
      const nextType = String(body.taskType);
      if (!VALID_TASK_TYPES.has(nextType as TaskType)) {
        return NextResponse.json(
          { error: "Loại công việc không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.taskType = nextType as TaskType;
    }
    if (body.isMediaOrder !== undefined && !isRound1NonLeaderAction) {
      updateData.isMediaOrder = Boolean(body.isMediaOrder);
    }
    if (body.isOutsideDepartment !== undefined) {
      updateData.isOutsideDepartment = Boolean(body.isOutsideDepartment);
    }
    if (body.externalSenderName !== undefined) {
      updateData.externalSenderName = body.externalSenderName
        ? String(body.externalSenderName).trim().slice(0, 120)
        : null;
    }
    if (body.externalDepartment !== undefined) {
      updateData.externalDepartment = body.externalDepartment
        ? String(body.externalDepartment).trim().slice(0, 120)
        : null;
    }
    if (body.externalContact !== undefined) {
      updateData.externalContact = body.externalContact
        ? String(body.externalContact).trim().slice(0, 160)
        : null;
    }
    if (body.externalPublicNote !== undefined) {
      updateData.externalPublicNote = body.externalPublicNote
        ? String(body.externalPublicNote).trim().slice(0, 1000)
        : null;
    }
    if (body.priority !== undefined) {
      const nextPriority = String(body.priority);
      if (!VALID_TASK_PRIORITIES.has(nextPriority as TaskPriority)) {
        return NextResponse.json(
          { error: "Mức ưu tiên không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.priority = nextPriority as TaskPriority;
    }
    if (body.quantity !== undefined) {
      const parsedQty = parseSafeInt(body.quantity, { min: 1, max: 9999 });
      if (!parsedQty.ok) {
        return NextResponse.json(
          { error: "Số lượng công việc không hợp lệ (1–9999)." },
          { status: 400 }
        );
      }
      updateData.quantity = parsedQty.value;
    }

    if (body.projectId !== undefined) {
      if (isNoProjectInput(body.projectId)) {
        const noProj = await ensureNoProjectBucket();
        if (noProj.id !== existing.projectId) {
          updateData.projectId = noProj.id;
        }
      } else if (String(body.projectId) !== existing.projectId) {
        const nextProjAllowed = await canAccessProject(user, String(body.projectId));
        if (!nextProjAllowed) {
          return NextResponse.json(
            { error: "Bạn không có quyền chuyển việc sang dự án này." },
            { status: 403 }
          );
        }
        updateData.projectId = String(body.projectId);
      }
    }

    if (body.plannedDate !== undefined) {
      if (body.plannedDate === null || body.plannedDate === "") {
        updateData.plannedDate = null;
      } else {
        const cleanedPlan = String(body.plannedDate).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedPlan)) {
          return NextResponse.json(
            { error: "Định dạng ngày dự kiến làm không hợp lệ (YYYY-MM-DD)." },
            { status: 400 }
          );
        }
        updateData.plannedDate = cleanedPlan;
      }
    }

    if (body.dueAt !== undefined || body.isOutsideDepartment !== undefined) {
      let parsedDue = existing.dueAt;
      if (body.dueAt !== undefined) {
        const res = parseOptionalDate(body.dueAt);
        if (!res.ok) {
          return NextResponse.json(
            { error: "Định dạng Deadline không hợp lệ." },
            { status: 400 }
          );
        }
        parsedDue = res.date;
        updateData.dueAt = parsedDue;
      }
      const outside =
        body.isOutsideDepartment !== undefined
          ? Boolean(body.isOutsideDepartment)
          : existing.isOutsideDepartment;
      const timing = evaluateOrderTiming(parsedDue, outside);
      updateData.isRushOrder = timing.isRushOrder;
    }

    if (body.scheduledPublishAt !== undefined) {
      const res = parseOptionalDate(body.scheduledPublishAt);
      if (!res.ok) {
        return NextResponse.json(
          { error: "Định dạng ngày đăng không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.scheduledPublishAt = res.date;
    }
    if (body.qcChecklistJson !== undefined) {
      updateData.qcChecklistJson = body.qcChecklistJson;
    }
    if (body.subtasksJson !== undefined) {
      updateData.subtasksJson = normalizeSubtasks(
        body.subtasksJson
      ) as unknown as Prisma.InputJsonValue;
    }
    if (body.mediaBriefItemsJson !== undefined) {
      const normalizedBriefItems = normalizeMediaBriefItems(
        body.mediaBriefItemsJson
      );
      updateData.mediaBriefItemsJson =
        normalizedBriefItems as unknown as Prisma.InputJsonValue;
      if (normalizedBriefItems.length > 0 && body.quantity === undefined) {
        updateData.quantity = normalizedBriefItems.length;
      }
    }
    if (body.tiktokMetaJson !== undefined) {
      updateData.tiktokMetaJson =
        body.tiktokMetaJson && typeof body.tiktokMetaJson === "object"
          ? (body.tiktokMetaJson as Prisma.InputJsonValue)
          : null;
    }
    if (body.contentPillar !== undefined) {
      updateData.contentPillar = body.contentPillar ? String(body.contentPillar) : null;
    }
    if (body.campaignWeek !== undefined) {
      if (body.campaignWeek === null || body.campaignWeek === "") {
        updateData.campaignWeek = null;
      } else {
        const parsedWeek = parseSafeInt(body.campaignWeek, { min: 1, max: 520 });
        if (!parsedWeek.ok) {
          return NextResponse.json(
            { error: "Tuần chiến dịch không hợp lệ." },
            { status: 400 }
          );
        }
        updateData.campaignWeek = parsedWeek.value;
      }
    }
    if (body.contentAngle !== undefined) {
      updateData.contentAngle = body.contentAngle ? String(body.contentAngle) : null;
    }
    if (body.postFormat !== undefined) {
      updateData.postFormat = body.postFormat ? String(body.postFormat) : null;
    }
    if (body.mediaDueAt !== undefined) {
      const res = parseOptionalDate(body.mediaDueAt);
      if (!res.ok) {
        return NextResponse.json(
          { error: "Định dạng deadline Media không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.mediaDueAt = res.date;
    }
    if (body.productLink !== undefined) {
      updateData.productLink = body.productLink ? String(body.productLink).trim() : null;
    }
    if (body.isAired !== undefined) {
      updateData.isAired = Boolean(body.isAired);
    }
    if (body.matrixIdeaId !== undefined) {
      updateData.matrixIdeaId = body.matrixIdeaId ? String(body.matrixIdeaId) : null;
    }
    if (body.fbPostLayout !== undefined) {
      updateData.fbPostLayout = String(body.fbPostLayout || "SINGLE_SQUARE");
    }
    if (body.proposedBriefDueAt !== undefined) {
      const res = parseOptionalDate(body.proposedBriefDueAt);
      if (!res.ok) {
        return NextResponse.json(
          { error: "Định dạng hạn đề xuất Brief không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.proposedBriefDueAt = res.date;
    }
    if (body.proposedPublishAt !== undefined) {
      const res = parseOptionalDate(body.proposedPublishAt);
      if (!res.ok) {
        return NextResponse.json(
          { error: "Định dạng ngày đăng đề xuất không hợp lệ." },
          { status: 400 }
        );
      }
      updateData.proposedPublishAt = res.date;
    }
    if (body.timelineNote !== undefined) {
      updateData.timelineNote = body.timelineNote ? String(body.timelineNote) : null;
    }

    // Kiểm tra quyền & trạng thái cho mọi action / status TRƯỚC KHI ghi bất kỳ bảng nào
    const effectiveType =
      (updateData.taskType as TaskType | undefined) ?? existing.taskType;
    const effectiveIsMedia =
      (updateData.isMediaOrder as boolean | undefined) ?? existing.isMediaOrder;
    const needsApproval =
      taskRequiresLeaderApproval(existing) ||
      taskRequiresLeaderApproval({
        taskType: effectiveType,
        isMediaOrder: effectiveIsMedia,
      });

    if (
      action === "APPROVE_TIMELINE" ||
      action === "REJECT_TIMELINE" ||
      action === "APPROVE_BRIEF" ||
      action === "REQUEST_EXTERNAL_INFO" ||
      action === "APPROVE"
    ) {
      if (user.role !== "LEADER") {
        const msg =
          action === "APPROVE_TIMELINE"
            ? "Chỉ Leader mới có quyền duyệt đồng bộ Timeline chính thức."
            : action === "REJECT_TIMELINE"
              ? "Chỉ Leader mới có quyền từ chối đề xuất Timeline."
              : action === "APPROVE_BRIEF"
                ? "Chỉ Leader mới có quyền duyệt Brief."
                : action === "REQUEST_EXTERNAL_INFO"
                  ? "Chỉ Leader mới có quyền cập nhật phản hồi tiếp nhận đơn."
                  : "Chỉ Leader mới có quyền duyệt Final.";
        return NextResponse.json({ error: msg }, { status: 403 });
      }
    } else if (action === "SUBMIT_FOR_REVIEW") {
      if (existing.status === "BRIEF_REVIEW" && user.role !== "LEADER") {
        return NextResponse.json(
          {
            error:
              "Brief đang chờ Leader duyệt — chưa thể chuyển sang gửi duyệt thành phẩm.",
          },
          { status: 400 }
        );
      }
    } else if (action === "REQUESTER_APPROVE_FINAL") {
      if (user.role !== "LEADER") {
        return NextResponse.json(
          {
            error:
              "Chỉ Leader / Admin (Cấp 1) mới có quyền duyệt Final cuối cùng. Sau khi kiểm tra vòng 1 đạt, vui lòng bấm 'Đạt → Gửi Leader duyệt cuối'.",
          },
          { status: 403 }
        );
      }
    } else if (action === "REQUESTER_ESCALATE_TO_LEADER") {
      if (!canUserReviewRound1(existing, user)) {
        return NextResponse.json(
          {
            error:
              "Chỉ Người đặt đơn, người phụ trách task gốc hoặc Leader mới có quyền xác nhận vòng 1 và gửi Leader duyệt cuối.",
          },
          { status: 403 }
        );
      }
      if (
        user.role !== "LEADER" &&
        (!isMediaDeliverableTask(existing) ||
          existing.status !== "REQUESTER_REVIEW")
      ) {
        return NextResponse.json(
          {
            error:
              "Chỉ đơn Media đang ở trạng thái chờ kiểm tra vòng 1 mới thực hiện được thao tác này.",
          },
          { status: 400 }
        );
      }
    } else if (action === "REQUEST_REVISION") {
      const isLeaderAction = user.role === "LEADER";
      const canRequesterRevise =
        !isLeaderAction &&
        canUserReviewRound1(existing, user) &&
        (existing.status === "REQUESTER_REVIEW" ||
          (isMediaDeliverableTask(existing) &&
            existing.status === "IN_PROGRESS"));
      if (!isLeaderAction && !canRequesterRevise) {
        return NextResponse.json(
          {
            error:
              "Chỉ Leader hoặc Người đặt đơn / PIC bài gốc (ở vòng check Media) mới có quyền yêu cầu chỉnh sửa.",
          },
          { status: 403 }
        );
      }
    } else if (action === "MARK_PUBLISHED" || action === "MARK_DONE") {
      if (
        user.role !== "LEADER" &&
        needsApproval &&
        existing.status !== "APPROVED_FINAL" &&
        existing.status !== "PUBLISHED"
      ) {
        return NextResponse.json(
          {
            error:
              action === "MARK_PUBLISHED"
                ? "Cần được Leader duyệt Final trước khi đánh dấu Đã đăng."
                : "Bài Content / Ấn phẩm Ảnh & Video cần gửi duyệt trước khi đánh dấu Hoàn tất.",
          },
          { status: 400 }
        );
      }
    } else if (body.status !== undefined) {
      const rawNextStatus = String(body.status);
      if (!VALID_TASK_STATUSES.has(rawNextStatus as TaskStatus)) {
        return NextResponse.json(
          { error: "Trạng thái công việc không hợp lệ." },
          { status: 400 }
        );
      }
      const nextStatus = rawNextStatus as TaskStatus;
      if (user.role !== "LEADER") {
        if (
          nextStatus === "APPROVED_FINAL" ||
          nextStatus === "REVISION_NEEDED" ||
          nextStatus === "REQUESTER_REVIEW"
        ) {
          return NextResponse.json(
            { error: "Chỉ Leader mới được đổi trực tiếp sang trạng thái duyệt hoặc trả sửa." },
            { status: 403 }
          );
        }
        if (
          existing.status === "BRIEF_REVIEW" &&
          nextStatus !== "BRIEF_REVIEW" &&
          nextStatus !== "DRAFT"
        ) {
          return NextResponse.json(
            { error: "Brief đang chờ Leader duyệt — không thể tự chuyển trạng thái." },
            { status: 403 }
          );
        }
        if (
          nextStatus === "WAITING_APPROVAL" &&
          shouldRouteToRequesterReview(existing, user.id, user.role)
        ) {
          return NextResponse.json(
            {
              error:
                "Đơn Media này cần gửi Người Order / PIC bài gốc kiểm tra vòng 1 trước khi lên Leader.",
            },
            { status: 400 }
          );
        }
        if (
          (nextStatus === "DONE" || nextStatus === "PUBLISHED") &&
          needsApproval &&
          existing.status !== "APPROVED_FINAL" &&
          existing.status !== "PUBLISHED"
        ) {
          return NextResponse.json(
            {
              error:
                "Bài Content / Ấn phẩm Ảnh & Video cần được duyệt Final trước khi chuyển sang Hoàn tất / Đã đăng.",
            },
            { status: 400 }
          );
        }
      }
    }

    // Kiểm tra quyền đổi người thực hiện (reassign) theo 3 cấp bậc TRƯỚC KHI ghi DB
    const existingAssigneeIdsPreCheck = new Set<string>(
      [
        existing.assigneeId,
        ...existing.assignees.map((a) => a.userId),
      ].filter((uid): uid is string => Boolean(uid))
    );
    const incomingAssigneeIdsPreCheck = isRound1NonLeaderAction
      ? undefined
      : parseAssigneeIdsFromBody(body);
    if (incomingAssigneeIdsPreCheck !== undefined && user.role !== "LEADER") {
      const nextSet = new Set(incomingAssigneeIdsPreCheck);
      const isChangingAssignees =
        nextSet.size !== existingAssigneeIdsPreCheck.size ||
        incomingAssigneeIdsPreCheck.some((uid) => !existingAssigneeIdsPreCheck.has(uid));
      if (isChangingAssignees) {
        const canReassignByProject =
          !isNoProjectSlug(existing.project.slug) &&
          (await canManageProject(user, existing.projectId));
        const canReassignOwnMediaOrder =
          isMediaDeliverableTask(existing) && existing.requesterId === user.id;
        if (!canReassignByProject && !canReassignOwnMediaOrder) {
          return NextResponse.json(
            {
              error:
                "Chỉ Leader / Admin hoặc Người phụ trách dự án (hoặc người đặt đơn Media này) mới có quyền chuyển người thực hiện.",
            },
            { status: 403 }
          );
        }
      }
    }

    // ------------------------------------------------------------------
    // GIAI ĐOẠN B: Đã xác thực hợp lệ -> thực thi các cập nhật DB & thông báo
    // ------------------------------------------------------------------
    // 0. Xóa Link đính kèm (bất kỳ thành viên nào có quyền truy cập task trong dự án đều xóa được)
    if (body.deleteAssetId) {
      const targetAssetId = String(body.deleteAssetId);
      const linkedVideo = await prisma.uploadedVideoAsset.findFirst({
        where: { assetLinkId: targetAssetId, taskId: id },
        select: { blobUrl: true },
      });
      await prisma.assetLink.deleteMany({
        where: {
          id: targetAssetId,
          taskId: id,
        },
      });
      if (linkedVideo?.blobUrl) {
        const blobUrlToDelete = linkedVideo.blobUrl;
        after(async () => {
          try {
            const stillReferenced = await prisma.uploadedVideoAsset.count({
              where: { blobUrl: blobUrlToDelete },
            });
            if (stillReferenced === 0) {
              await safeDeleteBlobUrls([blobUrlToDelete]);
            }
          } catch {
            // Bỏ qua lỗi dọn nền
          }
        });
      }
    }

    // 1. Thêm 1 hoặc nhiều link/ảnh Google Drive / Canva / ảnh Demo mới + cập nhật thứ tự hiển thị (sortOrder)
    const incomingAssets: Array<{
      kind?: AssetKind;
      label?: string;
      url: string;
      sortOrder?: number;
    }> = [];
    if (body.newAsset && body.newAsset.url) {
      incomingAssets.push({
        kind: (body.newAsset.kind as AssetKind) || "DEMO",
        label: body.newAsset.label ? String(body.newAsset.label) : undefined,
        url: String(body.newAsset.url),
        sortOrder:
          typeof body.newAsset.sortOrder === "number" &&
          Number.isFinite(body.newAsset.sortOrder)
            ? Math.trunc(body.newAsset.sortOrder)
            : undefined,
      });
    }
    if (Array.isArray(body.newAssets)) {
      for (const item of body.newAssets.slice(0, 10)) {
        if (!item || typeof item !== "object") continue;
        const obj = item as {
          kind?: unknown;
          label?: unknown;
          url?: unknown;
          sortOrder?: unknown;
        };
        if (typeof obj.url === "string" && obj.url.trim()) {
          incomingAssets.push({
            kind: (obj.kind as AssetKind) || "DEMO",
            label: typeof obj.label === "string" ? obj.label : undefined,
            url: obj.url,
            sortOrder:
              typeof obj.sortOrder === "number" && Number.isFinite(obj.sortOrder)
                ? Math.trunc(obj.sortOrder)
                : undefined,
          });
        }
      }
    }

    const reorderAssetIds: string[] = Array.isArray(body.reorderAssetIds)
      ? Array.from(
          new Set(
            body.reorderAssetIds
              .filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0)
              .map((x: string) => x.trim())
          )
        )
      : [];

    const explicitAssetSortOrders: Array<{ id: string; sortOrder: number }> =
      Array.isArray(body.assetSortOrders)
        ? body.assetSortOrders
            .filter(
              (x: unknown): x is { id: string; sortOrder: number } =>
                Boolean(x) &&
                typeof x === "object" &&
                typeof (x as { id?: unknown }).id === "string" &&
                typeof (x as { sortOrder?: unknown }).sortOrder === "number" &&
                Number.isFinite((x as { sortOrder: number }).sortOrder)
            )
            .map((x: { id: string; sortOrder: number }) => ({
              id: x.id.trim(),
              sortOrder: Math.max(0, Math.trunc(x.sortOrder)),
            }))
        : [];

    let addedAssetsCount = 0;
    if (
      incomingAssets.length > 0 ||
      reorderAssetIds.length > 0 ||
      explicitAssetSortOrders.length > 0
    ) {
      const kindPriority: Record<AssetKind, number> = {
        FINAL: 0,
        DEMO: 1,
        PUBLISHED_LINK: 2,
        BRIEF_REF: 3,
      };
      const existingAssets = await prisma.assetLink.findMany({
        where: { taskId: id },
        select: {
          id: true,
          url: true,
          kind: true,
          sortOrder: true,
          version: true,
          createdAt: true,
        },
      });
      const existingSorted = [...existingAssets].sort((a, b) => {
        const aHas = typeof a.sortOrder === "number";
        const bHas = typeof b.sortOrder === "number";
        if (aHas && bHas && a.sortOrder !== b.sortOrder) {
          return (a.sortOrder as number) - (b.sortOrder as number);
        }
        if (aHas !== bHas) return aHas ? -1 : 1;
        const kindDiff =
          (kindPriority[a.kind] ?? 9) - (kindPriority[b.kind] ?? 9);
        if (kindDiff !== 0) return kindDiff;
        const tDiff = a.createdAt.getTime() - b.createdAt.getTime();
        if (tDiff !== 0) return tDiff;
        return a.version - b.version;
      });
      const existingById = new Map(existingSorted.map((a) => [a.id, a]));

      // 1a. Cập nhật thứ tự khi người dùng kéo thả trực tiếp danh sách ảnh đã lưu
      if (reorderAssetIds.length > 0) {
        const orderedIds: string[] = [];
        for (const aid of reorderAssetIds) {
          if (existingById.has(aid) && !orderedIds.includes(aid)) {
            orderedIds.push(aid);
          }
        }
        for (const a of existingSorted) {
          if (!orderedIds.includes(a.id)) {
            orderedIds.push(a.id);
          }
        }
        if (orderedIds.length > 0) {
          await prisma.$transaction(
            orderedIds.map((aid, idx) =>
              prisma.assetLink.updateMany({
                where: { id: aid, taskId: id },
                data: { sortOrder: idx },
              })
            )
          );
          orderedIds.forEach((aid, idx) => {
            const entry = existingById.get(aid);
            if (entry) entry.sortOrder = idx;
          });
        }
      } else if (explicitAssetSortOrders.length > 0) {
        // 1b. Cập nhật thứ tự tường minh khi lưu kết hợp ảnh cũ + ảnh nháp mới
        const validPairs = explicitAssetSortOrders.filter((p) =>
          existingById.has(p.id)
        );
        const explicitIdSet = new Set(validPairs.map((p) => p.id));
        let maxUsed = validPairs.reduce(
          (max, p) => Math.max(max, p.sortOrder),
          -1
        );
        for (const inc of incomingAssets) {
          if (typeof inc.sortOrder === "number" && inc.sortOrder >= 0) {
            maxUsed = Math.max(maxUsed, inc.sortOrder);
          }
        }
        const backfillPairs: Array<{ id: string; sortOrder: number }> = [];
        for (const a of existingSorted) {
          if (!explicitIdSet.has(a.id) && a.sortOrder === null) {
            maxUsed += 1;
            backfillPairs.push({ id: a.id, sortOrder: maxUsed });
          }
        }
        const allUpdates = [...validPairs, ...backfillPairs];
        if (allUpdates.length > 0) {
          await prisma.$transaction(
            allUpdates.map((p) =>
              prisma.assetLink.updateMany({
                where: { id: p.id, taskId: id },
                data: { sortOrder: p.sortOrder },
              })
            )
          );
          for (const p of allUpdates) {
            const entry = existingById.get(p.id);
            if (entry) entry.sortOrder = p.sortOrder;
          }
        }
      }

      // 1c. Thêm ảnh / link mới (nối tiếp đúng thứ tự sau ảnh hiện có hoặc theo sortOrder tường minh)
      if (incomingAssets.length > 0) {
        const validKinds = new Set<AssetKind>([
          "BRIEF_REF",
          "DEMO",
          "FINAL",
          "PUBLISHED_LINK",
        ]);
        const hasAnyNullSort = existingSorted.some((a) => a.sortOrder === null);
        if (
          hasAnyNullSort &&
          reorderAssetIds.length === 0 &&
          explicitAssetSortOrders.length === 0
        ) {
          // Chuẩn hóa sortOrder cho các ảnh cũ chưa có sortOrder để ảnh mới luôn nối sau cùng
          await prisma.$transaction(
            existingSorted.map((a, idx) =>
              prisma.assetLink.updateMany({
                where: { id: a.id, taskId: id },
                data: { sortOrder: idx },
              })
            )
          );
          existingSorted.forEach((a, idx) => {
            a.sortOrder = idx;
          });
        }

        const existingUrls = new Set(existingSorted.map((a) => a.url.trim()));
        const kindCounts = new Map<AssetKind, number>();
        let nextSortOrder = 0;
        for (const a of existingSorted) {
          kindCounts.set(a.kind, (kindCounts.get(a.kind) ?? 0) + 1);
          if (typeof a.sortOrder === "number" && a.sortOrder >= nextSortOrder) {
            nextSortOrder = a.sortOrder + 1;
          }
        }

        for (const item of incomingAssets) {
          const cleanedUrl = item.url.trim();
          if (!cleanedUrl) {
            continue;
          }

          const uploadedVideoId = extractUploadedVideoAssetId(cleanedUrl);
          if (uploadedVideoId) {
            const canonicalVideoUrl =
              buildUploadedVideoAssetPath(uploadedVideoId);
            if (existingUrls.has(canonicalVideoUrl)) {
              continue;
            }
            const videoRow = await prisma.uploadedVideoAsset.findUnique({
              where: { id: uploadedVideoId },
              select: {
                id: true,
                uploaderId: true,
                assetLinkId: true,
                fileName: true,
                chunkCount: true,
                _count: { select: { chunks: true } },
              },
            });
            if (
              !videoRow ||
              videoRow.uploaderId !== user.id ||
              videoRow.assetLinkId !== null ||
              videoRow._count.chunks < videoRow.chunkCount
            ) {
              continue;
            }
            const kind: AssetKind =
              item.kind && validKinds.has(item.kind) ? item.kind : "DEMO";
            const version = (kindCounts.get(kind) ?? 0) + 1;
            kindCounts.set(kind, version);
            existingUrls.add(canonicalVideoUrl);

            const resolvedSortOrder =
              typeof item.sortOrder === "number" && item.sortOrder >= 0
                ? item.sortOrder
                : nextSortOrder++;
            if (resolvedSortOrder >= nextSortOrder) {
              nextSortOrder = resolvedSortOrder + 1;
            }

            const assetLinkId = generateInlineMediaId("ast");
            await prisma.$transaction([
              prisma.assetLink.create({
                data: {
                  id: assetLinkId,
                  taskId: id,
                  kind,
                  label:
                    item.label?.trim() ||
                    videoRow.fileName ||
                    `Video Demo v${version}`,
                  url: canonicalVideoUrl,
                  version,
                  sortOrder: resolvedSortOrder,
                  createdById: user.id,
                },
                select: { id: true },
              }),
              prisma.uploadedVideoAsset.update({
                where: { id: videoRow.id },
                data: {
                  taskId: id,
                  assetLinkId,
                },
                select: { id: true },
              }),
            ]);
            addedAssetsCount += 1;
            continue;
          }

          if (cleanedUrl.startsWith("/api/assets/")) {
            continue;
          }
          const isInline = isDataImageUri(cleanedUrl);
          if (isInline && cleanedUrl.length > 650_000) {
            continue;
          }
          const resolvedUrl = isInline
            ? cleanedUrl
            : normalizeSafeExternalHttpUrl(cleanedUrl);
          if (!resolvedUrl || existingUrls.has(resolvedUrl)) {
            continue;
          }
          const kind: AssetKind =
            item.kind && validKinds.has(item.kind) ? item.kind : "DEMO";
          const version = (kindCounts.get(kind) ?? 0) + 1;
          kindCounts.set(kind, version);
          existingUrls.add(resolvedUrl);

          const resolvedSortOrder =
            typeof item.sortOrder === "number" && item.sortOrder >= 0
              ? item.sortOrder
              : nextSortOrder++;
          if (resolvedSortOrder >= nextSortOrder) {
            nextSortOrder = resolvedSortOrder + 1;
          }

          const defaultLabel =
            kind === "DEMO"
              ? isInline
                ? `Ảnh Demo v${version}`
                : `Link Demo v${version}`
              : kind === "FINAL"
                ? `Link Final v${version}`
                : kind === "PUBLISHED_LINK"
                  ? "Link bài đã đăng"
                  : "Brief / Tư liệu";

          const inlineId = isInline ? generateInlineMediaId("ast") : undefined;
          await prisma.assetLink.create({
            data: {
              ...(inlineId ? { id: inlineId } : {}),
              taskId: id,
              kind,
              label: item.label?.trim() || defaultLabel,
              url: inlineId ? buildAssetImagePath(inlineId) : resolvedUrl,
              ...(isInline ? { inlineData: cleanedUrl } : {}),
              version,
              sortOrder: resolvedSortOrder,
              createdById: user.id,
            },
            select: { id: true },
          });
          addedAssetsCount += 1;
        }
      }
    }

    const existingAssigneeIds = new Set<string>(
      [
        existing.assigneeId,
        ...existing.assignees.map((a) => a.userId),
      ].filter((uid): uid is string => Boolean(uid))
    );

    const incomingAssigneeIds = isRound1NonLeaderAction
      ? undefined
      : parseAssigneeIdsFromBody(body);
    let assigneesChanged = false;
    let nextAssigneeSyncIds: string[] | undefined;

    if (incomingAssigneeIds !== undefined) {
      const nextPrimaryId = incomingAssigneeIds[0] ?? null;
      updateData.assigneeId = nextPrimaryId;
      nextAssigneeSyncIds = incomingAssigneeIds;

      const nextSet = new Set(incomingAssigneeIds);
      if (
        nextSet.size !== existingAssigneeIds.size ||
        incomingAssigneeIds.some((uid) => !existingAssigneeIds.has(uid))
      ) {
        assigneesChanged = true;
      }

      for (const uid of incomingAssigneeIds) {
        if (!existingAssigneeIds.has(uid) && uid !== user.id) {
          const extLabel = existing.isOutsideDepartment
            ? [existing.externalDepartment, existing.externalSenderName]
                .filter(Boolean)
                .join(" — ")
            : "";
          await createNotification({
            userId: uid,
            type: "TASK_ASSIGNED",
            title: existing.isOutsideDepartment
              ? `📦 Leader giao Đơn Ngoài Team: ${existing.code}`
              : `📋 Được giao việc ${existing.code}`,
            message: `${user.name} đã giao "${existing.title}"${
              extLabel
                ? ` (Phòng ban: ${extLabel})`
                : ` (${existing.project.name})`
            } cho bạn${
              incomingAssigneeIds.length > 1
                ? ` (cùng ${incomingAssigneeIds.length} người thực hiện)`
                : ""
            }.`,
            linkUrl: `/my-work?taskId=${id}`,
            sendEmailNow: true,
            actionLabel: "Mở đơn & bắt đầu làm",
          });
        }
      }
    }

    if (action === "PROPOSE_TIMELINE") {
      updateData.timelineStatus = "PENDING_LEADER";
      updateData.timelineSubmittedAt = new Date();
      updateData.timelineSubmittedById = user.id;

      const leaders = await prisma.user.findMany({
        where: { role: "LEADER", isActive: true },
        select: { id: true },
      });
      for (const leader of leaders) {
        if (leader.id === user.id) continue;
        await createNotification({
          userId: leader.id,
          type: "TIMELINE_UPDATE",
          title: `Đề xuất Timeline bài đăng: ${existing.code}`,
          message: `${user.name} vừa cập nhật timeline chi tiết cho "${existing.title}" (${existing.project.name}) và gửi Leader duyệt.`,
          linkUrl: buildTaskAppUrl(id, existing.project.slug),
        });
      }
    } else if (action === "APPROVE_TIMELINE") {
      const nextDue = existing.proposedBriefDueAt ?? existing.dueAt;
      const nextPublish = existing.proposedPublishAt ?? existing.scheduledPublishAt;
      if (nextDue) updateData.dueAt = nextDue;
      if (nextPublish) updateData.scheduledPublishAt = nextPublish;
      updateData.timelineStatus = "APPROVED";

      const notifyUserId = existing.timelineSubmittedById || existing.assigneeId || existing.requesterId;
      if (notifyUserId && notifyUserId !== user.id) {
        await createNotification({
          userId: notifyUserId,
          type: "TIMELINE_UPDATE",
          title: `Leader đã duyệt Timeline: ${existing.code}`,
          message: `Lịch chi tiết bài "${existing.title}" đã được đồng bộ sang Timeline chính thức trên App.`,
          linkUrl: buildTaskAppUrl(id, existing.project.slug),
        });
      }
    } else if (action === "REJECT_TIMELINE") {
      updateData.timelineStatus = "REJECTED";
      const notifyUserId = existing.timelineSubmittedById || existing.assigneeId || existing.requesterId;
      if (notifyUserId && notifyUserId !== user.id) {
        await createNotification({
          userId: notifyUserId,
          type: "TIMELINE_UPDATE",
          title: `Giữ nguyên lịch App cho ${existing.code}`,
          message: `Leader giữ nguyên Timeline gốc cho "${existing.title}"${
            body.timelineNote ? `: ${String(body.timelineNote)}` : ""
          }.`,
          linkUrl: buildTaskAppUrl(id, existing.project.slug),
        });
      }
    } else if (action === "APPROVE_BRIEF") {
      updateData.status = "IN_PROGRESS";
      updateData.reviewerId = user.id;

      const notifyExistingOnly = [...existingAssigneeIds].filter(
        (uid) => uid !== user.id
      );
      for (const uid of notifyExistingOnly) {
        await createNotification({
          userId: uid,
          type: "APPROVED",
          title: `Brief đã duyệt — Bắt đầu làm ${existing.code}`,
          message: `Leader đã duyệt Brief "${existing.title}"${
            isNoProjectSlug(existing.project.slug)
              ? ""
              : ` (${existing.project.name})`
          }. Bạn có thể tiến hành sản xuất.`,
          linkUrl: buildTaskAppUrl(id, existing.project.slug),
          sendEmailNow: true,
        });
      }
    } else if (action === "REQUEST_EXTERNAL_INFO") {
      const note =
        String(body.externalPublicNote ?? body.feedback ?? "").trim() ||
        "Nhờ phòng ban bổ sung thêm tư liệu / thông tin chi tiết để Team MKT bắt đầu sản xuất.";
      updateData.status = "BRIEF_REVIEW";
      updateData.reviewerId = user.id;
      updateData.externalPublicNote = note.slice(0, 1000);
      await prisma.taskComment.create({
        data: {
          taskId: id,
          authorId: user.id,
          content: `[Phản hồi công khai gửi phòng ban đặt đơn] ${note}`,
        },
      });
    } else if (action === "SUBMIT_FOR_REVIEW") {
      const routeToRequester = shouldRouteToRequesterReview(
        existing,
        user.id,
        user.role
      );

      if (routeToRequester) {
        updateData.status = "REQUESTER_REVIEW";
        updateData.submittedAt = new Date();
        updateData.requesterCheckedAt = null;
        updateData.requesterCheckedById = null;
        updateData.requesterCheckedByName = null;
        updateData.requesterCheckNote = null;

        const round1ReviewerIds = getRound1ReviewerIds(existing).filter(
          (uid) => uid !== user.id
        );
        for (const rid of round1ReviewerIds) {
          await createNotification({
            userId: rid,
            type: "REVIEW_REQUESTED",
            title: `👀 Media nộp bài chờ bạn check: ${existing.code}`,
            message: `${user.name} vừa hoàn thành "${existing.title}"${
              isNoProjectSlug(existing.project.slug)
                ? ""
                : ` (${existing.project.name})`
            }. Hãy kiểm tra vòng 1 để trả Media sửa hoặc đẩy lên Leader duyệt cuối!`,
            linkUrl: `/outputs?readiness=NEEDS_REVIEW&taskId=${id}`,
            actionLabel: "Kiểm tra vòng 1 ngay",
          });
        }
      } else {
        updateData.status = "WAITING_APPROVAL";
        updateData.submittedAt = new Date();

        const safeNotifyUrl = sanitizeInternalPath(
          body.notifyUrl,
          `/outputs?readiness=NEEDS_REVIEW&taskId=${id}`
        );
        const hasCustomNotifyUrl = Boolean(
          typeof body.notifyUrl === "string" && body.notifyUrl.trim()
        );
        const leaders = await prisma.user.findMany({
          where: { role: "LEADER", isActive: true },
          select: { id: true },
        });
        for (const leader of leaders) {
          if (leader.id === user.id) continue;
          await createNotification({
            userId: leader.id,
            type: "REVIEW_REQUESTED",
            title: `Chờ Leader duyệt: ${existing.code}`,
            message: `${user.name} đã gửi "${existing.title}" (${existing.project.name}) lên hàng đợi duyệt.`,
            linkUrl: safeNotifyUrl,
            actionLabel: hasCustomNotifyUrl
              ? "Mở bài viết duyệt ngay"
              : "Mở Hàng đợi Duyệt",
          });
        }

        // Nếu là Order Media gắn với 1 bài Content gốc -> báo luôn cho toàn bộ PIC của bài Content biết Media đã nộp sản phẩm!
        if (existing.parentTask) {
          const parentPics = new Set<string>(
            [
              existing.parentTask.assigneeId,
              ...existing.parentTask.assignees.map((a) => a.userId),
            ].filter((uid): uid is string => Boolean(uid))
          );
          if (parentPics.size === 0 && existing.parentTask.requesterId) {
            parentPics.add(existing.parentTask.requesterId);
          }
          for (const picId of parentPics) {
            if (picId === user.id) continue;
            await createNotification({
              userId: picId,
              type: "SYSTEM",
              title: `🎨 Media vừa nộp ấn phẩm cho bài ${existing.parentTask.code}`,
              message: `${user.name} vừa gửi duyệt "${existing.title}" (liên kết với "${existing.parentTask.title}").`,
              linkUrl: buildTaskAppUrl(
                existing.parentTask.id,
                existing.parentTask.project.slug,
                { tab: "CONTENT_CALENDAR" }
              ),
            });
          }
        }
      }
    } else if (action === "REQUESTER_ESCALATE_TO_LEADER") {
      const checkNote =
        String(body.note ?? body.feedback ?? "").trim().slice(0, 500) || null;
      const now = new Date();
      updateData.status = "WAITING_APPROVAL";
      updateData.submittedAt = now;
      updateData.requesterCheckedAt = now;
      updateData.requesterCheckedById = user.id;
      updateData.requesterCheckedByName = user.name;
      updateData.requesterCheckNote = checkNote;

      // Nếu đơn Media gắn với bài viết / task gốc -> tự động đồng bộ thành phẩm Media sang task gốc để Leader xem & duyệt trọn bộ
      if (existing.parentTaskId) {
        const [childAssets, parentAssets] = await Promise.all([
          prisma.assetLink.findMany({
            where: { taskId: id },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
            select: {
              id: true,
              kind: true,
              label: true,
              url: true,
              inlineData: true,
              createdById: true,
              createdAt: true,
            },
          }),
          prisma.assetLink.findMany({
            where: { taskId: existing.parentTaskId },
            select: { url: true, inlineData: true, sortOrder: true, version: true, kind: true },
          }),
        ]);

        const requesterIsAssignee = existingAssigneeIds.has(existing.requesterId);
        const taskCreatedMs = existing.createdAt.getTime();
        const deliverables = childAssets.filter((a) => {
          if (a.kind === "BRIEF_REF") return false;
          if (a.kind === "FINAL" || a.kind === "PUBLISHED_LINK") return true;
          const attachedAtCreation =
            Math.abs(a.createdAt.getTime() - taskCreatedMs) <= 15_000;
          const isRequesterDemoRef =
            a.kind === "DEMO" &&
            ((a.createdById === existing.requesterId && !requesterIsAssignee) ||
              attachedAtCreation);
          return !isRequesterDemoRef;
        });

        const existingParentUrls = new Set(
          parentAssets.map((a) => a.url.trim())
        );
        const existingParentInline = new Set(
          parentAssets
            .map((a) => a.inlineData)
            .filter((d): d is string => Boolean(d))
        );
        let nextParentSort =
          parentAssets.reduce(
            (max, a) => (typeof a.sortOrder === "number" ? Math.max(max, a.sortOrder) : max),
            -1
          ) + 1;
        let nextFinalVer =
          parentAssets.filter((a) => a.kind === "FINAL").length;

        const assetsToSync: Prisma.AssetLinkCreateManyInput[] = [];
        for (const asset of deliverables) {
          if (asset.inlineData) {
            if (existingParentInline.has(asset.inlineData)) continue;
            existingParentInline.add(asset.inlineData);
            const newInlineId = generateInlineMediaId("ast");
            nextFinalVer += 1;
            assetsToSync.push({
              id: newInlineId,
              taskId: existing.parentTaskId,
              kind: "FINAL",
              label: asset.label || `Thành phẩm Media (${existing.code})`,
              url: buildAssetImagePath(newInlineId),
              inlineData: asset.inlineData,
              version: nextFinalVer,
              sortOrder: nextParentSort++,
              createdById: asset.createdById,
            });
          } else {
            const cleanUrl = asset.url.trim();
            if (!cleanUrl || existingParentUrls.has(cleanUrl)) continue;
            existingParentUrls.add(cleanUrl);
            nextFinalVer += 1;
            assetsToSync.push({
              taskId: existing.parentTaskId,
              kind: asset.kind === "PUBLISHED_LINK" ? "PUBLISHED_LINK" : "FINAL",
              label: asset.label || `Thành phẩm Media (${existing.code})`,
              url: cleanUrl,
              version: nextFinalVer,
              sortOrder: nextParentSort++,
              createdById: asset.createdById,
            });
          }
        }
        if (assetsToSync.length > 0) {
          await prisma.assetLink.createMany({ data: assetsToSync });
        }
      }

      if (checkNote) {
        await prisma.taskComment.create({
          data: {
            taskId: id,
            authorId: user.id,
            content: `[✅ Đã check vòng 1 → Trình Leader duyệt cuối] ${checkNote}`,
          },
        });
      }

      const leaders = await prisma.user.findMany({
        where: { role: "LEADER", isActive: true },
        select: { id: true },
      });
      for (const leader of leaders) {
        if (leader.id === user.id) continue;
        await createNotification({
          userId: leader.id,
          type: "REVIEW_REQUESTED",
          title: `✅ Đã check vòng 1 — Chờ Leader duyệt cuối: ${existing.code}`,
          message: `${user.name} đã kiểm tra đạt "${existing.title}"${
            isNoProjectSlug(existing.project.slug)
              ? ""
              : ` (${existing.project.name})`
          }${checkNote ? ` — Ghi chú: ${checkNote}` : ""} và gửi Leader duyệt cuối.`,
          linkUrl: `/outputs?readiness=NEEDS_REVIEW&taskId=${id}`,
          actionLabel: "Mở duyệt cuối ngay",
        });
      }

      for (const mediaUid of existingAssigneeIds) {
        if (mediaUid === user.id) continue;
        await createNotification({
          userId: mediaUid,
          type: "SYSTEM",
          title: `🚀 ${user.name} đã duyệt vòng 1 & gửi Leader duyệt cuối: ${existing.code}`,
          message: `Sản phẩm "${existing.title}" đã qua vòng kiểm tra của ${user.name} và được chuyển lên Leader chốt cuối.`,
          linkUrl: `/my-work?taskId=${id}`,
        });
      }
    } else if (action === "REQUESTER_APPROVE_FINAL") {
      const checkNote =
        String(body.note ?? body.feedback ?? "").trim().slice(0, 500) || null;
      const now = new Date();
      updateData.status = "APPROVED_FINAL";
      updateData.approvedAt = now;
      updateData.reviewerId = user.id;
      updateData.requesterCheckedAt = now;
      updateData.requesterCheckedById = user.id;
      updateData.requesterCheckedByName = user.name;
      updateData.requesterCheckNote =
        checkNote ||
        (existing.parentTask
          ? `Đã chốt nhận Media ghép vào bài ${existing.parentTask.code} để trình Leader duyệt trọn bộ.`
          : "Người Order đã kiểm tra đạt và chốt nhận hoàn tất.");

      // Nếu đơn Media gắn với bài Content gốc -> tự động đồng bộ thành phẩm Media sang bài viết gốc để Leader duyệt trọn bộ 1 lần
      if (existing.parentTaskId) {
        const [childAssets, parentAssets] = await Promise.all([
          prisma.assetLink.findMany({
            where: { taskId: id },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { version: "asc" }],
            select: {
              id: true,
              kind: true,
              label: true,
              url: true,
              inlineData: true,
              createdById: true,
              createdAt: true,
            },
          }),
          prisma.assetLink.findMany({
            where: { taskId: existing.parentTaskId },
            select: { url: true, inlineData: true, sortOrder: true, version: true, kind: true },
          }),
        ]);

        const requesterIsAssignee = existingAssigneeIds.has(existing.requesterId);
        const taskCreatedMs = existing.createdAt.getTime();
        const deliverables = childAssets.filter((a) => {
          if (a.kind === "BRIEF_REF") return false;
          if (a.kind === "FINAL" || a.kind === "PUBLISHED_LINK") return true;
          const attachedAtCreation =
            Math.abs(a.createdAt.getTime() - taskCreatedMs) <= 15_000;
          const isRequesterDemoRef =
            a.kind === "DEMO" &&
            ((a.createdById === existing.requesterId && !requesterIsAssignee) ||
              attachedAtCreation);
          return !isRequesterDemoRef;
        });

        const existingParentUrls = new Set(
          parentAssets.map((a) => a.url.trim())
        );
        const existingParentInline = new Set(
          parentAssets
            .map((a) => a.inlineData)
            .filter((d): d is string => Boolean(d))
        );
        let nextParentSort =
          parentAssets.reduce(
            (max, a) => (typeof a.sortOrder === "number" ? Math.max(max, a.sortOrder) : max),
            -1
          ) + 1;
        let nextFinalVer =
          parentAssets.filter((a) => a.kind === "FINAL").length;

        const assetsToSync: Prisma.AssetLinkCreateManyInput[] = [];
        for (const asset of deliverables) {
          if (asset.inlineData) {
            if (existingParentInline.has(asset.inlineData)) continue;
            existingParentInline.add(asset.inlineData);
            const newInlineId = generateInlineMediaId("ast");
            nextFinalVer += 1;
            assetsToSync.push({
              id: newInlineId,
              taskId: existing.parentTaskId,
              kind: "FINAL",
              label: asset.label || `Thành phẩm Media (${existing.code})`,
              url: buildAssetImagePath(newInlineId),
              inlineData: asset.inlineData,
              version: nextFinalVer,
              sortOrder: nextParentSort++,
              createdById: asset.createdById,
            });
          } else {
            const cleanUrl = asset.url.trim();
            if (!cleanUrl || existingParentUrls.has(cleanUrl)) continue;
            existingParentUrls.add(cleanUrl);
            nextFinalVer += 1;
            assetsToSync.push({
              taskId: existing.parentTaskId,
              kind: asset.kind === "PUBLISHED_LINK" ? "PUBLISHED_LINK" : "FINAL",
              label: asset.label || `Thành phẩm Media (${existing.code})`,
              url: cleanUrl,
              version: nextFinalVer,
              sortOrder: nextParentSort++,
              createdById: asset.createdById,
            });
          }
        }
        if (assetsToSync.length > 0) {
          await prisma.assetLink.createMany({ data: assetsToSync });
        }
      }

      if (checkNote) {
        await prisma.taskComment.create({
          data: {
            taskId: id,
            authorId: user.id,
            content: existing.parentTask
              ? `[✅ Chốt nhận Media vào bài ${existing.parentTask.code}] ${checkNote}`
              : `[✅ Người Order chốt nhận hoàn tất] ${checkNote}`,
          },
        });
      }

      for (const mediaUid of existingAssigneeIds) {
        if (mediaUid === user.id) continue;
        await createNotification({
          userId: mediaUid,
          type: "APPROVED",
          title: existing.parentTask
            ? `⭐ ${user.name} đã chốt nhận vào bài ${existing.parentTask.code}: ${existing.code}`
            : `⭐ ${user.name} đã chốt nhận hoàn tất: ${existing.code}`,
          message: existing.parentTask
            ? `Sản phẩm "${existing.title}" đã đạt yêu cầu và được ghép vào bài "${existing.parentTask.title}".`
            : `Người Order (${user.name}) đã kiểm tra đạt & chốt nhận hoàn tất "${existing.title}".`,
          linkUrl: `/my-work?taskId=${id}`,
          sendEmailNow: true,
          actionLabel: "Mở đơn đã duyệt",
        });
      }
    } else if (action === "APPROVE") {
      updateData.status = "APPROVED_FINAL";
      updateData.approvedAt = new Date();
      updateData.reviewerId = user.id;

      const recipients = new Set(
        [...existingAssigneeIds, existing.requesterId].filter(
          (uid): uid is string => Boolean(uid) && uid !== user.id
        )
      );
      for (const rid of recipients) {
        await createNotification({
          userId: rid,
          type: "APPROVED",
          title: `⭐ Đã duyệt Final: ${existing.code}`,
          message: `Leader đã duyệt Final "${existing.title}" (${existing.project.name}). Sẵn sàng lên lịch đăng / hoàn tất!`,
          linkUrl: existingAssigneeIds.has(rid)
            ? `/my-work?taskId=${id}`
            : buildTaskAppUrl(id, existing.project.slug),
          sendEmailNow: true,
          actionLabel: "Mở đầu việc đã duyệt",
        });
      }

      // Liên kết 2 chiều: Media Order được duyệt Final -> báo ngay cho toàn bộ PIC bài Content gốc lấy link đăng bài!
      if (existing.parentTask) {
        const parentPics = new Set<string>(
          [
            existing.parentTask.assigneeId,
            ...existing.parentTask.assignees.map((a) => a.userId),
          ].filter((uid): uid is string => Boolean(uid))
        );
        if (parentPics.size === 0 && existing.parentTask.requesterId) {
          parentPics.add(existing.parentTask.requesterId);
        }
        for (const picId of parentPics) {
          if (picId === user.id || recipients.has(picId)) continue;
          await createNotification({
            userId: picId,
            type: "APPROVED",
            title: `🎬 Media Final đã sẵn sàng cho bài ${existing.parentTask.code}!`,
            message: `Ấn phẩm "${existing.title}" đã được Leader duyệt Final — mở bài viết để lấy link đăng ngay.`,
            linkUrl: buildTaskAppUrl(
              existing.parentTask.id,
              existing.parentTask.project.slug,
              { tab: "CONTENT_CALENDAR" }
            ),
          });
        }
      }
    } else if (action === "REQUEST_REVISION") {
      const isLeaderAction = user.role === "LEADER";
      const nextRevCount = existing.revisionCount + 1;
      updateData.status = "REVISION_NEEDED";
      updateData.revisionCount = nextRevCount;
      updateData.reviewerId = user.id;

      const qcFlags: string[] = Array.isArray(body.qcFlags) ? body.qcFlags : [];
      if (qcFlags.length > 0) {
        updateData.qcChecklistJson = qcFlags;
      }

      const feedbackNote =
        String(body.feedback ?? "").trim() ||
        "Cần chỉnh sửa theo checklist QC đính kèm.";

      await prisma.taskComment.create({
        data: {
          taskId: id,
          authorId: user.id,
          content: isLeaderAction
            ? `[Yêu cầu sửa lần ${nextRevCount}/${existing.maxRevisions}] ${feedbackNote}`
            : `[Người Order yêu cầu sửa vòng 1 — lần ${nextRevCount}/${existing.maxRevisions}] ${feedbackNote}`,
          qcFlagsJson: qcFlags.length > 0 ? qcFlags : undefined,
        },
      });

      const recipients = new Set(
        (isLeaderAction
          ? [...existingAssigneeIds, existing.requesterId]
          : [...existingAssigneeIds]
        ).filter((uid): uid is string => Boolean(uid) && uid !== user.id)
      );
      for (const rid of recipients) {
        await createNotification({
          userId: rid,
          type: "REVISION_REQUESTED",
          title: `🔧 Cần sửa (${nextRevCount}/${existing.maxRevisions}): ${existing.code}`,
          message: `${isLeaderAction ? "Leader" : user.name} phản hồi "${existing.title}": ${feedbackNote}`,
          linkUrl: existingAssigneeIds.has(rid)
            ? `/my-work?taskId=${id}&openChat=1`
            : buildTaskAppUrl(id, existing.project.slug, { openChat: true }),
          sendEmailNow: true,
          actionLabel: "Xem feedback & sửa ngay",
        });
      }
    } else if (action === "MARK_PUBLISHED" || action === "MARK_DONE") {
      const now = new Date();
      updateData.status = action === "MARK_PUBLISHED" ? "PUBLISHED" : "DONE";
      updateData.completedAt = now;
      if (existing.dueAt && now > existing.dueAt) {
        updateData.wasLate = true;
      }
    } else if (body.status !== undefined) {
      const nextStatus = body.status as TaskStatus;
      updateData.status = nextStatus;
      if (nextStatus === "DONE" || nextStatus === "PUBLISHED") {
        const now = new Date();
        updateData.completedAt = now;
        if (existing.dueAt && now > existing.dueAt) {
          updateData.wasLate = true;
        }
      } else if (existing.completedAt) {
        updateData.completedAt = null;
      }
    }

    if (
      action &&
      (action === "APPROVE_BRIEF" ||
        action === "SUBMIT_FOR_REVIEW" ||
        action === "REQUESTER_ESCALATE_TO_LEADER" ||
        action === "REQUEST_REVISION") &&
      existing.completedAt
    ) {
      updateData.completedAt = null;
    }

    const diffs = buildFieldDiffs(
      existing as unknown as Record<string, unknown>,
      updateData
    );

    const activityAction: ActivityAction =
      action === "PROPOSE_TIMELINE"
        ? "TIMELINE_PROPOSE"
        : action === "APPROVE_TIMELINE"
          ? "TIMELINE_APPROVE"
          : action === "REJECT_TIMELINE"
            ? "TIMELINE_REJECT"
            : diffs.some((d) => d.field === "status")
              ? "STATUS_CHANGE"
              : "UPDATE";

    if (
      diffs.length > 0 ||
      assigneesChanged ||
      action ||
      addedAssetsCount > 0 ||
      body.deleteAssetId
    ) {
      const nextTitle =
        typeof updateData.title === "string"
          ? updateData.title
          : existing.title;
      const summary =
        action === "REQUESTER_ESCALATE_TO_LEADER"
          ? `${user.name} đã kiểm tra đạt vòng 1 và trình Leader duyệt "${nextTitle}".`
          : action === "REQUESTER_APPROVE_FINAL"
            ? existing.parentTask
              ? `${user.name} đã chốt nhận sản phẩm Media "${nextTitle}" vào bài ${existing.parentTask.code}.`
              : `${user.name} (Người Order) đã chốt nhận hoàn tất "${nextTitle}".`
            : action
              ? `${user.name} thực hiện ${action} trên "${nextTitle}".`
              : addedAssetsCount > 0
                ? addedAssetsCount > 1
                  ? `${user.name} gắn thêm ${addedAssetsCount} ảnh / link tư liệu mới.`
                  : `${user.name} gắn link ${body.newAsset?.label || "ảnh / tư liệu"} mới.`
                : body.deleteAssetId
                  ? `${user.name} gỡ một link đính kèm.`
                  : diffs.length > 0
                    ? `${user.name} chỉnh sửa ${diffs.map((d) => d.label).join(", ")}.`
                    : `${user.name} cập nhật danh sách Người thực hiện.`;

      await recordActivity({
        entityType: "TASK",
        entityId: id,
        taskId: id,
        actorId: user.id,
        action: activityAction,
        summary,
        changes: diffs,
      });
    }

    if (nextAssigneeSyncIds !== undefined) {
      const baseTs = Date.now();
      updateData.assignees = {
        deleteMany: {},
        create: nextAssigneeSyncIds.map((uid, idx) => ({
          userId: uid,
          assignedAt: new Date(baseTs + idx),
        })),
      };
    }

    const updated = await prisma.task.update({
      where: { id },
      data: updateData,
      include: TASK_DETAIL_INCLUDE,
    });

    return NextResponse.json({ task: sanitizeTaskAssets(updated) });
  } catch (err) {
    console.error("Update task error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật công việc." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const permanent = searchParams.get("permanent") === "1";

  const existing = await prisma.task.findUnique({
    where: { id },
    select: { id: true, code: true, title: true, requesterId: true, status: true, deletedAt: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy công việc." }, { status: 404 });
  }

  // Xóa vĩnh viễn trong Thùng rác: chỉ Leader; còn xóa thường (vào Thùng rác): mọi thành viên trong dự án đều xóa được
  try {
    if (permanent) {
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền xóa vĩnh viễn khỏi Thùng rác." },
          { status: 403 }
        );
      }
      await prisma.task.delete({ where: { id } });
      return NextResponse.json({ ok: true, permanent: true });
    }

    const canDelete = await canAccessTask(user, id);

    if (!canDelete) {
      return NextResponse.json(
        { error: "Bạn không thuộc dự án này nên không có quyền xóa công việc." },
        { status: 403 }
      );
    }

    await prisma.task.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: user.id },
    });

    await recordActivity({
      entityType: "TASK",
      entityId: id,
      taskId: id,
      actorId: user.id,
      action: "SOFT_DELETE",
      summary: `${user.name} đã chuyển "${existing.title}" (${existing.code}) vào Thùng rác.`,
    });

    return NextResponse.json({ ok: true, softDeleted: true });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "P2025") {
      return NextResponse.json(
        { error: "Công việc không tồn tại hoặc đã bị xóa trước đó." },
        { status: 404 }
      );
    }
    console.error("Delete task error:", err);
    return NextResponse.json(
      { error: "Không thể xóa công việc." },
      { status: 500 }
    );
  }
}
