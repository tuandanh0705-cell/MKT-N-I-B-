import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  dispatchDueChatReminders,
  getChatUnreadCountForUser,
} from "@/lib/chat";
import { getSidebarBadgeCounts } from "@/lib/workflow-server";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  after(async () => {
    await dispatchDueChatReminders().catch(() => 0);
  });

  const [notifications, chatUnreadCount, badgeCounts] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    getChatUnreadCountForUser(user.id),
    getSidebarBadgeCounts(user),
  ]);
  const { pendingReviewsCount, pendingExternalOrdersCount } = badgeCounts;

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

  try {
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
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu yêu cầu không hợp lệ." },
      { status: 400 }
    );
  }
}
