import { notFound, redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isMediaProductionUser } from "@/lib/constants";
import { buildProjectVisibilityWhere } from "@/lib/permissions";
import { FanpageDetailView } from "@/components/fanpage-detail-view";

export default async function FanpageDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (isMediaProductionUser(user.role, user.departmentScope)) {
    redirect("/my-work");
  }

  const { id } = await params;
  const projectVisibility = buildProjectVisibilityWhere(user);
  const channelScopeWhere = {
    isActive: true,
    OR: [{ projectId: null }, { project: projectVisibility }],
  };

  const [channel, allChannels, latestTopPostsSnap] = await Promise.all([
    prisma.fanpageChannel.findFirst({
      where: {
        id,
        ...channelScopeWhere,
      },
      include: {
        project: { select: { id: true, slug: true, name: true, color: true } },
        managedBy: {
          select: {
            id: true,
            name: true,
            avatarColor: true,
            pirateCharacter: true,
          },
        },
        snapshots: {
          orderBy: { capturedAt: "desc" },
          take: 60,
          select: {
            id: true,
            channelId: true,
            weekStart: true,
            monthKey: true,
            capturedAt: true,
            followers: true,
            followersDelta: true,
            newFollowers: true,
            unfollows: true,
            reach: true,
            impressions: true,
            pageViews: true,
            videoViews: true,
            linkClicks: true,
            inboxMessages: true,
            engagement: true,
            engagementRate: true,
            reactions: true,
            comments: true,
            shares: true,
            postsCount: true,
            topPostTitle: true,
            topPostUrl: true,
            topPostReach: true,
            topPostEngagement: true,
            source: true,
            sentToLeaderAt: true,
            syncedById: true,
            notes: true,
            syncedBy: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.fanpageChannel.findMany({
      where: channelScopeWhere,
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        project: { select: { name: true, color: true } },
      },
    }),
    prisma.fanpageMetricSnapshot.findFirst({
      where: {
        channelId: id,
        topPostsJson: { not: Prisma.DbNull },
      },
      orderBy: { capturedAt: "desc" },
      select: { id: true, topPostsJson: true },
    }),
  ]);

  if (!channel) notFound();

  const snapshotsChronological = [...channel.snapshots]
    .reverse()
    .map((s) => ({
      ...s,
      topPostsJson:
        latestTopPostsSnap && s.id === latestTopPostsSnap.id
          ? latestTopPostsSnap.topPostsJson
          : null,
    }));

  const sanitizedChannel = {
    ...channel,
    snapshots: snapshotsChronological,
    accessToken: undefined,
    hasAccessToken: Boolean(channel.accessToken),
  };

  return (
    <FanpageDetailView
      channel={sanitizedChannel}
      allChannels={allChannels}
      snapshotsChronological={snapshotsChronological}
    />
  );
}
