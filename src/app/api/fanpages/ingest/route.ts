import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessProject } from "@/lib/permissions";
import { getOrCreateAppSecret } from "@/lib/webpush";
import { getVnMonthKey, getVnWeekBounds } from "@/lib/dates";
import { createNotification } from "@/lib/notifications";
import { parseSafeInt } from "@/lib/workflow-server";

import type { Prisma } from "@/generated/prisma/client";

function isAllowedIngestOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (
      host === "facebook.com" ||
      host.endsWith(".facebook.com") ||
      host === "fb.com" ||
      host.endsWith(".fb.com")
    ) {
      return u.protocol === "https:";
    }
    if (process.env.NODE_ENV !== "production" && (host === "localhost" || host === "127.0.0.1")) {
      return true;
    }
    const configuredAppUrl =
      process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "";
    if (configuredAppUrl) {
      try {
        if (new URL(configuredAppUrl).origin === u.origin) return true;
      } catch {
        // ignore invalid env
      }
    }
    return false;
  } catch {
    return false;
  }
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") || "";
  const allowedOrigin = origin && isAllowedIngestOrigin(origin) ? origin : "";
  return {
    ...(allowedOrigin
      ? {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Credentials": "true",
          Vary: "Origin",
        }
      : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-ingest-secret",
    "Access-Control-Allow-Private-Network": "true",
  };
}

function secretsMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function nonNegInt(raw: unknown, fallback = 0): number {
  const parsed = parseSafeInt(raw, { min: 0, fallback });
  return parsed.ok ? parsed.value : fallback;
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request: Request) {
  const headers = corsHeaders(request);
  try {
    const [expectedSecret, sessionUser] = await Promise.all([
      getOrCreateAppSecret("fanpage_ingest_secret"),
      getCurrentUser(),
    ]);
    const headerSecret = request.headers.get("x-ingest-secret") || "";
    const hasValidSecret = Boolean(
      expectedSecret && secretsMatch(headerSecret, expectedSecret)
    );

    if (!sessionUser && !hasValidSecret) {
      return NextResponse.json(
        { error: "Thiếu xác thực Bookmarklet (x-ingest-secret)." },
        { status: 401, headers }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const channelId = body.channelId ? String(body.channelId) : "";
    const pageUrl = body.pageUrl ? String(body.pageUrl) : "";
    const pageTitle = body.pageTitle ? String(body.pageTitle) : "";

    let channel = channelId
      ? await prisma.fanpageChannel.findUnique({ where: { id: channelId } })
      : null;

    if (!channel && (pageUrl || pageTitle)) {
      const orConditions: Array<Record<string, unknown>> = [];
      if (pageUrl) {
        orConditions.push({ pageUrl: { contains: pageUrl.split("?")[0] } });
      }
      if (pageTitle) {
        orConditions.push({
          name: { contains: pageTitle.slice(0, 20), mode: "insensitive" },
        });
      }
      if (orConditions.length > 0) {
        channel = await prisma.fanpageChannel.findFirst({
          where: {
            isActive: true,
            OR: orConditions,
          },
        });
      }
    }

    if (!channel && !channelId && !pageUrl && !pageTitle) {
      const activeChannels = await prisma.fanpageChannel.findMany({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        take: 2,
      });
      if (activeChannels.length === 1) {
        channel = activeChannels[0];
      }
    }

    if (!channel) {
      return NextResponse.json(
        {
          error:
            pageUrl || pageTitle
              ? `Không tìm thấy Fanpage nào trên CRM khớp với "${pageTitle || pageUrl}". Hãy khai báo đúng Tên / Link Fanpage trước khi đồng bộ.`
              : "Không xác định được Fanpage cần đồng bộ trên CRM.",
        },
        { status: 404, headers }
      );
    }

    if (sessionUser && !hasValidSecret) {
      if (channel.projectId) {
        const canAccess = await canAccessProject(sessionUser, channel.projectId);
        if (!canAccess) {
          return NextResponse.json(
            { error: "Bạn không có quyền đồng bộ Fanpage của dự án này." },
            { status: 403, headers }
          );
        }
      } else if (
        sessionUser.role !== "LEADER" &&
        channel.managedById !== sessionUser.id
      ) {
        return NextResponse.json(
          { error: "Chỉ Leader hoặc người phụ trách kênh mới được đồng bộ Fanpage này." },
          { status: 403, headers }
        );
      }
    }

    const { weekStartStr } = getVnWeekBounds();
    const monthKey = getVnMonthKey();
    const followers = nonNegInt(body.followers, channel.followers);
    const followersDelta =
      channel.followers > 0 ? followers - channel.followers : 0;

    const reach = nonNegInt(body.reach, 0);
    const reactions = nonNegInt(body.reactions, 0);
    const comments = nonNegInt(body.comments, 0);
    const shares = nonNegInt(body.shares, 0);
    const engagement = Math.max(
      reactions + comments + shares,
      nonNegInt(body.engagement, 0)
    );
    const engagementRate =
      reach > 0 ? Number(((engagement / reach) * 100).toFixed(2)) : 0;

    const snapshot = await prisma.fanpageMetricSnapshot.create({
      data: {
        channelId: channel.id,
        weekStart: weekStartStr,
        monthKey,
        followers,
        followersDelta,
        newFollowers: nonNegInt(body.newFollowers, 0),
        unfollows: nonNegInt(body.unfollows, 0),
        reach,
        impressions: nonNegInt(body.impressions, 0),
        pageViews: nonNegInt(body.pageViews, 0),
        videoViews: nonNegInt(body.videoViews, 0),
        linkClicks: nonNegInt(body.linkClicks, 0),
        inboxMessages: nonNegInt(body.inboxMessages, 0),
        engagement,
        engagementRate,
        reactions,
        comments,
        shares,
        postsCount: nonNegInt(body.postsCount, 0),
        topPostTitle: body.topPostTitle ? String(body.topPostTitle).slice(0, 140) : null,
        topPostUrl: body.topPostUrl ? String(body.topPostUrl) : null,
        topPostsJson: Array.isArray(body.topPosts)
          ? (body.topPosts as unknown as Prisma.InputJsonValue)
          : undefined,
        source: "BOOKMARKLET",
        sentToLeaderAt: body.sendToLeader ? new Date() : null,
        syncedById: sessionUser?.id ?? null,
        notes: `Cào realtime qua Bookmarklet (${pageUrl || channel.pageUrl})`,
      },
    });

    await prisma.fanpageChannel.update({
      where: { id: channel.id },
      data: {
        followers,
        likesCount: Math.max(channel.likesCount, nonNegInt(body.likesCount, followers)),
        lastSyncedAt: new Date(),
        lastSyncStatus: "SUCCESS",
        lastSyncNote: "Đã cào thành công qua Bookmarklet trên trình duyệt.",
      },
    });

    if (body.sendToLeader) {
      const leaders = await prisma.user.findMany({
        where: { role: "LEADER", isActive: true },
        select: { id: true },
      });
      for (const l of leaders) {
        await createNotification({
          userId: l.id,
          type: "FANPAGE_REPORT",
          title: `Bookmarklet Fanpage: ${channel.name}`,
          message: `Số liệu realtime vừa cập nhật: ${followers.toLocaleString(
            "vi-VN"
          )} Followers • Engagement ${snapshot.engagement.toLocaleString("vi-VN")}.`,
          linkUrl: "/fanpage-reports",
        });
      }
    }

    return NextResponse.json(
      { ok: true, channelName: channel.name, snapshot },
      { status: 201, headers }
    );
  } catch (err) {
    console.error("Bookmarklet ingest error:", err);
    return NextResponse.json(
      { error: "Không thể tiếp nhận số liệu Fanpage." },
      { status: 500, headers }
    );
  }
}
