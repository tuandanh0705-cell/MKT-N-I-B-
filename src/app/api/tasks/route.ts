import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  buildTaskVisibilityWhere,
  canAccessProject,
  canAccessTask,
  canManageProject,
} from "@/lib/permissions";
import { evaluateOrderTiming } from "@/lib/dates";
import { createNotification } from "@/lib/notifications";
import { recordActivity } from "@/lib/activity";
import {
  TASK_TYPE_META,
  buildTaskAppUrl,
  getProjectCodePrefix,
  isNoProjectSlug,
} from "@/lib/constants";
import {
  ensureNoProjectBucket,
  isNoProjectInput,
} from "@/lib/no-project-server";
import { normalizeSubtasks } from "@/lib/subtasks";
import { normalizeMediaBriefItems } from "@/lib/media-brief";
import {
  TASK_CARD_INCLUDE,
  sanitizeTaskAssets,
  sanitizeTasksAssets,
} from "@/lib/task-queries";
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
  buildMemberRound1ReviewWhere,
  normalizeSafeExternalHttpUrl,
  parseOptionalDate,
  parseSafeInt,
  sanitizeInternalPath,
} from "@/lib/workflow-server";
import type { AssetKind, Prisma, TaskPriority, TaskStatus, TaskType } from "@/generated/prisma/client";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId") || undefined;
  const rawStatus = searchParams.get("status");
  const assigneeId = searchParams.get("assigneeId") || undefined;
  const onlyMine = searchParams.get("onlyMine") === "1";
  const waitingReview = searchParams.get("waitingReview") === "1";
  const includeArchived = searchParams.get("includeArchived") === "1";

  const extraFilters: Prisma.TaskWhereInput[] = [];
  if (!includeArchived) {
    extraFilters.push({ archivedAt: null });
  }
  if (rawStatus) {
    if (!VALID_TASK_STATUSES.has(rawStatus as TaskStatus)) {
      return NextResponse.json(
        { error: "Trạng thái công việc không hợp lệ." },
        { status: 400 }
      );
    }
    extraFilters.push({ status: rawStatus as TaskStatus });
  }
  if (assigneeId && user.role === "LEADER") {
    extraFilters.push({
      OR: [{ assigneeId }, { assignees: { some: { userId: assigneeId } } }],
    });
  }
  if (onlyMine) {
    extraFilters.push({
      OR: [
        { assigneeId: user.id },
        { assignees: { some: { userId: user.id } } },
        { requesterId: user.id },
      ],
    });
  }
  if (waitingReview) {
    if (user.role === "LEADER") {
      extraFilters.push({
        status: { in: ["WAITING_APPROVAL", "BRIEF_REVIEW"] },
      });
    } else {
      extraFilters.push(buildMemberRound1ReviewWhere(user.id));
    }
  }

  const tasks = await prisma.task.findMany({
    where: {
      AND: [buildTaskVisibilityWhere(user, projectId), ...extraFilters],
    },
    orderBy: [{ scheduledPublishAt: "asc" }, { dueAt: "asc" }, { createdAt: "desc" }],
    include: TASK_CARD_INCLUDE,
  });

  return NextResponse.json({ tasks: sanitizeTasksAssets(tasks) });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const rawProjectId = body.projectId;
    const title = String(body.title ?? "").trim();

    if (!title) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề công việc." },
        { status: 400 }
      );
    }

    const isNoProject = isNoProjectInput(rawProjectId);
    let project: { id: string; slug: string; name: string } | null = null;
    if (isNoProject) {
      project = await ensureNoProjectBucket();
    } else {
      const requestedProjectId = String(rawProjectId).trim();
      const allowed = await canAccessProject(user, requestedProjectId);
      if (!allowed) {
        return NextResponse.json(
          { error: "Bạn không có quyền tạo việc trong dự án này." },
          { status: 403 }
        );
      }

      project = await prisma.project.findUnique({
        where: { id: requestedProjectId },
        select: { id: true, slug: true, name: true },
      });
      if (!project) {
        return NextResponse.json({ error: "Không tìm thấy dự án." }, { status: 404 });
      }
    }
    const projectId = project.id;

    const rawTaskType = body.taskType ? String(body.taskType) : "CONTENT_SOCIAL";
    if (!VALID_TASK_TYPES.has(rawTaskType as TaskType)) {
      return NextResponse.json(
        { error: "Loại công việc không hợp lệ." },
        { status: 400 }
      );
    }
    const taskType = rawTaskType as TaskType;
    const isMediaOrder =
      typeof body.isMediaOrder === "boolean"
        ? body.isMediaOrder
        : TASK_TYPE_META[taskType]?.isMediaOrderDefault ?? false;
    const isMediaDeliverable =
      isMediaOrder || taskType === "MEDIA_IMAGE" || taskType === "MEDIA_VIDEO";
    const isOutsideDepartment = Boolean(body.isOutsideDepartment);
    const isTrackingOnly =
      Boolean(body.isTrackingOnly) && !isMediaDeliverable && !isOutsideDepartment;
    const externalSenderName =
      typeof body.externalSenderName === "string" && body.externalSenderName.trim()
        ? body.externalSenderName.trim().slice(0, 120)
        : null;
    const externalDepartment =
      typeof body.externalDepartment === "string" && body.externalDepartment.trim()
        ? body.externalDepartment.trim().slice(0, 120)
        : null;
    const externalContact =
      typeof body.externalContact === "string" && body.externalContact.trim()
        ? body.externalContact.trim().slice(0, 160)
        : null;
    const externalPublicNote =
      typeof body.externalPublicNote === "string" && body.externalPublicNote.trim()
        ? body.externalPublicNote.trim().slice(0, 1000)
        : null;

    const parsedDueAt = parseOptionalDate(body.dueAt);
    const parsedScheduledPublishAt = parseOptionalDate(body.scheduledPublishAt);
    const parsedMediaDueAt = parseOptionalDate(body.mediaDueAt);
    const parsedProposedBriefDueAt = parseOptionalDate(body.proposedBriefDueAt);
    const parsedProposedPublishAt = parseOptionalDate(body.proposedPublishAt);
    if (
      !parsedDueAt.ok ||
      !parsedScheduledPublishAt.ok ||
      !parsedMediaDueAt.ok ||
      !parsedProposedBriefDueAt.ok ||
      !parsedProposedPublishAt.ok
    ) {
      return NextResponse.json(
        { error: "Định dạng ngày/giờ không hợp lệ." },
        { status: 400 }
      );
    }
    const dueAt = parsedDueAt.date;
    const scheduledPublishAt = parsedScheduledPublishAt.date;
    const mediaDueAt = parsedMediaDueAt.date;
    const proposedBriefDueAt = parsedProposedBriefDueAt.date ?? dueAt;
    const proposedPublishAt = parsedProposedPublishAt.date ?? scheduledPublishAt;

    const parsedQuantity = parseSafeInt(body.quantity, {
      min: 1,
      max: 9999,
      fallback: 1,
    });
    if (!parsedQuantity.ok) {
      return NextResponse.json(
        { error: "Số lượng công việc không hợp lệ (1–9999)." },
        { status: 400 }
      );
    }
    const parsedCampaignWeek =
      body.campaignWeek !== undefined &&
      body.campaignWeek !== null &&
      body.campaignWeek !== ""
        ? parseSafeInt(body.campaignWeek, { min: 1, max: 520 })
        : { ok: true as const, value: 0 };
    if (!parsedCampaignWeek.ok) {
      return NextResponse.json(
        { error: "Tuần chiến dịch không hợp lệ." },
        { status: 400 }
      );
    }

    const isAdhocEventTask =
      taskType === "OTHER" && !isMediaOrder && !isOutsideDepartment;
    const timing = isAdhocEventTask
      ? { isRushOrder: false, fallsOnWeekend: false, warningMessage: null }
      : evaluateOrderTiming(dueAt, isOutsideDepartment);

    const parsedAssigneeIds = parseAssigneeIdsFromBody(body) ?? [];
    const assigneeId = parsedAssigneeIds[0] ?? null;

    // Chạy song song 3 truy vấn độc lập trước khi kiểm tra phân quyền & insert
    const rawParentTaskId = body.parentTaskId ? String(body.parentTaskId).trim() : "";
    const [countInProject, minSortAgg, parentCheck] = await Promise.all([
      prisma.task.count({ where: { projectId } }),
      prisma.task.aggregate({
        where: { projectId, deletedAt: null },
        _min: { sortOrder: true },
      }),
      rawParentTaskId
        ? (async () => {
            const allowedParent = await canAccessTask(user, rawParentTaskId);
            if (!allowedParent) return null;
            return prisma.task.findFirst({
              where: {
                id: rawParentTaskId,
                deletedAt: null,
              },
              select: {
                id: true,
                projectId: true,
                isTrackingOnly: true,
                assigneeId: true,
                assignees: { select: { userId: true } },
              },
            });
          })()
        : Promise.resolve(null),
    ]);

    // Phân quyền giao việc theo 3 cấp bậc:
    // - Cấp 1 (Leader / Admin): giao việc cho bất kỳ ai, thuộc dự án hoặc task riêng không thuộc dự án.
    // - Cấp 2 (Người phụ trách dự án): giao việc & quản trị mọi đầu việc trong dự án mình phụ trách.
    // - Cấp 3 (Người được giao task): được tạo Order Media (Des / Edit) cho task mình phụ trách,
    //   được viết bài con trong dự án gắn vào Phiếu giao việc (isTrackingOnly) đã giao cho mình,
    //   và tự tạo việc cá nhân cho chính mình; KHÔNG tự giao task thường cho người khác hoặc thêm bài vào dự án không phụ trách.
    const canManageTargetProject = isNoProject
      ? user.role === "LEADER"
      : await canManageProject(user, projectId);
    const assigningToOthers = parsedAssigneeIds.some((uid) => uid !== user.id);
    const isUnassignedExternalInboxIntake =
      isOutsideDepartment &&
      project.slug === "don-ngoai-team" &&
      parsedAssigneeIds.length === 0;
    const isWritingPostForAssignedTrackingParent = Boolean(
      !isTrackingOnly &&
        parentCheck &&
        parentCheck.isTrackingOnly &&
        parentCheck.projectId === projectId &&
        !assigningToOthers &&
        (parentCheck.assigneeId === user.id ||
          parentCheck.assignees.some((a) => a.userId === user.id))
    );

    if (
      !isMediaDeliverable &&
      !canManageTargetProject &&
      !isUnassignedExternalInboxIntake &&
      !isWritingPostForAssignedTrackingParent
    ) {
      if (assigningToOthers) {
        return NextResponse.json(
          {
            error:
              "Chỉ Leader / Admin hoặc Người phụ trách dự án mới có quyền giao việc cho thành viên khác. Bạn có thể tự tạo việc cá nhân hoặc gửi Order (Des / Edit).",
          },
          { status: 403 }
        );
      }
      if (!isNoProject) {
        return NextResponse.json(
          {
            error:
              "Bạn đang ở Cấp 3 (Người nhận task) tại dự án này — không thể thêm đầu việc mới vào kế hoạch chung dự án. Bạn có thể Order (Des / Edit) cho task được giao hoặc tự tạo việc cá nhân không thuộc dự án.",
          },
          { status: 403 }
        );
      }
    }

    const allowedInitialStatuses: TaskStatus[] = isTrackingOnly
      ? ["DRAFT", "IN_PROGRESS", "DONE"]
      : user.role === "LEADER"
        ? ["DRAFT", "BRIEF_REVIEW", "IN_PROGRESS", "WAITING_APPROVAL", "APPROVED_FINAL"]
        : ["DRAFT", "BRIEF_REVIEW", "IN_PROGRESS", "WAITING_APPROVAL"];
    const initialStatus: TaskStatus =
      body.status && allowedInitialStatuses.includes(String(body.status) as TaskStatus)
        ? (body.status as TaskStatus)
        : isTrackingOnly
          ? "DRAFT"
          : isOutsideDepartment && parsedAssigneeIds.length === 0
            ? "BRIEF_REVIEW"
            : isMediaDeliverable
              ? "DRAFT"
              : "IN_PROGRESS";

    const priority: TaskPriority =
      body.priority && VALID_TASK_PRIORITIES.has(String(body.priority) as TaskPriority)
        ? (String(body.priority) as TaskPriority)
        : timing.isRushOrder
          ? "URGENT"
          : "NORMAL";

    const rawPlannedDate =
      typeof body.plannedDate === "string" ? body.plannedDate.trim() : "";
    const plannedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawPlannedDate)
      ? rawPlannedDate
      : null;

    // Sinh mã code ngắn theo prefix dự án (vd: OAI-04, INP-04, LIV-04)
    const prefix = getProjectCodePrefix(project.slug);
    const code = `${prefix}-${
      isOutsideDepartment ? "EXT-" : ""
    }${String(countInProject + 1).padStart(2, "0")}-${Math.floor(
      10 + Math.random() * 89
    )}`;
    const parentTaskId = parentCheck?.id ?? null;
    const nextTopSortOrder = (minSortAgg._min.sortOrder ?? 0) - 1;

    const briefLinkUrl = body.briefLinkUrl ? String(body.briefLinkUrl).trim() : "";
    const validAssetKinds = new Set<AssetKind>([
      "BRIEF_REF",
      "DEMO",
      "FINAL",
      "PUBLISHED_LINK",
    ]);
    const requestedBriefKind = validAssetKinds.has(body.briefLinkKind as AssetKind)
      ? (body.briefLinkKind as AssetKind)
      : "BRIEF_REF";

    const initialAssetsToCreate: Array<{
      id?: string;
      kind: AssetKind;
      label: string;
      url: string;
      inlineData?: string;
      version: number;
      sortOrder: number;
      createdById: string;
    }> = [];
    const pendingVideoLinks: Array<{ videoId: string; assetLinkId: string }> = [];
    const seenInitialUrls = new Set<string>();
    const kindCounters = new Map<AssetKind, number>();

    const pushInitialAsset = async (
      rawUrl: string,
      kind: AssetKind,
      rawLabel?: string,
      explicitSortOrder?: number
    ) => {
      const cleanedUrl = rawUrl.trim();
      if (!cleanedUrl) return;

      const uploadedVideoId = extractUploadedVideoAssetId(cleanedUrl);
      if (uploadedVideoId) {
        const canonicalVideoUrl = buildUploadedVideoAssetPath(uploadedVideoId);
        if (seenInitialUrls.has(canonicalVideoUrl)) return;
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
          return;
        }
        seenInitialUrls.add(canonicalVideoUrl);
        const nextVer = (kindCounters.get(kind) ?? 0) + 1;
        kindCounters.set(kind, nextVer);
        const sortOrder =
          typeof explicitSortOrder === "number" &&
          Number.isInteger(explicitSortOrder) &&
          explicitSortOrder >= 0
            ? explicitSortOrder
            : initialAssetsToCreate.length;
        const assetLinkId = generateInlineMediaId("ast");
        initialAssetsToCreate.push({
          id: assetLinkId,
          kind,
          label:
            rawLabel?.trim() ||
            videoRow.fileName ||
            `Video Demo v${nextVer}`,
          url: canonicalVideoUrl,
          version: nextVer,
          sortOrder,
          createdById: user.id,
        });
        pendingVideoLinks.push({ videoId: videoRow.id, assetLinkId });
        return;
      }

      const isInline = isDataImageUri(cleanedUrl);
      if (isInline && cleanedUrl.length > 650_000) {
        return;
      }
      const resolvedUrl = isInline
        ? cleanedUrl
        : normalizeSafeExternalHttpUrl(cleanedUrl);
      if (!resolvedUrl || seenInitialUrls.has(resolvedUrl)) return;
      seenInitialUrls.add(resolvedUrl);
      const nextVer = (kindCounters.get(kind) ?? 0) + 1;
      kindCounters.set(kind, nextVer);
      const sortOrder =
        typeof explicitSortOrder === "number" &&
        Number.isInteger(explicitSortOrder) &&
        explicitSortOrder >= 0
          ? explicitSortOrder
          : initialAssetsToCreate.length;
      const inlineId = isInline ? generateInlineMediaId("ast") : undefined;
      initialAssetsToCreate.push({
        ...(inlineId ? { id: inlineId } : {}),
        kind,
        label:
          rawLabel?.trim() ||
          (kind === "DEMO"
            ? "Ảnh / Thành phẩm bài viết"
            : kind === "FINAL"
              ? `Link Final v${nextVer}`
              : kind === "PUBLISHED_LINK"
                ? "Link bài đã đăng"
                : "Brief & Tư liệu đính kèm"),
        url: inlineId ? buildAssetImagePath(inlineId) : resolvedUrl,
        ...(isInline ? { inlineData: cleanedUrl } : {}),
        version: nextVer,
        sortOrder,
        createdById: user.id,
      });
    };

    if (Array.isArray(body.initialAssets)) {
      for (const item of body.initialAssets.slice(0, 10)) {
        if (!item || typeof item !== "object") continue;
        const obj = item as {
          kind?: unknown;
          label?: unknown;
          url?: unknown;
          sortOrder?: unknown;
        };
        const url = typeof obj.url === "string" ? obj.url : "";
        const kind = validAssetKinds.has(obj.kind as AssetKind)
          ? (obj.kind as AssetKind)
          : "DEMO";
        const label = typeof obj.label === "string" ? obj.label : undefined;
        const explicitSort =
          typeof obj.sortOrder === "number" && Number.isFinite(obj.sortOrder)
            ? Math.trunc(obj.sortOrder)
            : undefined;
        await pushInitialAsset(url, kind, label, explicitSort);
      }
    }
    if (briefLinkUrl) {
      await pushInitialAsset(
        briefLinkUrl,
        requestedBriefKind,
        body.briefLinkLabel ? String(body.briefLinkLabel) : undefined
      );
    }
    const productLink = body.productLink ? String(body.productLink).trim() : null;
    const postFormat = body.postFormat ? String(body.postFormat).trim() : null;
    const isAired = Boolean(body.isAired);
    const matrixIdeaId = body.matrixIdeaId ? String(body.matrixIdeaId).trim() : null;
    const normalizedMediaBriefItems = body.mediaBriefItemsJson
      ? normalizeMediaBriefItems(body.mediaBriefItemsJson)
      : [];
    const effectiveQuantity =
      normalizedMediaBriefItems.length > 0
        ? normalizedMediaBriefItems.length
        : parsedQuantity.value;

    const created = await prisma.task.create({
      data: {
        code,
        title,
        sortOrder: nextTopSortOrder,
        description: body.description ? String(body.description) : null,
        caption: body.caption ? String(body.caption) : null,
        platform: body.platform
          ? String(body.platform)
          : isAdhocEventTask
            ? "Việc ngoài / Sự kiện"
            : "Fanpage",
        publishChannel: body.publishChannel
          ? String(body.publishChannel).trim()
          : null,
        taskType,
        status: initialStatus,
        submittedAt: initialStatus === "WAITING_APPROVAL" ? new Date() : null,
        approvedAt: initialStatus === "APPROVED_FINAL" ? new Date() : null,
        reviewerId: initialStatus === "APPROVED_FINAL" ? user.id : null,
        priority,
        isMediaOrder,
        isTrackingOnly,
        quantity: effectiveQuantity,
        isRushOrder: timing.isRushOrder,
        isOutsideDepartment,
        externalSenderName: isOutsideDepartment ? externalSenderName : null,
        externalDepartment: isOutsideDepartment ? externalDepartment : null,
        externalContact: isOutsideDepartment ? externalContact : null,
        externalPublicNote: isOutsideDepartment ? externalPublicNote : null,
        contentPillar: body.contentPillar ? String(body.contentPillar) : null,
        campaignWeek:
          parsedCampaignWeek.value > 0 ? parsedCampaignWeek.value : null,
        contentAngle: body.contentAngle ? String(body.contentAngle) : null,
        postFormat,
        mediaDueAt,
        productLink,
        isAired,
        matrixIdeaId,
        fbPostLayout: body.fbPostLayout ? String(body.fbPostLayout) : "SINGLE_SQUARE",
        subtasksJson: body.subtasksJson
          ? (normalizeSubtasks(body.subtasksJson) as unknown as Prisma.InputJsonValue)
          : undefined,
        mediaBriefItemsJson:
          normalizedMediaBriefItems.length > 0
            ? (normalizedMediaBriefItems as unknown as Prisma.InputJsonValue)
            : undefined,
        tiktokMetaJson:
          body.tiktokMetaJson && typeof body.tiktokMetaJson === "object"
            ? (body.tiktokMetaJson as Prisma.InputJsonValue)
            : undefined,
        proposedBriefDueAt,
        proposedPublishAt,
        timelineNote: body.timelineNote ? String(body.timelineNote) : null,
        dueAt,
        plannedDate,
        scheduledPublishAt,
        projectId,
        requesterId: user.id,
        assigneeId,
        assignees:
          parsedAssigneeIds.length > 0
            ? {
                create: parsedAssigneeIds.map((uid) => ({ userId: uid })),
              }
            : undefined,
        parentTaskId,
        assets:
          initialAssetsToCreate.length > 0
            ? {
                create: initialAssetsToCreate,
              }
            : undefined,
      },
      include: TASK_CARD_INCLUDE,
    });

    if (pendingVideoLinks.length > 0) {
      await Promise.all(
        pendingVideoLinks.map((vl) =>
          prisma.uploadedVideoAsset.update({
            where: { id: vl.videoId },
            data: {
              taskId: created.id,
              assetLinkId: vl.assetLinkId,
            },
            select: { id: true },
          })
        )
      );
    }

    const isStandaloneTask = isNoProjectSlug(project.slug);
    const sideEffectJobs: Array<Promise<unknown>> = [
      recordActivity({
        entityType: "TASK",
        entityId: created.id,
        taskId: created.id,
        actorId: user.id,
        action: "CREATE",
        summary: isStandaloneTask
          ? `${user.name} đã tạo đầu việc "${created.title}" (${created.code}) — Không thuộc dự án.`
          : `${user.name} đã tạo đầu việc "${created.title}" (${created.code}) trong ${project.name}.`,
      }),
    ];

    // Thông báo cho tất cả người được giao việc (mở thẳng tới thẻ việc trong Nhật Ký Hải Trình)
    const assignedSet = new Set(parsedAssigneeIds);
    for (const targetUid of assignedSet) {
      if (targetUid === user.id) continue;
      sideEffectJobs.push(
        createNotification({
          userId: targetUid,
          type: "TASK_ASSIGNED",
          title: `${isMediaOrder ? "📦 Order mới" : "📋 Việc mới được giao"}: ${created.code}`,
          message: `${user.name} vừa giao "${created.title}" (${
            isStandaloneTask ? "Không thuộc dự án" : `Dự án: ${project.name}`
          })${
            assignedSet.size > 1 ? ` • Cùng thực hiện: ${assignedSet.size} người` : ""
          }${timing.warningMessage ? ` • Lưu ý: ${timing.warningMessage}` : ""}.`,
          linkUrl: `/my-work?taskId=${created.id}`,
          sendPushNow: true,
          sendEmailNow: created.priority === "URGENT" || isMediaOrder,
          actionLabel: isTrackingOnly ? "Mở việc của tôi" : "Mở việc & xếp lịch làm",
        })
      );
    }

    const needLeaderNotifyForUrgentOrExt =
      user.role !== "LEADER" &&
      initialStatus === "IN_PROGRESS" &&
      (isOutsideDepartment || timing.isRushOrder);
    const needLeaderNotifyForReview =
      initialStatus === "BRIEF_REVIEW" || initialStatus === "WAITING_APPROVAL";

    if (needLeaderNotifyForUrgentOrExt || needLeaderNotifyForReview) {
      const leaders = await prisma.user.findMany({
        where: { role: "LEADER", isActive: true },
        select: { id: true },
      });

      // Nếu là Đơn ngoài team hoặc Order gấp do Member tạo -> thông báo Leader nắm tình hình ngay
      if (needLeaderNotifyForUrgentOrExt) {
        for (const leader of leaders) {
          if (leader.id === user.id || assignedSet.has(leader.id)) continue;
          sideEffectJobs.push(
            createNotification({
              userId: leader.id,
              type: isOutsideDepartment ? "EXTERNAL_INTAKE" : "TASK_ASSIGNED",
              title: `${isOutsideDepartment ? "📋 Đơn Ngoài Team mới" : "⚡ Order gấp mới"}: ${created.code}`,
              message: `${user.name} tạo "${created.title}"${
                isOutsideDepartment && (externalDepartment || externalSenderName)
                  ? ` (${[externalDepartment, externalSenderName].filter(Boolean).join(" — ")})`
                  : ` (${project.name})`
              } • Đã chuyển thẳng sang Đang làm.`,
              linkUrl: isOutsideDepartment
                ? `/media-orders?tab=OUTSIDE_TEAM&taskId=${created.id}`
                : buildTaskAppUrl(created.id, project.slug),
              actionLabel: isOutsideDepartment ? "Mở Đơn Ngoài Team" : "Xem chi tiết",
            })
          );
        }
      }

      // Nếu là Brief hoặc Bài viết gửi thẳng lên chờ Leader duyệt -> báo ngay cho Leader
      if (needLeaderNotifyForReview) {
        const isContentSubmit = initialStatus === "WAITING_APPROVAL";
        const defaultNotifyUrl = isOutsideDepartment
          ? `/media-orders?tab=OUTSIDE_TEAM&taskId=${created.id}`
          : isContentSubmit
            ? buildTaskAppUrl(created.id, project.slug, {
                tab: "CONTENT_CALENDAR",
              })
            : "/outputs?readiness=NEEDS_REVIEW";
        const notifyUrl = sanitizeInternalPath(body.notifyUrl, defaultNotifyUrl);
        for (const leader of leaders) {
          if (leader.id === user.id) continue;
          sideEffectJobs.push(
            createNotification({
              userId: leader.id,
              type: isOutsideDepartment ? "EXTERNAL_INTAKE" : "REVIEW_REQUESTED",
              title: isContentSubmit
                ? `Bài viết mới chờ duyệt: ${created.code}`
                : isOutsideDepartment
                  ? `📋 Đơn Ngoài Team chờ tiếp nhận: ${created.code}`
                  : `Duyệt Brief mới: ${created.code}`,
              message: isContentSubmit
                ? `${user.name} vừa viết xong "${created.title}" (${project.name}) và gửi Leader duyệt.`
                : isOutsideDepartment
                  ? `${user.name} ghi nhận đơn ngoài team "${created.title}"${
                      externalDepartment || externalSenderName
                        ? ` từ ${[externalSenderName, externalDepartment].filter(Boolean).join(" • ")}`
                        : ""
                    } chờ Leader duyệt tiếp nhận.`
                  : `${user.name} đã tạo Brief "${created.title}" (${project.name}) chờ Leader duyệt trước khi sản xuất.`,
              linkUrl: notifyUrl,
              sendEmailNow: timing.isRushOrder,
              actionLabel: isContentSubmit
                ? "Mở bài viết duyệt ngay"
                : isOutsideDepartment
                  ? "Mở Đơn Ngoài Team"
                  : "Mở Hàng đợi Duyệt",
            })
          );
        }
      }
    }

    await Promise.allSettled(sideEffectJobs);

    return NextResponse.json(
      { task: sanitizeTaskAssets(created), warning: timing.warningMessage },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create task error:", err);
    return NextResponse.json(
      { error: "Không thể tạo công việc mới." },
      { status: 500 }
    );
  }
}
