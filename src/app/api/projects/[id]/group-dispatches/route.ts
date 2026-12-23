import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canManageProject } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getVnDateString } from "@/lib/dates";
import { normalizeExternalUrl } from "@/lib/group-seeding";
import {
  loadProjectGroupSeedingBundle,
  saveProjectGroupCommentTemplates,
} from "@/lib/group-seeding-server";
import type { GroupDispatchStatus } from "@/generated/prisma/client";

const VALID_DISPATCH_STATUSES = new Set<GroupDispatchStatus>([
  "PENDING",
  "WAITING_APPROVAL",
  "PUBLISHED",
  "REJECTED",
]);

function parseDispatchStatus(val: unknown): GroupDispatchStatus {
  const s = String(val ?? "").toUpperCase() as GroupDispatchStatus;
  return VALID_DISPATCH_STATUSES.has(s) ? s : "PENDING";
}

async function filterLinkedGroupIds(
  projectId: string,
  groupIds: string[]
): Promise<string[]> {
  if (groupIds.length === 0) return [];
  const links = await prisma.projectCommunityGroup.findMany({
    where: { projectId, groupId: { in: groupIds } },
    select: { groupId: true },
  });
  const allowed = new Set(links.map((l) => l.groupId));
  return groupIds.filter((gid) => allowed.has(gid));
}

async function verifyTaskBelongsToProject(
  projectId: string,
  taskId: string | null
): Promise<boolean> {
  if (!taskId) return true;
  const found = await prisma.task.findFirst({
    where: { id: taskId, projectId, deletedAt: null },
    select: { id: true },
  });
  return Boolean(found);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền điều phối bảng đăng Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    // 0. Lưu kịch bản Comment Seeding mẫu cho 1 cột bài viết (dùng chung cho mọi Group đăng bài đó)
    if (body.mode === "SAVE_COMMENT_TEMPLATES") {
      const columnKey = String(body.columnKey ?? "").trim();
      if (!columnKey) {
        return NextResponse.json(
          { error: "Thiếu mã bài viết để lưu kịch bản comment mẫu." },
          { status: 400 }
        );
      }
      const rawTemplates: string[] = Array.isArray(body.templates)
        ? body.templates.map((t: unknown) => String(t ?? ""))
        : [];
      await saveProjectGroupCommentTemplates(projectId, columnKey, rawTemplates);
      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({ bundle }, { status: 200 });
    }

    // 1. Log nhanh đi Comment Seeding (1 hoặc nhiều group FB cùng lúc)
    if (body.mode === "COMMENT_LOG") {
      const groupIds: string[] = Array.isArray(body.groupIds)
        ? Array.from(
            new Set(
              body.groupIds
                .map((x: unknown) => String(x ?? "").trim())
                .filter(Boolean)
            )
          )
        : body.groupId
          ? [String(body.groupId).trim()]
          : [];

      if (groupIds.length === 0) {
        return NextResponse.json(
          { error: "Vui lòng chọn ít nhất 1 group để ghi nhận cmt seeding." },
          { status: 400 }
        );
      }

      const commentCount = Math.max(
        1,
        Math.min(500, Math.floor(Number(body.commentCount) || 1))
      );
      const taskId =
        typeof body.taskId === "string" && body.taskId.trim()
          ? body.taskId.trim()
          : null;
      const targetPostUrl = normalizeExternalUrl(
        typeof body.targetPostUrl === "string" ? body.targetPostUrl : null
      );
      const accountUsed =
        typeof body.accountUsed === "string" && body.accountUsed.trim()
          ? body.accountUsed.trim().slice(0, 80)
          : null;
      const note =
        typeof body.note === "string" && body.note.trim()
          ? body.note.trim().slice(0, 400)
          : null;
      const loggedDate =
        typeof body.loggedDate === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.loggedDate.trim())
          ? body.loggedDate.trim()
          : getVnDateString();
      const picId =
        typeof body.picId === "string" && body.picId.trim()
          ? body.picId.trim()
          : user.id;

      const linkedGroupIds = await filterLinkedGroupIds(projectId, groupIds);
      if (linkedGroupIds.length === 0) {
        return NextResponse.json(
          { error: "Group đã chọn không thuộc dự án này." },
          { status: 400 }
        );
      }
      if (!(await verifyTaskBelongsToProject(projectId, taskId))) {
        return NextResponse.json(
          { error: "Bài viết liên kết không thuộc dự án này." },
          { status: 400 }
        );
      }

      await prisma.groupSeedingCommentLog.createMany({
        data: linkedGroupIds.map((groupId) => ({
          projectId,
          groupId,
          taskId,
          commentCount,
          targetPostUrl,
          accountUsed,
          note,
          loggedDate,
          picId,
        })),
      });

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json(
        { createdCount: linkedGroupIds.length, bundle },
        { status: 201 }
      );
    }

    // 1B. Cập nhật / tạo mới trực tiếp 1 ô giao nhau (Group × Bài viết) trong Ma trận 2 chiều
    if (body.mode === "UPSERT_CELL") {
      const groupId = String(body.groupId ?? "").trim();
      const taskId =
        typeof body.taskId === "string" && body.taskId.trim()
          ? body.taskId.trim()
          : null;
      const customTitle =
        typeof body.customTitle === "string" && body.customTitle.trim()
          ? body.customTitle.trim().slice(0, 200)
          : null;

      if (!groupId || (!taskId && !customTitle)) {
        return NextResponse.json(
          { error: "Thiếu groupId hoặc bài viết cho ô ma trận." },
          { status: 400 }
        );
      }
      const [validGroupIds, validTask] = await Promise.all([
        filterLinkedGroupIds(projectId, [groupId]),
        verifyTaskBelongsToProject(projectId, taskId),
      ]);
      if (validGroupIds.length === 0 || !validTask) {
        return NextResponse.json(
          { error: "Group hoặc bài viết không thuộc dự án hiện tại." },
          { status: 400 }
        );
      }

      const existing = await prisma.groupPostDispatch.findFirst({
        where: taskId
          ? { projectId, groupId, taskId }
          : { projectId, groupId, taskId: null, customTitle },
        select: { id: true, status: true, publishedAt: true },
      });

      const now = new Date();
      const cleanPublishedUrl =
        body.publishedUrl !== undefined
          ? normalizeExternalUrl(
              typeof body.publishedUrl === "string" ? body.publishedUrl : null
            )
          : undefined;
      const cleanProofUrl =
        body.proofImageUrl !== undefined
          ? normalizeExternalUrl(
              typeof body.proofImageUrl === "string" ? body.proofImageUrl : null
            )
          : undefined;

      let resolvedStatus: GroupDispatchStatus =
        body.status !== undefined
          ? parseDispatchStatus(body.status)
          : existing?.status ?? "PENDING";

      if (
        cleanPublishedUrl &&
        body.status === undefined &&
        resolvedStatus === "PENDING"
      ) {
        resolvedStatus = "PUBLISHED";
      }

      const dataPayload: Record<string, unknown> = {
        status: resolvedStatus,
      };
      if (cleanPublishedUrl !== undefined) {
        dataPayload.publishedUrl = cleanPublishedUrl;
      }
      if (cleanProofUrl !== undefined) {
        dataPayload.proofImageUrl = cleanProofUrl;
      }
      if (body.accountUsed !== undefined) {
        dataPayload.accountUsed = body.accountUsed
          ? String(body.accountUsed).trim().slice(0, 80)
          : null;
      }
      if (body.customContent !== undefined) {
        dataPayload.customContent = body.customContent
          ? String(body.customContent).trim()
          : null;
      }
      if (body.note !== undefined) {
        dataPayload.note = body.note
          ? String(body.note).trim().slice(0, 400)
          : null;
      }
      if (body.picId !== undefined) {
        dataPayload.picId = body.picId ? String(body.picId).trim() : null;
      }

      if (resolvedStatus === "PUBLISHED") {
        if (!existing?.publishedAt) dataPayload.publishedAt = now;
      } else if (resolvedStatus === "PENDING") {
        dataPayload.publishedAt = null;
      }

      let dispatchId: string;
      if (existing) {
        await prisma.groupPostDispatch.update({
          where: { id: existing.id },
          data: dataPayload,
        });
        dispatchId = existing.id;
      } else {
        const created = await prisma.groupPostDispatch.create({
          data: {
            projectId,
            groupId,
            taskId,
            customTitle: taskId ? null : customTitle,
            picId:
              body.picId !== undefined
                ? body.picId
                  ? String(body.picId).trim()
                  : null
                : user.id,
            ...dataPayload,
          },
          select: { id: true },
        });
        dispatchId = created.id;
      }

      if (
        resolvedStatus === "PUBLISHED" ||
        resolvedStatus === "WAITING_APPROVAL"
      ) {
        await prisma.communityGroup.update({
          where: { id: groupId },
          data: { lastPostedAt: now },
        });
      }

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({ dispatchId, bundle }, { status: 200 });
    }

    // 1C. Cập nhật hàng loạt nhiều Group cho 1 Cột bài viết (VD: Tick 10 nhóm Zalo -> Đã lên bài)
    if (body.mode === "BULK_UPSERT_COLUMN") {
      const groupIds: string[] = Array.isArray(body.groupIds)
        ? Array.from(
            new Set(
              body.groupIds
                .map((x: unknown) => String(x ?? "").trim())
                .filter(Boolean)
            )
          )
        : [];
      const taskId =
        typeof body.taskId === "string" && body.taskId.trim()
          ? body.taskId.trim()
          : null;
      const customTitle =
        typeof body.customTitle === "string" && body.customTitle.trim()
          ? body.customTitle.trim().slice(0, 200)
          : null;

      if (groupIds.length === 0 || (!taskId && !customTitle)) {
        return NextResponse.json(
          { error: "Thiếu danh sách group hoặc bài viết cần cập nhật." },
          { status: 400 }
        );
      }
      const [linkedGroupIds, validTask] = await Promise.all([
        filterLinkedGroupIds(projectId, groupIds),
        verifyTaskBelongsToProject(projectId, taskId),
      ]);
      if (linkedGroupIds.length === 0 || !validTask) {
        return NextResponse.json(
          { error: "Group hoặc bài viết không thuộc dự án hiện tại." },
          { status: 400 }
        );
      }

      const nextStatus = parseDispatchStatus(body.status);
      const now = new Date();
      const existing = await prisma.groupPostDispatch.findMany({
        where: taskId
          ? { projectId, taskId, groupId: { in: linkedGroupIds } }
          : { projectId, taskId: null, customTitle, groupId: { in: linkedGroupIds } },
        select: { id: true, groupId: true },
      });
      const existingByGroup = new Map(existing.map((e) => [e.groupId, e.id]));

      const toUpdateIds = existing.map((e) => e.id);
      const toCreateGroupIds = linkedGroupIds.filter((gid) => !existingByGroup.has(gid));

      if (toUpdateIds.length > 0) {
        await prisma.groupPostDispatch.updateMany({
          where: { id: { in: toUpdateIds } },
          data: {
            status: nextStatus,
            ...(nextStatus === "PUBLISHED" ? { publishedAt: now } : {}),
            ...(nextStatus === "PENDING" ? { publishedAt: null } : {}),
          },
        });
      }

      if (toCreateGroupIds.length > 0) {
        await prisma.groupPostDispatch.createMany({
          data: toCreateGroupIds.map((groupId) => ({
            projectId,
            groupId,
            taskId,
            customTitle: taskId ? null : customTitle,
            status: nextStatus,
            publishedAt: nextStatus === "PUBLISHED" ? now : null,
            picId: user.id,
          })),
        });
      }

      if (nextStatus === "PUBLISHED") {
        await prisma.communityGroup.updateMany({
          where: { id: { in: linkedGroupIds } },
          data: { lastPostedAt: now },
        });
      }

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json(
        { affectedCount: linkedGroupIds.length, bundle },
        { status: 200 }
      );
    }

    // 2. Phân phối 1 bài (từ Nội dung chi tiết hoặc bài nhanh) ra 1 hoặc N group
    const groupIds: string[] = Array.isArray(body.groupIds)
      ? Array.from(
          new Set(
            body.groupIds
              .map((x: unknown) => String(x ?? "").trim())
              .filter(Boolean)
          )
        )
      : body.groupId
        ? [String(body.groupId).trim()]
        : [];

    if (groupIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 group đích để phân phối bài." },
        { status: 400 }
      );
    }

    const taskId =
      typeof body.taskId === "string" && body.taskId.trim()
        ? body.taskId.trim()
        : null;
    const customTitle =
      typeof body.customTitle === "string" && body.customTitle.trim()
        ? body.customTitle.trim().slice(0, 200)
        : null;
    const customContent =
      typeof body.customContent === "string" && body.customContent.trim()
        ? body.customContent.trim()
        : null;

    if (!taskId && !customTitle) {
      return NextResponse.json(
        { error: "Chọn 1 bài viết gốc hoặc nhập tiêu đề bài đăng." },
        { status: 400 }
      );
    }

    const [linkedGroupIds, validTask] = await Promise.all([
      filterLinkedGroupIds(projectId, groupIds),
      verifyTaskBelongsToProject(projectId, taskId),
    ]);
    if (linkedGroupIds.length === 0 || !validTask) {
      return NextResponse.json(
        { error: "Group đích hoặc bài viết gốc không thuộc dự án hiện tại." },
        { status: 400 }
      );
    }

    const picId =
      typeof body.picId === "string" && body.picId.trim()
        ? body.picId.trim()
        : user.id;
    const accountUsed =
      typeof body.accountUsed === "string" && body.accountUsed.trim()
        ? body.accountUsed.trim().slice(0, 80)
        : null;
    const note =
      typeof body.note === "string" && body.note.trim()
        ? body.note.trim().slice(0, 400)
        : null;
    const status = parseDispatchStatus(body.status);
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
    const validScheduledAt =
      scheduledAt && !Number.isNaN(scheduledAt.getTime()) ? scheduledAt : null;

    // Tránh tạo trùng nếu cùng 1 bài gốc đã phân phối vào group đó trong cùng dự án
    let filteredGroupIds = linkedGroupIds;
    let skippedCount = 0;
    if (taskId && body.skipExisting !== false) {
      const existing = await prisma.groupPostDispatch.findMany({
        where: {
          projectId,
          taskId,
          groupId: { in: linkedGroupIds },
        },
        select: { groupId: true },
      });
      const existingSet = new Set(existing.map((e) => e.groupId));
      filteredGroupIds = linkedGroupIds.filter((gid) => !existingSet.has(gid));
      skippedCount = linkedGroupIds.length - filteredGroupIds.length;
    }

    const now = new Date();
    if (filteredGroupIds.length > 0) {
      await prisma.groupPostDispatch.createMany({
        data: filteredGroupIds.map((groupId) => ({
          projectId,
          groupId,
          taskId,
          customTitle,
          customContent,
          status,
          accountUsed,
          scheduledAt: validScheduledAt,
          publishedAt: status === "PUBLISHED" ? now : null,
          picId,
          note,
        })),
      });

      if (status === "PUBLISHED") {
        await prisma.communityGroup.updateMany({
          where: { id: { in: filteredGroupIds } },
          data: { lastPostedAt: now },
        });
      }
    }

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json(
      {
        createdCount: filteredGroupIds.length,
        skippedCount,
        bundle,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create group dispatch error:", err);
    return NextResponse.json(
      { error: "Không thể tạo lượt đăng bài / cmt seeding." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền điều phối bảng đăng Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const now = new Date();

    // Cập nhật hàng loạt nhiều lượt đăng (VD: tick 15 nhóm Zalo đã gửi -> Đã lên bài)
    if (Array.isArray(body.dispatchIds) && body.dispatchIds.length > 0) {
      const dispatchIds = Array.from(
        new Set(
          body.dispatchIds
            .map((x: unknown) => String(x ?? "").trim())
            .filter(Boolean)
        )
      ) as string[];
      const updateData: Record<string, unknown> = {};
      let nextStatus: GroupDispatchStatus | null = null;

      if (body.status !== undefined) {
        nextStatus = parseDispatchStatus(body.status);
        updateData.status = nextStatus;
        if (nextStatus === "PUBLISHED") {
          updateData.publishedAt = now;
        }
      }
      if (body.accountUsed !== undefined) {
        updateData.accountUsed = body.accountUsed
          ? String(body.accountUsed).trim().slice(0, 80)
          : null;
      }
      if (body.picId !== undefined) {
        updateData.picId = body.picId ? String(body.picId).trim() : null;
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.groupPostDispatch.updateMany({
          where: { id: { in: dispatchIds }, projectId },
          data: updateData,
        });

        if (nextStatus === "PUBLISHED") {
          const rows = await prisma.groupPostDispatch.findMany({
            where: { id: { in: dispatchIds }, projectId },
            select: { groupId: true },
          });
          const affectedGroupIds = Array.from(new Set(rows.map((r) => r.groupId)));
          if (affectedGroupIds.length > 0) {
            await prisma.communityGroup.updateMany({
              where: { id: { in: affectedGroupIds } },
              data: { lastPostedAt: now },
            });
          }
        }
      }

      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({ updatedCount: dispatchIds.length, bundle });
    }

    // Cập nhật 1 lượt đăng chi tiết
    const dispatchId = String(body.dispatchId ?? "").trim();
    if (!dispatchId) {
      return NextResponse.json(
        { error: "Thiếu dispatchId cần cập nhật." },
        { status: 400 }
      );
    }

    const existing = await prisma.groupPostDispatch.findFirst({
      where: { id: dispatchId, projectId },
      select: { id: true, groupId: true, status: true, publishedAt: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt đăng này trong dự án." },
        { status: 404 }
      );
    }

    const updateData: Record<string, unknown> = {};
    let becamePublished = false;

    if (body.status !== undefined) {
      const nextStatus = parseDispatchStatus(body.status);
      updateData.status = nextStatus;
      if (nextStatus === "PUBLISHED") {
        becamePublished = true;
        if (!existing.publishedAt) updateData.publishedAt = now;
      } else if (nextStatus === "PENDING") {
        updateData.publishedAt = null;
      }
    }
    if (body.publishedUrl !== undefined) {
      const cleanUrl = normalizeExternalUrl(
        typeof body.publishedUrl === "string" ? body.publishedUrl : null
      );
      updateData.publishedUrl = cleanUrl;
      // Nếu người dùng dán link bài đã đăng mà trạng thái đang là PENDING -> tự nâng lên PUBLISHED cho tiện!
      if (
        cleanUrl &&
        body.status === undefined &&
        existing.status === "PENDING"
      ) {
        updateData.status = "PUBLISHED";
        updateData.publishedAt = now;
        becamePublished = true;
      }
    }
    if (body.proofImageUrl !== undefined) {
      updateData.proofImageUrl = normalizeExternalUrl(
        typeof body.proofImageUrl === "string" ? body.proofImageUrl : null
      );
    }
    if (body.accountUsed !== undefined) {
      updateData.accountUsed = body.accountUsed
        ? String(body.accountUsed).trim().slice(0, 80)
        : null;
    }
    if (body.customTitle !== undefined) {
      updateData.customTitle = body.customTitle
        ? String(body.customTitle).trim().slice(0, 200)
        : null;
    }
    if (body.customContent !== undefined) {
      updateData.customContent = body.customContent
        ? String(body.customContent).trim()
        : null;
    }
    if (body.note !== undefined) {
      updateData.note = body.note ? String(body.note).trim().slice(0, 400) : null;
    }
    if (body.picId !== undefined) {
      updateData.picId = body.picId ? String(body.picId).trim() : null;
    }
    if (body.scheduledAt !== undefined) {
      if (!body.scheduledAt) {
        updateData.scheduledAt = null;
      } else {
        const dt = new Date(body.scheduledAt);
        if (!Number.isNaN(dt.getTime())) updateData.scheduledAt = dt;
      }
    }

    await prisma.groupPostDispatch.update({
      where: { id: dispatchId },
      data: updateData,
    });

    if (becamePublished) {
      await prisma.communityGroup.update({
        where: { id: existing.groupId },
        data: { lastPostedAt: now },
      });
    }

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json({ bundle });
  } catch (err) {
    console.error("Update group dispatch error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái bài đăng." },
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
  const { id: projectId } = await context.params;
  if (!(await canManageProject(user, projectId))) {
    return NextResponse.json(
      {
        error:
          "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền điều phối bảng đăng Group của dự án này.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    if (Array.isArray(body.commentLogIds) && body.commentLogIds.length > 0) {
      const ids = body.commentLogIds
        .map((x: unknown) => String(x ?? "").trim())
        .filter(Boolean);
      await prisma.groupSeedingCommentLog.deleteMany({
        where: { id: { in: ids }, projectId },
      });
      const bundle = await loadProjectGroupSeedingBundle(projectId);
      return NextResponse.json({ deletedCount: ids.length, bundle });
    }

    const dispatchIds: string[] = Array.isArray(body.dispatchIds)
      ? body.dispatchIds
          .map((x: unknown) => String(x ?? "").trim())
          .filter(Boolean)
      : body.dispatchId
        ? [String(body.dispatchId).trim()]
        : [];

    if (dispatchIds.length === 0) {
      return NextResponse.json(
        { error: "Thiếu dữ liệu cần xóa." },
        { status: 400 }
      );
    }

    await prisma.groupPostDispatch.deleteMany({
      where: { id: { in: dispatchIds }, projectId },
    });

    const bundle = await loadProjectGroupSeedingBundle(projectId);
    return NextResponse.json({ deletedCount: dispatchIds.length, bundle });
  } catch (err) {
    console.error("Delete group dispatch error:", err);
    return NextResponse.json(
      { error: "Không thể xóa lượt đăng / nhật ký cmt." },
      { status: 500 }
    );
  }
}
