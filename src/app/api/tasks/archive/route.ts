import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recordActivity } from "@/lib/activity";
import {
  buildTaskVisibilityWhere,
  canAccessProject,
  canAccessTask,
} from "@/lib/permissions";
import { TASK_CARD_INCLUDE, sanitizeTasksAssets } from "@/lib/task-queries";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = (searchParams.get("projectId") || "").trim();

  if (projectId) {
    const allowed = await canAccessProject(user, projectId);
    if (!allowed) {
      return NextResponse.json(
        { error: "Bạn không có quyền xem kho lưu trữ của dự án này." },
        { status: 403 }
      );
    }
  }

  const tasks = await prisma.task.findMany({
    where: {
      AND: [
        buildTaskVisibilityWhere(user, projectId || undefined),
        { archivedAt: { not: null } },
      ],
    },
    orderBy: [{ archivedAt: "desc" }, { updatedAt: "desc" }],
    take: 200,
    include: {
      ...TASK_CARD_INCLUDE,
      archivedBy: { select: { id: true, name: true } },
    },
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
    const action = String(body.action ?? "ARCHIVE").toUpperCase();
    const projectId =
      typeof body.projectId === "string" ? body.projectId.trim() : "";

    if (action === "UNARCHIVE_ALL") {
      if (!projectId) {
        return NextResponse.json(
          { error: "Thiếu mã dự án (projectId)." },
          { status: 400 }
        );
      }
      const allowed = await canAccessProject(user, projectId);
      if (!allowed) {
        return NextResponse.json(
          { error: "Bạn không có quyền thao tác kho lưu trữ của dự án này." },
          { status: 403 }
        );
      }

      const targets = await prisma.task.findMany({
        where: {
          AND: [
            buildTaskVisibilityWhere(user, projectId),
            { archivedAt: { not: null } },
          ],
        },
        select: { id: true, code: true, title: true },
      });

      if (targets.length === 0) {
        return NextResponse.json({
          ok: true,
          restoredCount: 0,
          restoredIds: [],
          restoredTasks: [],
        });
      }

      const targetIds = targets.map((t) => t.id);
      await prisma.task.updateMany({
        where: { id: { in: targetIds } },
        data: { archivedAt: null, archivedById: null },
      });

      const restoredTasks = await prisma.task.findMany({
        where: { id: { in: targetIds } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        include: TASK_CARD_INCLUDE,
      });

      await recordActivity({
        entityType: "PROJECT",
        entityId: projectId,
        actorId: user.id,
        action: "RESTORE",
        summary: `${user.name} đã hiện lại toàn bộ ${targetIds.length} bài viết từ Kho lưu trữ.`,
      });

      return NextResponse.json({
        ok: true,
        restoredCount: targetIds.length,
        restoredIds: targetIds,
        restoredTasks: sanitizeTasksAssets(restoredTasks),
      });
    }

    const rawIds: string[] = [];
    if (typeof body.taskId === "string" && body.taskId.trim()) {
      rawIds.push(body.taskId.trim());
    }
    if (Array.isArray(body.taskIds)) {
      for (const item of body.taskIds) {
        if (typeof item === "string" && item.trim()) {
          rawIds.push(item.trim());
        }
      }
    }
    const uniqueIds = Array.from(new Set(rawIds)).slice(0, 100);
    if (uniqueIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 bài viết." },
        { status: 400 }
      );
    }

    const accessibleIds: string[] = [];
    for (const id of uniqueIds) {
      if (await canAccessTask(user, id)) {
        accessibleIds.push(id);
      }
    }

    if (accessibleIds.length === 0) {
      return NextResponse.json(
        { error: "Bạn không có quyền thao tác với bài viết đã chọn." },
        { status: 403 }
      );
    }

    const matchedTasks = await prisma.task.findMany({
      where: {
        id: { in: accessibleIds },
        deletedAt: null,
      },
      select: { id: true, code: true, title: true },
    });

    if (matchedTasks.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết hợp lệ." },
        { status: 404 }
      );
    }

    const validIds = matchedTasks.map((t) => t.id);

    if (action === "ARCHIVE") {
      const now = new Date();
      await prisma.task.updateMany({
        where: { id: { in: validIds } },
        data: { archivedAt: now, archivedById: user.id },
      });

      if (matchedTasks.length <= 5) {
        await Promise.all(
          matchedTasks.map((t) =>
            recordActivity({
              entityType: "TASK",
              entityId: t.id,
              taskId: t.id,
              actorId: user.id,
              action: "UPDATE",
              summary: `${user.name} đã ẩn bài viết "${t.title}" (${t.code}) vào Kho lưu trữ.`,
            })
          )
        );
      } else {
        const first = matchedTasks[0];
        await recordActivity({
          entityType: "TASK",
          entityId: first.id,
          taskId: first.id,
          actorId: user.id,
          action: "UPDATE",
          summary: `${user.name} đã ẩn ${matchedTasks.length} bài viết vào Kho lưu trữ.`,
        });
      }

      return NextResponse.json({
        ok: true,
        archivedIds: validIds,
        archivedCount: validIds.length,
      });
    }

    if (action === "UNARCHIVE") {
      await prisma.task.updateMany({
        where: { id: { in: validIds } },
        data: { archivedAt: null, archivedById: null },
      });

      const restoredTasks = await prisma.task.findMany({
        where: { id: { in: validIds } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        include: TASK_CARD_INCLUDE,
      });

      if (matchedTasks.length <= 5) {
        await Promise.all(
          matchedTasks.map((t) =>
            recordActivity({
              entityType: "TASK",
              entityId: t.id,
              taskId: t.id,
              actorId: user.id,
              action: "RESTORE",
              summary: `${user.name} đã hiện lại bài viết "${t.title}" (${t.code}) từ Kho lưu trữ.`,
            })
          )
        );
      } else {
        const first = matchedTasks[0];
        await recordActivity({
          entityType: "TASK",
          entityId: first.id,
          taskId: first.id,
          actorId: user.id,
          action: "RESTORE",
          summary: `${user.name} đã hiện lại ${matchedTasks.length} bài viết từ Kho lưu trữ.`,
        });
      }

      return NextResponse.json({
        ok: true,
        restoredIds: validIds,
        restoredCount: validIds.length,
        restoredTasks: sanitizeTasksAssets(restoredTasks),
      });
    }

    return NextResponse.json(
      { error: "Hành động không hợp lệ." },
      { status: 400 }
    );
  } catch (err) {
    console.error("Archive task action error:", err);
    return NextResponse.json(
      { error: "Không thể xử lý Kho lưu trữ." },
      { status: 500 }
    );
  }
}
