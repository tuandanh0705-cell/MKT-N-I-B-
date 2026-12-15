import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  buildProjectVisibilityWhere,
  canManageProject,
} from "@/lib/permissions";
import { isMediaProductionUser } from "@/lib/constants";
import { normalizeContentMatrix, sanitizeOptionList } from "@/lib/content-plan";
import { parseOptionalDate, parseSafeInt } from "@/lib/workflow-server";
import {
  ALL_PROJECT_CHANNELS,
  DEFAULT_ENABLED_CHANNELS,
  PROJECT_CHANNEL_META,
  type ProjectChannelKey,
} from "@/lib/tiktok-plan";

function normalizeMasterLinkUrl(
  raw: unknown
): { ok: true; url: string | null } | { ok: false; error: string } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: true, url: null };

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "Link tổng dự án chỉ hỗ trợ đường dẫn http:// hoặc https://.",
      };
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return {
        ok: false,
        error: "Link tổng dự án chưa đúng định dạng (VD: https://drive.google.com/...).",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: "Link tổng dự án chưa đúng định dạng (VD: https://drive.google.com/...).",
    };
  }
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("light") === "1") {
    const projects = await prisma.project.findMany({
      where: buildProjectVisibilityWhere(user),
      orderBy: { createdAt: "asc" },
      select: { id: true, slug: true, name: true, color: true },
    });
    return NextResponse.json({ projects });
  }

  const includeJson = searchParams.get("includeJson") === "1";
  const projects = await prisma.project.findMany({
    where: buildProjectVisibilityWhere(user),
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      channelSummary: true,
      masterResourceUrl: true,
      masterResourceNote: true,
      weeklySocialTarget: true,
      weeklyAdsTarget: true,
      weeklyVideoTarget: true,
      weeklyImageTarget: true,
      kpiNote: true,
      color: true,
      isActive: true,
      campaignStartAt: true,
      campaignEndAt: true,
      campaignWeeks: true,
      contentPillarsJson: true,
      ...(includeJson ? { overviewJson: true, contentMatrixJson: true } : {}),
      createdAt: true,
      updatedAt: true,
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              title: true,
              departmentScope: true,
              avatarColor: true,
            },
          },
        },
      },
      _count: {
        select: { tasks: { where: { deletedAt: null } } },
      },
    },
  });

  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }
  if (user.role !== "LEADER") {
    return NextResponse.json(
      { error: "Chỉ Leader mới có quyền tạo dự án mới." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Tên dự án không được để trống." },
        { status: 400 }
      );
    }

    const baseSlug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const slug = body.slug
      ? String(body.slug).trim()
      : `${baseSlug || "du-an"}-${Date.now().toString(36).slice(-4)}`;

    const memberIds: string[] = Array.isArray(body.memberIds)
      ? Array.from(
          new Set(
            body.memberIds
              .map((id: unknown) => String(id ?? "").trim())
              .filter(Boolean)
          )
        )
      : [];

    const validChannelSet = new Set<string>(ALL_PROJECT_CHANNELS);
    const parsedChannels: ProjectChannelKey[] = Array.isArray(body.enabledChannels)
      ? Array.from(
          new Set(
            body.enabledChannels
              .map((c: unknown) => String(c ?? "").trim().toUpperCase())
              .filter((c: string): c is ProjectChannelKey => validChannelSet.has(c))
          )
        )
      : [];
    const enabledChannels: ProjectChannelKey[] =
      parsedChannels.length > 0 ? parsedChannels : DEFAULT_ENABLED_CHANNELS;

    const derivedChannelSummary =
      String(body.channelSummary ?? "").trim() ||
      enabledChannels.map((ch) => PROJECT_CHANNEL_META[ch].shortLabel).join(", ");

    const parsedMasterUrl = normalizeMasterLinkUrl(body.masterResourceUrl);
    if (!parsedMasterUrl.ok) {
      return NextResponse.json({ error: parsedMasterUrl.error }, { status: 400 });
    }
    const masterResourceNote = parsedMasterUrl.url && body.masterResourceNote
      ? String(body.masterResourceNote).trim().slice(0, 160) || null
      : null;

    const created = await prisma.project.create({
      data: {
        slug,
        name,
        description: body.description ? String(body.description).trim() || null : null,
        channelSummary: derivedChannelSummary,
        masterResourceUrl: parsedMasterUrl.url,
        masterResourceNote,
        weeklySocialTarget:
          parseSafeInt(body.weeklySocialTarget, { min: 0, max: 1000, fallback: 0 })
            .ok
            ? (
                parseSafeInt(body.weeklySocialTarget, {
                  min: 0,
                  max: 1000,
                  fallback: 0,
                }) as { ok: true; value: number }
              ).value
            : 0,
        weeklyAdsTarget:
          parseSafeInt(body.weeklyAdsTarget, { min: 0, max: 1000, fallback: 0 })
            .ok
            ? (
                parseSafeInt(body.weeklyAdsTarget, {
                  min: 0,
                  max: 1000,
                  fallback: 0,
                }) as { ok: true; value: number }
              ).value
            : 0,
        weeklyVideoTarget:
          parseSafeInt(body.weeklyVideoTarget, { min: 0, max: 1000, fallback: 0 })
            .ok
            ? (
                parseSafeInt(body.weeklyVideoTarget, {
                  min: 0,
                  max: 1000,
                  fallback: 0,
                }) as { ok: true; value: number }
              ).value
            : 0,
        weeklyImageTarget:
          parseSafeInt(body.weeklyImageTarget, { min: 0, max: 1000, fallback: 0 })
            .ok
            ? (
                parseSafeInt(body.weeklyImageTarget, {
                  min: 0,
                  max: 1000,
                  fallback: 0,
                }) as { ok: true; value: number }
              ).value
            : 0,
        kpiNote: body.kpiNote ? String(body.kpiNote).trim() || null : null,
        color: body.color ? String(body.color) : "#2563eb",
        overviewJson: {
          enabledChannels,
        },
        members: {
          create: memberIds.map((uid) => ({
            userId: uid,
            scope: "PROJECT_WIDE",
            roleLabel: "Phụ trách dự án",
          })),
        },
      },
      include: {
        members: {
          select: {
            userId: true,
          },
        },
      },
    });

    return NextResponse.json(
      { project: created, enabledChannels, memberIds },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create project error:", err);
    return NextResponse.json(
      { error: "Không thể tạo dự án (có thể slug bị trùng)." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const id = String(body.id ?? "");
    if (!id) {
      return NextResponse.json({ error: "Thiếu id dự án." }, { status: 400 });
    }

    const editingCoreFields =
      body.name !== undefined ||
      body.description !== undefined ||
      body.channelSummary !== undefined ||
      body.weeklySocialTarget !== undefined ||
      body.weeklyAdsTarget !== undefined ||
      body.weeklyVideoTarget !== undefined ||
      body.weeklyImageTarget !== undefined ||
      body.kpiNote !== undefined ||
      body.color !== undefined;

    if (editingCoreFields && user.role !== "LEADER") {
      return NextResponse.json(
        { error: "Chỉ Leader mới có quyền chỉnh sửa KPI và thông tin gốc dự án." },
        { status: 403 }
      );
    }

    if (!editingCoreFields) {
      const editingOnlyMasterLink =
        (body.masterResourceUrl !== undefined ||
          body.masterResourceNote !== undefined) &&
        body.campaignStartAt === undefined &&
        body.campaignEndAt === undefined &&
        body.campaignWeeks === undefined &&
        body.contentPillarsJson === undefined &&
        body.overviewJson === undefined &&
        body.contentMatrixJson === undefined &&
        body.contentOptions === undefined &&
        body.optionRenames === undefined;

      const allowed =
        (editingOnlyMasterLink &&
          isMediaProductionUser(user.role, user.departmentScope)) ||
        (await canManageProject(user, id));
      if (!allowed) {
        return NextResponse.json(
          {
            error:
              "Chỉ Leader / Admin hoặc Người phụ trách dự án (Cấp 2) mới có quyền chỉnh sửa cấu trúc & kế hoạch dự án này.",
          },
          { status: 403 }
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (body.name !== undefined && String(body.name).trim()) {
      data.name = String(body.name).trim();
    }
    if (body.description !== undefined) {
      data.description = body.description ? String(body.description) : null;
    }
    if (body.channelSummary !== undefined) {
      data.channelSummary = body.channelSummary ? String(body.channelSummary) : null;
    }
    if (body.masterResourceUrl !== undefined) {
      const parsedMasterUrl = normalizeMasterLinkUrl(body.masterResourceUrl);
      if (!parsedMasterUrl.ok) {
        return NextResponse.json({ error: parsedMasterUrl.error }, { status: 400 });
      }
      data.masterResourceUrl = parsedMasterUrl.url;
      if (!parsedMasterUrl.url && body.masterResourceNote === undefined) {
        data.masterResourceNote = null;
      }
    }
    if (body.masterResourceNote !== undefined) {
      const note = String(body.masterResourceNote ?? "").trim();
      data.masterResourceNote = note ? note.slice(0, 160) : null;
    }
    if (body.weeklySocialTarget !== undefined) {
      const p = parseSafeInt(body.weeklySocialTarget, { min: 0, max: 1000 });
      if (!p.ok) return NextResponse.json({ error: "KPI Social tuần không hợp lệ." }, { status: 400 });
      data.weeklySocialTarget = p.value;
    }
    if (body.weeklyAdsTarget !== undefined) {
      const p = parseSafeInt(body.weeklyAdsTarget, { min: 0, max: 1000 });
      if (!p.ok) return NextResponse.json({ error: "KPI Ads tuần không hợp lệ." }, { status: 400 });
      data.weeklyAdsTarget = p.value;
    }
    if (body.weeklyVideoTarget !== undefined) {
      const p = parseSafeInt(body.weeklyVideoTarget, { min: 0, max: 1000 });
      if (!p.ok) return NextResponse.json({ error: "KPI Video tuần không hợp lệ." }, { status: 400 });
      data.weeklyVideoTarget = p.value;
    }
    if (body.weeklyImageTarget !== undefined) {
      const p = parseSafeInt(body.weeklyImageTarget, { min: 0, max: 1000 });
      if (!p.ok) return NextResponse.json({ error: "KPI Ảnh tuần không hợp lệ." }, { status: 400 });
      data.weeklyImageTarget = p.value;
    }
    if (body.kpiNote !== undefined) {
      data.kpiNote = body.kpiNote ? String(body.kpiNote) : null;
    }
    if (body.color !== undefined) {
      data.color = String(body.color);
    }
    if (body.campaignStartAt !== undefined) {
      const parsedStart = parseOptionalDate(body.campaignStartAt);
      if (!parsedStart.ok) {
        return NextResponse.json(
          { error: "Ngày bắt đầu chiến dịch không hợp lệ." },
          { status: 400 }
        );
      }
      data.campaignStartAt = parsedStart.date;
    }
    if (body.campaignEndAt !== undefined) {
      const parsedEnd = parseOptionalDate(body.campaignEndAt);
      if (!parsedEnd.ok) {
        return NextResponse.json(
          { error: "Ngày kết thúc chiến dịch không hợp lệ." },
          { status: 400 }
        );
      }
      data.campaignEndAt = parsedEnd.date;
    }
    if (body.campaignWeeks !== undefined) {
      const parsedWeeks = parseSafeInt(body.campaignWeeks, {
        min: 1,
        max: 52,
        fallback: 4,
      });
      data.campaignWeeks = parsedWeeks.ok ? parsedWeeks.value : 4;
    }
    if (body.contentPillarsJson !== undefined && Array.isArray(body.contentPillarsJson)) {
      data.contentPillarsJson = body.contentPillarsJson
        .map((s: unknown) => String(s).trim())
        .filter(Boolean)
        .slice(0, 12);
    }
    if (body.overviewJson !== undefined || body.contentOptions !== undefined) {
      const existingProj = await prisma.project.findUnique({
        where: { id },
        select: { overviewJson: true },
      });
      const existingObj =
        existingProj?.overviewJson &&
        typeof existingProj.overviewJson === "object" &&
        !Array.isArray(existingProj.overviewJson)
          ? { ...(existingProj.overviewJson as Record<string, unknown>) }
          : {};

      const mergedOverview: Record<string, unknown> =
        body.overviewJson !== undefined &&
        body.overviewJson &&
        typeof body.overviewJson === "object" &&
        !Array.isArray(body.overviewJson)
          ? {
              ...existingObj,
              ...(body.overviewJson as Record<string, unknown>),
            }
          : existingObj;

      if (
        body.contentOptions &&
        typeof body.contentOptions === "object" &&
        !Array.isArray(body.contentOptions)
      ) {
        const opts = body.contentOptions as Record<string, unknown>;
        for (const key of [
          "routeOptions",
          "platformOptions",
          "formatOptions",
        ] as const) {
          if (opts[key] === null) {
            delete mergedOverview[key];
          } else if (Array.isArray(opts[key])) {
            const sanitized = sanitizeOptionList(opts[key]);
            if (sanitized.length > 0) {
              mergedOverview[key] = sanitized;
            } else {
              delete mergedOverview[key];
            }
          }
        }
      }

      data.overviewJson = mergedOverview;
    }
    if (body.contentMatrixJson !== undefined) {
      if (
        body.contentMatrixJson &&
        typeof body.contentMatrixJson === "object" &&
        !Array.isArray(body.contentMatrixJson)
      ) {
        const existingMatrixProj = await prisma.project.findUnique({
          where: { id },
          select: { contentMatrixJson: true },
        });
        const existingMatrixObj =
          existingMatrixProj?.contentMatrixJson &&
          typeof existingMatrixProj.contentMatrixJson === "object" &&
          !Array.isArray(existingMatrixProj.contentMatrixJson)
            ? (existingMatrixProj.contentMatrixJson as Record<string, unknown>)
            : {};
        data.contentMatrixJson = {
          ...existingMatrixObj,
          ...(body.contentMatrixJson as Record<string, unknown>),
        };
      } else {
        data.contentMatrixJson = body.contentMatrixJson;
      }
    }

    let renamedTasksCount = 0;
    const validRenames: Array<{
      field: "contentAngle" | "platform" | "postFormat";
      from: string;
      to: string;
    }> = [];
    if (Array.isArray(body.optionRenames)) {
      for (const item of body.optionRenames) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        const field = r.field;
        const from = String(r.from ?? "").trim();
        const to = String(r.to ?? "").trim();
        if (
          (field === "contentAngle" ||
            field === "platform" ||
            field === "postFormat") &&
          from &&
          to &&
          from !== to
        ) {
          validRenames.push({ field, from, to });
        }
      }
    }

    if (validRenames.length > 0 && body.contentMatrixJson === undefined) {
      const existingProjMatrix = await prisma.project.findUnique({
        where: { id },
        select: { contentMatrixJson: true },
      });
      if (existingProjMatrix?.contentMatrixJson) {
        const matrix = normalizeContentMatrix(existingProjMatrix.contentMatrixJson);
        let matrixChanged = false;
        const nextIdeas = matrix.ideas.map((idea) => {
          let nextRoute = idea.route;
          let nextFormat = idea.format;
          for (const rn of validRenames) {
            if (
              rn.field === "contentAngle" &&
              nextRoute &&
              (nextRoute.toLowerCase() === rn.from.toLowerCase() ||
                (rn.from.toUpperCase() === "CASE STUDY" &&
                  nextRoute.toUpperCase() === "CASE") ||
                (rn.from.toUpperCase() === "BÁN HÀNG / PR" &&
                  nextRoute.toUpperCase() === "BÁN HÀNG"))
            ) {
              nextRoute = rn.to;
              matrixChanged = true;
            }
            if (
              rn.field === "postFormat" &&
              nextFormat &&
              nextFormat.toLowerCase() === rn.from.toLowerCase()
            ) {
              nextFormat = rn.to;
              matrixChanged = true;
            }
          }
          return nextRoute === idea.route && nextFormat === idea.format
            ? idea
            : { ...idea, route: nextRoute, format: nextFormat };
        });
        if (matrixChanged) {
          const existingRawObj =
            existingProjMatrix.contentMatrixJson &&
            typeof existingProjMatrix.contentMatrixJson === "object" &&
            !Array.isArray(existingProjMatrix.contentMatrixJson)
              ? (existingProjMatrix.contentMatrixJson as Record<string, unknown>)
              : {};
          data.contentMatrixJson = {
            ...existingRawObj,
            ...matrix,
            ideas: nextIdeas,
          };
        }
      }
    }

    const updated = await prisma.project.update({
      where: { id },
      data,
    });

    for (const rn of validRenames) {
      if (rn.field === "contentAngle") {
        const matchValues = [rn.from];
        if (rn.from.toUpperCase() === "CASE STUDY") matchValues.push("CASE");
        if (rn.from.toUpperCase() === "BÁN HÀNG / PR") matchValues.push("BÁN HÀNG");
        const res = await prisma.task.updateMany({
          where: {
            projectId: id,
            deletedAt: null,
            OR: matchValues.map((val) => ({
              contentAngle: { equals: val, mode: "insensitive" as const },
            })),
          },
          data: { contentAngle: rn.to },
        });
        renamedTasksCount += res.count;
      } else if (rn.field === "platform") {
        const res = await prisma.task.updateMany({
          where: {
            projectId: id,
            deletedAt: null,
            platform: { equals: rn.from, mode: "insensitive" },
          },
          data: { platform: rn.to },
        });
        renamedTasksCount += res.count;
      } else if (rn.field === "postFormat") {
        const res = await prisma.task.updateMany({
          where: {
            projectId: id,
            deletedAt: null,
            postFormat: { equals: rn.from, mode: "insensitive" },
          },
          data: { postFormat: rn.to },
        });
        renamedTasksCount += res.count;
      }
    }

    return NextResponse.json({ project: updated, renamedTasksCount });
  } catch (err) {
    console.error("Update project error:", err);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin dự án." },
      { status: 500 }
    );
  }
}
