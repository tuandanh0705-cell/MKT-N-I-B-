import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  dispatchDueChatReminders,
  getChatUnreadCountForUser,
} from "@/lib/chat";
import { buildTaskVisibilityWhere } from "@/lib/permissions";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  after(async () => {
    await dispatchDueChatReminders().catch(() => 0);
  });

  const [
    notifications,
    chatUnreadCount,
    pendingReviewsCount,
    pendingExternalOrdersCount,
  ] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    getChatUnreadCountForUser(user.id),
    user.role === "LEADER"
      ? prisma.task.count({
          where: {
            AND: [
              buildTaskVisibilityWhere(user),
              { archivedAt: null },
              { status: { in: ["WAITING_APPROVAL", "BRIEF_REVIEW"] } },
            ],
          },
        })
      : Promise.resolve(0),
    user.role === "LEADER"
      ? prisma.task.count({
          where: {
            deletedAt: null,
            archivedAt: null,
            isOutsideDepartment: true,
            status: { notIn: ["DONE", "PUBLISHED"] },
            OR: [
              { status: "BRIEF_REVIEW" },
              { AND: [{ assigneeId: null }, { assignees: { none: {} } }] },
            ],
          },
        })
      : Promise.resolve(0),
  ]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return NextResponse.json({
    notifications,
    unreadCount,
    chatUnreadCount,
    pendingReviewsCount,
    pendingExternalOrdersCount,
  });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const body = await request.json();

  if (body.markAllRead) {
    await prisma.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.id) {
    await prisma.notification.updateMany({
      where: { id: String(body.id), userId: user.id },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Thiếu tham số" }, { status: 400 });
}
