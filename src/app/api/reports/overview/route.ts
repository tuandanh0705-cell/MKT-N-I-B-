import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildProjectVisibilityWhere } from "@/lib/permissions";
import {
  getVnMonthBounds,
  getVnWeekBounds,
  getVnWeekBoundsFromStart,
} from "@/lib/dates";
import { getOrCreateAppSecret } from "@/lib/webpush";
import { loadWorkReportBundle } from "@/lib/work-report-server";

const FANPAGE_SNAPSHOT_LIGHT_SELECT = {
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
} as const;

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const isLeader = user.role === "LEADER";
    const reqUrl = new URL(request.url);
    const { searchParams } = reqUrl;
    const weekParam = searchParams.get("weekStart");
    const monthParam = searchParams.get("month");
    const scopeParam = (searchParams.get("scope") || "all").toLowerCase();
    const includeWork = scopeParam !== "fanpage";
    const includeFanpage = scopeParam !== "work";

    const weekBounds = weekParam
      ? getVnWeekBoundsFromStart(weekParam)
      : getVnWeekBounds();
    const monthBounds = getVnMonthBounds(monthParam || undefined);
    const projectVisibility = buildProjectVisibilityWhere(user);

    const [workBundle, ingestSecret, fanpages] = await Promise.all([
      includeWork
        ? loadWorkReportBundle({
            user,
            weekParam,
            monthParam,
            origin: reqUrl.origin,
            includeProjectTasks: false,
          })
        : Promise.resolve(null),
      includeFanpage && isLeader
        ? getOrCreateAppSecret("fanpage_ingest_secret")
        : Promise.resolve(null),
      includeFanpage
        ? prisma.fanpageChannel.findMany({
            where: {
              isActive: true,
              OR: [{ projectId: null }, { project: projectVisibility }],
            },
            orderBy: { createdAt: "asc" },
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
                take: 40,
                select: FANPAGE_SNAPSHOT_LIGHT_SELECT,
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const workWeekly = workBundle?.weekly ?? { byProject: [], byMember: [] };
    const workMonthly = workBundle?.monthly ?? { byProject: [], byMember: [] };

    // Chỉ kéo `topPostsJson` cho đúng các snapshot đại diện (tuần đang chọn & tốt nhất tháng) để tiết kiệm ~95% băng thông Neon
    const topPostsSnapIds = new Set<string>();
    for (const ch of fanpages) {
      const latestInWeek = ch.snapshots.find(
        (s) => s.weekStart === weekBounds.weekStartStr
      );
      if (latestInWeek) topPostsSnapIds.add(latestInWeek.id);

      const seenWeeks = new Set<string>();
      const monthSnaps = ch.snapshots.filter((s) => {
        if (s.monthKey !== monthBounds.monthKey || seenWeeks.has(s.weekStart)) {
          return false;
        }
        seenWeeks.add(s.weekStart);
        return true;
      });
      const bestSnap = [...monthSnaps].sort(
        (a, b) => b.topPostEngagement - a.topPostEngagement
      )[0];
      if (bestSnap) topPostsSnapIds.add(bestSnap.id);
    }

    const topPostsBySnapId = new Map<string, unknown>();
    if (topPostsSnapIds.size > 0) {
      const topRows = await prisma.fanpageMetricSnapshot.findMany({
        where: { id: { in: Array.from(topPostsSnapIds) } },
        select: { id: true, topPostsJson: true },
      });
      for (const r of topRows) {
        topPostsBySnapId.set(r.id, r.topPostsJson);
      }
    }

    const fanpageWeekly = fanpages.map((ch) => {
      const weekSnaps = ch.snapshots.filter(
        (s) => s.weekStart === weekBounds.weekStartStr
      );
      const latestInWeek = weekSnaps[0] || null;
      const latestOverall = ch.snapshots[0] || null;
      const refSnap = latestInWeek || latestOverall;
      const weekTopPosts = latestInWeek
        ? topPostsBySnapId.get(latestInWeek.id)
        : null;

      return {
        channelId: ch.id,
        name: ch.name,
        pageUrl: ch.pageUrl,
        project: ch.project,
        managedBy: ch.managedBy,
        hasDataInSelectedWeek: Boolean(latestInWeek),
        followers: refSnap?.followers ?? ch.followers,
        followersDelta: latestInWeek?.followersDelta ?? 0,
        newFollowers: latestInWeek?.newFollowers ?? 0,
        unfollows: latestInWeek?.unfollows ?? 0,
        reach: latestInWeek?.reach ?? 0,
        impressions: latestInWeek?.impressions ?? 0,
        pageViews: latestInWeek?.pageViews ?? 0,
        videoViews: latestInWeek?.videoViews ?? 0,
        linkClicks: latestInWeek?.linkClicks ?? 0,
        inboxMessages: latestInWeek?.inboxMessages ?? 0,
        engagement: latestInWeek?.engagement ?? 0,
        engagementRate: latestInWeek?.engagementRate ?? 0,
        reactions: latestInWeek?.reactions ?? 0,
        comments: latestInWeek?.comments ?? 0,
        shares: latestInWeek?.shares ?? 0,
        postsCount: latestInWeek?.postsCount ?? 0,
        topPostTitle: latestInWeek?.topPostTitle ?? null,
        topPostUrl: latestInWeek?.topPostUrl ?? null,
        topPosts: Array.isArray(weekTopPosts) ? weekTopPosts : [],
        sentToLeaderAt: latestInWeek?.sentToLeaderAt ?? null,
        lastSyncedAt: ch.lastSyncedAt,
        source: latestInWeek?.source ?? null,
      };
    });

    const fanpageMonthly = fanpages.map((ch) => {
      const rawMonthSnaps = ch.snapshots.filter(
        (s) => s.monthKey === monthBounds.monthKey
      );
      const seenWeeks = new Set<string>();
      const monthSnaps = rawMonthSnaps.filter((s) => {
        if (seenWeeks.has(s.weekStart)) return false;
        seenWeeks.add(s.weekStart);
        return true;
      });
      const newest = monthSnaps[0];
      const oldest = monthSnaps[monthSnaps.length - 1];
      const totalReach = monthSnaps.reduce((s, x) => s + x.reach, 0);
      const totalImpressions = monthSnaps.reduce((s, x) => s + x.impressions, 0);
      const totalPageViews = monthSnaps.reduce((s, x) => s + x.pageViews, 0);
      const totalVideoViews = monthSnaps.reduce((s, x) => s + x.videoViews, 0);
      const totalLinkClicks = monthSnaps.reduce((s, x) => s + x.linkClicks, 0);
      const totalInbox = monthSnaps.reduce((s, x) => s + x.inboxMessages, 0);
      const totalEngagement = monthSnaps.reduce((s, x) => s + x.engagement, 0);
      const totalReactions = monthSnaps.reduce((s, x) => s + x.reactions, 0);
      const totalComments = monthSnaps.reduce((s, x) => s + x.comments, 0);
      const totalShares = monthSnaps.reduce((s, x) => s + x.shares, 0);
      const totalPosts = monthSnaps.reduce((s, x) => s + x.postsCount, 0);
      const totalNewFollowers = monthSnaps.reduce(
        (s, x) => s + x.newFollowers,
        0
      );
      const followersGrowth = monthSnaps.reduce(
        (s, x) => s + x.followersDelta,
        0
      );
      const bestSnap = [...monthSnaps].sort(
        (a, b) => b.topPostEngagement - a.topPostEngagement
      )[0];
      const bestTopPosts = bestSnap ? topPostsBySnapId.get(bestSnap.id) : null;

      return {
        channelId: ch.id,
        name: ch.name,
        pageUrl: ch.pageUrl,
        project: ch.project,
        managedBy: ch.managedBy,
        snapshotCount: monthSnaps.length,
        currentFollowers: newest?.followers ?? ch.followers,
        startFollowers: oldest?.followers ?? ch.followers,
        newFollowers: totalNewFollowers,
        followersGrowth,
        totalReach,
        totalImpressions,
        totalPageViews,
        totalVideoViews,
        totalLinkClicks,
        totalInbox,
        totalEngagement,
        avgEngagementRate:
          totalReach > 0
            ? Number(((totalEngagement / totalReach) * 100).toFixed(2))
            : 0,
        totalReactions,
        totalComments,
        totalShares,
        totalPosts,
        bestPostTitle: bestSnap?.topPostTitle ?? null,
        bestPostUrl: bestSnap?.topPostUrl ?? null,
        topPosts: Array.isArray(bestTopPosts) ? bestTopPosts : [],
      };
    });

    return NextResponse.json({
      viewer: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
      weekStart: weekBounds.weekStartStr,
      weekEnd: weekBounds.weekEndStr,
      monthKey: monthBounds.monthKey,
      monthStart: monthBounds.monthStartStr,
      monthEnd: monthBounds.monthEndStr,
      workReport: {
        weekly: workWeekly,
        monthly: workMonthly,
      },
      fanpageReport: {
        channels: fanpages.map((c) => ({
          ...c,
          snapshots: c.snapshots.slice(0, 1),
          accessToken: undefined,
          hasAccessToken: Boolean(c.accessToken),
        })),
        weekly: fanpageWeekly,
        monthly: fanpageMonthly,
        ingestSecret,
      },
    });
  } catch (err) {
    console.error("Reports overview GET error:", err);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu báo cáo." },
      { status: 500 }
    );
  }
}
