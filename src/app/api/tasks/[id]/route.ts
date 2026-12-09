import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { canAccessProject, canAccessTask } from "@/lib/permissions";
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
  ensureNoProjectBucket,
  isNoProjectInput,
} from "@/lib/no-project-server";
import { TASK_DETAIL_INCLUDE, sanitizeTaskAssets } from "@/lib/task-queries";
import { parseAssigneeIdsFromBody } from "@/lib/task-assignees";
import { buildAssetImagePath, isDataImageUri } from "@/lib/inline-media";
import { generateInlineMediaId } from "@/lib/inline-media-server";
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
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy công việc." }, { status: 404 });
  }

  try {
    const body = await request.json();
    const action = body.action as string | undefined;

    // 0. Xóa Link đính kèm (bất kỳ thành viên nào có quyền truy cập task trong dự án đều xóa được)
    if (body.deleteAssetId) {
      await prisma.assetLink.deleteMany({
        where: {
          id: String(body.deleteAssetId),
          taskId: id,
        },
      });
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
          if (
            !cleanedUrl ||
            existingUrls.has(cleanedUrl) ||
            cleanedUrl.startsWith("/api/assets/")
          ) {
            continue;
          }
          const isInline = isDataImageUri(cleanedUrl);
          if (isInline && cleanedUrl.length > 650_000) {
            continue;
          }
          const kind: AssetKind =
            item.kind && validKinds.has(item.kind) ? item.kind : "DEMO";
          const version = (kindCounts.get(kind) ?? 0) + 1;
          kindCounts.set(kind, version);
          existingUrls.add(cleanedUrl);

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
              url: inlineId ? buildAssetImagePath(inlineId) : cleanedUrl,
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

    // 2. Xử lý các action nghiệp vụ chuẩn quy trình Team MKT
    const updateData: Record<string, unknown> = {};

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
    if (body.taskType !== undefined) updateData.taskType = body.taskType as TaskType;
    if (body.isMediaOrder !== undefined) updateData.isMediaOrder = Boolean(body.isMediaOrder);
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
    if (body.priority !== undefined) updateData.priority = body.priority as TaskPriority;
    if (body.quantity !== undefined) updateData.quantity = Math.max(1, Number(body.quantity));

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

    const existingAssigneeIds = new Set<string>(
      [
        existing.assigneeId,
        ...existing.assignees.map((a) => a.userId),
      ].filter((uid): uid is string => Boolean(uid))
    );

    const incomingAssigneeIds = parseAssigneeIdsFromBody(body);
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
      const parsedDue =
        body.dueAt !== undefined
          ? body.dueAt
            ? new Date(body.dueAt)
            : null
          : existing.dueAt;
      if (body.dueAt !== undefined) {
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
      updateData.scheduledPublishAt = body.scheduledPublishAt
        ? new Date(body.scheduledPublishAt)
        : null;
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
      updateData.campaignWeek = body.campaignWeek ? Number(body.campaignWeek) : null;
    }
    if (body.contentAngle !== undefined) {
      updateData.contentAngle = body.contentAngle ? String(body.contentAngle) : null;
    }
    if (body.postFormat !== undefined) {
      updateData.postFormat = body.postFormat ? String(body.postFormat) : null;
    }
    if (body.mediaDueAt !== undefined) {
      updateData.mediaDueAt = body.mediaDueAt ? new Date(body.mediaDueAt) : null;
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
      updateData.proposedBriefDueAt = body.proposedBriefDueAt
        ? new Date(body.proposedBriefDueAt)
        : null;
    }
    if (body.proposedPublishAt !== undefined) {
      updateData.proposedPublishAt = body.proposedPublishAt
        ? new Date(body.proposedPublishAt)
        : null;
    }
    if (body.timelineNote !== undefined) {
      updateData.timelineNote = body.timelineNote ? String(body.timelineNote) : null;
    }

    if (action === "PROPOSE_TIMELINE") {
      if (body.proposedBriefDueAt !== undefined) {
        updateData.proposedBriefDueAt = body.proposedBriefDueAt
          ? new Date(body.proposedBriefDueAt)
          : null;
      }
      if (body.proposedPublishAt !== undefined) {
        updateData.proposedPublishAt = body.proposedPublishAt
          ? new Date(body.proposedPublishAt)
          : null;
      }
      if (body.timelineNote !== undefined) {
        updateData.timelineNote = body.timelineNote ? String(body.timelineNote) : null;
      }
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
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền duyệt đồng bộ Timeline chính thức." },
          { status: 403 }
        );
      }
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
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền từ chối đề xuất Timeline." },
          { status: 403 }
        );
      }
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
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền duyệt Brief." },
          { status: 403 }
        );
      }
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
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền cập nhật phản hồi tiếp nhận đơn." },
          { status: 403 }
        );
      }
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
      updateData.status = "WAITING_APPROVAL";
      updateData.submittedAt = new Date();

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
          linkUrl: body.notifyUrl
            ? String(body.notifyUrl)
            : "/outputs?readiness=NEEDS_REVIEW",
          actionLabel: body.notifyUrl ? "Mở bài viết duyệt ngay" : "Mở Hàng đợi Duyệt",
        });
      }

      // Nếu là Order Media gắn với 1 bài Content gốc -> báo luôn cho toàn bộ PIC của bài Content biết Media đã nộp sản phẩm!
      if (existing.parentTaskId) {
        const parentTask = await prisma.task.findUnique({
          where: { id: existing.parentTaskId },
          select: {
            id: true,
            code: true,
            title: true,
            assigneeId: true,
            assignees: { select: { userId: true } },
            requesterId: true,
            project: { select: { slug: true } },
          },
        });
        if (parentTask) {
          const parentPics = new Set<string>(
            [
              parentTask.assigneeId,
              ...parentTask.assignees.map((a) => a.userId),
            ].filter((uid): uid is string => Boolean(uid))
          );
          if (parentPics.size === 0 && parentTask.requesterId) {
            parentPics.add(parentTask.requesterId);
          }
          for (const picId of parentPics) {
            if (picId === user.id) continue;
            await createNotification({
              userId: picId,
              type: "SYSTEM",
              title: `🎨 Media vừa nộp ấn phẩm cho bài ${parentTask.code}`,
              message: `${user.name} vừa gửi duyệt "${existing.title}" (liên kết với "${parentTask.title}").`,
              linkUrl: `/projects/${parentTask.project.slug}?tab=CONTENT_CALENDAR&taskId=${parentTask.id}`,
            });
          }
        }
      }
    } else if (action === "APPROVE") {
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền duyệt Final." },
          { status: 403 }
        );
      }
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
      if (existing.parentTaskId) {
        const parentTask = await prisma.task.findUnique({
          where: { id: existing.parentTaskId },
          select: {
            id: true,
            code: true,
            title: true,
            assigneeId: true,
            assignees: { select: { userId: true } },
            requesterId: true,
            project: { select: { slug: true } },
          },
        });
        if (parentTask) {
          const parentPics = new Set<string>(
            [
              parentTask.assigneeId,
              ...parentTask.assignees.map((a) => a.userId),
            ].filter((uid): uid is string => Boolean(uid))
          );
          if (parentPics.size === 0 && parentTask.requesterId) {
            parentPics.add(parentTask.requesterId);
          }
          for (const picId of parentPics) {
            if (picId === user.id || recipients.has(picId)) continue;
            await createNotification({
              userId: picId,
              type: "APPROVED",
              title: `🎬 Media Final đã sẵn sàng cho bài ${parentTask.code}!`,
              message: `Ấn phẩm "${existing.title}" đã được Leader duyệt Final — mở bài viết để lấy link đăng ngay.`,
              linkUrl: `/projects/${parentTask.project.slug}?tab=CONTENT_CALENDAR&taskId=${parentTask.id}`,
            });
          }
        }
      }
    } else if (action === "REQUEST_REVISION") {
      if (user.role !== "LEADER") {
        return NextResponse.json(
          { error: "Chỉ Leader mới có quyền yêu cầu chỉnh sửa chính thức." },
          { status: 403 }
        );
      }
      const nextRevCount = existing.revisionCount + 1;
      updateData.status = "REVISION_NEEDED";
      updateData.revisionCount = nextRevCount;
      updateData.reviewerId = user.id;

      const qcFlags: string[] = Array.isArray(body.qcFlags) ? body.qcFlags : [];
      if (qcFlags.length > 0) {
        updateData.qcChecklistJson = qcFlags;
      }

      const feedbackNote = String(body.feedback ?? "").trim() || "Cần chỉnh sửa theo checklist QC đính kèm.";

      await prisma.taskComment.create({
        data: {
          taskId: id,
          authorId: user.id,
          content: `[Yêu cầu sửa lần ${nextRevCount}/${existing.maxRevisions}] ${feedbackNote}`,
          qcFlagsJson: qcFlags.length > 0 ? qcFlags : undefined,
        },
      });

      const recipients = new Set(
        [...existingAssigneeIds, existing.requesterId].filter(
          (uid): uid is string => Boolean(uid) && uid !== user.id
        )
      );
      for (const rid of recipients) {
        await createNotification({
          userId: rid,
          type: "REVISION_REQUESTED",
          title: `🔧 Cần sửa (${nextRevCount}/${existing.maxRevisions}): ${existing.code}`,
          message: `Leader phản hồi "${existing.title}": ${feedbackNote}`,
          linkUrl: existingAssigneeIds.has(rid)
            ? `/my-work?taskId=${id}&openChat=1`
            : buildTaskAppUrl(id, existing.project.slug, { openChat: true }),
          sendEmailNow: true,
          actionLabel: "Xem feedback & sửa ngay",
        });
      }
    } else if (action === "MARK_PUBLISHED" || action === "MARK_DONE") {
      const effectiveType =
        (updateData.taskType as TaskType | undefined) ?? existing.taskType;
      const effectiveIsMedia =
        (updateData.isMediaOrder as boolean | undefined) ?? existing.isMediaOrder;
      const needsApproval = taskRequiresLeaderApproval({
        taskType: effectiveType,
        isMediaOrder: effectiveIsMedia,
      });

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
                : "Bài Content / Ấn phẩm Ảnh & Video cần gửi Leader duyệt trước khi đánh dấu Hoàn tất. Hãy bấm 'Gửi Leader duyệt'.",
          },
          { status: 400 }
        );
      }

      const now = new Date();
      updateData.status = action === "MARK_PUBLISHED" ? "PUBLISHED" : "DONE";
      updateData.completedAt = now;
      if (existing.dueAt && now > existing.dueAt) {
        updateData.wasLate = true;
      }
    } else if (body.status !== undefined) {
      const nextStatus = body.status as TaskStatus;
      if (
        (nextStatus === "APPROVED_FINAL" || nextStatus === "REVISION_NEEDED") &&
        user.role !== "LEADER"
      ) {
        return NextResponse.json(
          { error: "Chỉ Leader mới được đổi sang trạng thái duyệt hoặc trả sửa." },
          { status: 403 }
        );
      }
      const effectiveType =
        (updateData.taskType as TaskType | undefined) ?? existing.taskType;
      const effectiveIsMedia =
        (updateData.isMediaOrder as boolean | undefined) ?? existing.isMediaOrder;
      if (
        (nextStatus === "DONE" || nextStatus === "PUBLISHED") &&
        user.role !== "LEADER" &&
        taskRequiresLeaderApproval({
          taskType: effectiveType,
          isMediaOrder: effectiveIsMedia,
        }) &&
        existing.status !== "APPROVED_FINAL" &&
        existing.status !== "PUBLISHED"
      ) {
        return NextResponse.json(
          {
            error:
              "Bài Content / Ấn phẩm Ảnh & Video cần gửi Leader duyệt trước khi chuyển sang Hoàn tất / Đã đăng.",
          },
          { status: 400 }
        );
      }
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
      const summary = action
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
}
