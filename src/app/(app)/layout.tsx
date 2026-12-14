import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getChatUnreadCountForUser } from "@/lib/chat";
import { buildProjectVisibilityWhere } from "@/lib/permissions";
import { getSidebarBadgeCounts } from "@/lib/workflow-server";
import { AppShell } from "@/components/app-shell";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const [
    projects,
    notifications,
    badgeCounts,
    chatUnreadCount,
  ] = await Promise.all([
    prisma.project.findMany({
      where: buildProjectVisibilityWhere(user),
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        color: true,
      },
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    getSidebarBadgeCounts(user),
    getChatUnreadCountForUser(user.id),
  ]);
  const { pendingReviewsCount, pendingExternalOrdersCount } = badgeCounts;

  return (
    <AppShell
      user={user}
      projects={projects}
      initialNotifications={notifications}
      pendingReviewsCount={pendingReviewsCount}
      pendingExternalOrdersCount={pendingExternalOrdersCount}
      initialChatUnreadCount={chatUnreadCount}
    >
      {children}
    </AppShell>
  );
}
